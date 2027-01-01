"""Hugging Face Spaces (Gradio SDK / ZeroGPU) entrypoint for MedCrypt-Vault FastAPI backend.

Mounts a lightweight Gradio status card and LZ77+Huffman compression tester at
``/`` onto the full FastAPI application (``/health``, ``/docs``, ``/api/v1/*``)
so the Space satisfies Hugging Face's port 7860 health check and ZeroGPU
``@spaces.GPU`` startup check while exposing every MedCrypt-Vault REST endpoint
with strict CORS and writable ``/tmp`` storage.
"""

from __future__ import annotations

import os
from pathlib import Path
import sys
from typing import Any, Callable, Dict

_ROOT = str(Path(__file__).resolve().parent)
if _ROOT not in sys.path:
    sys.path.insert(0, _ROOT)

# Safe writable defaults for Hugging Face Spaces ephemeral container filesystem
os.environ["GRADIO_SSR_MODE"] = "false"
os.environ.setdefault("MEDCRYPT_DB_PATH", "/tmp/medcrypt_audit.db")
os.environ.setdefault("MEDCRYPT_ARTIFACTS_DIR", "/tmp/medcrypt_artifacts")
os.environ.setdefault(
    "MEDCRYPT_CORS_ORIGINS",
    "https://medcrypt-vault.vercel.app,http://localhost:5173,http://127.0.0.1:5173",
)
os.environ.setdefault(
    "MEDCRYPT_CORS_ORIGIN_REGEX",
    r"^https://medcrypt-vault(-[a-z0-9-]+)?\.vercel\.app$",
)

try:
    import spaces
except ImportError:
    class _SpacesFallback:
        @staticmethod
        def GPU(duration: int = 15) -> Callable[[Callable[..., Any]], Callable[..., Any]]:
            def decorator(fn: Callable[..., Any]) -> Callable[..., Any]:
                return fn
            return decorator

    spaces = _SpacesFallback()  # type: ignore[assignment]

import gradio as gr
import uvicorn

from backend.core.compression.pipeline import HybridCompressor
from backend.main import create_app

fastapi_app = create_app()
_compressor = HybridCompressor()


@spaces.GPU(duration=15)
def test_compression_pipeline(sample_text: str) -> Dict[str, Any]:
    """Runs adaptive LZ77 + Canonical Huffman compression check (ZeroGPU hook)."""
    raw = (sample_text or "").encode("utf-8")
    if not raw:
        return {"error": "Masukkan teks atau JSON sampel terlebih dahulu."}
    _, metrics = _compressor.compress(raw)
    return dict(metrics)


with gr.Blocks(title="MedCrypt-Vault API") as demo:
    gr.Markdown(
        """
        # MedCrypt-Vault Backend API
        **Status:** Online (FastAPI + Pure LZ77/Huffman + AES-256-GCM + 2D Haar DWT QIM)

        - **Frontend App:** [medcrypt-vault.vercel.app](https://medcrypt-vault.vercel.app)
        - **Health Check:** [`/health`](/health)
        - **Swagger API Docs:** [`/docs`](/docs)
        """
    )
    with gr.Accordion("Uji Cepat Kompresi LZ77 + Canonical Huffman", open=False):
        sample_input = gr.Textbox(
            label="Sampel Teks / JSON Rekam Medis",
            value='{"diagnosis":"J18.9","notes":"Synthetic test payload "}',
            lines=3,
        )
        run_btn = gr.Button("Hitung Metrik Kompresi", variant="primary")
        metrics_output = gr.JSON(label="Hasil Metrik Kompresi")
        run_btn.click(
            fn=test_compression_pipeline,
            inputs=sample_input,
            outputs=metrics_output,
        )

app = gr.mount_gradio_app(fastapi_app, demo, path="/", ssr_mode=False)

if __name__ == "__main__":
    port = int(
        os.environ.get("GRADIO_SERVER_PORT")
        or os.environ.get("PORT")
        or "7860"
    )
    uvicorn.run(app, host="0.0.0.0", port=port)
