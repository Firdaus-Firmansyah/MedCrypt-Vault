"""Hugging Face Spaces (Gradio SDK) entrypoint for MedCrypt-Vault FastAPI backend.

Mounts a lightweight Gradio status card at ``/`` onto the full FastAPI
application (``/health``, ``/docs``, ``/api/v1/*``) so the Space satisfies
Hugging Face's port 7860 Gradio health check while exposing every MedCrypt-Vault
REST endpoint with strict CORS and writable ``/tmp`` storage.
"""

from __future__ import annotations

import os
from pathlib import Path
import sys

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

import gradio as gr
import uvicorn

from backend.main import create_app

fastapi_app = create_app()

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

app = gr.mount_gradio_app(fastapi_app, demo, path="/", ssr_mode=False)

if __name__ == "__main__":
    port = int(
        os.environ.get("GRADIO_SERVER_PORT")
        or os.environ.get("PORT")
        or "7860"
    )
    uvicorn.run(app, host="0.0.0.0", port=port)
