"""Request and response schemas for patient-facing AI features."""

from typing import Literal

from pydantic import BaseModel, Field

from app.schemas.report import STANDARD_MEDICAL_DISCLAIMER


class HealthChatTurn(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(..., min_length=1, max_length=2000)


class HealthChatRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=2000)
    include_confirmed_reports: bool = False
    history: list[HealthChatTurn] = Field(default_factory=list, max_length=8)


class HealthChatResponse(BaseModel):
    answer: str = Field(..., min_length=1, max_length=6000)
    key_points: list[str] = Field(default_factory=list, max_length=5)
    next_steps: list[str] = Field(default_factory=list, max_length=3)
    emergency: bool = False
    report_context_used: bool = False
    reports_in_context: int = 0
    disclaimer: str = STANDARD_MEDICAL_DISCLAIMER


class DoctorQuestionSuggestionsResponse(BaseModel):
    suggestions: list[str] = Field(default_factory=list, max_length=8)
    disclaimer: str = STANDARD_MEDICAL_DISCLAIMER
