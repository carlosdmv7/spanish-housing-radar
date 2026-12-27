"""Pydantic schemas for the official per-town counts: homes sold and residents."""
from __future__ import annotations

from datetime import date

from pydantic import BaseModel, Field


class HomeSalesRecord(BaseModel):
    """One covered town, one quarter. Zero is a real answer in a village."""

    ine_code: str = Field(..., pattern=r"^\d{5}$", description="Ours: the sheet has only names")
    municipality: str = Field(..., min_length=1, description="Verbatim, e.g. \"Eliana (l')\"")
    period_date: date = Field(..., description="Last day of the quarter")
    # València's busiest quarter on record is under 5,000.
    homes_sold: int = Field(..., ge=0, le=20_000)
    is_provisional: bool = Field(..., description="Marked (*) by the ministry; revised later")


class PopulationRecord(BaseModel):
    """Residents of one town on 1 January of one year."""

    ine_code: str = Field(..., pattern=r"^\d{5}$")
    municipality: str = Field(..., min_length=1, description="Verbatim, e.g. 'Pobla de Farnals, la'")
    year: int = Field(..., ge=1990, le=2100)
    population: int = Field(..., gt=0, le=2_000_000)
