"""PostgreSQL storage for Robo Minik. Conversation text stays in the browser."""
import hashlib
import hmac
import os
import re
import secrets
import time
import unicodedata
from http.cookies import SimpleCookie
from threading import Lock
import psycopg
import certifi
from psycopg.rows import dict_row

TTL = 180 * 86400
COOKIE = "__Host-robo_session"
DDL = (
    """CREATE TABLE IF NOT EXISTS users (
       uid TEXT PRIMARY KEY, name TEXT NOT NULL, canonical TEXT UNIQUE NOT NULL,
       salt BYTEA NOT NULL, digest BYTEA NOT NULL, recovery BYTEA NOT NULL,
       chatkey TEXT NOT NULL, created BIGINT NOT NULL,
       first_name TEXT NOT NULL, last_name TEXT NOT NULL)""",
    """CREATE TABLE IF NOT EXISTS sessions (
       token BYTEA PRIMARY KEY, uid TEXT NOT NULL REFERENCES users(uid), expires BIGINT NOT NULL)""",
    "CREATE INDEX IF NOT EXISTS session_owner ON sessions(uid)",
    "CREATE TABLE IF NOT EXISTS failures (bucket TEXT PRIMARY KEY, count INTEGER, until_time BIGINT)",
    "CREATE TABLE IF NOT EXISTS teacher (id INTEGER PRIMARY KEY, salt BYTEA NOT NULL, digest BYTEA NOT NULL)"
)
_ready = False
_setup_lock = Lock()


def connect():
    url = os.getenv("DATABASE_URL", "")
    if not url:
        raise OSError("Database is not configured")
    return psycopg.connect(url, sslmode="verify-full", sslrootcert=certifi.where(),
                           row_factory=dict_row, connect_timeout=12, prepare_threshold=None)


def setup():
    global _ready
    with _setup_lock:
        if _ready:
            return
        with connect() as db:
            db.execute("SELECT pg_advisory_xact_lock(73152901)")
            db.execute("CREATE SCHEMA IF NOT EXISTS robo")
            db.execute("SET LOCAL search_path = robo")
            for command in DDL:
                db.execute(command)
            # Only an explicit change to the deployment secret overrides a panel edit.
            db.execute("ALTER TABLE teacher ADD COLUMN IF NOT EXISTS config_salt BYTEA")
            db.execute("ALTER TABLE teacher ADD COLUMN IF NOT EXISTS config_digest BYTEA")
            previous = db.execute("SELECT config_salt, config_digest FROM teacher WHERE id=1").fetchone()
            initial = os.environ.get("ROBO_ADMIN_CODE", "")
            if len(initial) < 12 or initial == os.getenv("ROBO_ACCESS_CODE"):
                raise OSError("Configure a separate admin code")
            if (not previous or not previous["config_salt"] or not previous["config_digest"]
                    or not hmac.compare_digest(previous["config_digest"],
                                               password_hash(initial, previous["config_salt"]))):
                update_admin(db, initial)
                config_salt = secrets.token_bytes(16)
                db.execute("UPDATE teacher SET config_salt=%s,config_digest=%s WHERE id=1",
                           (config_salt, password_hash(initial, config_salt)))
                db.execute("DELETE FROM failures WHERE bucket='admin'")
        _ready = True


def person_name(value):
    value = " ".join(unicodedata.normalize("NFC", value).split())
    if (not 1 <= len(value) <= 60 or not any(c.isalpha() for c in value)
            or any(not (c.isalpha() or c in " -'’" or unicodedata.category(c) == "Mn") for c in value)):
        return ""
    return value


def digest(value):
    return hashlib.sha256(value.encode()).digest()


def password_hash(value, salt):
    return hashlib.pbkdf2_hmac("sha256", value.encode(), salt, 600000)


def update_admin(db, password):
    salt = secrets.token_bytes(16)
    db.execute("""INSERT INTO teacher(id,salt,digest) VALUES(1,%s,%s) ON CONFLICT(id)
                  DO UPDATE SET salt=EXCLUDED.salt,digest=EXCLUDED.digest""",
               (salt, password_hash(password, salt)))


def valid_code(db, kind, value):
    if kind == "ogretmen":
        teacher = db.execute("SELECT salt,digest FROM teacher WHERE id=1").fetchone()
        return hmac.compare_digest(teacher["digest"], password_hash(value, teacher["salt"]))
    expected = os.getenv("ROBO_ACCESS_CODE", "").encode()
    return bool(expected) and hmac.compare_digest(expected, value.encode())


def cookie(token):
    return f"{COOKIE}={token}; Secure; HttpOnly; SameSite=Lax; Path=/; Max-Age={TTL if token else 0}"


def token_id(env):
    jar = SimpleCookie()
    jar.load(env.get("HTTP_COOKIE", ""))
    return digest(jar[COOKIE].value if COOKIE in jar else "")


