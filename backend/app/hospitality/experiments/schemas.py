"""Validated request and response models for Hospitality experiments."""

from __future__ import annotations

from typing import Literal, Optional

from pydantic import BaseModel, Field, model_validator

from app.hospitality.rl.benchmark import ALL_HOSPITALITY_STRATEGIES


class HospitalityExperimentRequest(BaseModel):
    scenarios: list[str] = Field(default_factory=lambda: ["all"])
    strategies: list[str] = Field(default_factory=lambda: list(ALL_HOSPITALITY_STRATEGIES))
    workload: Literal["static", "dynamic"] = "static"
    seed: int = Field(default=0, ge=0)
    runs: int = Field(default=3, ge=1, le=50)
    max_steps: int = Field(default=120, ge=1, le=2000)
    dynamic_arrivals: int = Field(default=0, ge=0, le=100)
    dynamic_start: int = Field(default=4, ge=0)
    dynamic_interval: int = Field(default=5, ge=1)
    priority_min: int = Field(default=1, ge=1, le=3)
    priority_max: int = Field(default=3, ge=1, le=3)
    rl_model_id: Optional[str] = None

    @model_validator(mode="after")
    def validate_experiment(self) -> "HospitalityExperimentRequest":
        if not self.scenarios:
            raise ValueError("At least one Hospitality scenario is required")
        if not self.strategies:
            raise ValueError("At least one coordination strategy is required")
        if self.priority_min > self.priority_max:
            raise ValueError("priority_min must not exceed priority_max")
        if self.workload == "static" and self.dynamic_arrivals:
            raise ValueError("dynamic_arrivals must be zero for static workload")
        return self


class HospitalityExperimentStartResponse(BaseModel):
    experiment_id: str
    status: str
    total_runs: int


class HospitalityExperimentDeleteResponse(BaseModel):
    experiment_id: str
    deleted: bool
