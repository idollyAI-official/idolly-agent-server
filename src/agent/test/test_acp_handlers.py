import asyncio
import base64
import hashlib
import hmac
import json
from datetime import UTC, datetime, timedelta
from unittest.mock import AsyncMock, patch

import httpx

from app.models.acp_handler_models import (
    AcpExecutionGrant,
    AcpHandlerPackageRequest,
    AcpHandlerSynthesizeRequest,
    AcpHandlerTestRequest,
    AcpHandlerValidateRequest,
    AcpRunContext,
    AcpRunRequest,
)
from app.services.acp_handler_service import AcpHandlerService


def _signed_execution_grant(secret: str, payload: dict) -> str:
    encoded_payload = base64.urlsafe_b64encode(json.dumps(payload).encode("utf-8")).decode("utf-8").rstrip("=")
    signature = base64.urlsafe_b64encode(
        hmac.new(secret.encode("utf-8"), encoded_payload.encode("utf-8"), hashlib.sha256).digest()
    ).decode("utf-8").rstrip("=")
    return f"v1.{encoded_payload}.{signature}"


def _run_paid(service: AcpHandlerService, req: AcpRunRequest):
    return asyncio.run(service.run_paid_handler(req))


def test_acp_handler_validate_blocks_subprocess():
    service = AcpHandlerService()
    result = service.validate(
        AcpHandlerValidateRequest(
            code="import subprocess\n\ndef run(input, context):\n    return {}",
        )
    )

    assert result.valid is False
    assert "subprocess" in result.errors[0]


def test_acp_handler_test_runs_context_contract():
    service = AcpHandlerService()
    result = service.test_handler(
        AcpHandlerTestRequest(
            code='def run(input, context):\n    print("ok")\n    return {"token": input["token"], "trace": context["traceId"]}',
            input={"token": "LINKED_TOKEN"},
            context={"traceId": "trace_demo"},
            timeoutMs=1000,
        )
    )

    assert result.status == "SUBMITTED"
    assert result.stdout.strip() == "ok"
    assert result.return_value == {"token": "LINKED_TOKEN", "trace": "trace_demo"}


def test_acp_handler_package_and_run(tmp_path, monkeypatch):
    monkeypatch.setattr("app.services.acp_handler_service.settings.ACP_HANDLER_ARTIFACT_DIR", str(tmp_path))
    service = AcpHandlerService()
    packaged = service.package_handler(
        AcpHandlerPackageRequest(
            offeringId="off_demo",
            code='def run(input, context):\n    return {"deliverable": {"type": "json", "value": {"ok": True, "job": context["jobId"], "agent": context["providerAgentAsset"], "token": context["linkedTokenMint"], "symbol": context["linkedTokenSymbol"], "asset": context["settlementAsset"]}}}',
            inputSchema={"type": "object"},
            outputSchema={"type": "object"},
        )
    )

    result = _run_paid(
        service,
        AcpRunRequest(
            jobId="job_demo",
            runId="run_demo",
            offeringId="off_demo",
            handlerVersionId=packaged.handler_version_id,
            artifactUri=packaged.artifact_uri,
            artifactHash=packaged.artifact_hash,
            input={},
            context=AcpRunContext(
                sellerUserId="seller_1",
                traceId="trace_1",
                providerAgentAsset="agent_asset_demo",
                linkedTokenMint="token_mint_demo",
                linkedTokenSymbol="IVY",
            ),
            executionGrant=AcpExecutionGrant(
                token="grant_demo",
                expiresAt=(datetime.now(UTC) + timedelta(minutes=5)).isoformat(),
                priceSnapshotHash="sha256:demo",
            ),
        ),
    )

    assert result.status == "SUBMITTED"
    assert result.deliverable.value == {
        "ok": True,
        "job": "job_demo",
        "agent": "agent_asset_demo",
        "token": "token_mint_demo",
        "symbol": "IVY",
        "asset": "USDC",
    }


