"""Spike of the real scoring engine (feature 008, T017): load OpenPronounce, score clips, time it.

Run from the repository root with the `engine` extra installed:

    uv run --package pronunciation-svc --extra engine python scripts/spike-pronunciation.py \
        --text "I think this is the right path." --out C:/spike-out clip1.wav clip2.wav

It prints seconds and peak memory per clip and writes the raw engine JSON of each clip to --out,
which must be OUTSIDE the repository: a result holds the heard sounds of a real voice. The first run
downloads the models into $HF_HOME (about 1.2 GB per checkpoint); set HF_HOME and
OPENPRONOUNCE_MODELS_DIR first. Nothing is sent anywhere except that download.
"""

import argparse
import json
import sys
import time
from pathlib import Path

# --fast is the mode of the service: no reference voice (the default one calls Google's TTS over the
# network), no second checkpoint, trained scores and word reports unchanged.
FAST = {"acoustic": False, "transcription": False}
# The service takes the pitch from its own pYIN (the engine's f0 has no gaps).
SERVICE = {**FAST, "prosody": False}


def peak_memory_bytes() -> int | None:
    """Peak resident memory of this process, or None where it cannot be read."""
    try:
        import psutil  # noqa: PLC0415

        info = psutil.Process().memory_info()
        return getattr(info, "peak_wset", info.rss)
    except ImportError:
        pass
    if sys.platform == "win32":
        import ctypes  # noqa: PLC0415
        from ctypes import wintypes  # noqa: PLC0415

        class Counters(ctypes.Structure):
            _fields_ = [
                ("cb", wintypes.DWORD),
                ("PageFaultCount", wintypes.DWORD),
                ("PeakWorkingSetSize", ctypes.c_size_t),
                ("WorkingSetSize", ctypes.c_size_t),
                ("QuotaPeakPagedPoolUsage", ctypes.c_size_t),
                ("QuotaPagedPoolUsage", ctypes.c_size_t),
                ("QuotaPeakNonPagedPoolUsage", ctypes.c_size_t),
                ("QuotaNonPagedPoolUsage", ctypes.c_size_t),
                ("PagefileUsage", ctypes.c_size_t),
                ("PeakPagefileUsage", ctypes.c_size_t),
            ]

        counters = Counters()
        counters.cb = ctypes.sizeof(counters)
        kernel32, psapi = ctypes.WinDLL("kernel32"), ctypes.WinDLL("psapi")
        kernel32.GetCurrentProcess.restype = wintypes.HANDLE
        psapi.GetProcessMemoryInfo.argtypes = [
            wintypes.HANDLE,
            ctypes.POINTER(Counters),
            wintypes.DWORD,
        ]
        ok = psapi.GetProcessMemoryInfo(
            kernel32.GetCurrentProcess(), ctypes.byref(counters), counters.cb
        )
        return counters.PeakWorkingSetSize if ok else None
    status = Path("/proc/self/status")
    if status.exists():
        for line in status.read_text().splitlines():
            if line.startswith("VmHWM:"):
                return int(line.split()[1]) * 1024
    return None


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument(
        "clips", nargs="+", type=Path, help="audio files (wav, or anything ffmpeg reads)"
    )
    parser.add_argument("--text", required=True, help="the sentence the clips should contain")
    parser.add_argument(
        "--out", required=True, type=Path, help="folder OUTSIDE the repository for the raw JSON"
    )
    parser.add_argument(
        "--full",
        action="store_true",
        help="the engine's default mode (needs network TTS and both checkpoints)",
    )
    parser.add_argument(
        "--service-options",
        action="store_true",
        help="the options the service uses: fast and without the engine's own pitch",
    )
    parser.add_argument("--runs", type=int, default=3, help="timed runs per clip after the warm-up")
    args = parser.parse_args()

    repo = Path(__file__).resolve().parent.parent
    out = args.out.resolve()
    if repo in (out, *out.parents):
        print("--out must be outside the repository", file=sys.stderr)
        return 2
    out.mkdir(parents=True, exist_ok=True)

    started = time.perf_counter()
    import openpronounce  # noqa: PLC0415

    options = {} if args.full else SERVICE if args.service_options else FAST
    first = openpronounce.load_audio(str(args.clips[0]))
    openpronounce.assess(first, args.text, **options)  # loads the models
    print(
        f"load + first call: {time.perf_counter() - started:.1f} s "
        f"({'full' if args.full else 'fast'} mode)"
    )

    for clip in args.clips:
        waveform = openpronounce.load_audio(str(clip))
        times = []
        result = {}
        for _ in range(args.runs):
            began = time.perf_counter()
            result = openpronounce.assess(waveform, args.text, **options)
            times.append(time.perf_counter() - began)
        (out / f"{clip.stem}.json").write_text(
            json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8"
        )
        scores = result.get("scores") or {}
        print(
            f"{clip.name}: {min(times):.2f}-{max(times):.2f} s over {args.runs} runs, "
            f"{len(waveform) / 16000:.1f} s of audio, score {result.get('score')}, "
            f"{scores}, reliable={result.get('reliable')} {result.get('reasons')}"
        )
    peak = peak_memory_bytes()
    print(f"peak memory: {peak / 1024**3:.2f} GB" if peak else "peak memory: unknown")
    return 0


if __name__ == "__main__":
    sys.exit(main())
