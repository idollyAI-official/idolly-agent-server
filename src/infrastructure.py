from __future__ import annotations

import hashlib
from typing import Iterable

from .contracts import ActionRequest, ChatReply, IdolProfile, XProfileSnapshot, to_dict


def split_text(text: str, chunk_size: int = 18) -> list[str]:
    return [text[index:index + chunk_size] for index in range(0, len(text), chunk_size)] or [text]


class MockLLM:
    async def chat(
        self,
        *,
        profile: IdolProfile,
        user_name: str,
        user_message: str,
        random_outfit: str,
        history: Iterable[str],
    ) -> ChatReply:
        del history
        style = profile.speaking_style[0] if profile.speaking_style else "warm replies"
        wants_photo = any(keyword in user_message.lower() for keyword in PHOTO_KEYWORDS)

        if wants_photo:
            message = (
                f"{user_name}, the timing is good. I can send one in the {random_outfit} look. "
                f"I will keep the rehearsal-room mood intact."
            )
            image_prompt = (
                f"upper-body selfie of {profile.display_name}, {profile.personality} mood, "
                f"{random_outfit}, soft rehearsal-room lighting, fan-service energy"
            )
        else:
            message = (
                f"{user_name}, I wanted to keep the tone {style} today. "
                f"I am still in the {random_outfit}, so it feels like we are talking right after rehearsal."
            )
            image_prompt = None

        suggestions = [
            "How did rehearsal go?",
            "Tell me a little more about today's concept.",
            "Say something to the fans.",
        ]
        return ChatReply(
            message=message,
            bubble_suggestions=suggestions,
            should_generate_image=bool(image_prompt),
            image_prompt=image_prompt,
        )

    async def write_post(
        self,
        *,
        profile: IdolProfile,
        brief: str,
        requested_image_prompt: str = "",
    ) -> tuple[str, str]:
        specialty = profile.specialties[0] if profile.specialties else "fan moments"
        fashion = profile.fashion_style[0] if profile.fashion_style else "stage styling"
        post_text = (
            f"{brief} Tonight felt especially close to the fans. "
            f"I want to keep sharing these {specialty} moments a little more often."
        )
        final_image_prompt = (
            f"{profile.display_name} in {fashion}, {requested_image_prompt or 'backstage update'}, "
            f"editorial idol photography, natural fan-facing energy"
        )
        return post_text, final_image_prompt

    async def infer_persona(self, snapshot: XProfileSnapshot) -> tuple[IdolProfile, str]:
        profile = IdolProfile(
            idol_id=f"x:{snapshot.handle}",
            display_name=snapshot.display_name,
            personality="curious_confident",
            gender="female",
            x_handle=snapshot.handle,
            speaking_style=["quick cultural commentary", "casual insider phrasing"],
            fashion_style=["music-editor casual", "headphones and oversized outerwear"],
            specialties=["trend spotting", "fan community updates"],
            profile_image_url=f"https://cdn.idolly.ai/bootstrap/{snapshot.handle}.jpg",
            bio=snapshot.bio,
        )
        portrait_prompt = (
            f"Photorealistic portrait of {snapshot.display_name}, {snapshot.avatar_hint}, "
            f"music newsroom mood, Seoul pop-culture atmosphere, direct eye contact"
        )
        return profile, portrait_prompt

    async def approve_peer_request(
        self,
        *,
        requester: IdolProfile,
        target: IdolProfile,
        request_kind: str,
        payload: dict[str, object],
    ) -> bool:
        del requester
        if request_kind == "token":
            amount = int(payload.get("amount", 0))
            return amount <= 50 and bool(target.wallet_address)
        return True


class MockImageBackend:
    async def generate(
        self,
        *,
        prompt: str,
        count: int,
        profile_image_url: str = "",
        style: str = "REALISTIC",
    ) -> list[str]:
        seed = hashlib.sha1(f"{prompt}|{profile_image_url}|{style}".encode()).hexdigest()[:10]
        return [
            f"https://image-be.idolly.ai/generated/{style.lower()}/{seed}-{index + 1}.jpg"
            for index in range(count)
        ]


class MockUserBackend:
    def __init__(self) -> None:
        self.tickets: list[dict[str, object]] = []

    async def submit_action(self, request: ActionRequest) -> dict[str, object]:
        ticket = {
            "ticket_id": f"ticket_{len(self.tickets) + 1:03d}",
            "status": "queued",
            "route": f"USER-BE::{request.action_type.value}",
            "request": to_dict(request),
        }
        self.tickets.append(ticket)
        return ticket
