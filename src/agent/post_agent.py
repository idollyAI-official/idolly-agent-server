from __future__ import annotations

from .contracts import IdolProfile, idol_profile_payload
from .post_workflow import ShowcasePostWorkflow
from .infrastructure import MockImageBackend, MockLLM


class PostAgent:
    def __init__(self, *, llm: MockLLM, image_backend: MockImageBackend) -> None:
        self.llm = llm
        self.image_backend = image_backend
        self.workflow = ShowcasePostWorkflow(llm=llm, image_backend=image_backend)

    async def create_post(
        self,
        *,
        profile: IdolProfile,
        brief: str,
        requested_image_prompt: str = "",
        image_count: int = 1,
    ) -> dict[str, object]:
        return await self.workflow.run(
            profile=idol_profile_payload(profile),
            brief=brief,
            requested_image_prompt=requested_image_prompt,
            image_count=image_count,
        )
