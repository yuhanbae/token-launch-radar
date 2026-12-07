[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/yuhanbae/token-launch-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/yuhanbae/token-launch-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

# Token Radar

A web dashboard that ranks pre-token DeFi protocols by implied token-launch value and
explains how to farm each one. Built for make.fun's **token-radar-01** competition.

The program reads a sealed snapshot of the DefiLlama protocol universe (`snapshot.json`),
scores every protocol that has TVL but no token yet, and writes:

- `board.json` — the ranked board (every watchlist protocol plus the early radar below the floor)
- `data.js` + `dashboard/` — a static, no-framework, no-network page: a filterable board,
  a per-protocol detail drawer (model breakdown + farm runbook), a live-token view, and a
  model sandbox that recomputes the ranking client-side
- `dossier.json` — the summary the judge reads (built by `vendor/makefun-board.ts`)

## Model

`implied = max(1, round( TVL × base_multiple × growth_multiplier × maturity × category × momentum × stale ))`

- **base** — TVL × 0.25 (the house multiple)
- **growth** — 7-day TVL change, clamped to [−60, 120]%
- **maturity** — younger protocols score higher (0.6–1.0 by age)
- **category** — a general multiplier map keyed by DefiLlama category string
  (curators/allocators, DEXs, lending, perps, RWA … each has a different airdrop track record)
- **momentum** — a regime bonus for sharply positive 7d moves, a penalty for sharply negative ones
- **stale** — a dampener for protocols with no 7d signal

No protocol name is special-cased: the same function scores every row, and every constant
is stated on the dashboard and adjustable in its sandbox.

## Run

Node 22.18 or later (Node 24 works). No dependencies.

```sh
# from the repository root, with the snapshot mounted or passed explicitly:
mkdir -p out
MAKEFUN_OUTPUT_DIR=out node main.ts --input /path/to/snapshot.json

# local preview: the dashboard page reads data.js from beside it
cp out/data.js .  # or just open out/dashboard/index.html with out/data.js copied next to it
```

The sealed harness runs `main.ts` with `/input/snapshot.json` and `/output` mounted;
`MAKEFUN_OUTPUT_DIR` is the local stand-in for `/output`.

## Layout

```
main.ts            entrypoint (Node, standard library only)
lib/model.ts       the scoring model and board builder
dashboard/         static page (index.html, app.js, app.css)
screenshots/       board, detail, and filtered views
vendor/            makefun-board.ts (the competition's library, unmodified)
```

MIT licensed (see LICENSE).
