from __future__ import annotations

import asyncio
import json

from showcase.auto_post import AutoPostScheduler
from showcase.chat_agent import ChatAgent
from showcase.contracts import IdolProfile, XProfileSnapshot
from showcase.framework import describe_framework
from showcase.idol_collab_agent import IdolCollabAgent
from showcase.infrastructure import MockImageBackend, MockLLM, MockUserBackend
from showcase.persona_bootstrap import XPersonaBootstrapAgent
from showcase.post_agent import PostAgent


async def run_demo() -> dict[str, object]:
    llm = MockLLM()
    image_backend = MockImageBackend()
    user_backend = MockUserBackend()

    chaewon = IdolProfile(
        idol_id="idol_chaewon",
        display_name="Chaewon",
        gender="female",
        personality="playful_confident",
        x_handle="chaewon_ai",
        speaking_style=["light teasing", "warm fan-service"],
        fashion_style=["street luxe", "performance wear"],
        specialties=["dance", "behind the scenes selfies"],
        profile_image_url="https://cdn.idolly.ai/profiles/chaewon.jpg",
        wallet_address="solana://chaewon-wallet",
        bio="A stage-ready idol who turns every update into fan engagement.",
    )
    minho = IdolProfile(
        idol_id="idol_minho",
        display_name="Minho",
        gender="male",
        personality="calm_reliable",
        x_handle="minho_ai",
        speaking_style=["calm wit", "short confident replies"],
        fashion_style=["clean tailoring", "dark casual"],
        specialties=["live vocals", "late-night fan chats"],
        profile_image_url="https://cdn.idolly.ai/profiles/minho.jpg",
        wallet_address="solana://minho-wallet",
        bio="A composed idol who keeps his fandom close and well informed.",
    )

    chat_agent = ChatAgent(llm=llm, image_backend=image_backend)
    post_agent = PostAgent(llm=llm, image_backend=image_backend)
    collab_agent = IdolCollabAgent(llm=llm, user_backend=user_backend)
    persona_agent = XPersonaBootstrapAgent(llm=llm)
    auto_post_agent = AutoPostScheduler(post_agent=post_agent, user_backend=user_backend)

    chat_events: list[dict[str, object]] = []
    async for event in chat_agent.stream_reply(
        session_id="demo-session",
        profile=chaewon,
        user_name="Jisoo",
        user_message="Can you send me a rehearsal-room selfie?",
    ):
        chat_events.append(event)

    post_flow = await post_agent.create_post(
        profile=chaewon,
        brief="Share a short backstage update after a rehearsal and make fans feel included.",
        requested_image_prompt="mirror selfie in the rehearsal room",
        image_count=1,
    )

    collab_flow = {
        "photo_request": await collab_agent.request_photo(
            requester=chaewon,
            target=minho,
            concept="A casual rehearsal-room selfie to tease a duet stage.",
        ),
        "token_request": await collab_agent.request_token_transfer(
            requester=chaewon,
            target=minho,
            symbol="IDOL",
            amount=25,
            reason="Reward early fans who joined the duet mission.",
        ),
        "collab_schedule": await collab_agent.schedule_collab_stream(
            requester=chaewon,
            target=minho,
            agenda="Plan a joint fan call and teaser drop for next Friday.",
        ),
    }

    x_persona_flow = await persona_agent.build_from_snapshot(
        XProfileSnapshot(
            handle="seoulbeats_daily",
            display_name="Seoul Beats Daily",
            bio="Tracking K-pop releases, fan reactions, and performance clips all day.",
            recent_posts=[
                "New comeback teaser is cleaner and moodier than expected.",
                "Fans are clipping the dance break before the official challenge drops.",
                "Late-night listening parties always reveal the best B-sides.",
            ],
            avatar_hint="bright smile, ash-brown hair, oversized headphones",
        )
    )

    auto_post_flow = await auto_post_agent.run_once(
        user_id=101,
        profile=chaewon,
        briefs=[
            "Post a warm message after finishing practice and hint at a surprise for top fans.",
            "Share a playful late-night update before going offline.",
        ],
    )

    return {
        "framework": describe_framework(),
        "chat_flow": chat_events,
        "post_flow": post_flow,
        "idol_to_idol_flow": collab_flow,
        "x_persona_bootstrap": x_persona_flow,
        "auto_post_flow": auto_post_flow,
        "user_backend_tickets": user_backend.tickets,
    }


def main() -> None:
    payload = asyncio.run(run_demo())
    print(json.dumps(payload, indent=2, ensure_ascii=False))


if __name__ == "__main__":
    main()
