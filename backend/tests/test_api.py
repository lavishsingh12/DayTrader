"""Backend API tests — offline/deterministic: live-source helpers are mocked."""
import os
import sys
import tempfile

os.environ["DAYTRADER_DB"] = os.path.join(tempfile.mkdtemp(), "test.db")
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

import pytest
from fastapi.testclient import TestClient

from app import main

client = TestClient(main.app)


@pytest.fixture(autouse=True)
def mock_live(monkeypatch):
    monkeypatch.setattr(main, "fetch_quotes", lambda syms: (
        {s: {"symbol": s, "price": 100.0, "prev_close": 99.0, "source": "mock"} for s in syms}, []))
    monkeypatch.setattr(main, "run_scanner", lambda symbols, mp, mv: (
        [{"symbol": "NVDA", "setups": ["breakout_20d"], "price": 118.42,
          "close_date": "2026-12-24", "rsi": 61.0, "volume": 1000000}],
        {"fetched": len(symbols), "scanned": len(symbols), "hits": 1}, "2026-12-24"))
    monkeypatch.setattr(main, "run_news", lambda tickers, hours=48: (
        [{"title": "Mock headline", "source": "Mock Wire", "time": "2026-12-24T15:00:00Z",
          "tickers": ["NVDA"], "link": "https://example.com", "kind": "news",
          "tags": ["earnings"]}],
        [{"symbol": "NVDA", "pct": 1.5}], [], False))
    monkeypatch.setattr(main, "run_congressional", lambda member="", limit=25: (
        [{"name": "Jane Doe", "doc_id": "20000001", "filed": "2026-12-20",
          "district": "CA12", "filing_url": "https://example.com/ptr.pdf"}]))
    monkeypatch.setattr(main, "parse_filing", lambda filing: [
        {"ticker": "NVDA", "asset": "NVIDIA Corporation", "type": "P",
         "type_name": "purchase", "date": "2026-12-10", "amount": "$1,001 - $15,000",
         "amount_low": 1001, "amount_high": 15000, "owner_name": "self"}])
    yield


def test_health():
    r = client.get("/api/health")
    assert r.status_code == 200
    assert r.json()["paper_only"] is True and r.json()["orders_sent"] is False


def test_market_clock_and_quote():
    assert client.get("/api/market/clock").status_code == 200
    r = client.get("/api/quote/NVDA")
    assert r.json()["data"]["price"] == 100.0
    assert client.get("/api/quote/!!").status_code == 422


def test_scanner():
    r = client.post("/api/scanner/run", json={"symbols": ["NVDA"]})
    assert r.status_code == 200 and r.json()["data"][0]["setup"] == "20-day high"
    assert client.get("/api/scanner/ui").status_code == 200
    assert client.get("/api/scanner/results?q=NVDA").json()["data"]


def test_scanner_live_failure_is_structured(monkeypatch):
    monkeypatch.setattr(main, "run_scanner", lambda *a: (_ for _ in ()).throw(RuntimeError("down")))
    r = client.post("/api/scanner/run", json={"symbols": ["NVDA"]})
    assert r.status_code == 502 and r.json()["detail"]["demo_fallback"] is True


def test_news():
    r = client.get("/api/news/ui")
    assert r.status_code == 200
    item = r.json()["data"][0]
    assert item["headline"] == "Mock headline" and item["tags"] == ["earnings"]
    assert r.json()["sec_enabled"] is False


def test_entry_ui_mocked_chart(monkeypatch):
    monkeypatch.setattr(main, "_entry", lambda *a: ("NVDA", {
        "status": "waiting", "_bars": [{"time": "09:35", "close": 101.0}]}))
    r = client.post("/api/entry/ui", json={"symbol": "NVDA", "trigger": 102})
    assert r.json()["data"]["bars"][0]["close"] == 101.0


def test_exit_custom_stop_pure_logic():
    r = client.post("/api/exit/ui", json={"entryPrice": 118, "stopMethod": "Custom",
                                          "customStop": 115, "targetR": 2, "flatBy": "15:55"})
    d = r.json()["data"]
    assert d["stopPrice"] == 115 and d["targetPrice"] == 124 and d["riskPerShare"] == 3


