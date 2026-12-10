"""EVREN's server-side chat client, shared by the desktop and web apps."""

import json
import os
from http.client import HTTPException, HTTPSConnection

HOST = "evren-llmapi.ssyz.org.tr"
PATH = "/v1/chat/completions"
SYSTEM_PROMPT = (
    "Sen Robo Minik, öğrencilerin sorularını yanıtlayan bir eğitim asistanısın. "
    "Türkçe, anlaşılır, kısa ve yaşa uygun yanıtlar ver. Bilmediğin şeyleri uydurma. "
    "Öğrencilerden kişisel bilgi isteme."
)
ERRORS = {
    401: "EVREN anahtarı doğrulanamadı.",
    402: "EVREN hesabındaki krediyi kontrol edin.",
    403: "EVREN erişim iznini ve kullanım koşulları onayını kontrol edin.",
    413: "Mesaj çok uzun. Metni kısaltıp yeniden deneyin.",
    429: "EVREN istek sınırına ulaşıldı. Biraz bekleyip yeniden deneyin.",
}


class ChatError(Exception):
    """A status message suitable for display without service details."""


def answer(messages):
    key = os.getenv("EVREN_API_KEY", "").strip()
    if not key:
        raise ChatError("EVREN anahtarı ayarlanmamış. EVREN_API_KEY ayarını kontrol edin.")

    model = os.getenv("EVREN_MODEL", "").strip() or "auto"
    payload = {
        "model": model,
        "messages": [{"role": "system", "content": SYSTEM_PROMPT}, *messages],
        "max_tokens": 2048,
        "stream": False,
    }
    connection = HTTPSConnection(HOST, timeout=50)
    try:
        connection.request("POST", PATH, json.dumps(payload, ensure_ascii=False).encode("utf-8"), {
            "X-API-Key": key,
            "Content-Type": "application/json",
            "Accept": "application/json",
        })
        with connection.getresponse() as response:
            if response.status != 200:
                raise ChatError(ERRORS.get(response.status, f"EVREN isteği tamamlanamadı (HTTP {response.status})."))
            data = json.loads(response.read())
        content = data["choices"][0]["message"]["content"]
        if not isinstance(content, str) or not content.strip():
            raise ValueError("empty EVREN reply")
        return content.strip()
    except TimeoutError as error:
        raise ChatError("EVREN zamanında yanıt vermedi. Yeniden deneyin.") from error
    except (OSError, HTTPException) as error:
        raise ChatError("EVREN bağlantısı kurulamadı. Biraz sonra yeniden deneyin.") from error
    except (ValueError, TypeError, KeyError, IndexError) as error:
        raise ChatError("EVREN'den görüntülenebilir bir yanıt gelmedi. Yeniden deneyin.") from error
    finally:
        connection.close()
