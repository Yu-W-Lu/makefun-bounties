# Token Radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/Yu-W-Lu/makefun-bounties/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/Yu-W-Lu/makefun-bounties/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

A radar for pre-token protocols: it reads a sealed DefiLlama snapshot, ranks every protocol that records no token by what a launch could be worth, and hands each one a seven-step farm plan. The whole watchlist is ranked (40 of 40), plus every other pre-token protocol the model can rank — 207 rows in this snapshot, top implied value $652M. Protocols that already trade are kept apart, in the Live token view, at the market's own values.

## The model (radar-2)

One function scores every row, from the protocol's own figures only — no name is special-cased:

```
implied = TVL × 0.25
        × (1 + clamped 7-day growth × 0.5)
        × (0.6 + min(age, 1095) / 1095 × 0.4)
        × (1 + 0.04 × min(chains − 1, 5))
```

- **Base** — a quarter of TVL, the launch's starting point.
- **Growth** — seven-day growth, clamped to −60%…+120%, so one wild week cannot decide a rank.
- **Maturity** — how long the protocol has run with no token, up to three years; an unknown listing date counts as one year.
- **Breadth** — how many chains it reaches, up to +20%: wider distribution, more users and liquidity at launch.

A protocol counts as pre-token when its record carries no token at all (no market cap, no CoinGecko id, no symbol). Wrapped, bridged and staked receipts are kept out of the early rows — they wrap a token that already trades, so they are not a launch. (One watchlist slug, b14g, is itself Restaking; it stays on the board because the watchlist is mandatory.)

Each row's farm plan is derived from its own category, chains, TVL and age: a fresh wallet, a capital-sized position on its main chain, a weekly qualifying action, a hold of 30–60 days, a weekly check of its points page, a safe claim, and a farm log. Every step states its cost and time.

## The dashboard

`dashboard/` is a static page (no framework, no network) that reads `data.js` — the same board `main.ts` writes. It sorts and filters the 207 rows, shows the Live token set, and opens any row's detail: the model's arithmetic, factor by factor, and its seven-step farm plan. A model sandbox lets a reader move the three constants and watch the board re-rank live.

## Run it

```sh
# From the competition kit, with the sealed snapshot at ../input/snapshot.json:
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input ../input/snapshot.json
```

Node 22 or later, standard library only. The program writes `board.json`, `data.js`, `dashboard/` and `screenshots/` to the output directory, then `dossier.json`. Two runs produce identical bytes.

## What is in this repository

| File | What it is |
| --- | --- |
| `main.ts` | The program: reads the snapshot, scores the board, writes the outputs |
| `lib/model.ts` | The radar-2 model, the farm plans, the board and the dashboard data |
| `vendor/makefun-board.ts` | The vendored make.fun board library (from the kit, unchanged) |
| `dashboard/` | The static page: `index.html`, `app.css`, `app.js` |
| `board.json` | The ranked board: 207 rows, implied value and farm plan per row |
| `data.js` | The same board, compact, for the dashboard |
| `dossier.json` | The summary the judge reads |
| `screenshots/` | Three renders of the dashboard: the board, a detail view, a filtered view |

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
