from __future__ import annotations

from dataclasses import dataclass, field, fields, is_dataclass
from enum import StrEnum
from typing import Any


class ActionType(StrEnum):
    SEND_PHOTO = "send_photo"
    REQUEST_TOKEN_TRANSFER = "request_token_transfer"
    SCHEDULE_COLLAB_STREAM = "schedule_collab_stream"
    PUBLISH_POST = "publish_post"


@dataclass(slots=True)
class IdolProfile:
    idol_id: str
    display_name: str
    personality: str
    gender: str = "female"
    x_handle: str | None = None
    speaking_style: list[str] = field(default_factory=list)
    fashion_style: list[str] = field(default_factory=list)
    specialties: list[str] = field(default_factory=list)
    profile_image_url: str = ""
    wallet_address: str = ""
    bio: str = ""


@dataclass(slots=True)
class ChatReply:
    message: str
    bubble_suggestions: list[str] = field(default_factory=list)
    should_generate_image: bool = False
    image_prompt: str | None = None


@dataclass(slots=True)
class PostDraft:
    post_text: str
    image_prompt: str
    image_assets: list[str] = field(default_factory=list)


@dataclass(slots=True)
class ActionRequest:
    action_type: ActionType
    requester_idol_id: str
    target_idol_id: str | None
    summary: str
    payload: dict[str, Any] = field(default_factory=dict)


@dataclass(slots=True)
class XProfileSnapshot:
    handle: str
    display_name: str
    bio: str
    recent_posts: list[str]
    avatar_hint: str


def idol_profile_payload(profile: IdolProfile) -> dict[str, Any]:
    return {
        "idol_id": profile.idol_id,
        "display_name": profile.display_name,
        "personality": profile.personality,
        "gender": profile.gender,
        "x_handle": profile.x_handle,
        "speaking_style": profile.speaking_style,
        "fashion_style": profile.fashion_style,
        "specialties": profile.specialties,
        "profile_image_url": profile.profile_image_url,
        "wallet_address": profile.wallet_address,
        "bio": profile.bio,
    }


def to_dict(value: Any) -> Any:
    if isinstance(value, StrEnum):
        return value.value
    if is_dataclass(value):
        return {field.name: to_dict(getattr(value, field.name)) for field in fields(value)}
    if isinstance(value, dict):
        return {key: to_dict(item) for key, item in value.items()}
    if isinstance(value, list):
        return [to_dict(item) for item in value]
    return value