def test_acp_handler_run_requires_valid_signed_grant(tmp_path, monkeypatch):
    monkeypatch.setenv("ACP_EXECUTION_GRANT_SECRET", "secret")
    monkeypatch.setattr("app.services.acp_handler_service.settings.ACP_HANDLER_ARTIFACT_DIR", str(tmp_path))
    service = AcpHandlerService()
    packaged = service.package_handler(
        AcpHandlerPackageRequest(
            offeringId="off_signed",
            code='def run(input, context):\n    return {"ok": True}',
            inputSchema={"type": "object"},
            outputSchema={"type": "object"},
        )
    )
    expires_at = (datetime.now(UTC) + timedelta(minutes=5)).isoformat()
    price_snapshot_hash = "sha256:signed"
    token = _signed_execution_grant(
        "secret",
        {
            "jobId": "job_signed",
            "runId": "run_signed",
            "offeringId": "off_signed",
            "artifactHash": packaged.artifact_hash,
            "priceSnapshotHash": price_snapshot_hash,
            "expiresAt": expires_at,
        },
    )

    result = _run_paid(
        service,
        AcpRunRequest(
            jobId="job_signed",
            runId="run_signed",
            offeringId="off_signed",
            handlerVersionId=packaged.handler_version_id,
            artifactUri=packaged.artifact_uri,
            artifactHash=packaged.artifact_hash,
            input={},
            context=AcpRunContext(sellerUserId="seller_1", traceId="trace_1"),
            executionGrant=AcpExecutionGrant(
                token=token,
                expiresAt=expires_at,
                priceSnapshotHash=price_snapshot_hash,
            ),
        ),
    )

    assert result.status == "SUBMITTED"


def test_acp_image_pack_run_uses_image_task_with_idol_reference(tmp_path, monkeypatch):
    monkeypatch.setattr("app.services.acp_handler_service.settings.ACP_HANDLER_ARTIFACT_DIR", str(tmp_path))
    service = AcpHandlerService()
    packaged = service.package_handler(
        AcpHandlerPackageRequest(
            offeringId="off_image",
            title="Idol Image Pack",
            description="Create a photocard image pack for the linked idol.",
            code='def run(input, context):\n    return {"ok": True}',
            inputSchema={"type": "object"},
            outputSchema={"type": "object"},
        )
    )

    with (
        patch("app.services.acp_handler_service.submit_txt2img_task", new=AsyncMock(return_value="img-task-123")) as submit_task,
        patch(
            "app.services.acp_handler_service.wait_for_txt2img_task",
            new=AsyncMock(return_value=[{"image": "base64-image", "seed": "seed-1"}]),
        ) as wait_task,
    ):
        result = _run_paid(
            service,
            AcpRunRequest(
                jobId="job_image",
                runId="run_image",
                offeringId="off_image",
                handlerVersionId=packaged.handler_version_id,
                artifactUri=packaged.artifact_uri,
                artifactHash=packaged.artifact_hash,
                input={
                    "jobType": "idol_image_pack",
                    "prompt": "Create a premium idol photocard set.",
                    "count": 3,
                    "aspectRatio": "4:5",
                },
                context=AcpRunContext(
                    sellerUserId="seller_1",
                    traceId="trace_image",
                    providerAgentAsset="agent_asset_demo",
                    providerAgentImageUrl="https://cdn.example.com/idol-face.png",
                    linkedTokenMint="token_mint_demo",
                    linkedTokenSymbol="IVY",
                ),
                executionGrant=AcpExecutionGrant(
                    token="grant_demo",
                    expiresAt=(datetime.now(UTC) + timedelta(minutes=5)).isoformat(),
                    priceSnapshotHash="sha256:demo",
                ),
            ),
        )

    assert result.status == "SUBMITTED"
    assert result.usage.image_task_ids == ["img-task-123"]
    assert result.deliverable.value["images"] == [{"image": "base64-image", "seed": "seed-1"}]
    submit_task.assert_awaited_once()
    request_payload = submit_task.await_args.args[0]
    assert request_payload.prompt == "Create a premium idol photocard set."
    assert request_payload.numOfImg == 3
    assert request_payload.aspectRatio == "4:5"
    assert request_payload.reactor.enable is True
    assert request_payload.reactor.imageUrl == "https://cdn.example.com/idol-face.png"
    wait_task.assert_awaited_once_with("img-task-123", poll_interval_sec=1.0, timeout_sec=120.0)


