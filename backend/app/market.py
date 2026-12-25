"""Market selection (US / India-NSE) helpers for the DayTrader backend.

The day-trader skills in app/skills/ are US-session (NYSE, Eastern Time)
logic copied unmodified. This module adds the India equivalents around them:
NSE symbols on Yahoo Finance (``RELIANCE.NS``), IST session hours
(09:15-15:30 Mon-Fri), an India daily-setup scan, India entry evaluation and
an India Time Machine replay. Indicator/setup math reuses the skill
primitives (``trader_scanner.find_setups`` etc.) so both markets score the
same way; only session/timezone handling differs.

Honest limits:
- NSE/BSE holidays are NOT modelled (no reliable free holiday list wired in);
  weekdays are treated as trading days. On a holiday the latest available
  session's bars are used and labelled with their date.
- Fundamentals (SEC EDGAR) and congressional trades are US-only; the API
  says so explicitly in India mode instead of faking data.
"""
import datetime as _dt
import json
import math
import random
import re
import statistics
import urllib.parse
import urllib.request

from .skills import trader_scanner

MARKETS = ("us", "in")
IST = _dt.timezone(_dt.timedelta(hours=5, minutes=30), "IST")
INDIA_OPEN = _dt.time(9, 15)
INDIA_CLOSE = _dt.time(15, 30)
INDIA_SESSION_BARS = 75  # 09:15-15:30 in 5-minute bars

# Nifty 50 constituents (NSE symbols), recorded 2026-12-25. Constituents
# change a few times a year; a stale symbol simply returns no Yahoo data and
# is counted as not fetched, never faked.
NIFTY_50 = [
    "ADANIENT", "ADANIPORTS", "APOLLOHOSP", "ASIANPAINT", "AXISBANK",
    "BAJAJ-AUTO", "BAJAJFINSV", "BAJFINANCE", "BEL", "BHARTIARTL",
    "CIPLA", "COALINDIA", "DRREDDY", "EICHERMOT", "ETERNAL",
    "GRASIM", "HCLTECH", "HDFCBANK", "HDFCLIFE", "HEROMOTOCO",
    "HINDALCO", "HINDUNILVR", "ICICIBANK", "INDIGO", "INFY",
    "ITC", "JIOFIN", "JSWSTEEL", "KOTAKBANK", "LT",
    "M&M", "MARUTI", "MAXHEALTH", "NESTLEIND", "NTPC",
    "ONGC", "POWERGRID", "RELIANCE", "SBILIFE", "SBIN",
    "SHRIRAMFIN", "SUNPHARMA", "TATACONSUM", "TATASTEEL", "TCS",
    "TECHM", "TITAN", "TRENT", "ULTRACEMCO", "WIPRO",
]
INDIA_DEFAULT_WATCHLIST = ["RELIANCE", "TCS", "HDFCBANK", "INFY", "SBIN", "TATAMOTORS"]
INDIA_NEWS_TICKERS = ["RELIANCE", "TCS", "HDFCBANK", "INFY", "SBIN", "ITC"]
INDIA_INDICES = [("^NSEI", "NIFTY", "Nifty 50"), ("^NSEBANK", "BANKNIFTY", "Nifty Bank"),
                 ("^BSESN", "SENSEX", "Sensex"), ("^CNXIT", "NIFTYIT", "Nifty IT")]

_UA = "Mozilla/5.0 (compatible; DayTrader/1.0)"
_INDIA_SYMBOL = re.compile(r"^[A-Z0-9][A-Z0-9&.\-]{0,19}$")


def normalize_market(value):
    m = str(value or "us").strip().lower()
    if m in ("in", "india", "nse", "bse"):
        return "in"
    if m in ("us", "usa", ""):
        return "us"
    return None


