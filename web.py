"""Robo Minik's web entry point for Render."""

import hmac
import json
import os
from pathlib import Path
from threading import BoundedSemaphore

from evren import ChatError, answer

ROOT = Path(__file__).resolve().parent
FILES = {
    "/manifest.webmanifest": ("manifest.webmanifest", "application/manifest+json"),
    "/sw.js": ("sw.js", "text/javascript; charset=utf-8"),
    "/robo-180.png": ("robo-180.png", "image/png"),
    "/robo-192.png": ("robo-192.png", "image/png"),
    "/robo-512.png": ("robo-512.png", "image/png"),
    "/": ("index.html", "text/html; charset=utf-8"),
    "/app.js": ("app.js", "text/javascript; charset=utf-8"),
    "/style.css": ("style.css", "text/css; charset=utf-8"),
    "/robot.png": ("robot.png", "image/png"),
    "/arkaplan.png": ("arkaplan.png", "image/png"),
}
slots = BoundedSemaphore(2)


def response(start_response, status, content, content_type):
    start_response(status, [
        ("Content-Type", content_type),
        ("Content-Length", str(len(content))),
        ("Cache-Control", "no-store"),
        ("X-Content-Type-Options", "nosniff"),
        ("Content-Security-Policy", "default-src 'self'; frame-src https://www.openstreetmap.org; frame-ancestors 'none'; base-uri 'none'"),
    ])
    return [content]


def json_response(start_response, http_status, **content):
    return response(start_response, http_status, json.dumps(content, ensure_ascii=False).encode("utf-8"),
                    "application/json; charset=utf-8")


def chat(environ, start_response):
    expected = os.getenv("ROBO_ACCESS_CODE", "").encode("utf-8")
    if not expected and os.getenv("RENDER") == "true":
        return json_response(start_response, "503 Service Unavailable", error="Sohbet erişimi henüz ayarlanmamış.")
    received = environ.get("HTTP_X_ROBO_ACCESS_CODE", "").encode("latin-1")
    if expected and not hmac.compare_digest(expected, received):
        return json_response(start_response, "403 Forbidden", error="Erişim kodunu kontrol edin.")
    if environ["PATH_INFO"] == "/api/check-access":
        return json_response(start_response, "200 OK", verified=True)
    if environ.get("CONTENT_TYPE", "").split(";")[0].strip().lower() != "application/json":
        return json_response(start_response, "415 Unsupported Media Type", error="Mesaj biçimi geçersiz.")

    try:
        size = int(environ.get("CONTENT_LENGTH") or 0)
        if not 0 < size <= 300_000:
            raise ValueError
        messages = json.loads(environ["wsgi.input"].read(size))["messages"]
        if not isinstance(messages, list) or not 1 <= len(messages) <= 9 or len(messages) % 2 == 0:
            raise ValueError
        for index, message in enumerate(messages):
            role = "assistant" if index % 2 else "user"
            content = message["content"]
            if message["role"] != role or not isinstance(content, str) or not content.strip() or len(content) > 8000:
                raise ValueError
    except (ValueError, TypeError, KeyError):
        return json_response(start_response, "400 Bad Request", error="Mesaj geçersiz veya çok uzun.")

    if not slots.acquire(blocking=False):
        return json_response(start_response, "429 Too Many Requests", error="Robo Minik meşgul. Biraz sonra deneyin.")
    try:
        return json_response(start_response, "200 OK", answer=answer(messages))
    except ChatError as error:
        return json_response(start_response, "502 Bad Gateway", error=str(error))
    finally:
        slots.release()


def app(environ, start_response):
    path = environ["PATH_INFO"]
    method = environ["REQUEST_METHOD"]
    if path in {"/api/chat", "/api/check-access"} and method == "POST":
        return chat(environ, start_response)
    if path == "/health" and method == "GET":
        return json_response(start_response, "200 OK", status="ok")
    if path == "/api/config" and method == "GET":
        return json_response(start_response, "200 OK", accessCode=bool(os.getenv("ROBO_ACCESS_CODE")))
    if method == "GET" and path in FILES:
        filename, content_type = FILES[path]
        return response(start_response, "200 OK", (ROOT / filename).read_bytes(), content_type)
    return json_response(start_response, "404 Not Found", error="Sayfa bulunamadı.")


if __name__ == "__main__":
    from wsgiref.simple_server import make_server

    with make_server("127.0.0.1", int(os.getenv("PORT", "8000")), app) as server:
        server.serve_forever()
