from __future__ import annotations

from .contracts import ActionRequest, ActionType, IdolProfile
from .infrastructure import MockUserBackend
from .post_agent import PostAgent


class AutoPostScheduler:
    def __init__(self, *, post_agent: PostAgent, user_backend: MockUserBackend) -> None:
        self.post_agent = post_agent
        self.user_backend = user_backend

    async def run_once(
        self,
        *,
        user_id: int,
        profile: IdolProfile,
        briefs: list[str],
    ) -> dict[str, object]:
        selected_brief = briefs[0] if briefs else "Share a short update with the fandom."
        draft = await self.post_agent.create_post(
            profile=profile,
            brief=selected_brief,
            requested_image_prompt="scheduled fan-facing backstage post",
            image_count=1,
        )
        publish_ticket = await self.user_backend.submit_action(
            ActionRequest(
                action_type=ActionType.PUBLISH_POST,
                requester_idol_id=profile.idol_id,
                target_idol_id=None,
                summary=f"Publish scheduled post for {profile.display_name}",
                payload={
                    "user_id": user_id,
                    "post_text": draft["post_text"],
                    "image_assets": draft["image_assets"],
                },
            )
        )
        return {
            "selected_brief": selected_brief,
            "draft": draft,
            "publish_ticket": publish_ticket,
        }
