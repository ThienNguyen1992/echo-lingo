"""The model voice from speech-svc `POST /tts` (Adapter; research R4).

Only the sentence text, the voice and the speed are sent: nothing about the learner. A slow or
unreachable speech-svc becomes the same errors the rest of the service uses; the caller treats any
of them as "no model line" and carries on with the learner's own result.
"""

import httpx

from pronunciation_svc.errors import PronunciationError, timed_out
from pronunciation_svc.reference.port import Speed
from py_common import current_request_id
from py_common.correlation import REQUEST_ID_HEADER


def _unavailable() -> PronunciationError:
    return PronunciationError(503, "UPSTREAM_UNAVAILABLE", "The model voice is not available")


# Adapter pattern (https://refactoring.guru/design-patterns/adapter):
# speech-svc's `/tts` over HTTP becomes the small `ReferenceAudio`
# port; its errors become this service's codes.
class HttpReferenceAudio:
    def __init__(
        self,
        base_url: str,
        voice: str,
        timeout_sec: float,
        client: httpx.AsyncClient | None = None,
    ) -> None:
        self._url = f"{base_url.rstrip('/')}/tts"
        self._voice = voice
        self._timeout = timeout_sec
        self._client = client or httpx.AsyncClient()

    async def fetch(self, text: str, speed: Speed) -> bytes:
        headers = {}
        if request_id := current_request_id():
            headers[REQUEST_ID_HEADER] = request_id
        try:
            response = await self._client.post(
                self._url,
                json={"text": text, "voice": self._voice, "speed": speed},
                headers=headers,
                timeout=self._timeout,
            )
        except httpx.TimeoutException:
            raise timed_out() from None
        except httpx.HTTPError:
            raise _unavailable() from None
        if response.status_code != 200 or not response.content:
            raise _unavailable()
        return response.content

    async def aclose(self) -> None:
        await self._client.aclose()
