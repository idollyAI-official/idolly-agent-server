import asyncio
from unittest.mock import AsyncMock, patch

import pytest
from fastapi import HTTPException

from app.llm.tools.image_generation_tool import (
    COIN_PROFILE_NANOBANANA_MODEL,
    COIN_PROFILE_REFINEMENT_MODEL,
    COIN_PROFILE_REFINING_PROMPT,
    COIN_PROFILE_PROMPT_SUFFIX,
    generate_coin_profile_image,
    generate_image,
    generate_post_image,
    refine_coin_profile_image,
    submit_txt2img_task,
    wait_for_txt2img_task,
)
from app.models.image_models import ImageCreateRequest, ImageData, ImageList, ImageResponse


def test_generate_image_forwards_realistic_chat_request_flags():
    mocked_response = ImageResponse(
        status="SUCCESS",
        data=ImageList(
            count=1,
            images=[ImageData(image="test-base64", seed="seed-1")],
        ),
    )

    with patch(
        "app.llm.tools.image_generation_tool.request_image_generation",
        new=AsyncMock(return_value=mocked_response),
    ) as request_image_generation:
        result = asyncio.run(
            generate_image(
                prompt="portrait photo",
                count=1,
                aspect_ratio="2:3",
                profile_pic_url="https://example.com/profile.jpg",
                is_adult=False,
                nanobanana=True,
                style="REALISTIC",
            )
        )

    assert result == [{"image": "test-base64", "seed": "seed-1"}]
    request_image_generation.assert_awaited_once()

    request_payload = request_image_generation.await_args.args[0]
    assert request_payload.style == "REALISTIC"
    assert request_payload.nanobanana is True
    assert request_payload.isAdult is False
    assert request_payload.reactor.enable is True
    assert request_payload.reactor.imageUrl == "https://example.com/profile.jpg"
    assert request_payload.rawPrompt is False


def test_generate_post_image_tries_nanobanana_then_gpt_image():
    mocked_response = ImageResponse(
        status="SUCCESS",
        data=ImageList(
            count=1,
            images=[ImageData(image="test-base64", seed="seed-1")],
        ),
    )

    with patch(
        "app.llm.tools.image_generation_tool.request_image_generation",
        new=AsyncMock(side_effect=[
            HTTPException(status_code=500, detail="banana failed"),
            mocked_response,
        ]),
    ) as request_image_generation:
        result = asyncio.run(
            generate_post_image(
                prompt="post image",
                count=1,
                aspect_ratio="2:3",
                profile_pic_url="https://example.com/profile.jpg",
            )
        )

    assert result == [{"image": "test-base64", "seed": "seed-1"}]
    assert request_image_generation.await_count == 2

    first_request = request_image_generation.await_args_list[0].args[0]
    second_request = request_image_generation.await_args_list[1].args[0]

    assert first_request.style == "REALISTIC"
    assert first_request.nanobanana is True
    assert first_request.allowFallbacks is False
    assert first_request.rawPrompt is False

    assert second_request.style == "GPT_IMAGE_1_5"
    assert second_request.nanobanana is False
    assert second_request.allowFallbacks is False
    assert second_request.rawPrompt is False


def test_generate_post_image_raises_after_all_fallbacks_fail():
    with patch(
        "app.llm.tools.image_generation_tool.request_image_generation",
        new=AsyncMock(side_effect=[
            HTTPException(status_code=500, detail="banana failed"),
            HTTPException(status_code=500, detail="gpt failed"),
            HTTPException(status_code=500, detail="flux failed"),
        ]),
    ):
        with pytest.raises(HTTPException) as exc_info:
            asyncio.run(
                generate_post_image(
                    prompt="post image",
                    count=1,
                    aspect_ratio="2:3",
                    profile_pic_url="https://example.com/profile.jpg",
                )
            )

    assert exc_info.value.status_code == 502
    assert "banana failed" in exc_info.value.detail
    assert "gpt failed" in exc_info.value.detail
    assert "flux failed" in exc_info.value.detail


def test_generate_coin_profile_image_tries_nanobanana_then_gpt():
    mocked_response = ImageResponse(
        status="SUCCESS",
        data=ImageList(
            count=1,
            images=[ImageData(image="coin-base64", seed="coin-seed-1")],
        ),
    )

    with patch(
        "app.llm.tools.image_generation_tool.request_image_generation",
        new=AsyncMock(side_effect=[
            HTTPException(status_code=500, detail="banana failed"),
            mocked_response,
        ]),
    ) as request_image_generation:
        result = asyncio.run(
            generate_coin_profile_image(
                prompt="coin profile image",
                count=1,
                aspect_ratio="1:1",
                profile_pic_url="https://example.com/profile.jpg",
                gender="male",
            )
        )

    assert result == [{"image": "coin-base64", "seed": "coin-seed-1"}]
    assert request_image_generation.await_count == 2

    first_request = request_image_generation.await_args_list[0].args[0]
    second_request = request_image_generation.await_args_list[1].args[0]

    assert first_request.style == COIN_PROFILE_NANOBANANA_MODEL
    assert first_request.nanobanana is True
    assert first_request.allowFallbacks is False
    assert first_request.rawPrompt is True
    assert first_request.prompt == f"coin profile image {COIN_PROFILE_PROMPT_SUFFIX}"

    assert second_request.style == "GPT_IMAGE_1_5"
    assert second_request.nanobanana is False
    assert second_request.allowFallbacks is False
    assert second_request.rawPrompt is True
    assert second_request.prompt == f"coin profile image {COIN_PROFILE_PROMPT_SUFFIX}"


