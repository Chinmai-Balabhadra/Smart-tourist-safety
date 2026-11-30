from collections import OrderedDict, deque
import math
from threading import Lock
import time
from typing import Deque, Tuple


class InMemoryLoginRateLimiter:
    """
    Bounded in-memory sliding-window rate limiter for login attempts.

    Academic prototype limitation: state lives inside a single backend worker
    process and resets on server restart (not shared across multi-worker deployments).
    """

    def __init__(
        self,
        max_attempts: int = 5,
        window_seconds: int = 60,
        max_tracked_keys: int = 2000,
    ) -> None:
        self.max_attempts = max_attempts
        self.window_seconds = window_seconds
        self.max_tracked_keys = max_tracked_keys
        self._attempts: OrderedDict[str, Deque[float]] = OrderedDict()
        self._lock = Lock()

    def _prune(self, dq: Deque[float], now: float) -> None:
        cutoff = now - self.window_seconds
        while dq and dq[0] <= cutoff:
            dq.popleft()

    def check_rate_limit(self, key: str) -> Tuple[bool, int]:
        """Return (allowed, retry_after_seconds)."""
        now = time.monotonic()
        with self._lock:
            dq = self._attempts.get(key)
            if dq is None:
                return True, 0
            self._prune(dq, now)
            if not dq:
                self._attempts.pop(key, None)
                return True, 0
            self._attempts.move_to_end(key)
            if len(dq) >= self.max_attempts:
                retry_after = max(1, math.ceil(self.window_seconds - (now - dq[0])))
                return False, retry_after
            return True, 0

    def record_failure(self, key: str) -> None:
        now = time.monotonic()
        with self._lock:
            dq = self._attempts.get(key)
            if dq is None:
                if len(self._attempts) >= self.max_tracked_keys:
                    self._attempts.popitem(last=False)
                dq = deque()
                self._attempts[key] = dq
            else:
                self._prune(dq, now)
                self._attempts.move_to_end(key)
            dq.append(now)

    def reset(self, key: str) -> None:
        with self._lock:
            self._attempts.pop(key, None)

    def clear_all(self) -> None:
        with self._lock:
            self._attempts.clear()


login_rate_limiter = InMemoryLoginRateLimiter()
