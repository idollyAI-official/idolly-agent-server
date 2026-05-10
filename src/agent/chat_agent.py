from __future__ import annotations

from dataclasses import dataclass, field
from typing import AsyncIterator

from .contracts import IdolProfile, idol_profile_payload
from .chat_workflow import ShowcaseChatWorkflow
from .infrastructure import MockImageBackend, MockLLM, split_text


@dataclass(slots=True)
class ChatSessionState:
    random_outfit: str = ""
    history: list[str] = field(default_factory=list)


class ChatAgent:
    def __init__(self, *, llm: MockLLM, image_backend: MockImageBackend) -> None:
        self.llm = llm
        self.image_backend = image_backend
        self.sessions: dict[str, ChatSessionState] = {}
        self.workflow = ShowcaseChatWorkflow(llm=llm, image_backend=image_backend)

    async def stream_reply(
        self,
        *,
        session_id: str,
        profile: IdolProfile,
        user_name: str,
        user_message: str,
    ) -> AsyncIterator[dict[str, object]]:
        session = self.sessions.setdefault(session_id, ChatSessionState())
        if not session.random_outfit:
            session.random_outfit = self._pick_outfit(profile)

        result = await self.workflow.run(
            profile=idol_profile_payload(profile),
            user_name=user_name,
            user_message=user_message,
            random_outfit=session.random_outfit,
            history=session.history,
        )

        for chunk in split_text(str(result["message"])):
            yield {"type": "delta", "value": chunk}

        yield {"type": "should_generate_image", "value": bool(result["should_generate_image"])}

        response_data: dict[str, object] = {"random_outfit": session.random_outfit}
        if result.get("image_assets"):
            response_data["image_assets"] = result["image_assets"]

        session.history.append(f"user:{user_name}:{user_message}")
        session.history.append(f"idol:{profile.display_name}:{result['message']}")
        session.history = session.history[-8:]

        yield {
            "type": "final",
            "value": {
                "message": result["message"],
                "bubble_suggestions": result["bubble_suggestions"],
                "data": response_data,
            },
        }

    @staticmethod
    def _pick_outfit(profile: IdolProfile) -> str:
        style = " / ".join(profile.fashion_style[:2]).strip() or "stage casual"
        if "street" in style.lower():
            return "silver bomber jacket over a white stage top with relaxed denim"
        if "tailoring" in style.lower():
            return "black cropped jacket with clean slacks and understated jewelry"
        return f"{style} inspired stage-ready outfit"
