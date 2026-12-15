"""speech-svc health: a `models` check plus a warm-up flag (data-model.md ServiceHealth.status).

The service reports `starting` until its models are loaded. `WarmUp` lives in py-common (shared with
pronunciation-svc, refactoring R-012) and is re-exported here for the existing imports.
"""

from py_common import WarmUp

__all__ = ["WarmUp"]