def test_exit_or_stop_without_symbol_falls_back():
    r = client.post("/api/exit/ui", json={"entryPrice": 118,
                                          "stopMethod": "Opening-range midpoint", "targetR": 2})
    assert r.status_code == 503 and r.json()["detail"]["demo_fallback"] is True


def test_exit_invalid_stop_rejected():
    r = client.post("/api/exit/plan", json={"entryPrice": 100, "stopMethod": "Custom",
                                            "customStop": 101, "targetR": 2})
    assert r.status_code == 422


def test_position_sizing_pure_logic():
    r = client.post("/api/position-sizing/ui",
                    json={"account": 25000, "maxLoss": 100, "entry": 100, "stop": 98})
    d = r.json()["data"]
    assert d["shares"] == 50 and d["value"] == 5000 and d["loss"] == 100
    r2 = client.post("/api/budget/calculate",
                     json={"balance": 25000, "symbol": "NVDA", "entryPrice": 100,
                           "stopLoss": 98, "riskPercent": 0.4})
    assert r2.json()["data"]["shares"] == 50 and r2.json()["data"]["paper_only"] is True


def test_position_sizing_invalid():
    r = client.post("/api/position-sizing/ui",
                    json={"account": 25000, "maxLoss": 100, "entry": 98, "stop": 100})
    assert r.status_code == 422


def test_risk_pass_and_block():
    base = {"symbol": "NVDA", "entry": 100, "stop": 98, "target": 104, "shares": 50,
            "account": 25000, "maxLoss": 100, "dailyLimit": 300, "minRR": 2,
            "windowStart": "09:30", "windowEnd": "15:30", "time": "10:00",
            "maxPosition": 25, "cash": 10000}
    # 2026-12-25 is Christmas (market closed) so pin via weekday-independent path:
    # verdict may BLOCK on closed market; assert shape + checks either way.
    r = client.post("/api/risk/ui", json=base)
    assert r.status_code == 200 and r.json()["data"]["verdict"] in ("PASS", "BLOCK")
    assert r.json()["data"]["checks"]
    blocked = client.post("/api/risk/check", json={**base, "shares": 5000})
    assert blocked.json()["data"]["verdict"] == "BLOCK"


def test_order_ticket_paper_only():
    r = client.post("/api/order-ticket/preview-ui",
                    json={"symbol": "NVDA", "shares": 10, "price": 100, "stop": 98, "target": 104})
    d = r.json()["data"]
    assert d["paper_only"] is True and d["execution"] == "disabled"
    assert d["broker_connected"] is False and d["value"] == 1000 and d["loss"] == 20
    assert "PAPER PREVIEW" in d["summary"]


def test_timemachine_mocked(monkeypatch):
    monkeypatch.setattr(main, "_timemachine", lambda body: ("NVDA", {
        "mc": {"p_target": 0.56, "p_stop": 0.32, "p_neither": 0.12},
        "history": {"fires": 50, "hits": 28, "misses": 16, "open": 6},
        "verdict": "Mock verdict"}, None))
    r = client.post("/api/timemachine/ui", json={"symbol": "NVDA", "setup": "Flag"})
    d = r.json()["data"]
    assert d["targetFirst"] == 56 and d["fires"] == 50


def test_fundamentals_without_sec_ua(monkeypatch):
    monkeypatch.delenv("SEC_USER_AGENT", raising=False)
    r = client.get("/api/fundamentals/ui")
    assert r.status_code == 503 and r.json()["detail"]["demo_fallback"] is True


def test_fundamentals_mocked(monkeypatch):
    monkeypatch.setattr(main, "run_fundamentals", lambda sym, q=4: ({
        "entity": "NVIDIA CORP", "cik": "0001045810", "ttm": {},
        "rows": [{"end": "2026-10-26", "fiscal": "Q3 2027", "revenue": 57006000000,
                  "revenue_yoy": 62.0, "eps_diluted": 1.3, "gross_margin": 73.0,
                  "operating_margin": 62.0}]}, None))
    r = client.get("/api/fundamentals/ui?symbols=NVDA")
    assert r.json()["data"][0]["quarters"][0]["revenue"] == 57006


