import asyncio
from typing import Optional
import httpx

_CLIENT: Optional[httpx.AsyncClient] = None
_CLIENT_LOOP: Optional[asyncio.AbstractEventLoop] = None


def init_http_client() -> httpx.AsyncClient:
    global _CLIENT, _CLIENT_LOOP
    try:
        running_loop = asyncio.get_running_loop()
    except RuntimeError:
        running_loop = None

    if (
        _CLIENT is None
        or _CLIENT.is_closed
        or (_CLIENT_LOOP is not None and running_loop is not None and _CLIENT_LOOP is not running_loop)
    ):
        _CLIENT = httpx.AsyncClient(
            timeout=httpx.Timeout(12.0, connect=4.0),
            limits=httpx.Limits(max_connections=40, max_keepalive_connections=20),
        )
        _CLIENT_LOOP = running_loop
    return _CLIENT


async def close_http_client() -> None:
    global _CLIENT, _CLIENT_LOOP
    if _CLIENT is not None and not _CLIENT.is_closed:
        await _CLIENT.aclose()
    _CLIENT = None
    _CLIENT_LOOP = None


def get_http_client() -> httpx.AsyncClient:
    return init_http_client()