def clean_india_symbol(symbol):
    """Display symbol for India mode: upper-case, .NS/.BO suffix stripped.
    Accepts NSE symbols with &, - and digits (M&M, BAJAJ-AUTO)."""
    sym = str(symbol or "").strip().upper()
    for suffix in (".NS", ".BO"):
        if sym.endswith(suffix):
            sym = sym[: -len(suffix)]
            break
    return sym if _INDIA_SYMBOL.match(sym) else None


def yahoo_symbol(symbol, market="us"):
    """Yahoo Finance symbol, URL-quoted (M&M.NS -> M%26M.NS, ^NSEI -> %5ENSEI)."""
    sym = str(symbol or "").strip().upper()
    if market == "in" and not sym.startswith("^") and not sym.endswith((".NS", ".BO")):
        sym = sym + ".NS"
    if market == "us":
        sym = sym.replace(".", "-")  # BRK.B -> BRK-B, as the skills do
    return urllib.parse.quote(sym, safe="")


def display_symbol(yahoo_sym):
    sym = str(yahoo_sym or "").upper()
    for suffix in (".NS", ".BO"):
        if sym.endswith(suffix):
            return sym[: -len(suffix)]
    return sym


def currency(market):
    return "INR" if market == "in" else "USD"


# ------------------------------------------------------------------ fetching
def http_get(url, timeout=20):
    req = urllib.request.Request(url, headers={"User-Agent": _UA, "Accept": "*/*"})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read().decode("utf-8", "replace")


def fetch_chart_text(symbol, market="in", rng="1d", interval="5m"):
    """Yahoo v8 chart JSON text for a display symbol in the given market.
    query2 first, query1 fallback."""
    path = "/v8/finance/chart/%s?range=%s&interval=%s" % (
        yahoo_symbol(symbol, market), rng, interval)
    last = None
    for host in ("https://query2.finance.yahoo.com", "https://query1.finance.yahoo.com"):
        try:
            return http_get(host + path)
        except Exception as exc:  # noqa: BLE001 - caller turns this into demo fallback
            last = exc
    raise last


def fetch_spark_india(symbols, rng="3mo", interval="1d"):
    """{DISPLAY_SYM: series} for NSE symbols via Yahoo spark (20 per request)."""
    out = {}
    for i in range(0, len(symbols), 20):
        chunk = symbols[i:i + 20]
        wanted = {yahoo_symbol(s, "in").replace("%26", "&"): s for s in chunk}
        # spark keys come back as the plain Yahoo symbol (M&M.NS)
        wanted = {(s + ".NS").upper(): s for s in chunk}
        path = "/v7/finance/spark?symbols=%s&range=%s&interval=%s" % (
            ",".join(yahoo_symbol(s, "in") for s in chunk), rng, interval)
        text = None
        last = None
        for host in ("https://query2.finance.yahoo.com", "https://query1.finance.yahoo.com"):
            try:
                text = http_get(host + path)
                break
            except Exception as exc:  # noqa: BLE001
                last = exc
        if text is None:
            raise last
        out.update(trader_scanner.parse_spark(text, wanted=wanted))
    return out