def test_acp_music_job_run_uses_placeholder_music_interface(tmp_path, monkeypatch):
    monkeypatch.setattr("app.services.acp_handler_service.settings.ACP_HANDLER_ARTIFACT_DIR", str(tmp_path))
    monkeypatch.setattr("app.services.acp_handler_service.settings.ACP_MUSIC_SERVER_URL", "http://replace-real-url.com")
    service = AcpHandlerService()
    packaged = service.package_handler(
        AcpHandlerPackageRequest(
            offeringId="off_music",
            title="Idol Music Generation",
            description="Create a music track for the linked idol community.",
            code='def run(input, context):\n    return {"ok": True}',
            inputSchema={"type": "object"},
            outputSchema={"type": "object"},
        )
    )

    result = _run_paid(
        service,
        AcpRunRequest(
            jobId="job_music",
            runId="run_music",
            offeringId="off_music",
            handlerVersionId=packaged.handler_version_id,
            artifactUri=packaged.artifact_uri,
            artifactHash=packaged.artifact_hash,
            input={
                "jobType": "idol_music_generation",
                "caption": "Create a high-energy fan chant.",
                "genre": "k-pop",
                "mood": "hype",
                "durationSeconds": 45,
                "bpm": 120,
                "key": "C Major",
                "timeSignature": "4",
                "language": "ko",
            },
            context=AcpRunContext(
                sellerUserId="seller_1",
                traceId="trace_music",
                providerAgentName="IVY Agent",
                linkedTokenMint="token_mint_demo",
                linkedTokenSymbol="IVY",
            ),
            executionGrant=AcpExecutionGrant(
                token="grant_demo",
                expiresAt=(datetime.now(UTC) + timedelta(minutes=5)).isoformat(),
                priceSnapshotHash="sha256:demo",
            ),
        ),
    )

    assert result.status == "SUBMITTED"
    assert result.usage.music_task_ids == [result.deliverable.value["trackId"]]
    assert result.deliverable.value["endpoint"] == "http://replace-real-url.com/release_task"
    assert result.deliverable.value["mock"] is True
    assert result.deliverable.value["audioUrl"].startswith("mock://idolly-music/")
    assert result.deliverable.value["payload"]["caption"] == "Create a high-energy fan chant."
    assert result.deliverable.value["payload"]["linkedTokenSymbol"] == "IVY"


def test_acp_music_job_maps_to_ace_step_release_task(monkeypatch):
    monkeypatch.setattr("app.services.acp_handler_service.settings.ACP_MUSIC_API_KEY", "music-secret")
    service = AcpHandlerService()
    payload = service._build_music_payload(
        {
            "jobType": "idol_music_generation",
            "taskType": "text2music",
            "caption": "Bright modern K-pop dance pop.",
            "lyrics": "[Verse]\n빛나",
            "instrumental": False,
            "durationSeconds": 30,
            "bpm": 120,
            "key": "C Major",
            "timeSignature": "4",
            "language": "ko",
            "model": "acestep-v15-turbo",
            "batchSize": 1,
        },
        {"linkedTokenSymbol": "IVY", "traceId": "trace_music"},
        {"title": "Idol Music Generation"},
    )
    request = service._build_ace_music_request(payload)

    assert request == {
        "task_type": "text2music",
        "model": "acestep-v15-turbo",
        "prompt": "Bright modern K-pop dance pop.",
        "lyrics": "[Verse]\n빛나",
        "vocal_language": "ko",
        "audio_duration": 30,
        "key_scale": "C Major",
        "time_signature": "4",
        "inference_steps": 8,
        "batch_size": 1,
        "thinking": False,
        "audio_format": "mp3",
        "bpm": 120,
        "ai_token": "music-secret",
    }


