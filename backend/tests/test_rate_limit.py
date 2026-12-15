import api.main as main_module
import pytest
from api import rate_limit
from api.rate_limit import SlidingWindowRateLimiter
from db.database import STANFORD_DORMS
from fastapi.testclient import TestClient

client = TestClient(main_module.app)
pytestmark = pytest.mark.usefixtures("isolated_db")

DORM = min(STANFORD_DORMS)
FLAT = "def play_round(state, memory):\n    return [20, 20, 20, 20, 20]"


# --- Limiter unit behavior ---


class FakeClock:
    def __init__(self):
        self.now = 1000.0

    def __call__(self):
        return self.now


def test_sliding_window_allows_limit_then_blocks_until_oldest_expires():
    clock = FakeClock()
    limiter = SlidingWindowRateLimiter(limit=3, window_sec=60, clock=clock)
    for _ in range(3):
        assert limiter.hit("1.2.3.4") is None
        clock.now += 10
    # Hits at t=1000, 1010, 1020; now t=1030 -> oldest frees at 1060.
    assert limiter.hit("1.2.3.4") == pytest.approx(30)
    clock.now = 1060.5
    assert limiter.hit("1.2.3.4") is None
    assert limiter.hit("1.2.3.4") is not None


def test_limits_are_per_key():
    limiter = SlidingWindowRateLimiter(limit=1, window_sec=60, clock=FakeClock())
    assert limiter.hit("a") is None
    assert limiter.hit("a") is not None
    assert limiter.hit("b") is None


def test_blocked_hits_do_not_extend_the_window():
    clock = FakeClock()
    limiter = SlidingWindowRateLimiter(limit=1, window_sec=10, clock=clock)
    limiter.hit("k")
    for _ in range(5):
        clock.now += 1
        assert limiter.hit("k") is not None
    clock.now = 1010.1
    assert limiter.hit("k") is None


# --- Endpoint integration ---


def _simulate():
    return client.post("/api/simulate", json={"code_a": FLAT, "opponent_house_bot": "UniformBot", "rounds": 1})


def test_simulate_returns_429_with_retry_after_after_30_requests(rate_limited, monkeypatch):
    # Skip the sandbox subprocess so 31 requests stay fast; the limiter runs before the handler.
    monkeypatch.setattr(main_module, "run_sandboxed_match", _instant_match)
    for i in range(30):
        assert _simulate().status_code == 200, i
    blocked = _simulate()
    assert blocked.status_code == 429
    retry = int(blocked.headers["Retry-After"])
    assert 1 <= retry <= 60
    assert "limit is 30 per 60 seconds" in blocked.json()["detail"]


def test_bot_writes_share_a_10_per_minute_budget(rate_limited, monkeypatch):
    monkeypatch.setattr(main_module, "check_bot_loads", lambda code, label="Bot": None)
    created = client.post("/api/bots", json={"name": "Budget0", "author": "Ada", "dorm": DORM, "code": FLAT})
    assert created.status_code == 201
    bot = created.json()
    for i in range(1, 6):
        r = client.post("/api/bots", json={"name": f"Budget{i}", "author": "Ada", "dorm": DORM, "code": FLAT})
        assert r.status_code == 201
    for _ in range(4):
        r = client.put(f"/api/bots/{bot['id']}", json={"code": FLAT, "commander_key": bot["commander_key"]})
        assert r.status_code == 200
    # 10 writes used: both POST and PUT are now blocked.
    put = client.put(f"/api/bots/{bot['id']}", json={"code": FLAT, "commander_key": bot["commander_key"]})
    post = client.post("/api/bots", json={"name": "Over", "author": "Ada", "dorm": DORM, "code": FLAT})
    assert put.status_code == 429 and post.status_code == 429
    assert "Retry-After" in put.headers


def test_ranked_matches_limited_to_20_per_minute(rate_limited, monkeypatch):
    limiter = main_module.ranked_match_limit.dependency.limiter
    for _ in range(20):
        limiter.hit("testclient")
    resp = client.post("/api/matches", json={"bot_a_id": 1, "bot_b_id": 2})
    assert resp.status_code == 429
    assert "ranked match" in resp.json()["detail"]


def test_read_endpoints_are_not_limited(rate_limited):
    for _ in range(50):
        assert client.get("/api/leaderboard").status_code == 200


def test_disabled_limiter_never_blocks(monkeypatch):
    monkeypatch.setattr(main_module, "run_sandboxed_match", _instant_match)
    for _ in range(35):
        assert _simulate().status_code == 200


# --- Client IP resolution ---


class _Req:
    def __init__(self, xff=None, host="10.0.0.1"):
        self.headers = {"x-forwarded-for": xff} if xff else {}
        self.client = type("C", (), {"host": host})()


def test_client_ip_ignores_forwarded_for_without_trusted_proxies(monkeypatch):
    monkeypatch.setattr(rate_limit, "TRUSTED_PROXIES", 0)
    assert rate_limit.client_ip(_Req("6.6.6.6", host="9.9.9.9")) == "9.9.9.9"


def test_client_ip_uses_hop_added_by_trusted_proxy(monkeypatch):
    monkeypatch.setattr(rate_limit, "TRUSTED_PROXIES", 1)
    # The client spoofed "6.6.6.6"; our proxy appended the real address last.
    assert rate_limit.client_ip(_Req("6.6.6.6, 203.0.113.7")) == "203.0.113.7"
    monkeypatch.setattr(rate_limit, "TRUSTED_PROXIES", 2)
    assert rate_limit.client_ip(_Req("6.6.6.6, 203.0.113.7, 10.1.1.1")) == "203.0.113.7"
    # Fewer hops than trusted proxies -> fall back to the socket peer.
    assert rate_limit.client_ip(_Req("203.0.113.7", host="10.0.0.1")) == "10.0.0.1"


def _instant_match(code_a, code_b, total_rounds=100, labels=("A", "B")):
    from engine.game import MatchResult

    return MatchResult("TIE", 0, 0, total_rounds, [[20] * 5] * total_rounds, [[20] * 5] * total_rounds)