def current(db, env):
    return db.execute("""SELECT u.* FROM users u JOIN sessions s ON s.uid=u.uid
                         WHERE s.token=%s AND s.expires>%s""", (token_id(env), time.time())).fetchone()


def account_data(row):
    return dict(id=row["uid"], name=row["name"], key=row["chatkey"],
                demo=not bool(os.getenv("EVREN_API_KEY", "").strip()))


def dispatch(env, data):
    setup()
    with connect() as db:
        db.execute("SET LOCAL search_path = robo")
        db.execute("SET LOCAL lock_timeout = '7s'")
        db.execute("SELECT pg_advisory_xact_lock(73152902)")
        return handle(db, env, data)


def handle(db, env, data):
    action = env["PATH_INFO"].split("/")[-1]
    now = int(time.time())
    db.execute("DELETE FROM sessions WHERE expires<=%s", (now,))
    db.execute("DELETE FROM failures WHERE until_time<=%s", (now,))
    token = token_id(env)
    user = current(db, env)
    unauthorized = (401, {"error": "Oturumun kapandı. Tekrar giriş yap."}, None)
    if action == "logout":
        db.execute("DELETE FROM sessions WHERE token=%s", (token,))
        return 200, {}, cookie("")
    if action == "session":
        if not user:
            return 200, {"guest": True}, cookie("")
        db.execute("UPDATE sessions SET expires=%s WHERE token=%s", (now+TTL, token))
        return 200, account_data(user), cookie(SimpleCookie(env["HTTP_COOKIE"])[COOKIE].value)
    if action == "chat":
        if not user or user["uid"] != env.get("HTTP_X_ROBO_USER"):
            return unauthorized
        return 200, {}, None
    staff = {"admin", "admin-password", "student-password", "student-update", "student-delete"}
    if action not in staff | {"register", "login", "reset", "password"}:
        return 404, {"error": "Bilinmeyen işlem."}, None

    def fail(message, status=400):
        return status, {"error": message}, None

    name = unicodedata.normalize("NFC", data.get("name", "").strip())
    canonical = name.replace("İ", "i").replace("I", "ı").casefold()
    if action == "password":
        if not user or data.get("id") != user["uid"]:
            return unauthorized
        canonical = user["canonical"]
    bucket = "admin" if action in staff else ("signup" if action == "register" else "user:" + canonical)
    count = db.execute("SELECT count FROM failures WHERE bucket=%s", (bucket,)).fetchone()
    if count and count["count"] >= 8:
        return fail("Çok fazla deneme yapıldı. 5 dakika sonra tekrar dene.", 429)

    def denied(message):
        db.execute("""INSERT INTO failures VALUES(%s,1,%s) ON CONFLICT(bucket)
                    DO UPDATE SET count=failures.count+1""", (bucket, now+300))
        return fail(message, 403)

    if action in staff:
        if not valid_code(db, "ogretmen", data.get("code", "")):
            return denied("Yönetici kodu geçersiz.")
        db.execute("DELETE FROM failures WHERE bucket=%s", (bucket,))
        if action == "admin-password":
            new = data.get("password", "")
            if not 12 <= len(new) <= 128 or new != new.strip():
                return fail("Yeni kod 12–128 karakter olmalı. Başında veya sonunda boşluk bırakma.")
            if new != data.get("confirm"):
                return fail("Yeni kodlar eşleşmiyor.")
            if new == data["code"] or valid_code(db, "sinif", new):
                return fail("Mevcut koddan ve sınıf kodundan farklı bir kod seç.")
            update_admin(db, new)
            return 200, {"changed": True}, None
        if action.startswith("student-"):
            target = db.execute("SELECT uid,name,canonical FROM users WHERE uid=%s",
                                (data.get("id", ""),)).fetchone()
            if not target or target["name"] != name:
                return fail("Kayıt silinmiş veya değişmiş. Listeyi yeniden aç.", 404)
            uid = target["uid"]
        if action == "student-update":
            first = person_name(data.get("first_name", ""))
            last = person_name(data.get("last_name", ""))
            new_name = unicodedata.normalize("NFC", data.get("username", "").strip())
            if not first or not last:
                return fail("Geçerli bir ad ve soyad yaz.")
            if not re.fullmatch(r"[a-zA-ZçÇğĞıİöÖşŞüÜ0-9_.-]{3,24}", new_name):
                return fail("Kullanıcı adı 3–24 karakter olmalı. Harf, rakam, nokta, tire veya alt çizgi kullan.")
            new_id = new_name.replace("İ", "i").replace("I", "ı").casefold()
            if db.execute("SELECT uid FROM users WHERE canonical=%s AND uid<>%s", (new_id, uid)).fetchone():
                return fail("Bu kullanıcı adı başka bir öğrenciye ait.", 409)
            db.execute("UPDATE users SET first_name=%s,last_name=%s,name=%s,canonical=%s WHERE uid=%s",
                       (first, last, new_name, new_id, uid))
            if new_id != target["canonical"]:
                db.execute("DELETE FROM failures WHERE bucket=%s", ("user:" + target["canonical"],))
        if action == "student-delete":
            if data.get("confirm") != target["name"]:
                return fail("Silmek için öğrencinin kullanıcı adını aynen yaz.")
            db.execute("DELETE FROM sessions WHERE uid=%s", (uid,))
            db.execute("DELETE FROM failures WHERE bucket=%s", ("user:" + target["canonical"],))
            db.execute("DELETE FROM users WHERE uid=%s", (uid,))
        if action == "student-password":
            new = data.get("password", "")
            if not 6 <= len(new.strip()) <= 256:
                return fail("Yeni şifre en az 6 karakter olmalı.")
            if new != data.get("confirm"):
                return fail("Yeni şifreler eşleşmiyor.")
            if new == data["code"]:
                return fail("Yönetici kodunu öğrenci şifresi olarak kullanma.")
            salt = secrets.token_bytes(16)
            db.execute("UPDATE users SET salt=%s,digest=%s WHERE uid=%s",
                       (salt, password_hash(new, salt), target["uid"]))
            db.execute("DELETE FROM sessions WHERE uid=%s", (target["uid"],))
            db.execute("DELETE FROM failures WHERE bucket=%s", ("user:" + target["canonical"],))
            return 200, {"changed": True}, None
        rows = db.execute("SELECT uid,name,first_name,last_name,created FROM users ORDER BY created DESC, name")
        return 200, {"users": [dict(r) for r in rows]}, None
    if action != "password" and not re.fullmatch(r"[a-zA-ZçÇğĞıİöÖşŞüÜ0-9_.-]{3,24}", name):
        return fail("Kullanıcı adı 3–24 karakter olmalı. Harf, rakam, nokta, tire veya alt çizgi kullan.")
    password = data.get("password", "")
    if not 6 <= len(password.strip()) <= 256:
        return fail("Şifre 6–256 karakter olmalı.")
    row = db.execute("SELECT * FROM users WHERE canonical=%s", (canonical,)).fetchone()
    code = data.get("code", "").strip()
    extra = {}
    if action == "register":
        if not valid_code(db, "sinif", code):
            return denied("Öğretmeninin verdiği güvenlik kodunu kontrol et.")
        if row:
            return fail("Bu kullanıcı adı alınmış. Başka bir ad seç veya giriş yap.", 409)
        first = person_name(data.get("first_name", ""))
        last = person_name(data.get("last_name", ""))
        if not first or not last:
            return fail("Adını ve soyadını harflerle yaz. Her alan en fazla 60 karakter olabilir.")
        uid = secrets.token_hex(16)
        salt = secrets.token_bytes(16)
        recovery = secrets.token_urlsafe(18)
        db.execute("""INSERT INTO users(uid,name,canonical,salt,digest,recovery,chatkey,created,first_name,last_name)
                      VALUES(%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)""",
                   (uid, name, canonical, salt, password_hash(password, salt), digest(recovery),
                    secrets.token_hex(32), now, first, last))
        extra["recovery"] = recovery
    elif action == "login":
        check = password_hash(password, row["salt"] if row else bytes(16))
        if not row or not hmac.compare_digest(check, row["digest"]):
            return denied("Kullanıcı adı veya şifre yanlış.")
        uid = row["uid"]
    else:
        if action == "reset":
            if not row or not hmac.compare_digest(digest(code), row["recovery"]):
                return denied("Kullanıcı adı veya kişisel kurtarma kodu yanlış.")
            recovery = secrets.token_urlsafe(18)
            extra["recovery"] = recovery
            recovery_hash = digest(recovery)
        else:
            if not hmac.compare_digest(password_hash(data.get("current", ""), row["salt"]), row["digest"]):
                return denied("Mevcut şifre yanlış.")
            recovery_hash = row["recovery"]
        uid = row["uid"]
        salt = secrets.token_bytes(16)
        db.execute("UPDATE users SET salt=%s,digest=%s,recovery=%s WHERE uid=%s",
                   (salt, password_hash(password, salt), recovery_hash, uid))
        db.execute("DELETE FROM sessions WHERE uid=%s", (uid,))
    db.execute("DELETE FROM failures WHERE bucket=%s", (bucket,))
    db.execute("DELETE FROM sessions WHERE token=%s", (token,))
    new_token = secrets.token_urlsafe(32)
    db.execute("INSERT INTO sessions VALUES(%s,%s,%s)", (digest(new_token), uid, now+TTL))
    account = db.execute("SELECT * FROM users WHERE uid=%s", (uid,)).fetchone()
    return 200, {**account_data(account), **extra}, cookie(new_token)
