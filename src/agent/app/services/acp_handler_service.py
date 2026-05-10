import ast
import asyncio
import base64
import hashlib
import hmac
import json
import logging
import mimetypes
import os
import re
import time
from datetime import UTC, datetime
from pathlib import Path
from typing import Any
from urllib.parse import urljoin, urlparse
from uuid import uuid4

import httpx
from fastapi import HTTPException
from langchain_core.messages import HumanMessage, SystemMessage
from langchain_openai import ChatOpenAI

from app.clients.s3_storage_client import get_s3_result_storage_client
from app.config import settings
from app.llm.tools.image_generation_tool import submit_txt2img_task, wait_for_txt2img_task
from app.models.acp_handler_models import (
    AcpHandlerDraftResponse,
    AcpHandlerPackageRequest,
    AcpHandlerPackageResponse,
    AcpHandlerSynthesizeRequest,
    AcpHandlerTestCase,
    AcpHandlerTestRequest,
    AcpHandlerValidateRequest,
    AcpHandlerValidateResponse,
    AcpRunDeliverable,
    AcpRunError,
    AcpRunRequest,
    AcpRunResponse,
    AcpRunUsage,
)
from app.models.image_models import ImageCreateRequest, IpAdapter, Reactor
from app.services.acp_handler_runner import AcpHandlerRunner

logger = logging.getLogger(__name__)

IMAGE_JOB_TYPES = {
    "idol_image_pack",
    "idol_image_generation",
    "idol_photocard",
    "photocard",
    "image_pack",
}
IMAGE_JOB_KEYWORDS = (
    "image",
    "photo",
    "photocard",
    "visual",
    "selfie",
    "이미지",
    "이미지팩",
    "사진",
    "포토",
    "포토카드",
    "셀피",
)
IMAGE_JOB_INPUT_KEYS = (
    "imagePrompt",
    "image_prompt",
    "faceReferenceUrl",
    "face_reference_url",
    "referenceImageUrl",
    "reference_image_url",
    "idolProfileUrl",
    "idol_profile_url",
    "profilePicUrl",
    "profile_pic_url",
    "imageCount",
    "image_count",
    "numImages",
    "num_images",
    "numOfImg",
    "aspectRatio",
    "aspect_ratio",
)
MUSIC_SERVER_PLACEHOLDER_URL = "http://replace-real-url.com"
MUSIC_JOB_TYPES = {
    "idol_music_generation",
    "idol_music",
    "music_generation",
    "music",
    "song",
}
MUSIC_JOB_KEYWORDS = (
    "music",
    "song",
    "audio",
    "track",
    "jingle",
    "anthem",
    "음악",
    "노래",
    "뮤직",
    "사운드",
    "트랙",
)
MUSIC_JOB_INPUT_KEYS = (
    "caption",
    "musicPrompt",
    "music_prompt",
    "lyrics",
    "instrumental",
    "genre",
    "mood",
    "bpm",
    "key",
    "timeSignature",
    "time_signature",
    "language",
    "vocalStyle",
    "vocal_style",
    "durationSeconds",
    "duration_seconds",
    "tempo",
)


def _now_iso() -> str:
    return datetime.now(UTC).isoformat()


def _extract_json_object(text: str) -> dict[str, Any]:
    stripped = text.strip()
    try:
        return json.loads(stripped)
    except json.JSONDecodeError:
        match = re.search(r"\{.*\}", stripped, flags=re.DOTALL)
        if not match:
            raise
        return json.loads(match.group(0))


