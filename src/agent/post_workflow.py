from __future__ import annotations

from typing import Any

from llama_index.core.workflow import Context, Event, StartEvent, StopEvent, Workflow, step

from .contracts import IdolProfile
from .framework import build_openrouter_chat_model
from .infrastructure import MockImageBackend, MockLLM


class DraftGeneratedEvent(Event):
    profile: dict[str, Any]
    post_text: str
    image_prompt: str
    image_count: int


class ShowcasePostWorkflow(Workflow):
    def __init__(self, *, llm: MockLLM, image_backend: MockImageBackend, **kwargs: Any) -> None:
        super().__init__(timeout=30, **kwargs)
        self.llm = llm
        self.image_backend = image_backend
        self.primary_model = build_openrouter_chat_model(
            streaming=False,
        )

    @step
    async def write_post_draft(self, ctx: Context, ev: StartEvent) -> DraftGeneratedEvent:
        del ctx
        profile = IdolProfile(**ev.profile)
        post_text, final_image_prompt = await self.llm.write_post(
            profile=profile,
            brief=ev.brief,
            requested_image_prompt=ev.requested_image_prompt,
        )
        return DraftGeneratedEvent(
            profile=ev.profile,
            post_text=post_text,
            image_prompt=final_image_prompt,
            image_count=ev.image_count,
        )

    @step
    async def generate_images(self, ctx: Context, ev: DraftGeneratedEvent) -> StopEvent:
        del ctx
        profile = IdolProfile(**ev.profile)
        images = await self.image_backend.generate(
            prompt=ev.image_prompt,
            count=ev.image_count,
            profile_image_url=profile.profile_image_url,
            style="POST_IMAGE",
        )
        return StopEvent(result={
            "post_text": ev.post_text,
            "image_prompt": ev.image_prompt,
            "image_assets": images,
        })
