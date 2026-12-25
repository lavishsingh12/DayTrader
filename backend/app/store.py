"""SQLite persistence for watchlist, portfolio, alerts, history, settings.

Database path: $DAYTRADER_DB, default backend/daytrader.db next to this package's
parent. Tests point DAYTRADER_DB at a temp file. Analysis-only data: paper
positions and alert rules, never broker orders.
"""
import json
import os
import sqlite3
import threading
import uuid
from datetime import datetime, timezone

_LOCK = threading.Lock()

DEFAULT_SETTINGS = {
    "apiBaseUrl": "http://localhost:8000",
    "accountSize": "25000",
    "maxLossPerTrade": "100",
    "dailyLossLimit": "300",
    "paperMode": True,
    "timezone": "America/New_York",
    "market": "us",
}
DEFAULT_WATCHLIST = ["NVDA", "AAPL", "TSLA", "MSFT", "AMD", "PLTR"]


def db_path():
    env = os.environ.get("DAYTRADER_DB")
    if env:
        return env
    return os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "daytrader.db")


def _conn():
    path = db_path()
    if path != ":memory:":
        os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
    conn = sqlite3.connect(path)
    conn.row_factory = sqlite3.Row
    return conn


def init():
    with _LOCK, _conn() as c:
        c.executescript(
            """
            CREATE TABLE IF NOT EXISTS watchlist (symbol TEXT PRIMARY KEY, notes TEXT DEFAULT '', added_at TEXT);
            CREATE TABLE IF NOT EXISTS portfolio (id TEXT PRIMARY KEY, symbol TEXT, quantity REAL, avg_price REAL, notes TEXT DEFAULT '');
            CREATE TABLE IF NOT EXISTS alerts (id TEXT PRIMARY KEY, symbol TEXT, condition TEXT, level REAL, status TEXT, created_at TEXT);
            CREATE TABLE IF NOT EXISTS alert_history (id TEXT PRIMARY KEY, symbol TEXT, condition TEXT, detail TEXT, time TEXT);
            CREATE TABLE IF NOT EXISTS history (id TEXT PRIMARY KEY, symbol TEXT, type TEXT, date TEXT, verdict TEXT, tone TEXT, summary TEXT, metrics TEXT, notes TEXT);
            CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT);
            """
        )
        # market column (us/in) added 2026-12-25 for India support; old rows are US
        for table in ("watchlist", "portfolio", "alerts"):
            cols = [r[1] for r in c.execute(f"PRAGMA table_info({table})")]
            if "market" not in cols:
                c.execute(f"ALTER TABLE {table} ADD COLUMN market TEXT DEFAULT 'us'")
        if c.execute("SELECT COUNT(*) FROM watchlist").fetchone()[0] == 0:
            now = _now()
            c.executemany("INSERT OR IGNORE INTO watchlist(symbol, notes, added_at) VALUES (?,?,?)",
                          [(s, "", now) for s in DEFAULT_WATCHLIST])


def _now():
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


# watchlist -----------------------------------------------------------------
def watchlist(market="us"):
    init()
    with _conn() as c:
        return [dict(r) for r in c.execute(
            "SELECT * FROM watchlist WHERE market=? ORDER BY added_at, symbol", (market,))]


def watchlist_add(symbol, notes="", market="us"):
    init()
    with _LOCK, _conn() as c:
        c.execute("INSERT OR REPLACE INTO watchlist(symbol, notes, added_at, market) VALUES (?,?,?,?)",
                  (symbol, notes, _now(), market))
    return {"symbol": symbol, "notes": notes, "market": market}


def watchlist_remove(symbol, market="us"):
    init()
    with _LOCK, _conn() as c:
        cur = c.execute("DELETE FROM watchlist WHERE symbol=? AND market=?", (symbol, market))
        return cur.rowcount > 0


# portfolio (paper / analysis only) -----------------------------------------
def portfolio(market="us"):
    init()
    with _conn() as c:
        return [dict(r) for r in c.execute(
            "SELECT * FROM portfolio WHERE market=? ORDER BY symbol", (market,))]


