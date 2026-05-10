from __future__ import annotations

from typing import Any

from llama_index.core.workflow import Context, Event, StartEvent, StopEvent, Workflow, step

from .contracts import IdolProfile
from .framework import build_openrouter_chat_model
from .infrastructure import MockImageBackend, MockLLM


class ReplyGeneratedEvent(Event):
    profile: dict[str, Any]
    reply: dict[str, Any]


class ShowcaseChatWorkflow(Workflow):
    def __init__(self, *, llm: MockLLM, image_backend: MockImageBackend, **kwargs: Any) -> None:
        super().__init__(timeout=30, **kwargs)
        self.llm = llm
        self.image_backend = image_backend
        self.primary_model = build_openrouter_chat_model(
            streaming=True,
        )
        self.moderation_model = build_openrouter_chat_model(
            streaming=False,
        )

    @step
    async def generate_reply(self, ctx: Context, ev: StartEvent) -> ReplyGeneratedEvent:
        del ctx
        profile = IdolProfile(**ev.profile)
        reply = await self.llm.chat(
            profile=profile,
            user_name=ev.user_name,
            user_message=ev.user_message,
            random_outfit=ev.random_outfit,
            history=ev.history,
        )
        return ReplyGeneratedEvent(profile=ev.profile, reply={
            "message": reply.message,
            "bubble_suggestions": reply.bubble_suggestions,
            "should_generate_image": reply.should_generate_image,
            "image_prompt": reply.image_prompt,
            "random_outfit": ev.random_outfit,
        })

    @step
    async def maybe_generate_image(self, ctx: Context, ev: ReplyGeneratedEvent) -> StopEvent:
        del ctx
        profile = IdolProfile(**ev.profile)
        result = dict(ev.reply)

        if result.get("should_generate_image") and result.get("image_prompt"):
            result["image_assets"] = await self.image_backend.generate(
                prompt=str(result["image_prompt"]),
                count=1,
                profile_image_url=profile.profile_image_url,
                style="CHAT_SELFIE",
            )
        else:
            result["image_assets"] = []

        return StopEvent(result=result)
