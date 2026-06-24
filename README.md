# AI Spend Dashboard

A local web dashboard that parses your **Claude Code** and **Codex** JSONL logs, stores them in SQLite, and shows API-equivalent cost, token breakdown, cache savings, model usage, project activity, and session analytics — all running on your machine, no API key required.

---

## Features

- **API-equivalent cost** — calculates what your token usage would cost on pay-per-use pricing
- **Providers** — supports Claude Code (Anthropic) and Codex (OpenAI)
- **Token breakdown** — input, output, cache write, cache read, and reasoning tokens
- **Cache savings** — shows how much you saved from prompt caching
- **Models** — per-model cost and token usage with wildcard pricing rules
- **Projects** — cost and activity broken down by project folder
- **Sessions** — individual session explorer with skill detection and star ratings
- **Skills** — tracks which Claude Code skills appear most in your sessions
- **Performance** — best model per task category based on your ratings
- **Timeseries** — daily spend chart with provider split
- **Heatmap** — hourly activity map (day × hour)
- **Budgets & plans** — set monthly subscription plans and spend budgets with alerts
- **Subscriptions** — track your fixed monthly plan costs against API-equivalent value
- **Settings** — configurable USD → EUR conversion rate
- **Export** — download your usage data

---

## Quick Start

```bash
git clone https://github.com/Parrilla38/AI-Spend-Dashboard.git
cd AI-Spend-Dashboard
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

Then press **Sync logs** in the UI (or run `npm run sync`) to import your usage history.

---

## Log paths

The app auto-detects your log directories from your home folder:

| Tool | Default path |
|------|-------------|
| Claude Code | `~/.claude/projects/` |
| Codex sessions | `~/.codex/sessions/` |
| Codex archived | `~/.codex/archived_sessions/` |

To override, copy `data/config.example.json` to `data/config.json` and set your own paths:

```bash
cp data/config.example.json data/config.json
```

```json
{
  "claudeProjectsDir": "/home/yourname/.claude/projects",
  "codexSessionsDir": "/home/yourname/.codex/sessions",
  "codexArchivedDir": "/home/yourname/.codex/archived_sessions"
}
```

> `data/config.json` is gitignored — your local paths stay private.

---

## Sync

From the dashboard UI click **Sync logs**, or from the terminal:

```bash
npm run sync
```

Sync is incremental — it tracks file modification time and line count, so re-running only processes new lines.

---

## Pricing

Model prices live in `data/pricing.json`. Patterns support wildcards (`claude-sonnet-*`). If a model appears in your logs without a matching price it shows in the dashboard so you can add it.

```json
{
  "claude-sonnet-*": {
    "provider": "anthropic",
    "input": 3,
    "output": 15,
    "cacheWrite": 3.75,
    "cacheRead": 0.3
  }
}
```

Prices are in USD per million tokens.

---

## Verify a file

```bash
npm run verify:counts -- /path/to/file.jsonl
```

---

## Stack

- **Next.js 15** (App Router, Node.js runtime)
- **better-sqlite3** — local SQLite storage
- **Recharts** — charts
- **Tailwind CSS** — styling
- **TypeScript**

---

## Data & privacy

All data stays on your machine. The SQLite database is at `data/usage.sqlite` (gitignored). No telemetry, no external requests.