def portfolio_add(symbol, quantity, avg_price, notes="", market="us"):
    init()
    pid = "pos-" + uuid.uuid4().hex[:8]
    with _LOCK, _conn() as c:
        c.execute("INSERT INTO portfolio(id, symbol, quantity, avg_price, notes, market) VALUES (?,?,?,?,?,?)",
                  (pid, symbol, quantity, avg_price, notes, market))
    return {"id": pid, "symbol": symbol, "quantity": quantity, "avg_price": avg_price,
            "notes": notes, "market": market}


def portfolio_remove(pid):
    init()
    with _LOCK, _conn() as c:
        return c.execute("DELETE FROM portfolio WHERE id=?", (pid,)).rowcount > 0


# alerts ---------------------------------------------------------------------
def alerts(market="us"):
    init()
    with _conn() as c:
        rules = [dict(r) for r in c.execute(
            "SELECT * FROM alerts WHERE market=? ORDER BY created_at", (market,))]
        hist = [dict(r) for r in c.execute("SELECT * FROM alert_history ORDER BY time DESC LIMIT 50")]
    return rules, hist


def alert_add(symbol, condition, level, status="Active", market="us"):
    init()
    aid = "alert-" + uuid.uuid4().hex[:8]
    with _LOCK, _conn() as c:
        c.execute("INSERT INTO alerts(id, symbol, condition, level, status, created_at, market) "
                  "VALUES (?,?,?,?,?,?,?)", (aid, symbol, condition, level, status, _now(), market))
    return {"id": aid, "symbol": symbol, "condition": condition, "level": level,
            "status": status, "market": market}


def alert_update(aid, **fields):
    init()
    allowed = {k: v for k, v in fields.items() if k in ("symbol", "condition", "level", "status")}
    if not allowed:
        return None
    with _LOCK, _conn() as c:
        sets = ", ".join(f"{k}=?" for k in allowed)
        cur = c.execute(f"UPDATE alerts SET {sets} WHERE id=?", (*allowed.values(), aid))
        if cur.rowcount == 0:
            return None
        return dict(c.execute("SELECT * FROM alerts WHERE id=?", (aid,)).fetchone())


def alert_remove(aid):
    init()
    with _LOCK, _conn() as c:
        return c.execute("DELETE FROM alerts WHERE id=?", (aid,)).rowcount > 0


def alert_history_add(symbol, condition, detail):
    init()
    hid = "hist-" + uuid.uuid4().hex[:8]
    with _LOCK, _conn() as c:
        c.execute("INSERT INTO alert_history VALUES (?,?,?,?,?)", (hid, symbol, condition, detail, _now()))
    return hid


# history --------------------------------------------------------------------
def history_add(symbol, type_, verdict, tone, summary, metrics=None, notes=None):
    init()
    hid = "hist-" + uuid.uuid4().hex[:8]
    with _LOCK, _conn() as c:
        c.execute("INSERT INTO history VALUES (?,?,?,?,?,?,?,?,?)",
                  (hid, symbol, type_, _now(), verdict, tone, summary,
                   json.dumps(metrics or []), json.dumps(notes or [])))
    return hid


def history():
    init()
    with _conn() as c:
        rows = [dict(r) for r in c.execute("SELECT * FROM history ORDER BY date DESC LIMIT 200")]
    for r in rows:
        r["metrics"] = json.loads(r["metrics"] or "[]")
        r["notes"] = json.loads(r["notes"] or "[]")
    return rows


# settings -------------------------------------------------------------------
def settings():
    init()
    out = dict(DEFAULT_SETTINGS)
    with _conn() as c:
        row = c.execute("SELECT value FROM settings WHERE key='ui'").fetchone()
    if row:
        out.update(json.loads(row[0]))
    out["paperMode"] = True  # hard rule: analysis/paper only, never live
    return out


def settings_save(data):
    init()
    merged = settings()
    for k in DEFAULT_SETTINGS:
        if k in data and data[k] is not None:
            merged[k] = data[k]
    merged["paperMode"] = True
    if merged.get("market") not in ("us", "in"):
        merged["market"] = "us"
    with _LOCK, _conn() as c:
        c.execute("INSERT OR REPLACE INTO settings(key, value) VALUES ('ui', ?)", (json.dumps(merged),))
    return merged
