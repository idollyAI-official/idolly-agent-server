from fastapi import APIRouter, HTTPException

from app.models.acp_handler_models import (
    AcpHandlerDraftResponse,
    AcpHandlerPackageRequest,
    AcpHandlerPackageResponse,
    AcpHandlerSynthesizeRequest,
    AcpHandlerTestRequest,
    AcpHandlerValidateRequest,
    AcpHandlerValidateResponse,
    AcpRunRequest,
    AcpRunResponse,
)
from app.services.acp_handler_service import get_acp_handler_service

router = APIRouter()


@router.post("/handlers/synthesize", response_model=AcpHandlerDraftResponse)
async def synthesize_handler(req: AcpHandlerSynthesizeRequest):
    try:
        return await get_acp_handler_service().synthesize(req)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc


@router.post("/handlers/validate", response_model=AcpHandlerValidateResponse)
async def validate_handler(req: AcpHandlerValidateRequest):
    try:
        return get_acp_handler_service().validate(req)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc


@router.post("/handlers/package", response_model=AcpHandlerPackageResponse)
async def package_handler(req: AcpHandlerPackageRequest):
    try:
        return get_acp_handler_service().package_handler(req)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc


@router.post("/handlers/test", response_model=AcpRunResponse)
async def test_handler(req: AcpHandlerTestRequest):
    try:
        return get_acp_handler_service().test_handler(req)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc


@router.post("/runs", response_model=AcpRunResponse)
async def run_handler(req: AcpRunRequest):
    try:
        return await get_acp_handler_service().run_paid_handler(req)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc


@router.get("/runs/{run_id}", response_model=AcpRunResponse)
async def get_run(run_id: str):
    run = get_acp_handler_service().get_run(run_id)
    if not run:
        raise HTTPException(status_code=404, detail="Run not found")
    return run
