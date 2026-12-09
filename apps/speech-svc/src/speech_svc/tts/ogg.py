"""A tiny valid Ogg Opus stream of silence, built without any codec library.

Used by the fake engine (tests, CI) so they need neither a model nor ffmpeg. Browsers decode it
like any opus clip. Format: RFC 3533 (Ogg pages) and RFC 7845 (Opus in Ogg).
"""

import struct

_SERIAL = 0x45_43_48_4F  # "ECHO"
_OPUS_RATE = 48_000
_FRAME_SAMPLES = 960  # 20 ms at 48 kHz
_PRE_SKIP = 312
# An Opus packet of one silent CELT frame: TOC 0xF8 (CELT, full band, 20 ms, mono) + 2 bytes.
_SILENT_PACKET = bytes([0xF8, 0xFF, 0xFE])
_MAX_SEGMENTS = 255


def _crc_table() -> list[int]:
    table = []
    for byte in range(256):
        crc = byte << 24
        for _ in range(8):
            crc = (
                ((crc << 1) ^ 0x04C11DB7) & 0xFFFFFFFF
                if crc & 0x80000000
                else (crc << 1) & 0xFFFFFFFF
            )
        table.append(crc)
    return table


_CRC = _crc_table()


def _crc32(data: bytes) -> int:
    crc = 0
    for byte in data:
        crc = ((crc << 8) & 0xFFFFFFFF) ^ _CRC[((crc >> 24) & 0xFF) ^ byte]
    return crc


def _page(packets: list[bytes], *, header_type: int, granule: int, sequence: int) -> bytes:
    lacing = b"".join(bytes([len(packet)]) for packet in packets)  # every packet is < 255 bytes
    header = struct.pack(
        "<4sBBqIIIB", b"OggS", 0, header_type, granule, _SERIAL, sequence, 0, len(packets)
    )
    body = b"".join(packets)
    page = header + lacing + body
    crc = struct.pack("<I", _crc32(page))
    return page[:22] + crc + page[26:]


def silent_opus_ogg(duration_ms: int) -> tuple[bytes, int]:
    """Ogg Opus of silence, at least one frame long. Returns (bytes, real duration in ms)."""
    frames = max(1, round(duration_ms / 20))
    head = b"OpusHead" + struct.pack("<BBHIhB", 1, 1, _PRE_SKIP, _OPUS_RATE, 0, 0)
    vendor = b"echo-lingo"
    tags = b"OpusTags" + struct.pack("<I", len(vendor)) + vendor + struct.pack("<I", 0)
    pages = [
        _page([head], header_type=0x02, granule=0, sequence=0),
        _page([tags], header_type=0x00, granule=0, sequence=1),
    ]
    sequence, done = 2, 0
    while done < frames:
        count = min(_MAX_SEGMENTS, frames - done)
        done += count
        last = done == frames
        pages.append(
            _page(
                [_SILENT_PACKET] * count,
                header_type=0x04 if last else 0x00,
                granule=_PRE_SKIP + done * _FRAME_SAMPLES,
                sequence=sequence,
            )
        )
        sequence += 1
    return b"".join(pages), frames * 20
