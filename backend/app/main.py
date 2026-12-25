"""DayTrader FastAPI backend — analysis only, paper preview only.

Wraps the real day-trader-skill logic in app/skills/ (MIT, see skills/LICENSE).
Hard rules enforced here:
- No order is ever sent anywhere. The order-ticket endpoint only renders a
  paper preview. Alpaca keys are never read or used.
- Live data comes from the skills' free sources (Yahoo Finance chart/RSS,
  Stooq, SEC EDGAR, House Clerk PTR index, Nasdaq Trader symbol directory).
  When a source is unreachable the endpoint returns a structured error with
  demo_fallback=true so the frontend can show its labelled demo data instead
  of fake "live" numbers.
"""
import datetime as _dt
import io
import os
import re
import tempfile
from decimal import Decimal

from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

from . import market as mkt
from . import store
from .skills import (trader_alerts, trader_analyst, trader_broker, trader_budget,
                     trader_entry, trader_exit, trader_news, trader_pelosi,
                     trader_risk, trader_scanner, trader_timemachine)


def _load_dotenv():
    """Load backend/.env (KEY=value lines) without overriding real env vars."""
    env_file = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), ".env")
    try:
        with open(env_file, encoding="utf-8") as f:
            for line in f:
                line = line.strip()
                if line and not line.startswith("#") and "=" in line:
                    key, _, value = line.partition("=")
                    os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))
    except FileNotFoundError:
        pass


_load_dotenv()

app = FastAPI(title="DayTrader API", version="1.0.0",
              description="Analysis-only day-trading analysis. Paper preview only; no orders are sent.")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])

TICKER = re.compile(r"^[A-Z]{1,5}([.\-][A-Z]{1,2})?$")
SETUP_LABELS = {"breakout_20d": "20-day high", "bull_flag": "Flag",
                "reclaim_ma20": "Flag", "oversold": "Oversold bounce",
                "oversold_bounce": "Oversold bounce", "orb": "Opening-range breakout"}


