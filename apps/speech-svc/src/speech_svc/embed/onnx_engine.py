"""Multilingual sentence vectors on onnxruntime (Adapter, Singleton).

https://refactoring.guru/design-patterns/adapter — the libraries' types stay in this module. The
model understands Vietnamese and English; its files (~128 MB) are downloaded into the model cache
on the first start and reused afterwards without a network (the revision is pinned).
"""

import logging
from typing import Any

import numpy as np

logger = logging.getLogger(__name__)

MODEL = "sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2"
REVISION = "e8f8c211226b894fcb81acc59f3b34ba3efd5f42"
MODEL_FILE = "onnx/model_quint8_avx2.onnx"
# The length the model was trained with; the rest of a longer text is ignored.
MAX_TOKENS = 128
# Speech recognition and synthesis need the processor at the same moment.
THREADS = 2


class OnnxEmbeddingEngine:
    def __init__(self, cache_dir: str) -> None:
        self._cache_dir = cache_dir
        self._session: Any = None
        self._tokenizer: Any = None

    def warm_up(self) -> None:
        """Load the model (downloads it on the first run) and embed one short text."""
        import onnxruntime
        from huggingface_hub import hf_hub_download
        from tokenizers import Tokenizer

        model, tokenizer = (
            hf_hub_download(MODEL, name, revision=REVISION, cache_dir=self._cache_dir)
            for name in (MODEL_FILE, "tokenizer.json")
        )
        logger.info("loading text model")
        self._tokenizer = Tokenizer.from_file(tokenizer)
        self._tokenizer.enable_truncation(MAX_TOKENS)
        self._tokenizer.enable_padding(
            pad_id=self._tokenizer.token_to_id("<pad>"),
            pad_token="<pad>",  # noqa: S106 - not a password
        )
        options = onnxruntime.SessionOptions()
        options.intra_op_num_threads = THREADS
        self._session = onnxruntime.InferenceSession(
            model, options, providers=["CPUExecutionProvider"]
        )
        self.embed(["Hello."])
        logger.info("text model ready")

    def embed(self, texts: list[str]) -> list[list[float]]:
        if self._session is None:
            raise RuntimeError("the text model is not loaded")
        encodings = self._tokenizer.encode_batch(texts)
        mask = np.array([e.attention_mask for e in encodings], dtype=np.int64)
        inputs = {
            "input_ids": np.array([e.ids for e in encodings], dtype=np.int64),
            "attention_mask": mask,
            "token_type_ids": np.zeros_like(mask),
        }
        names = {node.name for node in self._session.get_inputs()}
        tokens = self._session.run(None, {k: v for k, v in inputs.items() if k in names})[0]
        # Mean of the real tokens (padding has weight 0), as the model was trained.
        weights = mask[:, :, None].astype(np.float32)
        vectors = (tokens * weights).sum(axis=1) / weights.sum(axis=1)
        return (vectors / np.linalg.norm(vectors, axis=1, keepdims=True)).tolist()
