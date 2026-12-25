"""Pydantic schema for the ministry's quarterly appraisal values (valor tasado)."""
from __future__ import annotations

from datetime import date

from pydantic import BaseModel, Field


class AppraisalRecord(BaseModel):
    """One municipality, one quarter. Values in €/m²; None = not published."""

    province: str = Field(..., min_length=1)
    municipality: str = Field(..., min_length=1, description="Verbatim, e.g. 'Sagunto/Sagunt'")
    period_date: date = Field(..., description="Last day of the quarter")
    value_new: float | None = Field(None, gt=0, description="Homes up to five years old")
    value_used: float | None = Field(None, gt=0, description="Homes over five years old")
    # Outside this range is a parser reading the wrong column, not a price.
    value_total: float = Field(..., ge=200, le=15_000)
    appraisals: int | None = Field(None, ge=0, description="Appraisals behind value_total")
