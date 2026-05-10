from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field


def to_camel(value: str) -> str:
    parts = value.split("_")
    return parts[0] + "".join(part.capitalize() for part in parts[1:])


class AcpHandlerModel(BaseModel):
    model_config = ConfigDict(
        alias_generator=to_camel,
        populate_by_name=True,
    )


class AcpHandlerConstraints(AcpHandlerModel):
    language: Literal["PYTHON"] = "PYTHON"
    allowed_tools: list[str] = Field(default_factory=list)
    max_runtime_ms: int = 120000


class AcpHandlerTestCase(AcpHandlerModel):
    name: str
    input: dict[str, Any] = Field(default_factory=dict)
    context: dict[str, Any] = Field(default_factory=dict)
    expected_shape: dict[str, Any] = Field(default_factory=dict)


class AcpHandlerSynthesizeRequest(AcpHandlerModel):
    owner_user_id: str | None = None
    front_idol_id: str | None = None
    prompt: str
    constraints: AcpHandlerConstraints = Field(default_factory=AcpHandlerConstraints)


class AcpHandlerDraftResponse(AcpHandlerModel):
    draft_id: str
    name: str
    title: str
    description: str
    input_schema: dict[str, Any] = Field(default_factory=dict)
    output_schema: dict[str, Any] = Field(default_factory=dict)
    code: str
    test_cases: list[AcpHandlerTestCase] = Field(default_factory=list)
    tags: list[str] = Field(default_factory=list)
    estimated_runtime_ms: int = 60000


class AcpHandlerValidateRequest(AcpHandlerModel):
    code: str
    input_schema: dict[str, Any] = Field(default_factory=dict)
    output_schema: dict[str, Any] = Field(default_factory=dict)


class AcpHandlerValidateResponse(AcpHandlerModel):
    valid: bool
    errors: list[str] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)
    contract: str = "def run(input: dict, context: dict) -> dict"


class AcpHandlerPackageRequest(AcpHandlerModel):
    offering_id: str
    draft_id: str | None = None
    name: str | None = None
    title: str | None = None
    description: str | None = None
    code: str
    input_schema: dict[str, Any] = Field(default_factory=dict)
    output_schema: dict[str, Any] = Field(default_factory=dict)


class AcpHandlerPackageResponse(AcpHandlerModel):
    handler_version_id: str
    artifact_uri: str
    artifact_hash: str
    language: Literal["PYTHON"] = "PYTHON"
    status: Literal["VALIDATED"] = "VALIDATED"


class AcpHandlerTestRequest(AcpHandlerModel):
    code: str
    input: dict[str, Any] = Field(default_factory=dict)
    context: dict[str, Any] = Field(default_factory=dict)
    timeout_ms: int = 120000


class AcpRunContext(AcpHandlerModel):
    buyer_user_id: str | None = None
    buyer_agent_id: str | None = None
    seller_user_id: str
    seller_agent_id: str | None = None
    provider_agent_name: str | None = None
    provider_agent_image_url: str | None = None
    idol_profile_url: str | None = None
    face_reference_url: str | None = None
    front_idol_id: str | None = None
    provider_agent_asset: str | None = None
    linked_token_mint: str | None = None
    linked_token_symbol: str | None = None
    offering_title: str | None = None
    offering_description: str | None = None
    offering_category: str | None = None
    offering_tags: list[str] = Field(default_factory=list)
    escrow_account: str | None = None
    settlement_asset: Literal["USDC"] = "USDC"
    trace_id: str


class AcpExecutionGrant(AcpHandlerModel):
    token: str
    expires_at: str
    price_snapshot_hash: str


class AcpRunRequest(AcpHandlerModel):
    job_id: str
    run_id: str
    offering_id: str
    handler_version_id: str
    artifact_uri: str
    artifact_hash: str
    input: dict[str, Any] = Field(default_factory=dict)
    context: AcpRunContext
    execution_grant: AcpExecutionGrant
    runtime_seconds: int = Field(default=120, ge=1, le=600)


class AcpRunDeliverable(AcpHandlerModel):
    type: Literal["json", "text", "image", "file"] = "json"
    value: Any = None
    uri: str | None = None
    hash: str | None = None


class AcpRunUsage(AcpHandlerModel):
    llm_model: str | None = None
    llm_tokens: int | None = None
    lambda_ms: int | None = None
    image_task_ids: list[str] = Field(default_factory=list)
    music_task_ids: list[str] = Field(default_factory=list)


class AcpRunError(AcpHandlerModel):
    code: str
    message: str


class AcpRunResponse(AcpHandlerModel):
    job_id: str
    run_id: str
    status: Literal["SUBMITTED", "FAILED", "TIMEOUT"]
    started_at: str
    finished_at: str
    duration_ms: int
    stdout: str = ""
    stderr: str = ""
    return_value: Any = None
    deliverable: AcpRunDeliverable = Field(default_factory=AcpRunDeliverable)
    usage: AcpRunUsage = Field(default_factory=AcpRunUsage)
    error: AcpRunError | None = None
