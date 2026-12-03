"""Pydantic request/response schemas for Hospitality RL API endpoints."""

from __future__ import annotations

from typing import Optional

from pydantic import BaseModel, Field


class HospitalityTrainRequest(BaseModel):
    model_name: str = Field(default="hospitality_ppo", min_length=1, max_length=64)
    scenario_name: str = Field(default="protocol_b_train", min_length=1)
    total_episodes: int = Field(default=300, ge=5, le=5000)
    max_steps_per_episode: int = Field(default=120, ge=10, le=500)
    rollout_min_transitions: int = Field(default=256, ge=32, le=16384)
    learning_rate: float = Field(default=3e-4, gt=0.0, le=0.1)
    gamma: float = Field(default=0.99, gt=0.0, le=1.0)
    gae_lambda: float = Field(default=0.95, ge=0.0, le=1.0)
    clip_eps: float = Field(default=0.2, gt=0.0, lt=1.0)
    ppo_epochs: int = Field(default=4, ge=1, le=20)
    minibatch_size: int = Field(default=64, ge=16, le=2048)
    entropy_coef: float = Field(default=0.02, ge=0.0, le=1.0)
    value_coef: float = Field(default=0.5, gt=0.0, le=5.0)
    hidden_dim: int = Field(default=256, ge=32, le=512)
    save_interval: int = Field(default=50, ge=1, le=1000)
    dynamic_requests: bool = True
    randomize_demand: bool = True
    device: str = Field(default="auto")
    lr_schedule: str = Field(default="linear")
    seed: int = Field(default=42, ge=0)
    allow_overwrite: bool = False
    sync: bool = False


class HospitalityLiveCreateRequest(BaseModel):
    scenario_name: str = Field(default="bistro_narrow_aisle", min_length=1)
    model_id: Optional[str] = None
    max_steps: int = Field(default=120, ge=10, le=500)
    seed: int = Field(default=0, ge=0)
    deterministic: bool = True
    dynamic_requests: bool = False


class HospitalityLiveStepRequest(BaseModel):
    allow_when_paused: bool = False
    keep_paused: bool = False


class HospitalityLiveResetRequest(BaseModel):
    seed: Optional[int] = Field(default=None, ge=0)
    scenario_name: Optional[str] = None
    model_id: Optional[str] = None
    max_steps: Optional[int] = Field(default=None, ge=10, le=500)
    deterministic: Optional[bool] = None
    dynamic_requests: Optional[bool] = None


class HospitalityLoadModelRequest(BaseModel):
    model_id: str = Field(min_length=1)


class HospitalitySaveModelRequest(BaseModel):
    model_name: str = Field(min_length=1, max_length=64)
    source_model_id: Optional[str] = None


class HospitalityEvaluateRequest(BaseModel):
    model_id: Optional[str] = None
    scenarios: Optional[list[str]] = None
    seeds: Optional[list[int]] = None
    episodes_per_scenario: int = Field(default=1, ge=1, le=20)
    max_steps: int = Field(default=120, ge=10, le=500)
    dynamic_requests: bool = False
    seed: int = Field(default=1000, ge=0)


class HospitalityBenchmarkRequest(BaseModel):
    scenarios: Optional[list[str]] = None
    seeds: Optional[list[int]] = Field(default_factory=lambda: [0, 101, 202])
    strategies: Optional[list[str]] = None
    max_steps: int = Field(default=120, ge=10, le=500)
    dynamic_requests: bool = False
    rl_model_id: Optional[str] = None
