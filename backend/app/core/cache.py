"""
Redis Cache Layer with Bounded In-Memory Fallback

Async Redis cache with graceful fallback and automatic retry cooldown:
when Redis is not configured or temporarily unavailable, a bounded in-process
TTL dictionary serves cache reads/writes so hot endpoints stay fast without
hammering MongoDB.
"""

from __future__ import annotations

import fnmatch
import json
import logging
import os
import time
from typing import Any

logger = logging.getLogger("iesa_backend")

_redis_client = None
_last_retry_at: float = 0.0
_RETRY_COOLDOWN_SECONDS = 60.0

_MEM_MAX_KEYS = 512
_mem_cache: dict[str, tuple[float, Any]] = {}

_stats = {
    "hits": 0,
    "misses": 0,
    "sets": 0,
    "deletes": 0,
    "errors": 0,
}


def _mem_prune(now: float) -> None:
    """Drop expired entries; if still at capacity, evict the soonest-expiring keys."""
    expired = [k for k, (exp, _) in _mem_cache.items() if now >= exp]
    for k in expired:
        _mem_cache.pop(k, None)
    if len(_mem_cache) >= _MEM_MAX_KEYS:
        by_exp = sorted(_mem_cache.items(), key=lambda kv: kv[1][0])
        for k, _ in by_exp[: max(1, len(_mem_cache) - _MEM_MAX_KEYS + 1)]:
            _mem_cache.pop(k, None)


async def _get_redis():
    """Lazy-init an async Redis client with retry cooldown on failure."""
    global _redis_client, _last_retry_at

    if _redis_client is not None:
        return _redis_client

    redis_url = os.getenv("REDIS_URL")
    if not redis_url:
        return None

    now = time.monotonic()
    if _last_retry_at > 0 and (now - _last_retry_at) < _RETRY_COOLDOWN_SECONDS:
        return None
    _last_retry_at = now

    try:
        import redis.asyncio as aioredis  # type: ignore[import-untyped]

        client = aioredis.from_url(
            redis_url,
            decode_responses=True,
            socket_connect_timeout=2,
            socket_timeout=2,
        )
        await client.ping()
        _redis_client = client
        logger.info("Cache: connected to Redis.")
        return _redis_client
    except Exception as exc:
        logger.warning(
            "Cache: Redis unavailable (%s). Using in-memory fallback for %ds.",
            exc,
            int(_RETRY_COOLDOWN_SECONDS),
        )
        _redis_client = None
        return None


CACHE_PREFIX = "iesa:"


async def cache_get(key: str) -> Any | None:
    """Fetch a cached value from Redis or bounded in-memory TTL cache."""
    r = await _get_redis()
    if r is None:
        now = time.monotonic()
        entry = _mem_cache.get(key)
        if entry is not None:
            expires_at, value = entry
            if now < expires_at:
                _stats["hits"] += 1
                return value
            _mem_cache.pop(key, None)
        _stats["misses"] += 1
        return None
    try:
        raw = await r.get(f"{CACHE_PREFIX}{key}")
        if raw is None:
            _stats["misses"] += 1
            return None
        _stats["hits"] += 1
        return json.loads(raw)
    except Exception:
        _stats["errors"] += 1
        _stats["misses"] += 1
        return None


async def cache_set(key: str, value: Any, ttl: int = 60) -> None:
    """Store *value* (JSON-serialisable) with a TTL in seconds."""
    r = await _get_redis()
    if r is None:
        now = time.monotonic()
        if len(_mem_cache) >= _MEM_MAX_KEYS:
            _mem_prune(now)
        _mem_cache[key] = (now + max(1, ttl), value)
        _stats["sets"] += 1
        return
    try:
        await r.set(f"{CACHE_PREFIX}{key}", json.dumps(value, default=str), ex=ttl)
        _stats["sets"] += 1
    except Exception:
        _stats["errors"] += 1


async def cache_delete(key: str) -> None:
    """Evict a single cache key from Redis and in-memory fallback."""
    _mem_cache.pop(key, None)
    r = await _get_redis()
    if r is None:
        _stats["deletes"] += 1
        return
    try:
        await r.delete(f"{CACHE_PREFIX}{key}")
        _stats["deletes"] += 1
    except Exception:
        _stats["errors"] += 1


async def cache_delete_pattern(pattern: str) -> None:
    """Evict all keys matching a glob pattern (e.g. ``admin_stats*``)."""
    matched_mem = [k for k in list(_mem_cache.keys()) if fnmatch.fnmatch(k, pattern)]
    for k in matched_mem:
        _mem_cache.pop(k, None)
    if matched_mem:
        _stats["deletes"] += len(matched_mem)

    r = await _get_redis()
    if r is None:
        return
    try:
        full = f"{CACHE_PREFIX}{pattern}"
        async for k in r.scan_iter(match=full, count=100):
            await r.delete(k)
            _stats["deletes"] += 1
    except Exception:
        _stats["errors"] += 1


async def get_cache_health() -> dict[str, Any]:
    """Return live cache connectivity, latency, memory, and hit-rate metrics."""
    configured = bool(os.getenv("REDIS_URL"))
    total_reads = _stats["hits"] + _stats["misses"]
    hit_rate = round((_stats["hits"] / total_reads) * 100, 1) if total_reads > 0 else 0.0

    # Opportunistically clean expired keys for accurate count
    _mem_prune(time.monotonic())

    base: dict[str, Any] = {
        "configured": configured,
        "hits": _stats["hits"],
        "misses": _stats["misses"],
        "hit_rate_pct": hit_rate,
        "sets": _stats["sets"],
        "errors": _stats["errors"],
    }

    if not configured:
        return {
            **base,
            "status": "healthy",
            "mode": "memory (in-process)",
            "keys_count": len(_mem_cache),
        }

    r = await _get_redis()
    if r is None:
        return {
            **base,
            "status": "degraded",
            "mode": "memory fallback (Redis unreachable)",
            "keys_count": len(_mem_cache),
        }

    try:
        t0 = time.monotonic()
        await r.ping()
        latency_ms = round((time.monotonic() - t0) * 1000, 1)
        info = await r.info(section="memory")
        keys_count = 0
        try:
            async for _ in r.scan_iter(match=f"{CACHE_PREFIX}*", count=200):
                keys_count += 1
                if keys_count >= 5000:
                    break
        except Exception:
            keys_count = -1

        return {
            **base,
            "status": "healthy",
            "mode": "redis",
            "latency_ms": latency_ms,
            "keys_count": keys_count,
            "used_memory_human": info.get("used_memory_human"),
        }
    except Exception as exc:
        _stats["errors"] += 1
        return {**base, "status": "unhealthy", "mode": "error", "error": str(exc)[:120]}