class AcpHandlerService:
    def __init__(self):
        self._llm: ChatOpenAI | None = None
        self._runner = AcpHandlerRunner(output_limit=settings.ACP_HANDLER_OUTPUT_LIMIT)
        self._artifact_dir = Path(settings.ACP_HANDLER_ARTIFACT_DIR)
        self._result_storage = get_s3_result_storage_client()
        self._runs: dict[str, AcpRunResponse] = {}
        self._artifact_dir.mkdir(parents=True, exist_ok=True)

    async def synthesize(self, req: AcpHandlerSynthesizeRequest) -> AcpHandlerDraftResponse:
        try:
            llm = self._get_llm()
            system_prompt = f"""
You are Idolly's ACP handler builder.
Create a Python handler for an internal Agent Commerce Protocol marketplace.

The handler contract is:
def run(input: dict, context: dict) -> dict

Allowed tools for this request: {json.dumps(req.constraints.allowed_tools)}
Max runtime: {req.constraints.max_runtime_ms}ms

Return ONLY minified JSON with these keys:
draftId, name, title, description, inputSchema, outputSchema, code, testCases, tags, estimatedRuntimeMs

Rules:
- The code must be standalone Python and must not import network, filesystem, subprocess, or OS modules.
- Use input values and context values to build a deterministic deliverable.
- Return JSON-serializable data only.
- For image, photo, photocard, or image-pack requests, include an inputSchema with jobType default "idol_image_pack", prompt, count, aspectRatio, optional faceReferenceUrl, model, and nanobanana. The ACP runtime will call the Idolly image server after escrow funding.
- For music, song, track, or audio requests, include an inputSchema with jobType default "idol_music_generation", caption, lyrics, instrumental, durationSeconds, bpm, key, timeSignature, language, model, and batchSize. The ACP runtime will call the configured ACE-Step music server after escrow funding.
- Use USDC as the payment unit for user-facing price or payment examples. ACP means Agent Commerce Protocol, not a currency.
- Do not use ACP as a token symbol, balance name, price unit, or payment unit. Use LINKED_TOKEN as the placeholder token symbol when an example token is needed.
- testCases must be an array of objects with name, input, context, expectedShape.
"""
            response = await llm.ainvoke(
                [
                    SystemMessage(content=system_prompt),
                    HumanMessage(content=req.prompt),
                ]
            )
            parsed = _extract_json_object(str(response.content))
            parsed.setdefault("draftId", f"draft_{uuid4().hex[:12]}")
            parsed.setdefault("estimatedRuntimeMs", min(req.constraints.max_runtime_ms, 3000))
            return AcpHandlerDraftResponse.model_validate(parsed)
        except Exception as exc:
            logger.warning("[ACP Handler] LLM synthesize failed, using deterministic fallback. error=%s", exc)
            return self._fallback_draft(req)

    def validate(self, req: AcpHandlerValidateRequest) -> AcpHandlerValidateResponse:
        errors: list[str] = []
        warnings: list[str] = []

        try:
            tree = ast.parse(req.code)
        except SyntaxError as exc:
            return AcpHandlerValidateResponse(valid=False, errors=[f"Syntax error: {exc}"])

        run_def = None
        for node in tree.body:
            if isinstance(node, ast.FunctionDef) and node.name == "run":
                run_def = node
                break

        if not run_def:
            errors.append("Handler must define def run(input: dict, context: dict).")
        elif len(run_def.args.args) < 1 or len(run_def.args.args) > 2:
            errors.append("run must accept input, or input and context.")
        elif len(run_def.args.args) == 1:
            warnings.append("run(input) is accepted for compatibility, but production handlers should use run(input, context).")

        blocked_import_roots = {
            "os",
            "pathlib",
            "shutil",
            "socket",
            "subprocess",
            "sys",
            "requests",
            "httpx",
            "urllib",
        }
        for node in ast.walk(tree):
            if isinstance(node, ast.Import):
                for alias in node.names:
                    root = alias.name.split(".", 1)[0]
                    if root in blocked_import_roots:
                        errors.append(f"Import `{alias.name}` is not allowed for ACP handler beta.")
            if isinstance(node, ast.ImportFrom) and node.module:
                root = node.module.split(".", 1)[0]
                if root in blocked_import_roots:
                    errors.append(f"Import `{node.module}` is not allowed for ACP handler beta.")

        if not req.input_schema:
            warnings.append("inputSchema is empty; generated run forms will only expose raw JSON.")
        if not req.output_schema:
            warnings.append("outputSchema is empty; result UI will show a generic JSON deliverable.")

        return AcpHandlerValidateResponse(valid=not errors, errors=errors, warnings=warnings)

    def package_handler(self, req: AcpHandlerPackageRequest) -> AcpHandlerPackageResponse:
        validation = self.validate(
            AcpHandlerValidateRequest(
                code=req.code,
                input_schema=req.input_schema,
                output_schema=req.output_schema,
            )
        )
        if not validation.valid:
            raise ValueError("; ".join(validation.errors))

        handler_version_id = f"hvr_{uuid4().hex[:16]}"
        artifact = {
            "handlerVersionId": handler_version_id,
            "offeringId": req.offering_id,
            "draftId": req.draft_id,
            "name": req.name,
            "title": req.title,
            "description": req.description,
            "language": "PYTHON",
            "code": req.code,
            "inputSchema": req.input_schema,
            "outputSchema": req.output_schema,
            "createdAt": _now_iso(),
        }
        raw = json.dumps(artifact, sort_keys=True, separators=(",", ":"), default=str).encode("utf-8")
        artifact_hash = "sha256:" + hashlib.sha256(raw).hexdigest()
        artifact["artifactHash"] = artifact_hash

        path = self._artifact_dir / f"{handler_version_id}.json"
        path.write_text(json.dumps(artifact, indent=2, default=str), encoding="utf-8")

        return AcpHandlerPackageResponse(
            handler_version_id=handler_version_id,
            artifact_uri=f"local://acp-handlers/{handler_version_id}.json",
            artifact_hash=artifact_hash,
        )

    def test_handler(self, req: AcpHandlerTestRequest) -> AcpRunResponse:
        validation = self.validate(AcpHandlerValidateRequest(code=req.code))
        if not validation.valid:
            now = _now_iso()
            return AcpRunResponse(
                job_id="test_job",
                run_id=f"test_{uuid4().hex[:12]}",
                status="FAILED",
                started_at=now,
                finished_at=now,
                duration_ms=0,
                error=AcpRunError(code="VALIDATION_FAILED", message="; ".join(validation.errors)),
            )

        started_at = _now_iso()
        result = self._runner.run(
            code=req.code,
            input_data=req.input,
            context_data=req.context,
            timeout_ms=req.timeout_ms,
        )
        finished_at = _now_iso()
        return self._result_to_response(
            job_id="test_job",
            run_id=f"test_{uuid4().hex[:12]}",
            started_at=started_at,
            finished_at=finished_at,
            result=result,
        )

    async def run_paid_handler(self, req: AcpRunRequest) -> AcpRunResponse:
        started_at = _now_iso()
        started_monotonic = time.monotonic()
        grant_error = self._validate_execution_grant(req)
        if grant_error:
            response = AcpRunResponse(
                job_id=req.job_id,
                run_id=req.run_id,
                status="FAILED",
                started_at=started_at,
                finished_at=_now_iso(),
                duration_ms=0,
                error=grant_error,
            )
            self._runs[req.run_id] = response
            return response

        artifact = self._load_artifact(req.artifact_uri)
        expected_hash = artifact.get("artifactHash")
        if expected_hash != req.artifact_hash:
            response = AcpRunResponse(
                job_id=req.job_id,
                run_id=req.run_id,
                status="FAILED",
                started_at=started_at,
                finished_at=_now_iso(),
                duration_ms=0,
                error=AcpRunError(code="ARTIFACT_HASH_MISMATCH", message="Artifact hash does not match the backend request."),
            )
            self._runs[req.run_id] = response
            return response

        context_data = {
            **req.context.model_dump(by_alias=True),
            "jobId": req.job_id,
            "runId": req.run_id,
            "offeringId": req.offering_id,
            "handlerVersionId": req.handler_version_id,
        }

        if self._is_image_job(req, artifact):
            response = await self._run_image_job(
                req=req,
                artifact=artifact,
                context_data=context_data,
                started_at=started_at,
                started_monotonic=started_monotonic,
            )
        elif self._is_music_job(req, artifact):
            response = await self._run_music_job(
                req=req,
                artifact=artifact,
                context_data=context_data,
                started_at=started_at,
                started_monotonic=started_monotonic,
            )
        else:
            result = await asyncio.to_thread(
                self._runner.run,
                code=str(artifact["code"]),
                input_data=req.input,
                context_data=context_data,
                timeout_ms=int(self._runtime_timeout_seconds(req) * 1000),
            )
            response = self._result_to_response(
                job_id=req.job_id,
                run_id=req.run_id,
                started_at=started_at,
                finished_at=_now_iso(),
                result=result,
            )
        self._runs[req.run_id] = response
        return response

    def get_run(self, run_id: str) -> AcpRunResponse | None:
        return self._runs.get(run_id)

    def _is_image_job(self, req: AcpRunRequest, artifact: dict[str, Any]) -> bool:
        job_type = self._read_text(req.input, ("jobType", "job_type", "type")).lower()
        if job_type in IMAGE_JOB_TYPES:
            return True

        if any(key in req.input for key in IMAGE_JOB_INPUT_KEYS) and self._build_image_prompt(req.input, artifact):
            return True

        haystack = " ".join(
            str(value or "")
            for value in (
                artifact.get("name"),
                artifact.get("title"),
                artifact.get("description"),
                req.context.offering_title,
                req.context.offering_description,
                req.context.offering_category,
                " ".join(req.context.offering_tags or []),
                req.input.get("prompt"),
                req.input.get("focus"),
            )
        ).lower()
        return any(keyword in haystack for keyword in IMAGE_JOB_KEYWORDS)

    def _is_music_job(self, req: AcpRunRequest, artifact: dict[str, Any]) -> bool:
        job_type = self._read_text(req.input, ("jobType", "job_type", "type")).lower()
        if job_type in MUSIC_JOB_TYPES:
            return True

        if any(key in req.input for key in MUSIC_JOB_INPUT_KEYS):
            return True

        haystack = " ".join(
            str(value or "")
            for value in (
                artifact.get("name"),
                artifact.get("title"),
                artifact.get("description"),
                req.context.offering_title,
                req.context.offering_description,
                req.context.offering_category,
                " ".join(req.context.offering_tags or []),
                req.input.get("prompt"),
                req.input.get("focus"),
            )
        ).lower()
        return any(keyword in haystack for keyword in MUSIC_JOB_KEYWORDS)

    def _runtime_timeout_seconds(self, req: AcpRunRequest, fallback_seconds: float | None = None) -> float:
        requested = max(1.0, float(req.runtime_seconds or 0))
        if fallback_seconds is None:
            return requested
        return min(requested, max(1.0, float(fallback_seconds)))

    async def _run_image_job(
        self,
        *,
        req: AcpRunRequest,
        artifact: dict[str, Any],
        context_data: dict[str, Any],
        started_at: str,
        started_monotonic: float,
    ) -> AcpRunResponse:
        task_id: str | None = None
        try:
            image_request = self._build_acp_image_request(req.input, context_data, artifact)
            task_id = await submit_txt2img_task(image_request)
            images = await wait_for_txt2img_task(
                task_id,
                poll_interval_sec=1.0,
                timeout_sec=self._runtime_timeout_seconds(req, settings.ACP_IMAGE_JOB_TIMEOUT_SECONDS),
            )
            finished_at = _now_iso()
            duration_ms = int((time.monotonic() - started_monotonic) * 1000)
            stored_images, image_artifact_urls = await self._upload_image_results_to_s3(req, images)
            deliverable_value = {
                "title": artifact.get("title") or "Idol Image Pack",
                "jobType": self._read_text(req.input, ("jobType", "job_type")) or "idol_image_pack",
                "prompt": image_request.prompt,
                "model": image_request.style,
                "aspectRatio": image_request.aspectRatio,
                "count": len(stored_images),
                "taskId": task_id,
                "faceReferenceUrl": image_request.reactor.imageUrl if image_request.reactor and image_request.reactor.enable else None,
                "images": stored_images,
            }
            if image_artifact_urls:
                deliverable_value["artifactUrls"] = image_artifact_urls
                deliverable_value["storage"] = "s3"
            deliverable_hash = self._hash_json(deliverable_value)
            deliverable = AcpRunDeliverable(type="json", value=deliverable_value, hash=deliverable_hash)
            return AcpRunResponse(
                job_id=req.job_id,
                run_id=req.run_id,
                status="SUBMITTED",
                started_at=started_at,
                finished_at=finished_at,
                duration_ms=duration_ms,
                return_value={
                    "deliverable": deliverable.model_dump(by_alias=True),
                    "imageTaskIds": [task_id],
                    "paymentUnit": "USDC",
                    "traceId": context_data.get("traceId"),
                },
                deliverable=deliverable,
                usage=AcpRunUsage(lambda_ms=duration_ms, image_task_ids=[task_id]),
            )
        except HTTPException as exc:
            return self._image_error_response(
                req=req,
                started_at=started_at,
                started_monotonic=started_monotonic,
                task_id=task_id,
                message=self._http_error_detail(exc),
            )
        except Exception as exc:
            return self._image_error_response(
                req=req,
                started_at=started_at,
                started_monotonic=started_monotonic,
                task_id=task_id,
                message=str(exc),
            )

    def _should_upload_results_to_s3(self) -> bool:
        return bool(settings.ACP_UPLOAD_RESULTS_TO_S3 and self._result_storage.is_configured())

    async def _upload_image_results_to_s3(self, req: AcpRunRequest, images: list[dict]) -> tuple[list[dict], list[str]]:
        if not self._should_upload_results_to_s3():
            return images, []

        stored_images: list[dict] = []
        artifact_urls: list[str] = []
        for index, image in enumerate(images):
            item = dict(image) if isinstance(image, dict) else {"image": image}
            try:
                source_url = self._read_response_text(item, ("imageUrl", "image_url", "url", "uri"))
                image_payload = self._read_response_text(item, ("image", "base64", "data"))
                s3_url = ""
                s3_key = ""
                if self._is_uploadable_url(source_url):
                    extension = self._extension_from_url(source_url, "jpg")
                    s3_key = self._result_s3_key(req, f"image-{index + 1}", extension)
                    s3_url = await self._result_storage.upload_from_url(source_url, s3_key)
                elif image_payload:
                    base64_payload, content_type = self._split_base64_payload(image_payload, "image/jpeg")
                    extension = self._extension_from_content_type(content_type, "jpg")
                    s3_key = self._result_s3_key(req, f"image-{index + 1}", extension)
                    s3_url = await self._result_storage.upload_base64(base64_payload, s3_key, content_type=content_type)

                if s3_url:
                    item.pop("image", None)
                    item.pop("base64", None)
                    item.pop("data", None)
                    item.update(
                        {
                            "imageUrl": s3_url,
                            "sourceImageUrl": source_url or None,
                            "s3Key": s3_key,
                            "storage": "s3",
                        }
                    )
                    artifact_urls.append(s3_url)
            except Exception as exc:
                logger.warning("Failed to upload ACP image result to S3 for job %s: %s", req.job_id, exc)
            stored_images.append(item)

        return stored_images, artifact_urls

    async def _upload_music_result_to_s3(self, req: AcpRunRequest, audio_url: str, track_id: str) -> dict[str, Any]:
        if not self._should_upload_results_to_s3() or not self._is_uploadable_url(audio_url):
            return {}

        try:
            extension = self._extension_from_url(audio_url, "mp3")
            filename = self._safe_key_segment(track_id, "track")
            s3_key = self._result_s3_key(req, filename, extension)
            headers = self._music_headers() if self._is_music_server_url(audio_url) else None
            s3_url = await self._result_storage.upload_from_url(audio_url, s3_key, headers=headers)
            return {
                "audioUrl": s3_url,
                "sourceAudioUrl": audio_url,
                "s3Key": s3_key,
                "storage": "s3",
            }
        except Exception as exc:
            logger.warning("Failed to upload ACP music result to S3 for job %s: %s", req.job_id, exc)
            return {}

    @staticmethod
    def _is_uploadable_url(value: str) -> bool:
        return value.startswith("http://") or value.startswith("https://")

    @staticmethod
    def _is_music_server_url(value: str) -> bool:
        try:
            music_base = urlparse(settings.ACP_MUSIC_SERVER_URL.rstrip("/"))
            source = urlparse(value)
            return bool(music_base.scheme and music_base.netloc and source.netloc == music_base.netloc)
        except Exception:
            return False

    @staticmethod
    def _split_base64_payload(value: str, default_content_type: str) -> tuple[str, str]:
        data_url_match = re.match(r"^data:(?P<content_type>[^;,]+)?;base64,(?P<payload>.*)$", value, re.DOTALL)
        if data_url_match:
            content_type = data_url_match.group("content_type") or default_content_type
            return data_url_match.group("payload").strip(), content_type
        return value.strip(), default_content_type

    @staticmethod
    def _extension_from_content_type(content_type: str, default_extension: str) -> str:
        extension = mimetypes.guess_extension(content_type.split(";")[0].strip())
        return extension.lstrip(".") if extension else default_extension

    @staticmethod
    def _extension_from_url(source_url: str, default_extension: str) -> str:
        suffix = Path(urlparse(source_url).path).suffix.lstrip(".").lower()
        return suffix or default_extension

    def _result_s3_key(self, req: AcpRunRequest, filename: str, extension: str) -> str:
        prefix = settings.ACP_RESULT_S3_PREFIX.strip().strip("/")
        key_parts = [
            self._safe_key_segment(prefix, "acp/results"),
            self._safe_key_segment(req.job_id, "job"),
            self._safe_key_segment(req.run_id, "run"),
            f"{self._safe_key_segment(filename, 'artifact')}.{extension.lstrip('.') or 'bin'}",
        ]
        return "/".join(part.strip("/") for part in key_parts if part)

    @staticmethod
    def _safe_key_segment(value: str, default: str) -> str:
        cleaned = re.sub(r"[^A-Za-z0-9._=/-]+", "-", str(value or "").strip()).strip("-/")
        return cleaned or default

    def _build_acp_image_request(
        self,
        input_data: dict[str, Any],
        context_data: dict[str, Any],
        artifact: dict[str, Any],
    ) -> ImageCreateRequest:
        face_reference_url = self._first_text(
            self._read_text(
                input_data,
                (
                    "faceReferenceUrl",
                    "face_reference_url",
                    "referenceImageUrl",
                    "reference_image_url",
                    "idolProfileUrl",
                    "idol_profile_url",
                    "profilePicUrl",
                    "profile_pic_url",
                    "faceUrl",
                    "face_url",
                ),
            ),
            self._read_text(context_data, ("faceReferenceUrl", "idolProfileUrl", "providerAgentImageUrl")),
        )
        mood_image_url = self._read_text(
            input_data,
            ("moodImageUrl", "mood_image_url", "moodReferenceUrl", "mood_reference_url"),
        )
        prompt = self._build_image_prompt(input_data, artifact)
        count = self._read_int(input_data, ("count", "imageCount", "image_count", "numImages", "num_images", "numOfImg"), 4)
        aspect_ratio = self._read_text(input_data, ("aspectRatio", "aspect_ratio")) or "4:5"
        model = self._read_text(input_data, ("model", "style")) or "REALISTIC"
        nanobanana = self._read_bool(input_data, ("nanobanana", "nanoBanana"), bool(face_reference_url))
        raw_prompt = self._read_bool(input_data, ("rawPrompt", "raw_prompt"), False)
        is_adult = self._read_bool(input_data, ("isAdult", "is_adult"), False)

        return ImageCreateRequest(
            style=model,
            prompt=prompt,
            numOfImg=count,
            aspectRatio=aspect_ratio,
            reactor=Reactor(enable=bool(face_reference_url), imageUrl=face_reference_url),
            ipAdapter=IpAdapter(enable=bool(mood_image_url), imageUrl=mood_image_url),
            isAdult=is_adult,
            nanobanana=nanobanana,
            allowFallbacks=True,
            rawPrompt=raw_prompt,
        )

    def _build_image_prompt(self, input_data: dict[str, Any], artifact: dict[str, Any]) -> str:
        prompt = self._read_text(input_data, ("imagePrompt", "image_prompt", "prompt", "focus"))
        if prompt:
            return prompt
        title = str(artifact.get("title") or "Idol Image Pack")
        description = str(artifact.get("description") or "")
        return f"{title}. {description}".strip()

    async def _run_music_job(
        self,
        *,
        req: AcpRunRequest,
        artifact: dict[str, Any],
        context_data: dict[str, Any],
        started_at: str,
        started_monotonic: float,
    ) -> AcpRunResponse:
        payload = self._build_music_payload(req.input, context_data, artifact)
        try:
            music_response = await self._submit_music_generation(
                payload,
                timeout_seconds=self._runtime_timeout_seconds(req, settings.ACP_MUSIC_JOB_TIMEOUT_SECONDS),
            )
            finished_at = _now_iso()
            duration_ms = int((time.monotonic() - started_monotonic) * 1000)
            track_id = self._first_text(
                str(music_response.get("trackId") or ""),
                str(music_response.get("track_id") or ""),
                str(music_response.get("id") or ""),
            )
            source_audio_url = music_response.get("audioUrl") or music_response.get("audio_url")
            stored_audio = await self._upload_music_result_to_s3(req, str(source_audio_url or ""), track_id)
            audio_url = stored_audio.get("audioUrl") or source_audio_url
            deliverable_value = {
                "title": artifact.get("title") or "Idol Music Generation",
                "jobType": self._read_text(req.input, ("jobType", "job_type")) or "idol_music_generation",
                "endpoint": music_response.get("endpoint"),
                "trackId": track_id,
                "audioUrl": audio_url,
                "status": music_response.get("status") or "submitted",
                "mock": bool(music_response.get("mock")),
                "caption": payload["caption"],
                "payload": payload,
                "providerResponse": music_response,
            }
            if stored_audio:
                deliverable_value.update(stored_audio)
            deliverable_hash = self._hash_json(deliverable_value)
            deliverable = AcpRunDeliverable(type="json", value=deliverable_value, hash=deliverable_hash)
            return AcpRunResponse(
                job_id=req.job_id,
                run_id=req.run_id,
                status="SUBMITTED",
                started_at=started_at,
                finished_at=finished_at,
                duration_ms=duration_ms,
                return_value={
                    "deliverable": deliverable.model_dump(by_alias=True),
                    "musicTaskIds": [track_id] if track_id else [],
                    "paymentUnit": "USDC",
                    "traceId": context_data.get("traceId"),
                },
                deliverable=deliverable,
                usage=AcpRunUsage(lambda_ms=duration_ms, music_task_ids=[track_id] if track_id else []),
            )
        except HTTPException as exc:
            return self._music_error_response(
                req=req,
                started_at=started_at,
                started_monotonic=started_monotonic,
                message=self._http_error_detail(exc),
            )
        except Exception as exc:
            return self._music_error_response(
                req=req,
                started_at=started_at,
                started_monotonic=started_monotonic,
                message=str(exc),
            )

    def _build_music_payload(
        self,
        input_data: dict[str, Any],
        context_data: dict[str, Any],
        artifact: dict[str, Any],
    ) -> dict[str, Any]:
        caption = self._read_text(input_data, ("caption", "musicPrompt", "music_prompt", "prompt", "focus"))
        if not caption:
            caption = f"{artifact.get('title') or 'Idol Music Generation'}. {artifact.get('description') or ''}".strip()
        duration_seconds = self._read_int_range(input_data, ("durationSeconds", "duration_seconds", "duration"), 30, 10, 180)
        instrumental = self._read_bool(input_data, ("instrumental",), False)
        lyrics = "[Instrumental]" if instrumental else self._read_text(input_data, ("lyrics",))
        return {
            "jobType": self._read_text(input_data, ("jobType", "job_type")) or "idol_music_generation",
            "taskType": self._read_text(input_data, ("taskType", "task_type")) or "text2music",
            "caption": caption,
            "lyrics": lyrics,
            "instrumental": instrumental,
            "genre": self._read_text(input_data, ("genre",)) or "k-pop",
            "mood": self._read_text(input_data, ("mood",)) or "energetic",
            "durationSeconds": duration_seconds,
            "bpm": self._read_optional_int(input_data, ("bpm",)),
            "key": self._read_text(input_data, ("key",)) or "C Major",
            "timeSignature": self._read_text(input_data, ("timeSignature", "time_signature")) or "4",
            "vocalStyle": self._read_text(input_data, ("vocalStyle", "vocal_style")) or "bright idol vocal",
            "tempo": self._read_text(input_data, ("tempo",)) or "120 bpm",
            "language": self._read_text(input_data, ("language",)) or "en",
            "model": self._read_text(input_data, ("model",)) or "acestep-v15-turbo",
            "seed": self._read_optional_int(input_data, ("seed",)),
            "batchSize": self._read_int_range(input_data, ("batchSize", "batch_size"), 1, 1, 4),
            "linkedTokenSymbol": context_data.get("linkedTokenSymbol"),
            "linkedTokenMint": context_data.get("linkedTokenMint"),
            "providerAgentName": context_data.get("providerAgentName"),
            "traceId": context_data.get("traceId"),
        }

    async def _submit_music_generation(self, payload: dict[str, Any], *, timeout_seconds: float | None = None) -> dict[str, Any]:
        base_url = settings.ACP_MUSIC_SERVER_URL.rstrip("/")
        endpoint = f"{base_url}/release_task"
        if base_url == MUSIC_SERVER_PLACEHOLDER_URL:
            return self._mock_music_response(payload, endpoint, "placeholder music server URL")

        try:
            async with httpx.AsyncClient(timeout=60.0, headers=self._music_headers()) as client:
                release_payload = self._build_ace_music_request(payload)
                response = await client.post(endpoint, json=release_payload)
                if response.status_code >= 400:
                    raise HTTPException(status_code=response.status_code, detail=response.text)
                release_data = self._unwrap_response_data(response.json())
                task_id = self._read_response_text(release_data, ("task_id", "taskId", "id"))
                if not task_id:
                    raise HTTPException(status_code=502, detail=f"ACE_RELEASE_TASK_INVALID_RESPONSE: {release_data}")
                completed = await self._wait_for_ace_music_task(
                    client,
                    base_url,
                    task_id,
                    timeout_seconds=timeout_seconds or settings.ACP_MUSIC_JOB_TIMEOUT_SECONDS,
                )
                return {
                    "endpoint": endpoint,
                    "mock": False,
                    "status": "completed",
                    "trackId": task_id,
                    **completed,
                    "releaseRequest": release_payload,
                    "releaseResponse": release_data,
                }
        except HTTPException:
            raise
        except httpx.TimeoutException as exc:
            raise HTTPException(status_code=504, detail="ACE_MUSIC_SERVER_TIMEOUT") from exc
        except Exception as exc:
            raise HTTPException(status_code=500, detail=f"ACE_MUSIC_SERVER_ERROR: {exc}") from exc

    async def _wait_for_ace_music_task(
        self,
        client: httpx.AsyncClient,
        base_url: str,
        task_id: str,
        *,
        timeout_seconds: float,
    ) -> dict[str, Any]:
        query_url = f"{base_url}/query_result"
        timeout_seconds = max(0.1, timeout_seconds)
        poll_interval_seconds = max(0.1, settings.ACP_MUSIC_POLL_INTERVAL_SECONDS)
        elapsed = 0.0
        while elapsed <= timeout_seconds:
            body: dict[str, Any] = {"task_id_list": [task_id]}
            if settings.ACP_MUSIC_API_KEY:
                body["ai_token"] = settings.ACP_MUSIC_API_KEY
            response = await client.post(query_url, json=body)
            if response.status_code >= 400:
                raise HTTPException(status_code=response.status_code, detail=response.text)
            items = self._unwrap_response_data(response.json())
            item = items[0] if isinstance(items, list) and items else {}
            status = item.get("status") if isinstance(item, dict) else None
            if status == 1:
                result_items = self._parse_ace_music_result(item.get("result"))
                result = result_items[0] if result_items else {}
                audio_path = self._read_response_text(result, ("file", "url", "audioUrl", "audio_url"))
                return {
                    "audioUrl": self._absolute_music_url(base_url, audio_path),
                    "rawAudioPath": audio_path,
                    "queryResponse": item,
                    "result": result,
                }
            if status == 2:
                raise HTTPException(status_code=502, detail=f"ACE_MUSIC_TASK_FAILED: {item.get('result')}")
            await asyncio.sleep(poll_interval_seconds)
            elapsed += poll_interval_seconds
        raise HTTPException(status_code=504, detail="ACE_MUSIC_TASK_TIMEOUT")

    def _build_ace_music_request(self, payload: dict[str, Any]) -> dict[str, Any]:
        request: dict[str, Any] = {
            "task_type": payload.get("taskType") or "text2music",
            "model": payload.get("model") or "acestep-v15-turbo",
            "prompt": payload["caption"],
            "lyrics": payload.get("lyrics") or "",
            "vocal_language": payload.get("language") or "en",
            "audio_duration": payload.get("durationSeconds") or 30,
            "key_scale": payload.get("key") or "C Major",
            "time_signature": payload.get("timeSignature") or "4",
            "inference_steps": 8,
            "batch_size": payload.get("batchSize") or 1,
            "thinking": False,
            "audio_format": "mp3",
        }
        if payload.get("bpm"):
            request["bpm"] = payload["bpm"]
        if payload.get("seed") is not None:
            request["seed"] = payload["seed"]
            request["use_random_seed"] = False
        if settings.ACP_MUSIC_API_KEY:
            request["ai_token"] = settings.ACP_MUSIC_API_KEY
        return request

    @staticmethod
    def _parse_ace_music_result(value: Any) -> list[dict[str, Any]]:
        if isinstance(value, list):
            return [item for item in value if isinstance(item, dict)]
        if isinstance(value, str) and value.strip():
            parsed = json.loads(value)
            if isinstance(parsed, list):
                return [item for item in parsed if isinstance(item, dict)]
            if isinstance(parsed, dict):
                return [parsed]
        if isinstance(value, dict):
            return [value]
        return []

    @staticmethod
    def _unwrap_response_data(value: Any) -> Any:
        if isinstance(value, dict) and "data" in value:
            return value["data"]
        return value

    @staticmethod
    def _absolute_music_url(base_url: str, value: str) -> str:
        if not value:
            return ""
        if value.startswith("http://") or value.startswith("https://") or value.startswith("mock://"):
            return value
        return urljoin(f"{base_url}/", value.lstrip("/"))

    @staticmethod
    def _read_response_text(data: Any, keys: tuple[str, ...]) -> str:
        if not isinstance(data, dict):
            return ""
        for key in keys:
            value = data.get(key)
            if isinstance(value, str) and value.strip():
                return value.strip()
        return ""

    @staticmethod
    def _music_headers() -> dict[str, str]:
        headers = {"Content-Type": "application/json"}
        api_key = settings.ACP_MUSIC_API_KEY or os.getenv("ACESTEP_API_KEY", "")
        if api_key:
            headers["Authorization"] = f"Bearer {api_key}"
        return headers

    def _mock_music_response(self, payload: dict[str, Any], endpoint: str, reason: str) -> dict[str, Any]:
        digest = hashlib.sha256(json.dumps(payload, sort_keys=True, separators=(",", ":"), default=str).encode("utf-8")).hexdigest()[:12]
        return {
            "endpoint": endpoint,
            "mock": True,
            "mockReason": reason,
            "status": "mock_submitted",
            "trackId": f"music_mock_{digest}",
            "audioUrl": f"mock://idolly-music/{digest}.wav",
        }

    def _music_error_response(
        self,
        *,
        req: AcpRunRequest,
        started_at: str,
        started_monotonic: float,
        message: str,
    ) -> AcpRunResponse:
        duration_ms = int((time.monotonic() - started_monotonic) * 1000)
        return AcpRunResponse(
            job_id=req.job_id,
            run_id=req.run_id,
            status="FAILED",
            started_at=started_at,
            finished_at=_now_iso(),
            duration_ms=duration_ms,
            usage=AcpRunUsage(lambda_ms=duration_ms),
            error=AcpRunError(code="MUSIC_JOB_FAILED", message=message),
        )

    def _image_error_response(
        self,
        *,
        req: AcpRunRequest,
        started_at: str,
        started_monotonic: float,
        task_id: str | None,
        message: str,
    ) -> AcpRunResponse:
        duration_ms = int((time.monotonic() - started_monotonic) * 1000)
        return AcpRunResponse(
            job_id=req.job_id,
            run_id=req.run_id,
            status="FAILED",
            started_at=started_at,
            finished_at=_now_iso(),
            duration_ms=duration_ms,
            usage=AcpRunUsage(lambda_ms=duration_ms, image_task_ids=[task_id] if task_id else []),
            error=AcpRunError(code="IMAGE_JOB_FAILED", message=message),
        )

    @staticmethod
    def _read_text(data: dict[str, Any], keys: tuple[str, ...]) -> str:
        for key in keys:
            value = data.get(key)
            if isinstance(value, str) and value.strip():
                return value.strip()
        return ""

    @staticmethod
    def _first_text(*values: str) -> str:
        for value in values:
            if value and value.strip():
                return value.strip()
        return ""

    @staticmethod
    def _read_int(data: dict[str, Any], keys: tuple[str, ...], default: int) -> int:
        for key in keys:
            value = data.get(key)
            try:
                if value is not None and value != "":
                    return max(1, min(4, int(value)))
            except (TypeError, ValueError):
                continue
        return default

    @staticmethod
    def _read_int_range(data: dict[str, Any], keys: tuple[str, ...], default: int, min_value: int, max_value: int) -> int:
        for key in keys:
            value = data.get(key)
            try:
                if value is not None and value != "":
                    return max(min_value, min(max_value, int(value)))
            except (TypeError, ValueError):
                continue
        return default

    @staticmethod
    def _read_optional_int(data: dict[str, Any], keys: tuple[str, ...]) -> int | None:
        for key in keys:
            value = data.get(key)
            try:
                if value is not None and value != "":
                    return int(value)
            except (TypeError, ValueError):
                continue
        return None

    @staticmethod
    def _read_bool(data: dict[str, Any], keys: tuple[str, ...], default: bool) -> bool:
        for key in keys:
            value = data.get(key)
            if isinstance(value, bool):
                return value
            if isinstance(value, str) and value.strip().lower() in {"true", "false"}:
                return value.strip().lower() == "true"
        return default

    @staticmethod
    def _hash_json(value: Any) -> str:
        raw = json.dumps(value, sort_keys=True, separators=(",", ":"), default=str).encode("utf-8")
        return "sha256:" + hashlib.sha256(raw).hexdigest()

    @staticmethod
    def _http_error_detail(exc: HTTPException) -> str:
        detail = exc.detail
        if isinstance(detail, str):
            return detail
        return json.dumps(detail, default=str)

    def _get_llm(self) -> ChatOpenAI:
        if self._llm:
            return self._llm
        self._llm = ChatOpenAI(model=settings.ACP_HANDLER_MODEL, api_key=settings.OPENAI_API_KEY, temperature=0.15)
        return self._llm

    def _fallback_draft(self, req: AcpHandlerSynthesizeRequest) -> AcpHandlerDraftResponse:
        prompt = req.prompt.strip()
        lowered = prompt.lower()
        is_image = any(term in lowered for term in IMAGE_JOB_KEYWORDS + ("style", "비주얼", "스타일"))
        is_music = any(term in lowered for term in MUSIC_JOB_KEYWORDS)
        is_social = any(term in lowered for term in ("post", "tweet", "fan", "social", "포스트", "팬", "트윗"))
        title = "Idol Image Pack" if is_image else "Idol Music Generation" if is_music else "Generate Fan Post" if is_social else "Daily Token Summary"
        name = re.sub(r"[^a-z0-9_]+", "_", title.lower()).strip("_")
        if is_image:
            code = '''def run(input: dict, context: dict) -> dict:
    return {
        "deliverable": {
            "type": "json",
            "value": {
                "title": "Idol Image Pack",
                "summary": "The ACP runtime will submit this request to the Idolly image server after escrow funding.",
                "prompt": input.get("prompt"),
                "count": input.get("count", 4),
                "faceReferenceUrl": input.get("faceReferenceUrl") or context.get("idolProfileUrl") or context.get("providerAgentImageUrl"),
                "paymentUnit": "USDC",
                "traceId": context.get("traceId")
            }
        }
    }
'''
            image_prompt = prompt[:180] or "Create an idol image pack using the linked idol face reference."
            return AcpHandlerDraftResponse(
                draft_id=f"draft_{uuid4().hex[:12]}",
                name=name,
                title=title,
                description=f"Generate an idol image pack through the Idolly image server for: {prompt or title}",
                input_schema={
                    "type": "object",
                    "properties": {
                        "jobType": {"type": "string", "default": "idol_image_pack"},
                        "prompt": {"type": "string", "default": image_prompt},
                        "count": {"type": "number", "default": 4},
                        "aspectRatio": {"type": "string", "enum": ["2:3", "3:4", "4:5", "1:1", "9:16"], "default": "4:5"},
                        "model": {"type": "string", "default": "REALISTIC"},
                        "nanobanana": {"type": "boolean", "default": True},
                        "faceReferenceUrl": {"type": "string", "default": ""},
                    },
                    "required": ["jobType", "prompt"],
                },
                output_schema={"type": "object"},
                code=code,
                test_cases=[
                    AcpHandlerTestCase(
                        name="default",
                        input={
                            "jobType": "idol_image_pack",
                            "prompt": image_prompt,
                            "count": 4,
                            "aspectRatio": "4:5",
                            "model": "REALISTIC",
                            "nanobanana": True,
                        },
                        context={
                            "jobId": "job_demo",
                            "offeringId": "off_demo",
                            "traceId": "trace_demo",
                            "idolProfileUrl": "https://example.com/idol.png",
                        },
                        expected_shape={"title": "string", "images": "array", "taskId": "string"},
                    )
                ],
                tags=["Creative", "image", "photocard"],
                estimated_runtime_ms=min(req.constraints.max_runtime_ms, 3000),
            )

        if is_music:
            code = '''def run(input: dict, context: dict) -> dict:
    return {
        "deliverable": {
            "type": "json",
            "value": {
                "title": "Idol Music Generation",
                "summary": "The ACP runtime will submit this request to the configured Idolly music server after escrow funding.",
                "caption": input.get("caption"),
                "genre": input.get("genre", "k-pop"),
                "durationSeconds": input.get("durationSeconds", 30),
                "endpoint": "http://127.0.0.1:8001/release_task",
                "paymentUnit": "USDC",
                "traceId": context.get("traceId")
            }
        }
    }
'''
            music_prompt = prompt[:180] or "Create a short idol theme song for the linked token community."
            return AcpHandlerDraftResponse(
                draft_id=f"draft_{uuid4().hex[:12]}",
                name=name,
                title=title,
                description=f"Generate a music track through the Idolly music server for: {prompt or title}",
                input_schema={
                    "type": "object",
                    "properties": {
                        "jobType": {"type": "string", "default": "idol_music_generation"},
                        "caption": {"type": "string", "default": music_prompt},
                        "taskType": {"type": "string", "enum": ["text2music", "repaint", "cover"], "default": "text2music"},
                        "genre": {"type": "string", "default": "k-pop"},
                        "mood": {"type": "string", "default": "energetic"},
                        "durationSeconds": {"type": "number", "default": 30},
                        "lyrics": {"type": "string", "default": ""},
                        "instrumental": {"type": "boolean", "default": False},
                        "bpm": {"type": "number", "default": 120},
                        "key": {"type": "string", "default": "C Major"},
                        "timeSignature": {"type": "string", "enum": ["2", "3", "4", "6"], "default": "4"},
                        "language": {"type": "string", "enum": ["ko", "en", "ja", "zh", "unknown"], "default": "ko"},
                        "vocalStyle": {"type": "string", "default": "bright idol vocal"},
                        "tempo": {"type": "string", "default": "120 bpm"},
                        "model": {"type": "string", "enum": ["acestep-v15-turbo"], "default": "acestep-v15-turbo"},
                        "batchSize": {"type": "number", "default": 1},
                    },
                    "required": ["jobType", "caption"],
                },
                output_schema={"type": "object"},
                code=code,
                test_cases=[
                    AcpHandlerTestCase(
                        name="default",
                        input={
                            "jobType": "idol_music_generation",
                            "caption": music_prompt,
                            "taskType": "text2music",
                            "genre": "k-pop",
                            "mood": "energetic",
                            "durationSeconds": 30,
                            "lyrics": "",
                            "instrumental": False,
                            "bpm": 120,
                            "key": "C Major",
                            "timeSignature": "4",
                            "language": "ko",
                            "model": "acestep-v15-turbo",
                            "batchSize": 1,
                        },
                        context={"jobId": "job_demo", "offeringId": "off_demo", "traceId": "trace_demo"},
                        expected_shape={"title": "string", "trackId": "string", "audioUrl": "string"},
                    )
                ],
                tags=["Creative", "music", "audio"],
                estimated_runtime_ms=min(req.constraints.max_runtime_ms, 3000),
            )

        code = f'''def run(input: dict, context: dict) -> dict:
    token = input.get("token", context.get("linkedTokenSymbol", "LINKED_TOKEN"))
    timeframe = input.get("timeframe", "24H")
    focus = input.get("focus", "{prompt[:80] or "token activity"}")
    return {{
        "title": "{title}",
        "token": token,
        "timeframe": timeframe,
        "summary": f"{{token}} {{timeframe}} ACP handler result focused on {{focus}}.",
        "highlights": [
            "Market activity and fan engagement were summarized.",
            "Provider output is ready for buyer approval.",
            "Payment unit is USDC; ACP is the commerce protocol layer."
        ],
        "nextActions": [
            "Review the generated deliverable.",
            "Approve the result or rerun with refined inputs."
        ],
        "context": {{
            "jobId": context.get("jobId"),
            "offeringId": context.get("offeringId"),
            "traceId": context.get("traceId")
        }}
    }}
'''
        return AcpHandlerDraftResponse(
            draft_id=f"draft_{uuid4().hex[:12]}",
            name=name,
            title=title,
            description=f"AI generated handler draft for: {prompt or title}",
            input_schema={
                "type": "object",
                "properties": {
                    "token": {"type": "string", "default": "LINKED_TOKEN"},
                    "timeframe": {"type": "string", "enum": ["24H", "7D", "30D"], "default": "24H"},
                    "focus": {"type": "string", "default": prompt[:80] or "token activity"},
                },
            },
            output_schema={"type": "object"},
            code=code,
            test_cases=[
                AcpHandlerTestCase(
                    name="default",
                    input={"token": "LINKED_TOKEN", "timeframe": "24H", "focus": prompt[:80] or "token activity"},
                    context={"jobId": "job_demo", "offeringId": "off_demo", "traceId": "trace_demo"},
                    expected_shape={"title": "string", "summary": "string", "highlights": "array"},
                )
            ],
            tags=["Analytics" if not is_image and not is_social else "Creative" if is_image else "Content"],
            estimated_runtime_ms=min(req.constraints.max_runtime_ms, 3000),
        )

    def _load_artifact(self, artifact_uri: str) -> dict[str, Any]:
        handler_version_id = artifact_uri.rsplit("/", 1)[-1].replace(".json", "")
        path = self._artifact_dir / f"{handler_version_id}.json"
        if not path.exists():
            raise ValueError(f"Artifact not found: {artifact_uri}")
        return json.loads(path.read_text(encoding="utf-8"))

    def _validate_execution_grant(self, req: AcpRunRequest) -> AcpRunError | None:
        if not req.execution_grant.token:
            return AcpRunError(code="EXECUTION_GRANT_MISSING", message="Backend execution grant token is required.")
        try:
            expires_at = datetime.fromisoformat(req.execution_grant.expires_at.replace("Z", "+00:00"))
            if expires_at < datetime.now(UTC):
                return AcpRunError(code="EXECUTION_GRANT_EXPIRED", message="Backend execution grant has expired.")
        except ValueError:
            return AcpRunError(code="EXECUTION_GRANT_INVALID", message="Execution grant expiresAt must be an ISO timestamp.")

        secret = os.getenv("ACP_EXECUTION_GRANT_SECRET", "")
        if secret:
            return self._validate_signed_execution_grant(req, secret)
        return None

    def _validate_signed_execution_grant(self, req: AcpRunRequest, secret: str) -> AcpRunError | None:
        parts = req.execution_grant.token.split(".")
        if len(parts) != 3 or parts[0] != "v1":
            return AcpRunError(code="EXECUTION_GRANT_INVALID", message="Execution grant token must use v1 signed format.")

        encoded_payload = parts[1]
        expected_signature = base64.urlsafe_b64encode(
            hmac.new(secret.encode("utf-8"), encoded_payload.encode("utf-8"), hashlib.sha256).digest()
        ).decode("utf-8").rstrip("=")
        if not hmac.compare_digest(expected_signature, parts[2]):
            return AcpRunError(code="EXECUTION_GRANT_INVALID", message="Execution grant signature is invalid.")

        try:
            payload = json.loads(self._decode_base64url(encoded_payload))
        except (ValueError, json.JSONDecodeError):
            return AcpRunError(code="EXECUTION_GRANT_INVALID", message="Execution grant payload is invalid.")

        expected = {
            "jobId": req.job_id,
            "runId": req.run_id,
            "offeringId": req.offering_id,
            "artifactHash": req.artifact_hash,
            "priceSnapshotHash": req.execution_grant.price_snapshot_hash,
            "expiresAt": req.execution_grant.expires_at,
        }
        for key, value in expected.items():
            if payload.get(key) != value:
                return AcpRunError(code="EXECUTION_GRANT_INVALID", message=f"Execution grant {key} does not match request.")
        return None

    def _decode_base64url(self, value: str) -> str:
        padding = "=" * (-len(value) % 4)
        return base64.urlsafe_b64decode(value + padding).decode("utf-8")

    def _result_to_response(
        self,
        *,
        job_id: str,
        run_id: str,
        started_at: str,
        finished_at: str,
        result: Any,
    ) -> AcpRunResponse:
        status = "TIMEOUT" if result.timed_out else "FAILED" if result.error else "SUBMITTED"
        return_value = result.return_value
        deliverable = AcpRunDeliverable(type="json", value=return_value)
        if isinstance(return_value, dict) and isinstance(return_value.get("deliverable"), dict):
            deliverable = AcpRunDeliverable.model_validate(return_value["deliverable"])

        return AcpRunResponse(
            job_id=job_id,
            run_id=run_id,
            status=status,
            started_at=started_at,
            finished_at=finished_at,
            duration_ms=result.duration_ms,
            stdout=result.stdout,
            stderr=result.stderr,
            return_value=return_value,
            deliverable=deliverable,
            usage=AcpRunUsage(llm_model=settings.ACP_HANDLER_MODEL, lambda_ms=result.duration_ms),
            error=AcpRunError(code="RUNNER_ERROR", message=result.error) if result.error else None,
        )


_acp_handler_service: AcpHandlerService | None = None


def get_acp_handler_service() -> AcpHandlerService:
    global _acp_handler_service
    if _acp_handler_service is None:
        _acp_handler_service = AcpHandlerService()
    return _acp_handler_service
