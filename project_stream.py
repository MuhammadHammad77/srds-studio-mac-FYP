import asyncio
from contextvars import ContextVar
import json
import logging

MEDIA_TYPE = b"application/x-ndjson"
publisher = ContextVar("project_progress", default=None)
logger = logging.getLogger(__name__)


def report_progress(message):
    callback = publisher.get()
    if callback is not None:
        callback({"type": "progress", "message": message})


class ProjectStream:
    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        accepts = dict(scope.get("headers", ())).get(b"accept", b"")
        path = scope.get("path", "")
        if (scope["type"] != "http" or scope.get("method") != "POST" or MEDIA_TYPE not in accepts
                or not (path == "/api/projects" or path.startswith("/api/projects/"))):
            return await self.app(scope, receive, send)

        queue = asyncio.Queue()
        loop = asyncio.get_running_loop()
        status = 500
        chunks = []

        def publish(event):
            loop.call_soon_threadsafe(queue.put_nowait, event)

        async def capture(message):
            nonlocal status
            if message["type"] == "http.response.start":
                status = message["status"]
            elif message["type"] == "http.response.body":
                chunks.append(message.get("body", b""))

        async def run():
            token = publisher.set(publish)
            try:
                await self.app(scope, receive, capture)
                data = json.loads(b"".join(chunks))
                publish({"type": "result" if status < 400 else "error", "status": status, "data": data})
            except Exception:
                logger.exception("Project stream failed")
                publish({"type": "error", "status": 500, "data": {"detail": "The operation could not be completed."}})
            finally:
                publisher.reset(token)

        await send({
            "type": "http.response.start", "status": 200,
            "headers": [(b"content-type", MEDIA_TYPE), (b"cache-control", b"no-store"), (b"x-accel-buffering", b"no")],
        })
        worker = asyncio.create_task(run())
        try:
            while True:
                event = await queue.get()
                done = event["type"] != "progress"
                await send({
                    "type": "http.response.body",
                    "body": (json.dumps(event) + "\n").encode(),
                    "more_body": not done,
                })
                if done:
                    break
        finally:
            await worker
