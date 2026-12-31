"""Pre-parsing ASGI Request Body Size Limit Middleware (Phase 6).

Mitigates oversized multipart upload DoS and limits unnecessary Starlette
``SpooledTemporaryFile`` disk spooling by rejecting requests exceeding
``max_body_bytes`` BEFORE Starlette's ``MultiPartParser`` buffers the body:
1. Fast-fails immediately when the HTTP ``Content-Length`` header exceeds the cap.
2. Wraps the ASGI ``receive`` channel to count wire bytes on chunked uploads
   (without ``Content-Length``) and aborts immediately once the ceiling is crossed.
"""

from __future__ import annotations

import json
import logging
from typing import Any, Awaitable, Callable, MutableMapping

from backend.api.config import DEFAULT_PROBLEM_TYPE_BASE_URI
from backend.api.schemas.problem import PROBLEM_JSON_MEDIA_TYPE

logger = logging.getLogger("medcrypt.api.middleware")

ASGIApp = Callable[
    [
        MutableMapping[str, Any],
        Callable[[], Awaitable[MutableMapping[str, Any]]],
        Callable[[MutableMapping[str, Any]], Awaitable[None]],
    ],
    Awaitable[None],
]


class _RequestBodyTooLarge(Exception):
    """Internal signal raised when streamed ASGI request bytes exceed the limit."""


class RequestBodySizeLimitMiddleware:
    """Pure ASGI middleware enforcing a hard pre-parsing HTTP body size cap."""

    def __init__(
        self,
        app: ASGIApp,
        *,
        max_body_bytes: int,
        problem_type_base_uri: str = DEFAULT_PROBLEM_TYPE_BASE_URI,
    ) -> None:
        if isinstance(max_body_bytes, bool) or max_body_bytes <= 0:
            raise ValueError("max_body_bytes must be a positive integer.")
        self.app = app
        self.max_body_bytes = int(max_body_bytes)
        self.problem_type_base_uri = problem_type_base_uri.rstrip("/")

    async def _send_rfc7807_413(
        self,
        send: Callable[[MutableMapping[str, Any]], Awaitable[None]],
        path: str,
    ) -> None:
        payload = {
            "type": f"{self.problem_type_base_uri}/payload-too-large",
            "title": "Ukuran Permintaan Terlampaui",
            "status": 413,
            "detail": (
                "Ukuran body permintaan melebihi batas maksimum yang diizinkan "
                "sebelum pemrosesan multipart."
            ),
            "instance": path,
        }
        body = json.dumps(payload).encode("utf-8")
        await send(
            {
                "type": "http.response.start",
                "status": 413,
                "headers": [
                    (b"content-type", PROBLEM_JSON_MEDIA_TYPE.encode("ascii")),
                    (b"content-length", str(len(body)).encode("ascii")),
                    (b"cache-control", b"no-store"),
                    (b"pragma", b"no-cache"),
                ],
            }
        )
        await send({"type": "http.response.body", "body": body, "more_body": False})

    async def __call__(
        self,
        scope: MutableMapping[str, Any],
        receive: Callable[[], Awaitable[MutableMapping[str, Any]]],
        send: Callable[[MutableMapping[str, Any]], Awaitable[None]],
    ) -> None:
        if scope.get("type") != "http":
            await self.app(scope, receive, send)
            return

        path = str(scope.get("path", "/"))
        headers = dict(scope.get("headers", ()))
        raw_cl = headers.get(b"content-length")
        if raw_cl is not None:
            try:
                declared = int(raw_cl.decode("ascii").strip())
            except (UnicodeDecodeError, ValueError):
                declared = -1
            if declared > self.max_body_bytes:
                logger.warning(
                    "Rejected oversized request via Content-Length pre-check: path=%s",
                    path,
                )
                await self._send_rfc7807_413(send, path)
                return

        bytes_received = 0
        response_started = False

        async def guarded_receive() -> MutableMapping[str, Any]:
            nonlocal bytes_received
            message = await receive()
            if message.get("type") == "http.request":
                chunk = message.get("body", b"")
                bytes_received += len(chunk)
                if bytes_received > self.max_body_bytes:
                    raise _RequestBodyTooLarge()
            return message

        async def tracked_send(message: MutableMapping[str, Any]) -> None:
            nonlocal response_started
            if message.get("type") == "http.response.start":
                response_started = True
            await send(message)

        try:
            await self.app(scope, guarded_receive, tracked_send)
        except _RequestBodyTooLarge:
            logger.warning(
                "Rejected oversized streamed request before full parsing: path=%s",
                path,
            )
            if not response_started:
                await self._send_rfc7807_413(send, path)
