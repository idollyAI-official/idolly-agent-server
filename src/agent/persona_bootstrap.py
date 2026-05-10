from __future__ import annotations

from .contracts import XProfileSnapshot, to_dict
from .infrastructure import MockLLM


class XPersonaBootstrapAgent:
    def __init__(self, *, llm: MockLLM) -> None:
        self.llm = llm

    async def build_from_snapshot(self, snapshot: XProfileSnapshot) -> dict[str, object]:
        profile, portrait_prompt = await self.llm.infer_persona(snapshot)
        return {
            "source": {
                "handle": snapshot.handle,
                "recent_posts": snapshot.recent_posts,
            },
            "profile": to_dict(profile),
            "portrait_prompt": portrait_prompt,
        }
