"""Windows runs a program without a window on the slow cores; the models need the fast ones."""

import ctypes
import sys

_POWER_THROTTLING = 4  # ProcessPowerThrottling
_EXECUTION_SPEED = 1  # PROCESS_POWER_THROTTLING_EXECUTION_SPEED


class _PowerThrottling(ctypes.Structure):
    _fields_ = [
        ("version", ctypes.c_ulong),
        ("control_mask", ctypes.c_ulong),
        ("state_mask", ctypes.c_ulong),
    ]


def run_at_full_speed() -> bool:
    """Opts this process out of power throttling (Windows only); true when that was done.

    Reading a sentence aloud took 5.8 s with it and 0.8 s without (docs/metrics.md).
    https://learn.microsoft.com/windows/win32/api/processthreadsapi/nf-processthreadsapi-setprocessinformation
    """
    if sys.platform != "win32":
        return False
    kernel = ctypes.WinDLL("kernel32")
    kernel.GetCurrentProcess.restype = ctypes.c_void_p
    kernel.SetProcessInformation.argtypes = [
        ctypes.c_void_p,
        ctypes.c_int,
        ctypes.c_void_p,
        ctypes.c_ulong,
    ]
    state = _PowerThrottling(version=1, control_mask=_EXECUTION_SPEED, state_mask=0)
    return bool(
        kernel.SetProcessInformation(
            kernel.GetCurrentProcess(), _POWER_THROTTLING, ctypes.byref(state), ctypes.sizeof(state)
        )
    )