def test_generate_coin_profile_image_raises_after_all_fallbacks_fail():
    with patch(
        "app.llm.tools.image_generation_tool.request_image_generation",
        new=AsyncMock(side_effect=[
            HTTPException(status_code=500, detail="banana failed"),
            HTTPException(status_code=500, detail="gpt failed"),
            HTTPException(status_code=500, detail="flux failed"),
        ]),
    ) as request_image_generation:
        with pytest.raises(HTTPException) as exc_info:
            asyncio.run(
                generate_coin_profile_image(
                    prompt="coin profile image",
                    count=1,
                    aspect_ratio="1:1",
                    profile_pic_url="https://example.com/profile.jpg",
                    gender="female",
                )
            )

    assert exc_info.value.status_code == 502
    assert "banana failed" in exc_info.value.detail
    assert "gpt failed" in exc_info.value.detail
    assert "flux failed" in exc_info.value.detail

    first_request = request_image_generation.await_args_list[0].args[0]
    second_request = request_image_generation.await_args_list[1].args[0]
    third_request = request_image_generation.await_args_list[2].args[0]

    assert first_request.style == COIN_PROFILE_NANOBANANA_MODEL
    assert second_request.style == "GPT_IMAGE_1_5"
    assert first_request.rawPrompt is True
    assert second_request.rawPrompt is True
    assert "passport-style ID photo" in COIN_PROFILE_PROMPT_SUFFIX
    assert first_request.prompt == f"coin profile image {COIN_PROFILE_PROMPT_SUFFIX}"
    assert second_request.prompt == f"coin profile image {COIN_PROFILE_PROMPT_SUFFIX}"
    assert third_request.prompt == f"coin profile image {COIN_PROFILE_PROMPT_SUFFIX}"
    assert third_request.style == "CREATE_IDOL_PROFILE"
    assert third_request.rawPrompt is True


def test_refine_coin_profile_image_uses_klein_with_ip_adapter():
    mocked_response = ImageResponse(
        status="SUCCESS",
        data=ImageList(
            count=1,
            images=[ImageData(image="refined-base64", seed="refined-seed-1")],
        ),
    )

    with patch(
        "app.llm.tools.image_generation_tool.request_image_generation",
        new=AsyncMock(return_value=mocked_response),
    ) as request_image_generation:
        result = asyncio.run(
            refine_coin_profile_image(
                image_url="https://cdn.example.com/intermediate.jpg",
                gender="female",
            )
        )

    assert result == [{"image": "refined-base64", "seed": "refined-seed-1"}]
    request_payload = request_image_generation.await_args.args[0]
    assert request_payload.style == COIN_PROFILE_REFINEMENT_MODEL
    assert request_payload.aspectRatio == "1:1"
    assert request_payload.rawPrompt is True
    assert request_payload.reactor.enable is False
    assert request_payload.ipAdapter.enable is True
    assert request_payload.ipAdapter.imageUrl == "https://cdn.example.com/intermediate.jpg"
    assert request_payload.prompt == COIN_PROFILE_REFINING_PROMPT


def test_submit_txt2img_task_reads_task_id_from_tasks_v2_response():
    client = AsyncMock()
    client.__aenter__.return_value = client
    client.__aexit__.return_value = False

    class MockResponse:
        status_code = 200

        @staticmethod
        def json():
            return {
                "taskId": "task-123",
                "taskType": "TXT2IMG",
                "status": "queued",
            }

    client.post.return_value = MockResponse()
    with patch("app.llm.tools.image_generation_tool.httpx.AsyncClient", return_value=client):
        task_id = asyncio.run(
            submit_txt2img_task(
                ImageCreateRequest(
                    style="CREATE_IDOL_PROFILE",
                    prompt="portrait prompt",
                    numOfImg=1,
                    aspectRatio="2:3",
                )
            )
        )

    assert task_id == "task-123"


def test_wait_for_txt2img_task_returns_completed_images():
    client = AsyncMock()
    client.__aenter__.return_value = client
    client.__aexit__.return_value = False
    client.get.side_effect = [
        AsyncMock(status_code=200, json=lambda: {"status": "processing"}),
        AsyncMock(
            status_code=200,
            json=lambda: {
                "status": "completed",
                "result": {
                    "count": 1,
                    "images": [{"image": "base64-image", "seed": "seed-1"}],
                    "rarityScore": 0.42,
                },
            },
        ),
    ]

    with (
        patch("app.llm.tools.image_generation_tool.httpx.AsyncClient", return_value=client),
        patch("app.llm.tools.image_generation_tool.asyncio.sleep", new=AsyncMock()),
    ):
        images = asyncio.run(wait_for_txt2img_task("task-123"))

    assert images == [{"image": "base64-image", "seed": "seed-1"}]
