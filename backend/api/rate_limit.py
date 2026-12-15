"""In-memory, per-IP sliding-window rate limiting for compute-heavy and write endpoints.

State lives in this process only: with several uvicorn workers each worker keeps its own
counts, so the effective limit is (limit x workers). That's acceptable for protecting
sandbox CPU; use a shared store (e.g. Redis) if exact global limits are ever needed.

Configuration (environment variables):
    BLOTTO_RATE_LIMIT=0        disable limiting entirely (default: enabled)
    BLOTTO_TRUSTED_PROXIES=N   number of reverse proxies in front of the API (default: 0).
        With N > 0 the client IP is read from X-Forwarded-For, N entries from the right:
        the address recorded by the outermost trusted proxy. Entries further left are
        written by the client and can be spoofed, so the first hop is never trusted.
"""

import math
import os
import threading
import time
from collections import deque
from collections.abc import Callable

from fastapi import HTTPException, Request

ENABLED = os.environ.get("BLOTTO_RATE_LIMIT", "1") != "0"
TRUSTED_PROXIES = max(0, int(os.environ.get("BLOTTO_TRUSTED_PROXIES", "0") or 0))

# Sweep idle keys every this many calls so memory stays bounded under many distinct IPs.
_SWEEP_EVERY = 1024


class SlidingWindowRateLimiter:
    """Allows at most `limit` hits per `window_sec` for each key, over a sliding window."""

    def __init__(self, limit: int, window_sec: float, clock: Callable[[], float] = time.monotonic):
        self.limit = limit
        self.window_sec = window_sec
        self._clock = clock
        self._hits: dict[str, deque[float]] = {}
        self._lock = threading.Lock()
        self._calls = 0

    def hit(self, key: str) -> float | None:
        """Records a hit. Returns None if allowed, else seconds until the next hit is allowed."""
        now = self._clock()
        cutoff = now - self.window_sec
        with self._lock:
            self._calls += 1
            if self._calls % _SWEEP_EVERY == 0:
                self._sweep(cutoff)

            hits = self._hits.setdefault(key, deque())
            while hits and hits[0] <= cutoff:
                hits.popleft()
            if len(hits) >= self.limit:
                return hits[0] + self.window_sec - now
            hits.append(now)
            return None

    def reset(self) -> None:
        with self._lock:
            self._hits.clear()

    def _sweep(self, cutoff: float) -> None:
        for key in [k for k, h in self._hits.items() if not h or h[-1] <= cutoff]:
            del self._hits[key]


def client_ip(request: Request) -> str:
    if TRUSTED_PROXIES:
        hops = [h.strip() for h in request.headers.get("x-forwarded-for", "").split(",") if h.strip()]
        if len(hops) >= TRUSTED_PROXIES:
            return hops[-TRUSTED_PROXIES]
    return request.client.host if request.client else "unknown"


_limiters: list[SlidingWindowRateLimiter] = []


def reset_all() -> None:
    """Clears every limiter's history (used by tests)."""
    for limiter in _limiters:
        limiter.reset()


def rate_limit(limit: int, window_sec: float, action: str):
    """Builds a FastAPI dependency enforcing `limit` requests per `window_sec` per client IP.

    Endpoints that share one dependency instance share one budget.
    """
    limiter = SlidingWindowRateLimiter(limit, window_sec)
    _limiters.append(limiter)

    def dependency(request: Request) -> None:
        if not ENABLED:
            return
        retry_after = limiter.hit(client_ip(request))
        if retry_after is not None:
            seconds = max(1, math.ceil(retry_after))
            raise HTTPException(
                status_code=429,
                detail=(
                    f"Too many {action} requests: limit is {limit} per {int(window_sec)} seconds. "
                    f"Please wait {seconds}s and try again."
                ),
                headers={"Retry-After": str(seconds)},
            )

    dependency.limiter = limiter  # type: ignore[attr-defined]
    return dependency
