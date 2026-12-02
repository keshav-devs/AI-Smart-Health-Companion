"""Authenticated health-education chat endpoint with optional confirmed-report context."""

import uuid

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.dependencies import get_active_profile_id, get_current_user
from app.models.user import User
from app.schemas.health_ai import HealthChatRequest, HealthChatResponse
from app.services.ai.base import AIConfigurationError, AIParseError, AIServiceError
from app.services.ai.health_assistant import answer_health_question

router = APIRouter(prefix="/chat", tags=["health_chat"])


@router.post("", response_model=HealthChatResponse)
async def chat(
    data: HealthChatRequest,
    current_user: User = Depends(get_current_user),
    profile_id: uuid.UUID = Depends(get_active_profile_id),
    db: AsyncSession = Depends(get_db),
) -> HealthChatResponse:
    try:
        return await answer_health_question(
            data.message,
            db=db,
            user_id=current_user.id,
            profile_id=profile_id,
            include_confirmed_reports=data.include_confirmed_reports,
            history=data.history,
        )
    except AIConfigurationError as exc:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc
    except (AIParseError, AIServiceError) as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="The health assistant is temporarily unavailable. Please try again later.",
        ) from exc
