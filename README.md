# ANOUS-SPACE

A collection of simple tools and games: file and text transfer, disposable email, a scratchpad and small games. English and Arabic (RTL).

مجمّع أدوات بسيطة وألعاب: نقل الملفات والنصوص، بريد مؤقت، مفكرة، وألعاب خفيفة — بالعربية والإنجليزية.

**Live:** https://anous-space.vercel.app · **Portfolio:** https://anas-2004-cu.github.io/Portfolio/

## Tools

| Tool | Route | What it does |
| :--- | :--- | :--- |
| [AirBridge](src/features/airbridge/README.md) | `/airbridge` | End-to-end encrypted transfer of text and files (up to 200 MB) by code, link or QR, plus a synced stream between your devices |
| [Scratchpad](src/features/scratchpad/README.md) | `/scratchpad` | Text/code pad with JSON tools, file import and export |
| [Temp-Mail](src/features/temp-mail/README.md) | `/temp-mail` | Disposable email across 8 providers |
| [Tic-Tac-Toe](src/features/tic-tac-toe/README.md) | `/tic-tac-toe` | Classic and 3-marker modes |
| [Number Guess](src/features/guess-game/README.md) | `/guess-game` | Guess 0–99 in 10 tries |
| [Bank El Haz](src/features/city-trader/README.md) | `/city-trader` | Property board game for 2–6 players: one device, against the computer, or online with a room code |

## Quick start

Needs Node 22.12+. No accounts or keys are needed for local development: AirBridge and online game rooms fall back to in-memory storage.

```bash
npm install
npm run dev
```

| Command | |
| :--- | :--- |
| `npm test` | Unit tests |
| `npm run build` | Type-check and production build |
| `npm run preview` | Serve the built site (without `/api`) |

## Stack

React 18, TypeScript, Vite, React Router, Vercel serverless functions, Upstash Redis, Backblaze B2.

## Repository

```text
src/       Web app (app shell, pages, features, shared UI, styles)
api/       Vercel serverless functions
dev/       Local stand-in for api/ used by `npm run dev`
scripts/   One-off maintenance scripts
tests/     Unit tests
docs/      Developer documentation
```

## Documentation

- [Development guide](docs/DEVELOPMENT.md) — **start here**: external services, environment variables, how to change any of them, troubleshooting
- [Architecture](docs/ARCHITECTURE.md) — how the pieces fit together
- [Extending](docs/EXTENDING.md) — adding a tool, a mail provider, a language string or an API route
