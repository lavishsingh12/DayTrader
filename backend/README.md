# DayTrader backend (FastAPI)

Analysis-only API wrapping the real logic from
[jakeschincariol/day-trader-skill](https://github.com/jakeschincariol/day-trader-skill)
(MIT; modules copied unmodified into `app/skills/`, license kept alongside).

**Paper only:** the order-ticket endpoint renders a plain-language paper
preview. No order is ever sent, and broker (Alpaca) keys are never read.

## Run

```sh
cd backend
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
SEC_USER_AGENT="Your Name you@example.com" .venv/bin/uvicorn app.main:app --port 8000
```

Then run the frontend (`npm run dev` in the project root). It defaults to
`http://localhost:8000`; override with `VITE_API_BASE_URL` or in Settings.
When the backend or a live source is unreachable, endpoints return a
structured error (`detail.demo_fallback: true`) and the frontend shows its
clearly labelled demo data — fake numbers are never presented as live.

## Environment

| Var | Purpose |
| --- | --- |
| `SEC_USER_AGENT` | Required by SEC EDGAR: `"Your Name you@example.com"`. Without it, fundamentals return 503 and news skips 8-K filings (noted in the response). |
| `DAYTRADER_DB` | SQLite path (default `backend/daytrader.db`): watchlist, paper portfolio, alerts, analysis history, settings. |

No other keys are needed. Data sources are the skills' free ones: Yahoo
Finance chart/RSS (scanner, entry, Time Machine, news, quotes), Stooq
(quote fallback), SEC EDGAR (fundamentals, 8-Ks), House Clerk PTR index
(congressional filings), Nasdaq Trader symbol directory (scanner universe
in the original skill CLI).

## Markets (US / India)

Every endpoint accepts `market=us|in` (query param or JSON field, default
`us`; US responses are unchanged). India (`app/market.py`) uses Yahoo NSE
symbols (`.NS`), INR, IST 09:15–15:30 Mon–Fri session logic and a hardcoded
Nifty 50 scanner universe (constituents recorded 2026-12-25). The skill
modules stay unmodified US logic; India session handling wraps their
indicator/setup primitives. Fundamentals (SEC) and congressional trades
return a structured 501 "US-only / not available for Indian market yet" in
India mode — never faked. NSE holidays are not modelled.

## Tests

```sh
.venv/bin/python -m pytest tests -q   # offline; external HTTP is mocked
```
