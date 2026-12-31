"""Vercel ASGI entry point. Both mounts enforce the service secret and owner."""
import os
from uuid import UUID

from fastapi import FastAPI

from agent_service.api import create_app as agent
from forecasting.service import create_app as forecast

UUID(os.environ["MINTSAGE_OWNER"])
app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
app.mount("/backend/projection", forecast())
app.mount("/backend", agent())