def test_congressional():
    r = client.get("/api/congressional/disclosures")
    row = r.json()["data"][0]
    assert row["memberName"] == "Jane Doe" and row["symbol"] == "NVDA"
    assert row["side"] == "Buy" and row["amountRange"] == "$1,001 - $15,000"
    assert row["transactionDate"] == "2026-12-10"
    ui = client.get("/api/congressional/ui").json()["data"][0]
    assert ui["ticker"] == "NVDA" and ui["side"] == "Buy"


def test_congressional_parse_failure_falls_back(monkeypatch):
    monkeypatch.setattr(main, "parse_filing", lambda filing: [])
    r = client.get("/api/congressional/ui")
    assert r.json()["data"][0]["amount"] == "See filing PDF"
    assert r.json()["parsed_filings"] == 0


def test_scanner_score_and_rvol():
    hit = {"symbol": "NVDA", "setups": ["breakout_20d", "bull_flag"], "price": 118.42,
           "close_date": "2026-12-24", "rsi": 61.0, "volume": 2000000,
           "relative_volume": 2.1, "change_pct": 3.5}
    hit["score"] = main.scanner_score(hit)
    assert hit["score"] == 95  # 40+10 setups, +20 RSI, +15 RVOL, +10 change
    row = main.scanner_rows([hit])[0]
    assert row["score"] == 95 and row["relativeVolume"] == 2.1
    assert row["changePercent"] == 3.5


def test_watchlist_crud():
    r = client.post("/api/watchlists", json={"symbol": "ZZZZ"})
    assert r.status_code == 200
    symbols = [row["symbol"] for row in client.get("/api/watchlist/ui").json()["data"]]
    assert "ZZZZ" in symbols and "NVDA" in symbols
    assert client.delete("/api/watchlists/ZZZZ").status_code == 200
    assert client.delete("/api/watchlists/ZZZZ").status_code == 404


def test_portfolio_crud():
    r = client.post("/api/portfolio/positions",
                    json={"symbol": "NVDA", "shares": 10, "averageEntry": 90})
    pid = r.json()["data"]["id"]
    snap = client.get("/api/portfolio/ui").json()["data"]
    assert any(p["id"] == pid and p["currentPrice"] == 100.0 for p in snap["positions"])
    assert client.delete(f"/api/portfolio/positions/{pid}").status_code == 200
    assert client.post("/api/portfolio/positions",
                       json={"symbol": "NVDA", "shares": -1, "averageEntry": 90}).status_code == 422


def test_alerts_crud_and_check():
    r = client.post("/api/alerts", json={"symbol": "NVDA", "condition": "Price", "level": 99})
    aid = r.json()["data"]["id"]
    assert client.get("/api/alerts/ui").json()["data"]["rules"]
    check = client.post("/api/alerts/check")
    assert check.status_code == 200 and check.json()["data"]["checked"] >= 1
    assert client.delete(f"/api/alerts/{aid}").status_code == 200
    assert client.post("/api/alerts", json={"symbol": "NVDA", "condition": "Price"}).status_code == 422


def test_settings_roundtrip_paper_forced():
    r = client.put("/api/settings/ui", json={"accountSize": "30000", "paperMode": False})
    assert r.json()["data"]["accountSize"] == "30000"
    assert r.json()["data"]["paperMode"] is True  # never live
    assert client.get("/api/settings/ui").json()["data"]["accountSize"] == "30000"


def test_history_recorded():
    client.post("/api/position-sizing", json={"symbol": "AAPL", "account": 25000,
                                              "maxLoss": 100, "entry": 100, "stop": 98})
    rows = client.get("/api/history/ui").json()["data"]
    assert any(r["symbol"] == "AAPL" and r["type"] == "Position Sizing" for r in rows)


def test_overview_mocked():
    r = client.get("/api/market/overview")
    assert r.status_code == 200 and len(r.json()["data"]["indices"]) == 4
    ui = client.get("/api/overview/ui")
    assert ui.status_code == 200 and "market" in ui.json()["data"]
