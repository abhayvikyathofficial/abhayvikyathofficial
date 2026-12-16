// Reads public GitHub data for the cards and saves it to profile/data/github.json.
// Usage: GITHUB_TOKEN=... node profile/fetch.mjs   (without a token it explains and exits cleanly)
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const cfg = JSON.parse(readFileSync(join(here, "config.json"), "utf8"));
const token = process.env.GITHUB_TOKEN;

if (!token) {
  console.log("No GITHUB_TOKEN set, so nothing was fetched. render.mjs will draw sample data (labelled on the cards).");
  process.exit(0);
}

async function gql(query, variables) {
  const res = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: { authorization: `bearer ${token}`, "content-type": "application/json", "user-agent": "profile-cards" },
    body: JSON.stringify({ query, variables }),
  });
  const json = await res.json();
  if (!res.ok || json.errors) throw new Error(`GitHub API: ${JSON.stringify(json.errors || json.message || res.status)}`);
  return json.data;
}

const LEVELS = { NONE: 0, FIRST_QUARTILE: 1, SECOND_QUARTILE: 2, THIRD_QUARTILE: 3, FOURTH_QUARTILE: 4 };

const profileQuery = `query($login: String!, $after: String) {
  user(login: $login) {
    followers { totalCount }
    contributionsCollection {
      contributionYears
      contributionCalendar {
        totalContributions
        weeks { contributionDays { date contributionCount contributionLevel } }
      }
    }
    repositories(first: 100, after: $after, ownerAffiliations: OWNER, privacy: PUBLIC, isFork: false) {
      totalCount
      pageInfo { hasNextPage endCursor }
      nodes { stargazerCount languages(first: 20) { edges { size node { name } } } }
    }
  }
}`;

const yearQuery = `query($login: String!, $from: DateTime!, $to: DateTime!) {
  user(login: $login) {
    contributionsCollection(from: $from, to: $to) {
      totalCommitContributions totalPullRequestContributions totalIssueContributions
    }
  }
}`;

async function main() {
  const login = cfg.username;
  let after = null, first = null;
  const repos = [];
  do {
    const { user } = await gql(profileQuery, { login, after });
    if (!user) throw new Error(`GitHub user "${login}" not found`);
    first ??= user;
    repos.push(...user.repositories.nodes);
    after = user.repositories.pageInfo.hasNextPage ? user.repositories.pageInfo.endCursor : null;
  } while (after);

  // all-time commits, PRs and issues: GitHub answers one year at a time
  const totals = { commits: 0, pullRequests: 0, issues: 0 };
  for (const year of first.contributionsCollection.contributionYears) {
    const from = `${year}-01-01T00:00:00Z`;
    const to = `${year}-12-31T23:59:59Z`;
    const c = (await gql(yearQuery, { login, from, to })).user.contributionsCollection;
    totals.commits += c.totalCommitContributions;
    totals.pullRequests += c.totalPullRequestContributions;
    totals.issues += c.totalIssueContributions;
  }

  const langSizes = new Map();
  for (const r of repos) for (const e of r.languages.edges) langSizes.set(e.node.name, (langSizes.get(e.node.name) || 0) + e.size);

  const cal = first.contributionsCollection.contributionCalendar;
  const data = {
    fetchedFor: login,
    calendar: {
      total: cal.totalContributions,
      days: cal.weeks.flatMap((w) => w.contributionDays).map((d) => ({ date: d.date, count: d.contributionCount, level: LEVELS[d.contributionLevel] ?? 0 })),
    },
    stats: {
      ...totals,
      stars: repos.reduce((s, r) => s + r.stargazerCount, 0),
      repos: first.repositories.totalCount,
      followers: first.followers.totalCount,
    },
    languages: [...langSizes].map(([name, size]) => ({ name, size })).sort((a, b) => b.size - a.size),
  };

  mkdirSync(join(here, "data"), { recursive: true });
  writeFileSync(join(here, "data", "github.json"), JSON.stringify(data, null, 2) + "\n");
  const s = data.stats;
  console.log(`Saved profile/data/github.json: ${data.calendar.total} contributions this year, ${s.commits} commits, ${s.pullRequests} PRs, ${s.issues} issues, ${s.stars} stars, ${s.repos} public repos, ${data.languages.length} languages.`);
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
