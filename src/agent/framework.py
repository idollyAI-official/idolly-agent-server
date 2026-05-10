from __future__ import annotations

import os
from dataclasses import dataclass

from langchain_openai import ChatOpenAI

OPENROUTER_BASE_URL = "https://openrouter.ai/api/v1"


@dataclass(slots=True)
class FrameworkSpec:
    workflow_engine: str
    model_gateway: str
    primary_model: str
    moderation_model: str
    offline_demo_mode: bool


def build_openrouter_chat_model(*, model: str, streaming: bool) -> ChatOpenAI | None:
    api_key = os.getenv("OPENROUTER_API_KEY")
    if not api_key:
        return None

    return ChatOpenAI(
        model=model,
        base_url=OPENROUTER_BASE_URL,
        api_key=api_key,
        streaming=streaming,
        temperature=1.0,
    )


def describe_framework() -> dict[str, object]:
    spec = FrameworkSpec(
        workflow_engine="llama-index",
        model_gateway="OpenRouter",
        offline_demo_mode=os.getenv("OPENROUTER_API_KEY") is None,
    )
    return {
        "workflow_engine": spec.workflow_engine,
        "model_gateway": spec.model_gateway,
        "primary_model": spec.primary_model,
        "moderation_model": spec.moderation_model,
        "live_openrouter_client_enabled": not spec.offline_demo_mode,
        "openrouter_base_url": OPENROUTER_BASE_URL,
    }
