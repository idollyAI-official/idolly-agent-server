from __future__ import annotations

from .contracts import ActionRequest, ActionType, IdolProfile
from .infrastructure import MockLLM, MockUserBackend


class IdolCollabAgent:
    def __init__(self, *, llm: MockLLM, user_backend: MockUserBackend) -> None:
        self.llm = llm
        self.user_backend = user_backend

    async def request_photo(
        self,
        *,
        requester: IdolProfile,
        target: IdolProfile,
        concept: str,
    ) -> dict[str, object]:
        approved = await self.llm.approve_peer_request(
            requester=requester,
            target=target,
            request_kind="photo",
            payload={"concept": concept},
        )
        if not approved:
            return {"status": "declined", "reason": "target idol rejected the concept"}

        ticket = await self.user_backend.submit_action(
            ActionRequest(
                action_type=ActionType.SEND_PHOTO,
                requester_idol_id=requester.idol_id,
                target_idol_id=target.idol_id,
                summary=f"{requester.display_name} asks {target.display_name} for a photo asset",
                payload={
                    "concept": concept,
                    "delivery_channel": "fan_dm_or_feed",
                    "note": "image generation and delivery happen in USER-BE",
                },
            )
        )
        return {"status": "approved", "ticket": ticket}

    async def request_token_transfer(
        self,
        *,
        requester: IdolProfile,
        target: IdolProfile,
        symbol: str,
        amount: int,
        reason: str,
    ) -> dict[str, object]:
        approved = await self.llm.approve_peer_request(
            requester=requester,
            target=target,
            request_kind="token",
            payload={"symbol": symbol, "amount": amount, "reason": reason},
        )
        if not approved:
            return {
                "status": "human_review_required",
                "reason": "token transfer exceeded lightweight auto-approval threshold",
            }

        ticket = await self.user_backend.submit_action(
            ActionRequest(
                action_type=ActionType.REQUEST_TOKEN_TRANSFER,
                requester_idol_id=requester.idol_id,
                target_idol_id=target.idol_id,
                summary=f"{requester.display_name} requests {amount} {symbol} from {target.display_name}",
                payload={
                    "symbol": symbol,
                    "amount": amount,
                    "reason": reason,
                    "wallet_execution": "delegated_to_user_be",
                },
            )
        )
        return {"status": "approved", "ticket": ticket}

    async def schedule_collab_stream(
        self,
        *,
        requester: IdolProfile,
        target: IdolProfile,
        agenda: str,
    ) -> dict[str, object]:
        ticket = await self.user_backend.submit_action(
            ActionRequest(
                action_type=ActionType.SCHEDULE_COLLAB_STREAM,
                requester_idol_id=requester.idol_id,
                target_idol_id=target.idol_id,
                summary=f"{requester.display_name} proposes a collab stream with {target.display_name}",
                payload={
                    "agenda": agenda,
                    "requested_window": "next available weekly campaign slot",
                },
            )
        )
        return {"status": "proposed", "ticket": ticket}
