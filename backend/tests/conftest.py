import pytest
from api import rate_limit


@pytest.fixture(autouse=True)
def _rate_limits_off_by_default(monkeypatch):
    """Keep suites that make many requests from tripping per-IP limits.

    Tests that exercise limiting opt back in with the `rate_limited` fixture.
    """
    monkeypatch.setattr(rate_limit, "ENABLED", False)
    rate_limit.reset_all()
    yield
    rate_limit.reset_all()


@pytest.fixture
def rate_limited(monkeypatch):
    monkeypatch.setattr(rate_limit, "ENABLED", True)
    rate_limit.reset_all()


@pytest.fixture
def isolated_db(tmp_path, monkeypatch):
    """Point FastAPI at a fresh temporary SQLite database."""
    import api.main as main_module
    from db.database import init_db

    test_db = tmp_path / "test_blotto.db"
    init_db(test_db)
    monkeypatch.setattr(main_module, "DB_PATH", test_db)
    return test_db
