# DayTrader

Analysis-only day-trading analysis app: 16 pages (Overview, Market scanner,
Watchlist, News & events, Entry, Exit, Time Machine, Risk, Position sizing,
Order ticket, Portfolio, Alerts, Fundamentals, Congressional trades, Analysis
history, Settings) backed by a Python FastAPI service that runs the real logic
from [jakeschincariol/day-trader-skill](https://github.com/jakeschincariol/day-trader-skill)
(MIT; skill modules copied unmodified into `backend/app/skills/`).

## Markets: US / India switch

The top bar (and Settings) has a **US / India** market switch; the choice is
persisted in the browser and sent to the backend as `market=us|in` (default
US). India mode uses NSE symbols on Yahoo Finance (`RELIANCE.NS`, `M&M.NS`,
`BAJAJ-AUTO.NS`), INR (₹) formatting, IST session hours (09:15–15:30,
Mon–Fri) and a Nifty 50 scanner universe. Watchlist, paper portfolio and
alerts are stored per market.

India coverage: scanner, entry, exit, Time Machine, alerts, news (Yahoo
headline RSS, region=IN), overview (Nifty 50 / Bank Nifty / Sensex / Nifty
IT), watchlist, portfolio, risk, position sizing and the paper order ticket
all work with real NSE data. Two honest limits:

- **Fundamentals** are US-only for now (source is SEC EDGAR; no reliable
  free keyless Indian filings source is wired in). India mode returns a
  structured "not available for the Indian market yet" response and the UI
  shows labelled demo data — Indian fundamentals are never faked.
- **Congressional trades** are a US-only feature (US House disclosures);
  the page says so in India mode.

NSE/BSE holidays are not modelled (weekdays are treated as trading days);
on a holiday the most recent session's bars are shown with their date.

**Paper only, always.** The order ticket is a plain-language paper preview.
No order is ever sent anywhere, and broker (Alpaca) keys are never read or
used. Nothing here is a recommendation; day trading loses most people money.

## Run

Backend (terminal 1):

```sh
cd backend
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
SEC_USER_AGENT="Your Name you@example.com" .venv/bin/uvicorn app.main:app --port 8000
```

Frontend (terminal 2, project root):

```sh
npm i
npm run dev        # http://localhost:5173
```

The frontend talks to `http://localhost:8000` by default. Override with
`VITE_API_BASE_URL=https://your-api` (or `VITE_API_BASE_URL=off` for pure
demo mode), or set the API base URL in the Settings page. When the backend
or a live data source is unreachable, pages fall back to clearly labelled
demo data — fake numbers are never presented as live.

## Environment variables

| Var | Where | Purpose |
| --- | --- | --- |
| `SEC_USER_AGENT` | backend | Required by SEC EDGAR: `"Your Name you@example.com"` with a real name/email. Without it, Fundamentals returns a structured 503 (demo fallback in UI) and News skips 8-K filings. |
| `DAYTRADER_DB` | backend | SQLite path for watchlist / paper portfolio / alerts / history / settings. Default `backend/daytrader.db`. |
| `VITE_API_BASE_URL` | frontend | Backend base URL. Default `http://localhost:8000`; `off`/`demo` forces demo mode. |

No other keys are needed. There is deliberately no broker key support.

## Data sources per skill

| Skill | Page | Source | Keys |
| --- | --- | --- | --- |
| trader-scanner | Market scanner | Yahoo Finance daily closes (spark); India: Nifty 50 NSE symbols | none |
| trader-news | News & events | Yahoo Finance headline RSS + chart; SEC EDGAR 8-K Atom feed | `SEC_USER_AGENT` for filings |
| trader-entry | Entry analysis | Yahoo Finance 1m/5m chart bars | none |
| trader-exit | Exit planning | Pure calculation (opening-range/custom/%/ATR stops); Yahoo bars only for ATR | none |
| trader-timemachine | Time Machine | Yahoo Finance 60 days of 5m bars, 10,000 Monte Carlo replays | none |
| trader-risk | Risk management | Pure rule checks (PASS/BLOCK with reasons) | none |
| trader-budget | Position sizing | Pure sizing math + paper bracket preview | none |
| trader-broker | Order ticket | Paper preview rendering only — never sends orders | none (never uses Alpaca keys) |
| trader-alerts | Alerts | Yahoo chart quotes, Stooq CSV fallback; NYSE calendar | none |
| trader-analyst | Fundamentals | SEC EDGAR XBRL company facts + submissions | `SEC_USER_AGENT` required |
| trader-pelosi | Congressional trades | House Clerk PTR index ZIP + filing PDFs | none |

Congressional trade rows are parsed from the PTR PDFs themselves (member,
ticker, buy/sell, amount range, transaction and disclosure dates; pypdf with
pdftotext fallback). If a PDF cannot be parsed, the filing index row with its
PDF link is returned instead. Disclosures lag trades by up to 45 days — this
is public filings read quickly, not early information. Scanner score (0-100)
and relative volume are computed from the fetched daily series: relative
volume is the last complete day's volume over the prior 20-day average; the
score formula is documented in `backend/app/main.py` (`scanner_score`).

## Tests

```sh
cd backend && .venv/bin/python -m pytest tests -q   # API tests, offline (live HTTP mocked)
npm test                                            # frontend (backend unreachable -> demo fallback)
./node_modules/.bin/tsc --noEmit                    # typecheck
npm run build                                       # production build
```

## Layout

- `src/` — TanStack Start frontend; typed service layer in `src/services/`
  (backend-first loaders with labelled demo fallback in `api.ts`).
- `backend/` — FastAPI app (`app/main.py`), SQLite store (`app/store.py`),
  copied skill modules (`app/skills/`, MIT license included), API tests.

Originally built with [Lovable](https://lovable.dev); the completed frontend
and this backend live in this local copy. Nothing is published/deployed.