def parse_quote(text, symbol):
    """Yahoo chart JSON -> quote dict (same shape as trader_alerts quotes)."""
    doc = json.loads(text)
    res = (doc.get("chart") or {}).get("result")
    if not res:
        err = (doc.get("chart") or {}).get("error") or {}
        raise ValueError("Yahoo has no data for %s: %s" % (symbol, err.get("description") or "unknown ticker"))
    meta = res[0].get("meta") or {}
    price = meta.get("regularMarketPrice")
    if price is None:
        raise ValueError("Yahoo has no price for %s" % symbol)
    q = ((res[0].get("indicators") or {}).get("quote") or [{}])[0] or {}
    opens = [x for x in (q.get("open") or []) if x is not None]
    t = meta.get("regularMarketTime")
    return {
        "symbol": symbol, "price": float(price),
        "open": opens[0] if opens else None,
        "high": meta.get("regularMarketDayHigh"), "low": meta.get("regularMarketDayLow"),
        "prev_close": meta.get("previousClose") or meta.get("chartPreviousClose"),
        "time": (_dt.datetime.fromtimestamp(t, _dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
                 if t else ""),
        "currency": meta.get("currency"), "name": meta.get("shortName") or meta.get("longName"),
        "source": "yahoo",
    }


def fetch_quotes_india(symbols):
    quotes, errors = {}, []
    for sym in symbols:
        try:
            quotes[sym] = parse_quote(fetch_chart_text(sym, "in", "1d", "1d"), sym)
        except Exception as exc:  # noqa: BLE001
            errors.append(str(exc))
    return quotes, errors


# ------------------------------------------------------------------- session
def to_ist(now_utc_naive):
    return now_utc_naive.replace(tzinfo=_dt.timezone.utc).astimezone(IST).replace(tzinfo=None)


def india_status(now_utc_naive):
    """NSE session status. Weekdays only; holidays not modelled (see module doc)."""
    local = to_ist(now_utc_naive)
    d = local.date()
    weekday = d.weekday() < 5
    is_open = weekday and INDIA_OPEN <= local.time() < INDIA_CLOSE
    if not weekday:
        reason = "weekend"
    elif is_open:
        reason = "regular session"
    elif local.time() < INDIA_OPEN:
        reason = "before the open"
    else:
        reason = "after the close"
    nd = d if (weekday and local.time() < INDIA_OPEN) else d + _dt.timedelta(days=1)
    while nd.weekday() >= 5:
        nd += _dt.timedelta(days=1)
    return {
        "market": "in", "now_india": local.strftime("%Y-%m-%d %H:%M"),
        "date": d.isoformat(), "weekday": local.strftime("%A"),
        "open": is_open, "reason": reason, "opens": "09:15", "closes": "15:30",
        "next_open": "%s 09:15" % nd.isoformat(), "timezone": "Asia/Kolkata",
        "holidays_modelled": False,
    }


def _ist_date(ts):
    return _dt.datetime.fromtimestamp(int(ts), IST).date()


def india_daily_closes(series, now_utc_naive):
    """[(date, close)] of complete NSE daily bars (IST dates)."""
    local = to_ist(now_utc_naive)
    today = local.date()
    today_done = today.weekday() >= 5 or local.time() >= INDIA_CLOSE
    out = {}
    for ts, c in zip(series.get("t") or [], series.get("c") or []):
        if c is None or ts is None:
            continue
        d = _ist_date(ts)
        if d > today or (d == today and not today_done):
            continue
        out[d] = float(c)
    return sorted(out.items())


def _enrich_india_hit(hit, series, now_utc_naive):
    bars = india_daily_closes(series, now_utc_naive)
    if len(bars) >= 2 and bars[-2][1]:
        hit["change_pct"] = round((bars[-1][1] / bars[-2][1] - 1) * 100, 2)
    vol_by_date = {}
    for ts, v in zip(series.get("t") or [], series.get("v") or []):
        if v is not None and ts is not None:
            vol_by_date[_ist_date(ts)] = float(v)
    vols = [vol_by_date[d] for d, _c in bars if d in vol_by_date]
    if len(vols) >= 6:
        prior = vols[-21:-1]
        avg = sum(prior) / len(prior)
        if avg > 0:
            hit["relative_volume"] = round(vols[-1] / avg, 2)
            hit["avg_volume_20d"] = int(avg)
    return hit


def scan_india(data, symbols, now_utc_naive, min_price=5.0, min_volume=0):
    """India twin of trader_scanner.scan_daily: same setups, IST dates."""
    hits, dates = [], {}
    counts = {"requested": len(symbols), "fetched": 0, "illiquid": 0, "short": 0, "scanned": 0}
    for sym in symbols:
        s = data.get(sym)
        if not s:
            continue
        counts["fetched"] += 1
        bars = india_daily_closes(s, now_utc_naive)
        meta = s.get("meta") or {}
        price = meta.get("regularMarketPrice")
        if price is None and bars:
            price = bars[-1][1]
        vol = meta.get("regularMarketVolume")
        if price is None or price < min_price or (min_volume > 0 and (vol is None or vol < min_volume)):
            counts["illiquid"] += 1
            continue
        if len(bars) < trader_scanner.MIN_DAILY_BARS:
            counts["short"] += 1
            continue
        counts["scanned"] += 1
        d_last = bars[-1][0]
        dates[d_last] = dates.get(d_last, 0) + 1
        closes = [c for _d, c in bars]
        tags, nums = trader_scanner.find_setups(closes)
        if tags:
            hit = {"symbol": sym, "setups": tags, "price": round(closes[-1], 2),
                   "close_date": d_last.isoformat(),
                   "rsi": round(nums["rsi"], 1) if nums["rsi"] is not None else None,
                   "volume": int(vol) if vol is not None else None,
                   "company": meta.get("shortName") or sym}
            hits.append(_enrich_india_hit(hit, s, now_utc_naive))
    hits.sort(key=lambda h: (-(h["price"] * (h["volume"] or 0)), h["symbol"]))
    last_date = max(dates, key=lambda d: (dates[d], d)) if dates else None
    counts["hits"] = len(hits)
    return hits, counts, last_date


# --------------------------------------------------------------------- entry
def india_session_bars(chart_bars, day=None):
    """Complete 5m bars of one IST session: [{time, o,h,l,c,v,slot}] oldest first.
    day defaults to the most recent session present in the bars."""
    by_day = {}
    for b in chart_bars:
        local = _dt.datetime.fromtimestamp(int(b["t"]), IST).replace(tzinfo=None)
        if not (INDIA_OPEN <= local.time() < INDIA_CLOSE):
            continue
        slot = int((local - _dt.datetime.combine(local.date(), INDIA_OPEN)).total_seconds()) // 300
        by_day.setdefault(local.date(), {})[slot] = {
            "time": local.strftime("%H:%M"), "slot": slot,
            "o": b["o"], "h": b["h"], "l": b["l"], "c": b["c"], "v": b.get("v") or 0,
            "close": b["c"]}
    if not by_day:
        return None, []
    chosen = day or max(by_day)
    if chosen not in by_day:
        return chosen, []
    return chosen, [by_day[chosen][s] for s in sorted(by_day[chosen])]


def india_entry(chart, now_utc_naive, setup="orb", level=None, or_minutes=15):
    """India twin of trader_entry.evaluate for the UI/analyze shapes.
    Uses today's IST session, or the most recent session in the chart when
    today has no bars yet (weekend/holiday/before open) and says which."""
    local = to_ist(now_utc_naive)
    today = local.date()
    day, bars = india_session_bars(chart["bars"], today)
    session_note = None
    if not bars:
        day, bars = india_session_bars(chart["bars"])
        if bars:
            session_note = ("No bars for %s yet (weekend, holiday or before the open); "
                            "showing the most recent session, %s." % (today, day))
    n_or = max(1, or_minutes // 5)
    or_bars = [b for b in bars if b["slot"] < n_or]
    opening_range = None
    if or_bars:
        opening_range = {"high": round(max(b["h"] for b in or_bars), 2),
                         "low": round(min(b["l"] for b in or_bars), 2),
                         "minutes": or_minutes, "bars": len(or_bars), "of": n_or,
                         "complete": len(or_bars) >= n_or}
    setup_key = "level" if level else "orb"
    res = {"symbol": display_symbol(chart["symbol"]), "setup": setup_key, "side": "buy",
           "date": day.isoformat() if day else today.isoformat(), "market": "in",
           "timezone": "Asia/Kolkata", "opens": "09:15", "closes": "15:30",
           "status": "waiting", "phase": "open", "reason": "",
           "opening_range": opening_range, "level": None, "trigger": None,
           "last": None, "prev_close": chart.get("prev_close"),
           "session_note": session_note, "_bars": bars}
    if not bars:
        res.update(status="no-data", phase="closed",
                   reason="Yahoo sent no NSE session bars for this symbol.")
        return res
    if setup_key == "orb":
        if not opening_range:
            res.update(status="no-data", reason="No opening-range bars in the session.")
            return res
        lvl = opening_range["high"]
        first_slot = n_or
    else:
        lvl = float(level)
        first_slot = 0
    res["level"] = round(lvl, 2)
    trig = next((b for b in bars if b["slot"] >= first_slot and b["c"] > lvl), None)
    last = bars[-1]
    res["last"] = {"bar_start": last["time"], "close": round(last["c"], 2),
                   "vs_level_pct": round(100.0 * (last["c"] / lvl - 1), 2)}
    live_today = day == today and local.time() < INDIA_CLOSE
    if trig:
        res.update(status="triggered", phase="open" if live_today else "after-close",
                   reason="the %s IST bar closed above %s" % (
                       trig["time"], "the range high" if setup_key == "orb" else "the level"))
        res["trigger"] = {"bar_start": trig["time"], "price": round(trig["c"], 2),
                          "close": trig["c"], "volume": trig["v"],
                          "pct_over": round(100.0 * (trig["c"] / lvl - 1), 2)}
    elif not live_today:
        res.update(status="expired", phase="after-close",
                   reason="no close above ₹%.2f in the %s session" % (lvl, day))
    else:
        res["reason"] = ("last close ₹%.2f (%s IST bar), ₹%.2f %s the %s ₹%.2f (%+.2f%%)" % (
            last["c"], last["time"], abs(lvl - last["c"]),
            "under" if lvl >= last["c"] else "over",
            "range high" if setup_key == "orb" else "level", lvl,
            100.0 * (last["c"] / lvl - 1)))
    return res


# -------------------------------------------------------------- time machine
def india_sessions(chart_bars):
    """{date: [bars by slot]} for sessions with enough bars to replay."""
    days = {}
    for b in chart_bars:
        local = _dt.datetime.fromtimestamp(int(b["t"]), IST).replace(tzinfo=None)
        if not (INDIA_OPEN <= local.time() < INDIA_CLOSE):
            continue
        slot = int((local - _dt.datetime.combine(local.date(), INDIA_OPEN)).total_seconds()) // 300
        if 0 <= slot < INDIA_SESSION_BARS:
            days.setdefault(local.date(), {})[slot] = {
                "time": local.strftime("%H:%M"), "slot": slot,
                "o": b["o"], "h": b["h"], "l": b["l"], "c": b["c"], "v": b.get("v") or 0}
    sessions = []
    for d in sorted(days):
        slots = days[d]
        if len(slots) >= 70 and max(slots) >= 70:
            sessions.append((d, [slots[s] for s in sorted(slots)]))
    return sessions


def india_time_machine(chart, entry, stop, target, entry_time="10:15",
                       simulations=10000, seed=19):
    """Monte Carlo + history replay on the stock's own recent NSE 5m bars.
    Same idea as trader_timemachine, with the 75-bar IST session."""
    sessions = india_sessions(chart["bars"])
    if len(sessions) < 5:
        raise ValueError("not enough complete NSE sessions in Yahoo's 60-day bars "
                         "(%d found)" % len(sessions))
    try:
        hh, mm = (int(x) for x in str(entry_time).split(":")[:2])
    except ValueError:
        hh, mm = 10, 15
    entry_min = hh * 60 + mm
    open_min = INDIA_OPEN.hour * 60 + INDIA_OPEN.minute
    k = min(INDIA_SESSION_BARS - 2, max(0, (entry_min - open_min) // 5 - 1))
    last_slot = INDIA_SESSION_BARS - 1

    # pool[slot] = bar-to-bar ratios at that slot across sessions
    pool = {}
    for _d, bars in sessions:
        by_slot = {b["slot"]: b for b in bars}
        for slot in range(1, INDIA_SESSION_BARS):
            if slot in by_slot and slot - 1 in by_slot and by_slot[slot - 1]["c"]:
                pc = by_slot[slot - 1]["c"]
                b = by_slot[slot]
                pool.setdefault(slot, []).append((b["o"] / pc, b["h"] / pc, b["l"] / pc, b["c"] / pc))
    rng = random.Random(seed)
    risk = entry - stop
    outcomes, closes = [], []
    for _n in range(simulations):
        p, outcome = entry, None
        for slot in range(k + 1, last_slot + 1):
            choices = pool.get(slot) or pool.get(max(pool))
            _o, h, l, c = rng.choice(choices)
            if outcome is None:
                if p * l <= stop:
                    outcome = "stop"  # both in one bar: count the loss
                elif p * h >= target:
                    outcome = "target"
            p = p * c
        outcomes.append(outcome or "close")
        closes.append(p)
    cnt = {x: outcomes.count(x) for x in ("target", "stop", "close")}
    rs = [((target - entry) / risk if o == "target" else -1.0 if o == "stop"
           else (closes[i] - entry) / risk) for i, o in enumerate(outcomes)]
    mc = {"replays": simulations, "seed": seed,
          "p_target": round(cnt["target"] / simulations, 4),
          "p_stop": round(cnt["stop"] / simulations, 4),
          "p_neither": round(cnt["close"] / simulations, 4),
          "median_close": round(statistics.median(closes), 2),
          "avg_R": round(statistics.mean(rs), 3)}

    # history: 15-minute opening-range breakout rule on each past session
    trades = []
    for d, bars in sessions:
        by_slot = {b["slot"]: b for b in bars}
        or_bars = [by_slot[s] for s in range(3) if s in by_slot]
        if len(or_bars) < 3:
            continue
        oh, ol = max(b["h"] for b in or_bars), min(b["l"] for b in or_bars)
        trig = next((by_slot[s] for s in sorted(by_slot)
                     if s >= 3 and by_slot[s]["c"] > oh), None)
        if not trig:
            continue
        e = round(trig["c"], 2)
        s_stop = round((oh + ol) / 2, 2)
        r = e - s_stop
        if r <= 0:
            continue
        t = round(e + 2 * r, 2)
        outcome = "close"
        for slot in sorted(by_slot):
            if slot <= trig["slot"]:
                continue
            b = by_slot[slot]
            if b["l"] <= s_stop:
                outcome = "stop"
                break
            if b["h"] >= t:
                outcome = "target"
                break
        close = bars[-1]["c"]
        rr = (2.0 if outcome == "target" else -1.0 if outcome == "stop"
              else (close - e) / r)
        trades.append({"date": d.isoformat(), "time": trig["time"], "entry": e,
                       "stop": s_stop, "target": t, "outcome": outcome,
                       "R": round(rr, 2)})
    history = {"sessions": len(sessions), "fires": len(trades),
               "hits": sum(1 for t in trades if t["outcome"] == "target"),
               "misses": sum(1 for t in trades if t["outcome"] == "stop"),
               "open": sum(1 for t in trades if t["outcome"] == "close"),
               "avg_R": round(statistics.mean(t["R"] for t in trades), 3) if trades else None,
               "trades": trades[-20:]}
    verdict = ("Simulation from %d recent NSE sessions: target first %.0f%%, stop first "
               "%.0f%%, neither %.0f%%. Simulation, not a prediction." % (
                   len(sessions), mc["p_target"] * 100, mc["p_stop"] * 100,
                   mc["p_neither"] * 100))
    return {"market": "in", "timezone": "Asia/Kolkata", "mc": mc, "history": history,
            "verdict": verdict, "entry_bar_time": "%02d:%02d" % (hh, mm),
            "sessions_used": len(sessions)}


def india_news_url(symbol):
    return ("https://feeds.finance.yahoo.com/rss/2.0/headline?s=%s&region=IN&lang=en-IN"
            % yahoo_symbol(symbol, "in"))
