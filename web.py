"""Robo Minik's web entry point for Render."""

import accounts
import psycopg
from http import HTTPStatus
from http.cookies import CookieError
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


def response(start_response, status, content, content_type, cookie=None):
    start_response(status, [
        ("Content-Type", content_type),
        ("Content-Length", str(len(content))),
        ("Cache-Control", "no-store"),
        ("X-Content-Type-Options", "nosniff"),
        ("Content-Security-Policy", "default-src 'self'; frame-src https://www.openstreetmap.org; frame-ancestors 'none'; base-uri 'none'"),
    ] + ([("Set-Cookie", cookie)] if cookie else []))
    return [content]


def json_response(start_response, http_status, cookie=None, **content):
    return response(start_response, http_status, json.dumps(content, ensure_ascii=False).encode("utf-8"),
                    "application/json; charset=utf-8", cookie)


def chat(environ, start_response):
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
    host = os.getenv("RENDER_EXTERNAL_HOSTNAME") or "robo-minik.onrender.com"
    if path.startswith("/api/") and method == "POST":
        if (environ.get("HTTP_ORIGIN") != "https://" + host or
                environ.get("CONTENT_TYPE", "").split(";")[0] != "application/json"):
            return json_response(start_response, "403 Forbidden", error="Geçersiz istek.")
        try:
            data = {}
            if path != "/api/chat":
                size = int(environ.get("CONTENT_LENGTH") or 0)
                if not 0 < size <= 4096:
                    raise ValueError
                data = json.loads(environ["wsgi.input"].read(size))
                if not isinstance(data, dict) or any(not isinstance(v,str) or len(v)>256 or "\x00" in v for v in data.values()):
                    raise ValueError
            status, result, cookie = accounts.dispatch(environ, data)
        except (CookieError, ValueError, RecursionError):
            return json_response(start_response, "400 Bad Request", error="Geçersiz bilgiler.")
        except (OSError, psycopg.Error):
            return json_response(start_response, "503 Service Unavailable", error="Hesap hizmeti şu an kullanılamıyor. Biraz sonra tekrar dene.")
        if path == "/api/chat" and status == 200:
            return chat(environ, start_response)
        return json_response(start_response, f"{status} {HTTPStatus(status).phrase}", cookie, **result)
    if path == "/health" and method == "GET":
        try:
            accounts.setup()
        except (OSError, psycopg.Error) as err:
            cause = str(err).lower()
            markers = ("dns","not known","timeout","certificate","sslmode","channel binding",
                       "authentication","password","endpoint","permission","admin code","not configured",
                       "connection refused","ssl","network","unsupported","tenant","insecure","could not translate",
                       "unable to resolve","invalid connection","invalid uri","server closed","sasl","connection reset")
            hints = [marker for marker in markers if marker in cause]
            print("Storage check:", type(err).__name__, getattr(err, "sqlstate", None), hints, flush=True)
            return json_response(start_response, "503 Service Unavailable", status="not ready")
        return json_response(start_response, "200 OK", status="ok", version="accounts-1")
    if method == "GET" and path in FILES:
        filename, content_type = FILES[path]
        return response(start_response, "200 OK", (ROOT / filename).read_bytes(), content_type)
    return json_response(start_response, "404 Not Found", error="Sayfa bulunamadı.")