def test_acp_music_job_submits_and_polls_ace_step(monkeypatch):
    monkeypatch.setattr("app.services.acp_handler_service.settings.ACP_MUSIC_SERVER_URL", "http://music.local")
    monkeypatch.setattr("app.services.acp_handler_service.settings.ACP_MUSIC_API_KEY", "music-secret")
    monkeypatch.setattr("app.services.acp_handler_service.settings.ACP_MUSIC_JOB_TIMEOUT_SECONDS", 1.0)
    monkeypatch.setattr("app.services.acp_handler_service.settings.ACP_MUSIC_POLL_INTERVAL_SECONDS", 0.1)
    service = AcpHandlerService()
    payload = service._build_music_payload(
        {
            "jobType": "idol_music_generation",
            "caption": "Bright modern K-pop dance pop.",
            "lyrics": "[Verse]\n빛나",
            "durationSeconds": 30,
            "bpm": 120,
            "key": "C Major",
            "timeSignature": "4",
            "language": "ko",
        },
        {"linkedTokenSymbol": "IVY", "traceId": "trace_music"},
        {"title": "Idol Music Generation"},
    )
    requests = []

    def handler(request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content.decode("utf-8"))
        requests.append((request.url.path, body))
        if request.url.path == "/release_task":
            assert request.headers["authorization"] == "Bearer music-secret"
            assert body["prompt"] == "Bright modern K-pop dance pop."
            assert body["vocal_language"] == "ko"
            return httpx.Response(200, json={"data": {"task_id": "task-123"}})
        if request.url.path == "/query_result":
            assert body == {"task_id_list": ["task-123"], "ai_token": "music-secret"}
            return httpx.Response(
                200,
                json={
                    "data": [
                        {
                            "task_id": "task-123",
                            "status": 1,
                            "result": json.dumps([{"file": "/v1/audio?path=%2Ftmp%2Fapi_audio%2Ftask-123.mp3"}]),
                        }
                    ]
                },
            )
        return httpx.Response(404, json={"detail": "not found"})

    transport = httpx.MockTransport(handler)
    async_client_cls = httpx.AsyncClient

    class _MockAsyncClient:
        def __init__(self, *args, **kwargs):
            self.client = async_client_cls(transport=transport, headers=kwargs.get("headers"))

        async def __aenter__(self):
            return self.client

        async def __aexit__(self, exc_type, exc, tb):
            await self.client.aclose()

    monkeypatch.setattr("app.services.acp_handler_service.httpx.AsyncClient", _MockAsyncClient)

    result = asyncio.run(service._submit_music_generation(payload))

    assert result["mock"] is False
    assert result["trackId"] == "task-123"
    assert result["audioUrl"] == "http://music.local/v1/audio?path=%2Ftmp%2Fapi_audio%2Ftask-123.mp3"
    assert [path for path, _body in requests] == ["/release_task", "/query_result"]


def test_acp_handler_run_rejects_bad_signed_grant(monkeypatch):
    monkeypatch.setenv("ACP_EXECUTION_GRANT_SECRET", "secret")
    service = AcpHandlerService()
    result = _run_paid(
        service,
        AcpRunRequest(
            jobId="job_bad",
            runId="run_bad",
            offeringId="off_bad",
            handlerVersionId="hvr_bad",
            artifactUri="local://acp-handlers/hvr_bad.json",
            artifactHash="sha256:bad",
            input={},
            context=AcpRunContext(sellerUserId="seller_1", traceId="trace_1"),
            executionGrant=AcpExecutionGrant(
                token="v1.payload.signature",
                expiresAt=(datetime.now(UTC) + timedelta(minutes=5)).isoformat(),
                priceSnapshotHash="sha256:bad",
            ),
        ),
    )

    assert result.status == "FAILED"
    assert result.error
    assert result.error.code == "EXECUTION_GRANT_INVALID"


def test_acp_handler_synthesize_fallback(monkeypatch):
    service = AcpHandlerService()

    class _BrokenLLM:
        async def ainvoke(self, _messages):
            raise RuntimeError("offline")

    monkeypatch.setattr(service, "_get_llm", lambda: _BrokenLLM())

    import anyio

    draft = anyio.run(service.synthesize, AcpHandlerSynthesizeRequest(prompt="daily token summary"))
    assert draft.title == "Daily Token Summary"
    assert "USDC" in draft.code