def now_iso():
    return _dt.datetime.now(_dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def envelope(data, source="backend", **extra):
    return {"data": data, "source": source, "updatedAt": now_iso(),
            "demo_fallback": False, **extra}


def live_error(message, status=502):
    """Structured error: frontend falls back to labelled demo data."""
    return HTTPException(status_code=status, detail={
        "error": message, "demo_fallback": True, "source": "unavailable"})


@app.exception_handler(HTTPException)
async def http_error(request: Request, exc: HTTPException):
    detail = exc.detail if isinstance(exc.detail, dict) else {
        "error": str(exc.detail), "demo_fallback": exc.status_code >= 500}
    return JSONResponse(status_code=exc.status_code, content={"detail": detail})


def quote_pct(q):
    price, prev = q.get("price"), q.get("prev_close")
    if price and prev:
        return round((price - prev) / prev * 100, 2)
    return q.get("pct") or q.get("change_pct")


def market_of(value="us"):
    """Validated market id ('us' default, 'in' for India/NSE)."""
    m = mkt.normalize_market(value)
    if m is None:
        raise HTTPException(422, {"error": f"Unknown market: {value!r} (use 'us' or 'in')",
                                  "demo_fallback": False})
    return m


def clean_symbol(symbol, market="us"):
    if market == "in":
        sym = mkt.clean_india_symbol(symbol)
        if not sym:
            raise HTTPException(422, {"error": f"Invalid NSE ticker symbol: {symbol!r}",
                                      "demo_fallback": False})
        return sym
    sym = str(symbol or "").strip().upper()
    if not TICKER.match(sym):
        raise HTTPException(422, {"error": f"Invalid ticker symbol: {symbol!r}", "demo_fallback": False})
    return sym


def sec_user_agent():
    return os.environ.get("SEC_USER_AGENT", "").strip() or None


def cfg_from_settings(extra=None):
    s = store.settings()
    cfg = dict(trader_budget.DEFAULTS)
    cfg.update({
        "budget": float(s["accountSize"]),
        "max_loss_per_trade_usd": float(s["maxLossPerTrade"]),
        "max_daily_loss_usd": float(s["dailyLossLimit"]),
        "paper": True,
    })
    if extra:
        cfg.update({k: v for k, v in extra.items() if v is not None})
    cfg["paper"] = True
    return cfg


# ---------------------------------------------------------------- live data
# Isolated so tests can monkeypatch these and stay offline/deterministic.

def fetch_quotes(symbols, market="us"):
    """{SYM: quote} via trader-alerts (Yahoo chart, Stooq fallback per skill).
    India: Yahoo .NS symbols via app.market (the skill's symbol handling is US)."""
    if market == "in":
        return mkt.fetch_quotes_india(symbols)
    quotes, errors = trader_alerts.get_quotes(symbols, source="yahoo", pause=0)
    if not quotes and symbols:
        q2, e2 = trader_alerts.get_quotes(symbols, source="stooq", pause=0)
        quotes, errors = q2, errors + e2
    return quotes, errors


def fetch_chart_text(symbol, rng="1d", interval="5m", market="us"):
    if market == "in":
        return mkt.fetch_chart_text(symbol, "in", rng, interval)
    return trader_entry.yahoo_get(trader_entry.chart_path(symbol, rng, interval))


def _enrich_hit(hit, series, now):
    """Real change % and relative volume from the fetched daily series.

    relative_volume = last complete day's volume / mean volume of the prior
    20 complete days (None when the series lacks the data)."""
    bars = trader_scanner.daily_closes(series, now)
    if len(bars) >= 2 and bars[-2][1]:
        hit["change_pct"] = round((bars[-1][1] / bars[-2][1] - 1) * 100, 2)
    vol_by_date = {}
    for ts, v in zip(series.get("t") or [], series.get("v") or []):
        if v is not None:
            vol_by_date[trader_scanner.ts_to_eastern(ts).date()] = float(v)
    vols = [vol_by_date[d] for d, _c in bars if d in vol_by_date]
    if len(vols) >= 6:
        prior = vols[-21:-1]
        avg = sum(prior) / len(prior)
        if avg > 0:
            hit["relative_volume"] = round(vols[-1] / avg, 2)
            hit["avg_volume_20d"] = int(avg)
    return hit


def scanner_score(hit):
    """0-100 setup score from real signals only (documented formula):
    40 base for a setup match +10 per extra setup (cap +20); RSI band up to
    +20 (55-70 best); relative volume up to +15 (>=2x best); day change up
    to +10 (>=+3% best). Missing signals score 0 for that part."""
    score = 40 + min(20, 10 * max(0, len(hit.get("setups") or []) - 1))
    rsi = hit.get("rsi")
    if rsi is not None:
        score += 20 if 55 <= rsi <= 70 else 12 if 45 <= rsi <= 80 else 10 if rsi < 30 else 8
    rvol = hit.get("relative_volume")
    if rvol is not None:
        score += 15 if rvol >= 2 else 12 if rvol >= 1.5 else 8 if rvol >= 1 else 4 if rvol >= 0.7 else 0
    chg = hit.get("change_pct")
    if chg is not None:
        score += 10 if chg >= 3 else 7 if chg >= 1 else 4 if chg >= 0 else 2 if chg >= -1 else 0
    return max(0, min(100, int(round(score))))


def run_scanner(symbols, min_price=5.0, min_volume=0, market="us"):
    now = _dt.datetime.now(_dt.timezone.utc).replace(tzinfo=None)
    if market == "in":
        data = mkt.fetch_spark_india(symbols, "3mo", "1d")
        hits, counts, last_date = mkt.scan_india(data, symbols, now, min_price, min_volume)
        for hit in hits:
            if hit.get("relative_volume") is None:
                # Spark feed carries no volume series; fetch the hit's chart.
                try:
                    chart = trader_scanner.parse_chart(
                        mkt.fetch_chart_text(hit["symbol"], "in", "3mo", "1d"),
                        hit["symbol"] + ".NS")
                    mkt._enrich_india_hit(hit, chart, now)
                except Exception:
                    pass
            hit["score"] = scanner_score(hit)
        hits.sort(key=lambda h: (-h["score"], h["symbol"]))
        return hits, counts, last_date
    data, _failed = trader_scanner.fetch_spark(symbols, "3mo", "1d", 0)
    hits, counts, last_date = trader_scanner.scan_daily(data, symbols, now, min_price, min_volume)
    for hit in hits:
        series = data.get(hit["symbol"])
        if series:
            _enrich_hit(hit, series, now)
        if hit.get("relative_volume") is None:
            # Spark feed carries no volume series; fetch the hit's chart (hits only).
            try:
                chart = trader_scanner.parse_chart(
                    trader_scanner.yahoo_get(trader_scanner.chart_path(hit["symbol"], "3mo", "1d")),
                    hit["symbol"])
                _enrich_hit(hit, chart, now)
            except Exception:
                pass
        hit["score"] = scanner_score(hit)
    hits.sort(key=lambda h: (-h["score"], h["symbol"]))
    return hits, counts, last_date


def run_news_india(tickers, hours=48):
    """Yahoo headline RSS for NSE symbols (region=IN). No SEC 8-K for India."""
    items, errors = [], []
    for t in tickers:
        try:
            items += trader_news.parse_rss(
                mkt.http_get(mkt.india_news_url(t)).encode("utf-8"), t)
        except Exception as exc:  # noqa: BLE001
            errors.append("headlines for %s: %s" % (t, exc))
    watch = {t: None for t in tickers}
    items = trader_news.dedupe(trader_news.tag(items, watch))
    quotes, _e = fetch_quotes(tickers, "in")
    moves = [{"ticker": t, "price": q["price"], "prev_close": q.get("prev_close"),
              "pct": quote_pct(q)} for t, q in quotes.items()]
    now = _dt.datetime.now(_dt.timezone.utc)
    selected = trader_news.select(items, {}, now, hours=hours, show_all=True)
    return trader_news._json_ready(selected), moves, errors, False


def run_news(tickers, hours=48, market="us"):
    if market == "in":
        return run_news_india(tickers, hours)
    ua = sec_user_agent()
    fetcher = trader_news.Fetcher(sec_ua=ua)
    state, errors = {}, []
    watch = {t: None for t in tickers}
    items = trader_news.collect(fetcher, watch, state, sec=bool(ua), errors=errors)
    items = trader_news.dedupe(trader_news.tag(items, watch))
    moves = trader_news.collect_moves(fetcher, watch, errors=[])
    now = _dt.datetime.now(_dt.timezone.utc)
    selected = trader_news.select(items, state, now, hours=hours, show_all=True)
    return trader_news._json_ready(selected), moves, errors, bool(ua)


def run_fundamentals(symbol, quarters=4):
    ua = sec_user_agent()
    if not ua:
        raise live_error("SEC_USER_AGENT is not set on the backend; SEC EDGAR requires "
                         "'Your Name you@example.com'. Fundamentals unavailable.", 503)
    fetcher = trader_analyst.Fetcher(ua=ua)
    ciks = trader_analyst.ticker_ciks(fetcher)
    entry = ciks.get(symbol)
    cik = entry[0] if isinstance(entry, tuple) else entry
    if not cik:
        raise HTTPException(404, {"error": f"No SEC CIK found for {symbol}", "demo_fallback": True})
    facts = fetcher.json(f"https://data.sec.gov/api/xbrl/companyfacts/CIK{cik}.json",
                         f"companyfacts-CIK{cik}.json")
    result = trader_analyst.analyse(facts, quarters=quarters)
    filings = None
    try:
        subs = fetcher.json(f"https://data.sec.gov/submissions/CIK{cik}.json",
                            f"submissions-CIK{cik}.json")
        filings = trader_analyst.latest_filings(subs, cik, fetcher)
    except Exception:
        filings = None
    return result, filings


def run_congressional(member="", limit=25):
    year = _dt.date.today().year
    rows = []
    for y in (year, year - 1):
        try:
            rows = trader_pelosi.load_index(y)
            if rows:
                year = y
                break
        except Exception:
            continue
    if not rows:
        raise live_error("House Clerk disclosure index unreachable; congressional trades unavailable.")
    ptrs = trader_pelosi.select(rows, members=[member] if member else None, kind="P")
    ptrs = sorted(ptrs, key=lambda r: r.get("filed") or "", reverse=True)[:limit]
    out = []
    for r in ptrs:
        out.append({**r, "year": year,
                    "filing_url": r.get("url") or f"https://disclosures-clerk.house.gov/public_disc/ptr-pdfs/{year}/{r['doc_id']}.pdf"})
    return out


_ptr_cache = {}


def _pdf_text(pdf_bytes):
    """Text from PTR PDF bytes: pypdf (layout mode) first, pdftotext fallback."""
    try:
        from pypdf import PdfReader
        reader = PdfReader(io.BytesIO(pdf_bytes))
        pages = []
        for page in reader.pages:
            try:
                pages.append(page.extract_text(extraction_mode="layout") or "")
            except Exception:
                pages.append(page.extract_text() or "")
        text = "\n".join(pages)
        if text.strip():
            return text
    except Exception:
        pass
    try:
        with tempfile.NamedTemporaryFile(suffix=".pdf", delete=False) as fh:
            fh.write(pdf_bytes)
            path = fh.name
        try:
            return trader_pelosi.pdf_to_text(path)
        finally:
            os.unlink(path)
    except Exception:
        return None


def parse_filing(filing):
    """Parsed trade rows for one PTR filing dict; [] on any failure (cached)."""
    doc_id = str(filing.get("doc_id") or "")
    if doc_id in _ptr_cache:
        return _ptr_cache[doc_id]
    rows = []
    try:
        text = _pdf_text(trader_pelosi.download(filing["filing_url"], timeout=30))
        if text:
            rows = trader_pelosi.parse_ptr_text(text, filed=filing.get("filed"))["rows"]
    except Exception:
        rows = []
    _ptr_cache[doc_id] = rows
    return rows


def run_congressional_trades(member="", limit=25, parse_limit=10):
    """(trade_rows, filings, parsed_filings). Parses up to parse_limit newest
    PTR PDFs into real trade rows; filings list remains as fallback."""
    filings = run_congressional(member, limit)
    trades, parsed = [], 0
    for filing in filings[:parse_limit]:
        rows = parse_filing(filing)
        if rows:
            parsed += 1
        for r in rows:
            trades.append({**r, "member": filing.get("name"), "district": filing.get("district"),
                           "doc_id": filing.get("doc_id"), "filed": filing.get("filed"),
                           "filing_url": filing["filing_url"]})
    trades = [t for t in trades if (t.get("date") or "") <= _dt.date.today().isoformat()]
    trades.sort(key=lambda r: (r.get("date") or "", r.get("filed") or ""), reverse=True)
    return trades[:200], filings, parsed


# ------------------------------------------------------------------- health
@app.get("/health")
@app.get("/api/health")
def health():
    return {"status": "ok", "service": "daytrader-backend", "paper_only": True,
            "orders_sent": False, "sec_user_agent_set": bool(sec_user_agent()),
            "time": now_iso()}


@app.get("/api/market/clock")
def market_clock(market: str = "us"):
    m = market_of(market)
    now = _dt.datetime.now(_dt.timezone.utc).replace(tzinfo=None)
    status = mkt.india_status(now) if m == "in" else trader_alerts.market_status(now)
    return envelope({**status, "market": m, "currency": mkt.currency(m)})


@app.get("/api/quote/{symbol}")
def quote(symbol: str, market: str = "us"):
    m = market_of(market)
    sym = clean_symbol(symbol, m)
    quotes, errors = fetch_quotes([sym], m)
    if sym not in quotes:
        raise live_error(f"No live quote for {sym}: {'; '.join(errors) or 'source unavailable'}")
    return envelope({**quotes[sym], "market": m, "currency": mkt.currency(m)})


# ------------------------------------------------------------------ scanner
def scanner_rows(hits, market="us"):
    rows = []
    for h in hits:
        setup = SETUP_LABELS.get((h.get("setups") or ["orb"])[0], "Opening-range breakout")
        rows.append({
            "symbol": h["symbol"], "company": h.get("company") or h["symbol"], "price": h["price"],
            "changePercent": h.get("change_pct") or 0.0, "orHigh": h["price"], "orLow": h["price"],
            "volume": h.get("volume") or 0, "relativeVolume": h.get("relative_volume") or 0.0,
            "setup": setup, "score": h.get("score") or scanner_score(h),
            "universes": ["Nifty 50"] if market == "in" else ["US stocks"],
            "market": market, "currency": mkt.currency(market),
            "availableAt": "", "rsi": h.get("rsi"), "setups": h.get("setups"),
            "closeDate": h.get("close_date"), "status": "Daily setup match",
            "marketCap": 0,
        })
    return rows


class ScannerIn(BaseModel):
    market: str = "us"
    symbols: list[str] | None = None
    query: str = ""
    setup: str = "all"
    minPrice: float | None = None
    minVolume: float | None = None
    limit: int = Field(default=50, ge=1, le=200)


def _scan(symbols, min_price, min_volume, market="us"):
    symbols = [clean_symbol(s, market) for s in symbols][:200]
    try:
        hits, counts, last_date = run_scanner(symbols, min_price or 5.0,
                                              int(min_volume or 0), market)
    except Exception as exc:
        raise live_error(f"Scanner live source unavailable: {exc}")
    if counts.get("fetched", 0) == 0:
        raise live_error("Scanner could not fetch any charts from Yahoo Finance.")
    return hits, counts, last_date


@app.post("/api/scanner/run")
def scanner_run(body: ScannerIn):
    m = market_of(body.market)
    if body.symbols:
        symbols = body.symbols
    elif m == "in":
        symbols = mkt.NIFTY_50
    else:
        symbols = [r["symbol"] for r in store.watchlist()] or store.DEFAULT_WATCHLIST
    hits, counts, last_date = _scan(symbols, body.minPrice, body.minVolume, m)
    rows = scanner_rows(hits, m)
    if body.query:
        q = body.query.upper()
        rows = [r for r in rows if q in r["symbol"]]
    if body.setup and body.setup != "all":
        rows = [r for r in rows if r["setup"] == body.setup]
    return envelope(rows[:body.limit], counts=counts, market=m, currency=mkt.currency(m),
                    as_of=str(last_date) if last_date else None,
                    note="Daily setup matches from Yahoo daily closes (%s); a setup match "
                         "is not a recommendation." % ("NSE, IST" if m == "in" else "US"))


@app.get("/api/scanner/results")
def scanner_results(q: str = "", setup: str = "all", market: str = "us"):
    return scanner_run(ScannerIn(query=q, setup=setup, market=market))


@app.get("/api/scanner/ui")
def scanner_ui(market: str = "us"):
    return scanner_run(ScannerIn(market=market))


# --------------------------------------------------------------------- news
TAG_MAP = {"earnings": "earnings", "analyst": "analyst", "deal": "deal",
           "halt": "halt", "regulatory": "SEC filing", "legal": "SEC filing",
           "capital": "deal", "people": "analyst", "risk": "halt", "macro": "analyst"}


@app.get("/api/news")
def news(symbol: str = "", tickers: str = "", hours: int = Query(48, ge=1, le=720),
         market: str = "us"):
    m = market_of(market)
    default_syms = (mkt.INDIA_NEWS_TICKERS if m == "in"
                    else [r["symbol"] for r in store.watchlist()])
    syms = [clean_symbol(s, m) for s in re.split(r"[,\s]+", tickers or symbol) if s] \
        or default_syms
    try:
        items, moves, errors, sec_on = run_news(syms[:10], hours, m)
    except Exception as exc:
        raise live_error(f"News live source unavailable: {exc}")
    if not items and errors:
        raise live_error(f"News live source unavailable: {'; '.join(errors[:3])}")
    move_pct = {m.get("ticker"): m.get("pct") for m in moves if isinstance(m, dict)}
    out = []
    for i, it in enumerate(items):
        sym = it.get("ticker") or (it.get("touches") or [syms[0]])[0]
        out.append({
            "id": f"news-{i}", "headline": it.get("title") or "", "source": it.get("source") or "",
            "publishedAt": it.get("time"), "symbol": sym, "summary": it.get("summary"),
            "url": it.get("link") or "", "type": "sec_filing" if it.get("kind") == "filing" else "news",
            "changePercent": move_pct.get(sym) or 0.0,
            "tags": sorted({TAG_MAP[t] for t in (it.get("tags") or []) if t in TAG_MAP}),
            "isNew": True,
        })
    note = None
    if m == "in":
        note = "Yahoo Finance headlines for NSE symbols; SEC 8-K filings are US-only."
    elif not sec_on:
        note = "SEC filings skipped: set SEC_USER_AGENT on the backend."
    return envelope(out, moves=moves, errors=errors, sec_enabled=sec_on,
                    market=m, currency=mkt.currency(m), note=note)


@app.get("/api/news/ui")
def news_ui(tickers: str = "", hours: int = 48, market: str = "us"):
    m = market_of(market)
    default = ",".join(mkt.INDIA_NEWS_TICKERS if m == "in"
                       else ["NVDA", "AAPL", "TSLA", "MSFT", "AMD", "PLTR"])
    return news(tickers=tickers or default, hours=hours, market=m)


# -------------------------------------------------------------------- entry
class EntryIn(BaseModel):
    market: str = "us"
    symbol: str
    setup: str = "orb"
    level: float | None = None
    trigger: float | None = None
    interval: str = "5m"
    orMinutes: int = 15
    context: str = ""


def _entry(symbol, setup, level, interval, or_minutes, market="us"):
    sym = clean_symbol(symbol, market)
    interval = interval.replace(" min", "m").replace(" ", "")
    if interval not in ("1m", "5m"):
        interval = "5m"
    setup_key = "level" if (level or "level" in setup.lower()) else "orb"
    now = _dt.datetime.now(_dt.timezone.utc).replace(tzinfo=None)
    if market == "in":
        try:
            # 5d so the most recent NSE session is present on weekends/holidays
            text = fetch_chart_text(sym, "5d", interval, "in")
            chart = trader_entry.parse_chart(text, sym + ".NS")
        except Exception as exc:
            raise live_error(f"Entry bars unavailable for {sym}: {exc}")
        return sym, mkt.india_entry(chart, now, setup_key, level, or_minutes)
    try:
        text = fetch_chart_text(sym, "1d", interval)
        chart = trader_entry.parse_chart(text, sym)
    except Exception as exc:
        raise live_error(f"Entry bars unavailable for {sym}: {exc}")
    try:
        res = trader_entry.evaluate(chart, now, setup=setup_key, or_minutes=or_minutes,
                                    interval=interval, level=level)
    except Exception as exc:
        raise live_error(f"Entry evaluation unavailable for {sym}: {exc}")
    return sym, res


@app.post("/api/entry/analyze")
def entry_analyze(body: EntryIn):
    m = market_of(body.market)
    sym, res = _entry(body.symbol, body.setup, body.level or body.trigger,
                      body.interval, body.orMinutes, m)
    pub = trader_entry.public(res)
    bars = res.get("_bars") or []
    store.history_add(sym, "Entry", str(pub.get("status", "")).title() or "Checked", "neutral",
                      f"Entry check ({body.setup}): status {pub.get('status')}.",
                      [{"label": "Status", "value": str(pub.get("status"))}])
    return envelope({**pub, "market": m, "currency": mkt.currency(m),
                     "bars": [{"time": b.get("time") or b.get("label") or "",
                               "close": b.get("close")} for b in bars if b.get("close") is not None]})


@app.post("/api/entry/ui")
def entry_ui(body: EntryIn):
    m = market_of(body.market)
    sym, res = _entry(body.symbol, body.setup, body.level or body.trigger,
                      body.interval, body.orMinutes, m)
    bars = [{"time": (b.get("time") or b.get("label") or ""), "close": b["close"]}
            for b in (res.get("_bars") or []) if b.get("close") is not None]
    if not bars:
        raise live_error(f"No completed bars yet for {sym} today.")
    return envelope({"symbol": sym, "bars": bars, "status": res.get("status"),
                     "market": m, "currency": mkt.currency(m),
                     "opening_range": res.get("opening_range"),
                     "session_note": res.get("session_note")})


# --------------------------------------------------------------------- exit
class ExitIn(BaseModel):
    market: str = "us"
    symbol: str = ""
    entryPrice: float
    stopMethod: str = "or-mid"
    customStop: float | None = None
    orHigh: float | None = None
    orLow: float | None = None
    targetR: float = 2.0
    flatBy: str = "15:55"
    shares: float | None = None


def _exit(body: ExitIn):
    method = body.stopMethod.lower()
    if "custom" in method or method.startswith("price"):
        if not body.customStop:
            raise HTTPException(422, {"error": "customStop is required for a custom stop", "demo_fallback": False})
        rule, param = "price", Decimal(str(body.customStop))
    elif "or-low" in method or "range low" in method:
        rule, param = "or-low", None
    elif method.startswith("pct"):
        rule, param = "pct", Decimal(str(method.split(":", 1)[1]))
    else:
        rule, param = "or-mid", None
    or_high, or_low = body.orHigh, body.orLow
    if rule in ("or-mid", "or-low") and (or_high is None or or_low is None):
        # UI default opening range is not real data; require it or fall back to
        # a clearly-labelled 2% stop only when caller gave a custom stop.
        raise HTTPException(422, {"error": "orHigh/orLow are required for an opening-range stop; "
                                           "pass them or use a custom stop.", "demo_fallback": True})
    try:
        plan = trader_exit.compute(body.entryPrice, rule, param, "r", Decimal(str(body.targetR)),
                                   or_high=or_high, or_low=or_low)
    except Exception as exc:
        raise HTTPException(422, {"error": str(exc), "demo_fallback": False})
    return {k: (float(v) if isinstance(v, Decimal) else v) for k, v in plan.items()}


@app.post("/api/exit/plan")
def exit_plan(body: ExitIn):
    plan = _exit(body)
    if body.symbol:
        store.history_add(clean_symbol(body.symbol, market_of(body.market)), "Exit", f"{body.targetR:g}R Plan", "neutral",
                          f"Exit plan: stop {plan['stop']}, target {plan['target']}.",
                          [{"label": "Stop", "value": str(plan["stop"])},
                           {"label": "Target", "value": str(plan["target"])}])
    return envelope({**plan, "symbol": body.symbol.upper(), "flatBy": body.flatBy,
                     "stopLoss": plan["stop"], "targets": [{"label": plan.get("target_label") or "Target",
                                                             "price": plan["target"]}],
                     "riskReward": f"{plan['reward_risk']}:1"})


@app.post("/api/exit/ui")
def exit_ui(body: ExitIn):
    # Frontend UI shape. An opening-range stop needs a real range: use today's
    # live opening range for the symbol, else structured error -> demo fallback.
    if body.orHigh is None and body.orLow is None and "custom" not in body.stopMethod.lower():
        if not body.symbol:
            raise live_error("No symbol supplied, so no live opening range; demo fallback.", 503)
        _sym, res = _entry(body.symbol, "orb", None, "5m", 15, market_of(body.market))
        orr = res.get("opening_range")
        if not orr:
            raise live_error("Opening range not formed yet today; demo fallback.", 503)
        body = body.model_copy(update={"orHigh": orr["high"], "orLow": orr["low"]})
    plan = _exit(body)
    return envelope({"entryPrice": plan["entry"], "stopPrice": plan["stop"],
                     "targetPrice": plan["target"], "riskPerShare": plan["risk"],
                     "targetR": body.targetR, "flatBy": body.flatBy})


# -------------------------------------------------------------- timemachine
class TimeMachineIn(BaseModel):
    market: str = "us"
    symbol: str
    setup: str = ""
    entry: float | None = None
    stop: float | None = None
    target: float | None = None
    simulations: int = Field(default=10000, ge=100, le=100000)
    entryTime: str = "10:15"


def _timemachine(body: TimeMachineIn):
    m = market_of(body.market)
    sym = clean_symbol(body.symbol, m)
    entry, stop, target = body.entry, body.stop, body.target
    assumption = None
    if not (entry and stop and target):
        quotes, _e = fetch_quotes([sym], m)
        price = (quotes.get(sym) or {}).get("price") or (quotes.get(sym) or {}).get("last")
        if not price:
            raise live_error(f"No live price for {sym} to anchor the replay plan.")
        entry = float(price)
        stop, target = round(entry * 0.98, 2), round(entry * 1.04, 2)
        assumption = (f"Plan anchored to latest price {entry}: stop 2% below, target 4% above "
                      "(2R). Pass entry/stop/target for your own plan.")
    if m == "in":
        try:
            text = fetch_chart_text(sym, "60d", "5m", "in")
            chart = trader_entry.parse_chart(text, sym + ".NS")
            doc = mkt.india_time_machine(chart, entry, stop, target,
                                         body.entryTime, body.simulations)
        except HTTPException:
            raise
        except Exception as exc:
            raise live_error(f"Time Machine could not run for {sym}: {exc}")
        return sym, doc, assumption
    plan_date = _dt.date.today()
    while not trader_alerts.trading_day(plan_date)[0]:
        plan_date -= _dt.timedelta(days=1)
    plan = trader_timemachine.normalize_plan({
        "symbol": sym, "entry": entry, "stop": stop, "target": target,
        "entry_time": body.entryTime, "date": plan_date.isoformat(),
        "setup": "orb", "stop_rule": "price:%s" % stop})
    try:
        text = trader_timemachine.fetch_chart(sym)
    except Exception as exc:
        raise live_error(f"Time Machine bars unavailable for {sym}: {exc}")
    now = _dt.datetime.now(_dt.timezone.utc).replace(tzinfo=None)
    try:
        doc = trader_timemachine.time_machine(text, plan, now, replays=body.simulations)
    except Exception as exc:
        raise live_error(f"Time Machine could not run for {sym}: {exc}")
    return sym, doc, assumption


@app.post("/api/timemachine/run")
def timemachine_run(body: TimeMachineIn):
    sym, doc, assumption = _timemachine(body)
    mc, hist = doc.get("mc") or {}, doc.get("history") or {}
    store.history_add(sym, "Time Machine", "Replay", "neutral",
                      doc.get("verdict") or "Monte Carlo replay (simulation, not prediction).",
                      [{"label": "Simulations", "value": str(body.simulations)}])
    return envelope({**doc, "assumption": assumption, "market": market_of(body.market),
                     "currency": mkt.currency(market_of(body.market)),
                     "note": "Simulation from the stock's own recent 5-minute bars, not a prediction."})


@app.post("/api/timemachine/ui")
def timemachine_ui(body: TimeMachineIn):
    sym, doc, assumption = _timemachine(body)
    mc, hist = doc.get("mc") or {}, doc.get("history") or {}
    def pct(key):
        v = mc.get(key)
        return round(v * 100) if isinstance(v, (int, float)) and v <= 1 else round(v or 0)
    return envelope({
        "simulations": body.simulations, "targetFirst": pct("p_target"),
        "stopFirst": pct("p_stop"), "stillOpen": pct("p_neither"),
        "fires": hist.get("fires", 0), "hits": hist.get("hits", 0),
        "misses": hist.get("misses", 0), "open": hist.get("open", hist.get("unresolved", 0)),
        "verdict": doc.get("verdict") or "Simulation, not a prediction",
    }, assumption=assumption)


# --------------------------------------------------------- position sizing
class SizeIn(BaseModel):
    market: str = "us"
    symbol: str = "NVDA"
    account: float | None = None
    balance: float | None = None
    maxLoss: float | None = None
    entry: float | None = None
    entryPrice: float | None = None
    stop: float | None = None
    stopLoss: float | None = None
    target: float | None = None
    riskPercent: float | None = None
    cash: float | None = None


def _size(body: SizeIn):
    entry = body.entry or body.entryPrice
    stop = body.stop or body.stopLoss
    account = body.account or body.balance or float(store.settings()["accountSize"])
    max_loss = body.maxLoss
    if max_loss is None and body.riskPercent:
        max_loss = account * body.riskPercent / 100.0
    if not entry or not stop:
        raise HTTPException(422, {"error": "entry and stop are required", "demo_fallback": False})
    target = body.target or round(entry + 2 * (entry - stop), 2)
    cfg = cfg_from_settings({"budget": account, "max_loss_per_trade_usd": max_loss,
                             "cash_buffer_pct": 0, "max_position_pct": 100,
                             "max_order_usd": max(account, 4000)})
    plan = {"symbol": clean_symbol(body.symbol, market_of(body.market)), "entry": entry, "stop": stop,
            "target": target, "date": None}
    try:
        result = trader_budget.size_trade(plan, cfg, budget=account, cash=body.cash)
    except Exception as exc:
        raise HTTPException(422, {"error": str(exc), "demo_fallback": False})
    return result, trader_budget.bracket_order(result)


@app.post("/api/position-sizing")
@app.post("/api/budget/calculate")
def position_sizing(body: SizeIn):
    result, order = _size(body)
    store.history_add(result["symbol"], "Position Sizing", f"{result['qty']} shares", "positive",
                      f"Sized {result['qty']} shares; max loss ${result['max_loss']} at the stop.",
                      [{"label": "Shares", "value": str(result["qty"])},
                       {"label": "Max loss", "value": f"${result['max_loss']}"}])
    return envelope({**result, "market": market_of(body.market),
                     "currency": mkt.currency(market_of(body.market)),
                     "shares": result["qty"], "capitalRequired": result["cost"],
                     "maximumRisk": result["max_loss"], "stopLossExposure": result["max_loss"],
                     "bracket_order_preview": order, "paper_only": True,
                     "summary": f"{result['qty']} shares, bound by {result['bound_by']}; "
                                f"paper bracket preview only, nothing placed."})


@app.post("/api/position-sizing/ui")
def position_sizing_ui(body: SizeIn):
    result, _order = _size(body)
    return envelope({"shares": result["qty"], "value": result["cost"],
                     "loss": result["max_loss"], "entry": result["entry"],
                     "stop": result["stop"], "target": result["target"]})


# --------------------------------------------------------------------- risk
class RiskIn(BaseModel):
    market: str = "us"
    symbol: str = "NVDA"
    entry: float | None = None
    entryPrice: float | None = None
    stop: float | None = None
    stopLoss: float | None = None
    target: float | None = None
    shares: float
    account: float | None = None
    maxLoss: float | None = None
    dailyLimit: float | None = None
    dailyLoss: float = 0
    maxTrades: int = 3
    trades: int = 0
    minRR: float = 1.0
    windowStart: str = "09:45"
    windowEnd: str = "15:30"
    time: str | None = None
    maxPosition: float = 75
    cash: float | None = None
    pdt: bool = False
    dayTrades: int = 0


def _risk(body: RiskIn):
    entry = body.entry or body.entryPrice
    stop = body.stop or body.stopLoss
    if not entry or not stop:
        raise HTTPException(422, {"error": "entry and stop are required", "demo_fallback": False})
    target = body.target or round(entry + 2 * (entry - stop), 2)
    account = body.account or float(store.settings()["accountSize"])
    window_start, window_end = body.windowStart, body.windowEnd
    if market_of(body.market) == "in" and (window_start, window_end) == ("09:45", "15:30"):
        window_start, window_end = "09:30", "15:15"  # IST entry window
    cfg = cfg_from_settings({
        "budget": account, "max_loss_per_trade_usd": body.maxLoss,
        "max_daily_loss_usd": body.dailyLimit, "max_trades_per_day": body.maxTrades,
        "min_reward_risk": body.minRR, "no_entries_before": window_start,
        "no_entries_after": window_end, "max_position_pct": body.maxPosition,
        "pdt_guard": body.pdt, "cash_buffer_pct": 0, "max_order_usd": max(account, 4000)})
    order = {"symbol": clean_symbol(body.symbol, market_of(body.market)), "side": "buy", "qty": str(int(body.shares)),
             "type": "limit", "time_in_force": "day", "limit_price": str(entry),
             "order_class": "bracket", "take_profit_limit_price": str(target),
             "stop_loss_stop_price": str(stop),
             "plan": {"entry": entry, "stop": stop, "target": target}}
    portfolio = {"cash": body.cash if body.cash is not None else account, "positions": {}}
    state = {"records": ([{"date": _dt.date.today().isoformat(), "status": "placed",
                           "symbol": body.symbol, "side": "buy",
                           "max_loss": body.dailyLoss / max(body.trades, 1)}] * body.trades)}
    now = None
    if body.time:
        today = _dt.date.today()
        local = _dt.datetime.combine(today, _dt.time.fromisoformat(body.time))
        now = trader_risk.eastern_to_utc(local)
    result = trader_risk.check([order], cfg, portfolio=portfolio, state=state, now=now)
    return result


@app.post("/api/risk/check")
def risk_check(body: RiskIn):
    result = _risk(body)
    first = (result.get("results") or [{}])[0]
    verdict = "PASS" if first.get("verdict") == "PASS" else "BLOCK"
    store.history_add(clean_symbol(body.symbol, market_of(body.market)), "Risk", verdict,
                      "positive" if verdict == "PASS" else "negative",
                      f"Risk check {verdict} for {int(body.shares)} shares.",
                      [{"label": "Verdict", "value": verdict}])
    return envelope({**result, "verdict": verdict, "paper_only": True,
                     "market": market_of(body.market),
                     "currency": mkt.currency(market_of(body.market))})


@app.post("/api/risk/ui")
def risk_ui(body: RiskIn):
    result = _risk(body)
    first = (result.get("results") or [{}])[0]
    checks = [{"name": "Blocked: " + str(r).split(":")[0], "pass": False, "reason": str(r)}
              for r in (first.get("reasons") or [])]
    checks += [{"name": "Checked", "pass": True, "reason": str(i)}
               for i in (first.get("info") or [])]
    checks += [{"name": "Warning", "pass": True, "reason": str(w)}
               for w in (first.get("warnings") or []) + (result.get("warnings") or [])]
    if not checks:
        checks = [{"name": "Risk rules", "pass": first.get("verdict") == "PASS",
                   "reason": "All configured limits checked."}]
    return envelope({"verdict": "PASS" if first.get("verdict") == "PASS" else "BLOCK",
                     "checks": checks})


# ------------------------------------------------- order ticket (paper only)
class TicketIn(BaseModel):
    market: str = "us"
    symbol: str
    shares: float
    price: float
    stop: float
    target: float
    side: str = "buy"


@app.post("/api/order-ticket/preview")
def ticket_preview(body: TicketIn):
    """PAPER PREVIEW ONLY. Renders the plain-language ticket via trader-broker
    logic. Never sends an order, never reads broker keys."""
    m = market_of(body.market)
    sym = clean_symbol(body.symbol, m)
    if body.side.lower() != "buy":
        raise HTTPException(422, {"error": "Long-side paper preview only", "demo_fallback": False})
    order = {"symbol": sym, "side": "buy", "qty": str(int(body.shares)), "type": "limit",
             "time_in_force": "day", "limit_price": str(body.price),
             "order_class": "bracket", "take_profit_limit_price": str(body.target),
             "stop_loss_stop_price": str(body.stop),
             "plan": {"entry": body.price, "stop": body.stop, "target": body.target}}
    loss, _stop = trader_broker.max_loss(order)
    summary = trader_broker.plain(order)
    if m == "in":
        summary = summary.replace("$", "₹") + " (NSE, IST)"
    return envelope({
        "summary": summary + " — PAPER PREVIEW, nothing submitted.",
        "market": m, "currency": mkt.currency(m),
        "plain_parts": trader_broker.plain_parts(order),
        "value": round(body.shares * body.price, 2),
        "loss": loss if loss is not None else round(body.shares * (body.price - body.stop), 2),
        "paper_only": True, "execution": "disabled", "broker_connected": False,
        "order_preview": trader_broker.tool_input(order),
    })


@app.post("/api/order-ticket/preview-ui")
def ticket_preview_ui(body: TicketIn):
    return ticket_preview(body)


# ------------------------------------------------------------------- alerts
class AlertIn(BaseModel):
    market: str = "us"
    symbol: str = ""
    condition: str = "Price"
    type: str | None = None
    level: float | None = None
    threshold: float | None = None
    status: str = "Active"
    enabled: bool = True


def _alert_ui(r):
    return {"id": r["id"], "symbol": r["symbol"], "condition": r["condition"],
            "level": r["level"], "status": r["status"]}


@app.get("/api/alerts")
def alerts_list(market: str = "us"):
    rules, _hist = store.alerts(market_of(market))
    return envelope([{"id": r["id"], "symbol": r["symbol"], "type": r["condition"],
                      "threshold": r["level"], "enabled": r["status"] == "Active",
                      "createdAt": r.get("created_at")} for r in rules])


@app.get("/api/alerts/ui")
def alerts_ui(market: str = "us"):
    rules, hist = store.alerts(market_of(market))
    return envelope({"rules": [_alert_ui(r) for r in rules],
                     "history": [{"id": h["id"], "symbol": h["symbol"],
                                  "condition": h["condition"], "detail": h["detail"],
                                  "time": h["time"]} for h in hist]})


@app.post("/api/alerts")
def alerts_create(body: AlertIn):
    condition = body.type or body.condition
    level = body.level if body.level is not None else body.threshold
    symbol = clean_symbol(body.symbol, market_of(body.market)) if body.symbol else ""
    if condition in ("Price", "Stop", "Target", "Stop-loss") and not level:
        raise HTTPException(422, {"error": "A positive level is required for this alert", "demo_fallback": False})
    created = store.alert_add(symbol, condition, level,
                              "Active" if body.enabled else "Paused", market_of(body.market))
    return envelope({**created, "type": condition, "threshold": level,
                     "enabled": body.enabled, "createdAt": now_iso()})


@app.put("/api/alerts/{alert_id}")
def alerts_update(alert_id: str, body: AlertIn):
    updated = store.alert_update(alert_id, symbol=body.symbol.upper() or None,
                                 condition=body.type or body.condition,
                                 level=body.level if body.level is not None else body.threshold,
                                 status="Active" if body.enabled else "Paused")
    if not updated:
        raise HTTPException(404, {"error": "Alert not found", "demo_fallback": False})
    return envelope(_alert_ui(updated))


@app.delete("/api/alerts/{alert_id}")
def alerts_delete(alert_id: str):
    if not store.alert_remove(alert_id):
        raise HTTPException(404, {"error": "Alert not found", "demo_fallback": False})
    return envelope({"deleted": alert_id})


@app.post("/api/alerts/check")
def alerts_check(market: str = "us"):
    """Evaluate active price alerts against live quotes (trader-alerts logic).
    An alert ringing sends no order and no notification from this backend."""
    m = market_of(market)
    rules, _hist = store.alerts(m)
    active = [r for r in rules if r["status"] == "Active" and r["symbol"] and r["level"]]
    if not active:
        return envelope({"rings": [], "checked": 0, "market": m})
    quotes, errors = fetch_quotes(sorted({r["symbol"] for r in active}), m)
    if not quotes:
        raise live_error(f"Alert quotes unavailable: {'; '.join(errors)}")
    type_map = {"Price": "above", "Target": "target", "Stop": "stop", "Stop-loss": "stop"}
    skill_rules = [{"id": r["id"], "symbol": r["symbol"],
                    "type": type_map.get(r["condition"], "above"), "price": r["level"]}
                   for r in active]
    now = _dt.datetime.now(_dt.timezone.utc).replace(tzinfo=None)
    if m == "in":
        # Price alerts only; evaluate() message text is US-flavoured, so ring
        # India alerts directly against live NSE quotes with ₹ wording.
        rings = []
        for r in skill_rules:
            q = quotes.get(r["symbol"])
            if not q:
                continue
            hit = q["price"] >= r["price"] if r["type"] in ("above", "target") else q["price"] <= r["price"]
            if hit:
                rings.append({"id": r["id"], "symbol": r["symbol"],
                              "message": "%s is ₹%.2f, crossing your alert level ₹%s (NSE)."
                                         % (r["symbol"], q["price"], r["price"])})
    else:
        rings, _state = trader_alerts.evaluate(
            skill_rules, quotes, trader_alerts.market_status(now), {}, now)
    for ring in rings:
        store.alert_history_add(ring.get("symbol", ""), "Price", ring.get("message", "Alert rang"))
        store.alert_update(ring["id"], status="Triggered")
    return envelope({"rings": rings, "checked": len(active), "quotes": quotes, "market": m})


# ------------------------------------------------------------- fundamentals
INDIA_FUNDAMENTALS_NOTE = (
    "Fundamentals are not available for the Indian market yet: the current "
    "source is SEC EDGAR (US filings only) and no reliable free keyless "
    "Indian filings source is wired in. Nothing is faked; switch to US for "
    "SEC fundamentals.")


@app.get("/api/analyst/analyze")
@app.get("/api/fundamentals")
def fundamentals(symbol: str, quarters: int = Query(4, ge=1, le=12), market: str = "us"):
    m = market_of(market)
    sym = clean_symbol(symbol, m)
    if m == "in":
        raise live_error(INDIA_FUNDAMENTALS_NOTE, 501)
    try:
        result, filings = run_fundamentals(sym, quarters)
    except HTTPException:
        raise
    except Exception as exc:
        raise live_error(f"SEC EDGAR unavailable for {sym}: {exc}")
    metrics = []
    for row in result["rows"]:
        metrics.append({"name": "Revenue", "value": row.get("revenue"), "period": row.get("end")})
        metrics.append({"name": "Diluted EPS", "value": row.get("eps_diluted"), "period": row.get("end")})
        metrics.append({"name": "Gross margin %", "value": row.get("gross_margin"), "period": row.get("end")})
        metrics.append({"name": "Operating margin %", "value": row.get("operating_margin"), "period": row.get("end")})
    filing_rows = []
    if isinstance(filings, dict):
        for key, val in filings.items():
            if isinstance(val, dict) and val.get("url"):
                filing_rows.append({"form": key, "filedAt": val.get("filed") or val.get("date") or "",
                                    "url": val["url"]})
    return envelope({"symbol": sym, "companyName": result.get("entity") or sym,
                     "metrics": metrics, "filings": filing_rows, "rows": result["rows"],
                     "ttm": result.get("ttm"), "source_note": "SEC EDGAR XBRL company facts"})


@app.get("/api/fundamentals/ui")
def fundamentals_ui(symbols: str = "NVDA,AAPL,MSFT", quarters: int = 4, market: str = "us"):
    if market_of(market) == "in":
        raise live_error(INDIA_FUNDAMENTALS_NOTE, 501)
    out = []
    for raw in re.split(r"[,\s]+", symbols):
        if not raw:
            continue
        sym = clean_symbol(raw)
        try:
            result, _f = run_fundamentals(sym, quarters)
        except HTTPException:
            raise
        except Exception as exc:
            raise live_error(f"SEC EDGAR unavailable for {sym}: {exc}")
        out.append({"symbol": sym, "company": result.get("entity") or sym, "quarters": [
            {"quarter": (r.get("fiscal") or "").strip() or r.get("end"),
             "revenue": round((r.get("revenue") or 0) / 1e6),
             "revenueGrowth": r.get("revenue_yoy") or 0,
             "eps": r.get("eps_diluted") or 0,
             "grossMargin": r.get("gross_margin") or 0,
             "operatingMargin": r.get("operating_margin") or 0,
             "summary": "Filed SEC XBRL numbers; revenue in USD millions, growth vs prior-year quarter.",
             "filing": f"https://www.sec.gov/edgar/search/#/q={sym}"}
            for r in reversed(result["rows"])]})
    return envelope(out)


# ------------------------------------------------------------ congressional
_SIDE = {"P": "Buy", "S": "Sell", "S (partial)": "Sell", "E": "Exchange"}


@app.get("/api/congressional/disclosures")
def congressional(q: str = "", member: str = "", limit: int = Query(25, ge=1, le=100),
                  market: str = "us"):
    if market_of(market) == "in":
        raise live_error("Congressional trades are a US-only feature (US House "
                         "disclosures); there is no Indian equivalent in DayTrader.", 501)
    trades, filings, parsed = run_congressional_trades(member or q, limit)
    if trades:
        return envelope([{"memberName": t["member"], "symbol": t.get("ticker") or "",
                          "asset": t.get("asset"), "transactionType": t.get("type_name"),
                          "side": _SIDE.get(t.get("type"), t.get("type_name")),
                          "amountRange": t.get("amount"), "amountLow": t.get("amount_low"),
                          "amountHigh": t.get("amount_high"),
                          "transactionDate": t.get("date"), "filedAt": t.get("filed"),
                          "sourceUrl": t["filing_url"], "docId": t.get("doc_id"),
                          "district": t.get("district"), "owner": t.get("owner_name")}
                         for t in trades],
                        parsed_filings=parsed,
                        note="Trade rows parsed from House Clerk PTR PDFs. Amounts are "
                             "ranges; disclosures lag trades by up to 45 days.")
    return envelope([{"memberName": r.get("name"), "symbol": "", "transactionType": "PTR filing",
                      "amountRange": "", "transactionDate": "", "filedAt": r.get("filed"),
                      "sourceUrl": r["filing_url"], "docId": r.get("doc_id"),
                      "district": r.get("district")} for r in filings],
                    parsed_filings=0,
                    note="PTR PDFs could not be parsed; filing index rows only. "
                         "Open the filing PDF for trade rows.")


@app.get("/api/congressional/ui")
def congressional_ui(member: str = "", limit: int = 25, market: str = "us"):
    if market_of(market) == "in":
        raise live_error("Congressional trades are a US-only feature (US House "
                         "disclosures); there is no Indian equivalent in DayTrader.", 501)
    trades, filings, parsed = run_congressional_trades(member, limit)
    if trades:
        return envelope([{"id": f"{t.get('doc_id')}-{i}", "member": t["member"] or "",
                          "ticker": t.get("ticker") or "—",
                          "side": _SIDE.get(t.get("type"), "Buy"),
                          "amount": t.get("amount") or "",
                          "transactionDate": t.get("date") or "",
                          "disclosureDate": t.get("filed") or "",
                          "filing": t["filing_url"]} for i, t in enumerate(trades)],
                        parsed_filings=parsed,
                        note="Trade rows parsed from House Clerk PTR PDFs; amounts are ranges.")
    return envelope([{"id": str(r.get("doc_id")), "member": r.get("name") or "",
                      "ticker": "", "side": "Buy", "amount": "See filing PDF",
                      "transactionDate": r.get("filed") or "",
                      "disclosureDate": r.get("filed") or "",
                      "filing": r["filing_url"]} for r in filings],
                    parsed_filings=0,
                    note="PTR PDFs could not be parsed; filing index only.")


# ---------------------------------------------------------------- watchlist
class WatchIn(BaseModel):
    market: str = "us"
    symbol: str
    notes: str = ""


def _watch_rows(market="us"):
    rows = store.watchlist(market)
    quotes, _errors = ({}, [])
    if rows:
        try:
            quotes, _errors = fetch_quotes([r["symbol"] for r in rows], market)
        except Exception:
            quotes = {}
    out = []
    for r in rows:
        q = quotes.get(r["symbol"]) or {}
        price = q.get("price") or q.get("last")
        out.append({"symbol": r["symbol"], "company": q.get("name") or r["symbol"],
                    "price": price, "changePercent": quote_pct(q),
                    "rsi": 0, "relativeVolume": 0, "setup": "Watching",
                    "status": "Live quote" if price else "Quote unavailable",
                    "market": market, "currency": mkt.currency(market),
                    "notes": r.get("notes") or ""})
    return out


@app.get("/api/watchlists")
@app.get("/api/watchlist/ui")
def watchlist_list(market: str = "us"):
    m = market_of(market)
    return envelope(_watch_rows(m), market=m, currency=mkt.currency(m))


@app.post("/api/watchlists")
def watchlist_add(body: WatchIn):
    m = market_of(body.market)
    sym = clean_symbol(body.symbol, m)
    store.watchlist_add(sym, body.notes, m)
    row = next((r for r in _watch_rows(m) if r["symbol"] == sym), {"symbol": sym})
    return envelope(row, market=m, currency=mkt.currency(m))


@app.delete("/api/watchlists/{symbol}")
def watchlist_delete(symbol: str, market: str = "us"):
    m = market_of(market)
    if not store.watchlist_remove(clean_symbol(symbol, m), m):
        raise HTTPException(404, {"error": "Symbol not on watchlist", "demo_fallback": False})
    return envelope({"deleted": symbol.upper()})


# ---------------------------------------------------------------- portfolio
class PositionIn(BaseModel):
    market: str = "us"
    symbol: str
    shares: float | None = None
    quantity: float | None = None
    averageEntry: float | None = None
    avgPrice: float | None = None
    notes: str = ""


def _portfolio_ui(market="us"):
    positions = store.portfolio(market)
    quotes = {}
    if positions:
        try:
            quotes, _e = fetch_quotes(sorted({p["symbol"] for p in positions}), market)
        except Exception:
            quotes = {}
    out = []
    for p in positions:
        q = quotes.get(p["symbol"]) or {}
        current = q.get("price") or q.get("last")
        out.append({"id": p["id"], "symbol": p["symbol"],
                    "company": q.get("name") or p["symbol"],
                    "quantity": p["quantity"], "avgPrice": p["avg_price"],
                    "currentPrice": current if current else p["avg_price"],
                    "notes": p["notes"] or ("" if current else
                                            "Live quote unavailable; valued at average entry.")})
    cash = float(store.settings()["accountSize"]) - sum(
        p["quantity"] * p["avg_price"] for p in positions)
    return {"cash": round(max(cash, 0.0), 2), "positions": out}


@app.get("/api/portfolio")
def portfolio_list(market: str = "us"):
    m = market_of(market)
    snap = _portfolio_ui(m)
    return envelope([{"id": p["id"], "symbol": p["symbol"], "shares": p["quantity"],
                      "averageEntry": p["avgPrice"], "notes": p["notes"]}
                     for p in snap["positions"]], cash=snap["cash"], paper_only=True,
                     market=m, currency=mkt.currency(m))


@app.get("/api/portfolio/ui")
def portfolio_ui(market: str = "us"):
    m = market_of(market)
    return envelope(_portfolio_ui(m), paper_only=True, market=m, currency=mkt.currency(m))


@app.post("/api/portfolio/positions")
def portfolio_add(body: PositionIn):
    m = market_of(body.market)
    sym = clean_symbol(body.symbol, m)
    qty = body.quantity if body.quantity is not None else body.shares
    avg = body.avgPrice if body.avgPrice is not None else body.averageEntry
    if not qty or not avg or qty <= 0 or avg <= 0:
        raise HTTPException(422, {"error": "quantity/shares and avgPrice/averageEntry must be positive",
                                  "demo_fallback": False})
    created = store.portfolio_add(sym, qty, avg, body.notes, m)
    return envelope({"id": created["id"], "symbol": sym, "shares": qty,
                     "averageEntry": avg, "notes": body.notes}, paper_only=True)


@app.delete("/api/portfolio/positions/{position_id}")
def portfolio_delete(position_id: str):
    if not store.portfolio_remove(position_id):
        raise HTTPException(404, {"error": "Position not found", "demo_fallback": False})
    return envelope({"deleted": position_id})


# ------------------------------------------------------------------ history
@app.get("/api/history")
@app.get("/api/history/ui")
def history_list():
    return envelope(store.history())


# ----------------------------------------------------------------- settings
@app.get("/api/settings")
@app.get("/api/settings/ui")
def settings_get():
    return envelope(store.settings())


@app.put("/api/settings")
@app.put("/api/settings/ui")
def settings_put(body: dict):
    return envelope(store.settings_save(body))


# ----------------------------------------------------------------- overview
INDEX_SYMBOLS = [("^GSPC", "SPX", "S&P 500"), ("^IXIC", "NDX", "Nasdaq"),
                 ("^DJI", "DJI", "Dow Jones"), ("^RUT", "RUT", "Russell 2000")]


@app.get("/api/market/overview")
def overview(market: str = "us"):
    m = market_of(market)
    index_symbols = mkt.INDIA_INDICES if m == "in" else INDEX_SYMBOLS
    quotes, errors = fetch_quotes([s for s, _a, _n in index_symbols], m)
    indices = []
    for raw, sym, name in index_symbols:
        q = quotes.get(raw) or quotes.get(sym) or {}
        price = q.get("price") or q.get("last")
        if price:
            pct = quote_pct(q) or 0.0
            indices.append({"symbol": sym, "name": name, "value": price,
                            "change": round(price * pct / 100.0, 2), "changePercent": pct})
    if not indices:
        raise live_error(f"Index quotes unavailable: {'; '.join(errors)}")
    snap = _portfolio_ui(m)
    return envelope({"indices": indices, "market": m, "currency": mkt.currency(m),
                     "totalWatchlist": len(store.watchlist(m)),
                     "activeSessions": 0,
                     "portfolioValue": round(snap["cash"] + sum(
                         p["quantity"] * p["currentPrice"] for p in snap["positions"]), 2),
                     "dailyPnl": None, "riskStatus": "Not checked",
                     "updatedAt": now_iso()})


@app.get("/api/overview/ui")
def overview_ui(market: str = "us"):
    m = market_of(market)
    base = overview(m)["data"]
    try:
        setups = scanner_run(ScannerIn(limit=3, market=m))["data"][:3]
    except HTTPException:
        setups = []
    try:
        news_rows = news_ui(hours=48, market=m)["data"][:3]
    except HTTPException:
        news_rows = []
    return envelope({"market": base, "setups": setups, "news": news_rows,
                     "risk": base["riskStatus"]}, market=m, currency=mkt.currency(m))
