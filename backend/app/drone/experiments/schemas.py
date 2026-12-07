"""Validated Pydantic schemas and defaults for Drone Lab experiments and analytics."""

from __future__ import annotations

from typing import Any, Literal, Optional

from pydantic import BaseModel, Field, model_validator

TrackType = Literal["show", "mission"]
AlgorithmType = Literal["baseline", "ppo"]
ExperimentMode = Literal["training", "evaluation"]
PPOMode = Literal["train", "continue", "evaluate"]
ExperimentStatus = Literal[
    "created",
    "queued",
    "initializing",
    "running",
    "paused",
    "completed",
    "failed",
    "cancelled",
]


class ShowRewardConfig(BaseModel):
    formationAccuracy: float = Field(default=1.5, ge=-100.0, le=100.0)
    progress: float = Field(default=2.0, ge=-100.0, le=100.0)
    transitionCompletion: float = Field(default=5.0, ge=-100.0, le=100.0)
    smoothMovement: float = Field(default=0.25, ge=-100.0, le=100.0)
    collisionAvoidance: float = Field(default=3.0, ge=-100.0, le=100.0)
    safeSeparation: float = Field(default=1.0, ge=-100.0, le=100.0)
    obstacleAvoidance: float = Field(default=2.5, ge=-100.0, le=100.0)
    controlEffort: float = Field(default=0.1, ge=-100.0, le=100.0)


class MissionRewardConfig(BaseModel):
    missionCompletion: float = Field(default=10.0, ge=-100.0, le=100.0)
    waypointProgress: float = Field(default=2.5, ge=-100.0, le=100.0)
    navigationEfficiency: float = Field(default=1.0, ge=-100.0, le=100.0)
    reducedTravelDistance: float = Field(default=0.5, ge=-100.0, le=100.0)
    obstacleAvoidance: float = Field(default=2.5, ge=-100.0, le=100.0)
    collisionAvoidance: float = Field(default=3.0, ge=-100.0, le=100.0)
    safeSeparation: float = Field(default=1.0, ge=-100.0, le=100.0)
    smoothMovement: float = Field(default=0.25, ge=-100.0, le=100.0)


class PPOHyperparameters(BaseModel):
    episodes: int = Field(default=30, ge=1, le=2000)
    maxSteps: int = Field(default=180, ge=10, le=2000)
    learningRate: float = Field(default=3e-4, gt=0.0, le=0.1)
    gamma: float = Field(default=0.99, ge=0.0, le=1.0)
    gaeLambda: float = Field(default=0.95, ge=0.0, le=1.0)
    ppoEpochs: int = Field(default=4, ge=1, le=30)
    minibatchSize: int = Field(default=64, ge=4, le=4096)
    checkpointInterval: int = Field(default=10, ge=1, le=500)
    clipEps: float = Field(default=0.2, gt=0.0, lt=1.0)
    entropyCoef: float = Field(default=0.01, ge=0.0, le=1.0)
    valueCoef: float = Field(default=0.5, gt=0.0, le=10.0)
    hiddenDim: int = Field(default=128, ge=32, le=512)
    device: str = Field(default="auto")


class EvaluationConfig(BaseModel):
    runs: int = Field(default=3, ge=1, le=50)
    seed: int = Field(default=1000, ge=0)
    maxSteps: int = Field(default=240, ge=10, le=3000)
    modelId: Optional[str] = None
    compareBaseline: bool = False


class CreateExperimentRequest(BaseModel):
    name: str = Field(default="", max_length=120)
    track: TrackType
    environmentId: str = Field(..., min_length=1)
    targetId: str = Field(..., min_length=1)
    placementMode: str = Field(default="auto")
    mode: ExperimentMode = "evaluation"
    algorithm: AlgorithmType = "baseline"
    ppoMode: PPOMode = "train"
    seed: int = Field(default=42, ge=0)
    conditions: str = Field(default="default")
    modelName: Optional[str] = None
    sourceModelId: Optional[str] = None
    parentExperimentId: Optional[str] = None
    ppo: PPOHyperparameters = Field(default_factory=PPOHyperparameters)
    showRewards: ShowRewardConfig = Field(default_factory=ShowRewardConfig)
    missionRewards: MissionRewardConfig = Field(default_factory=MissionRewardConfig)
    evaluation: EvaluationConfig = Field(default_factory=EvaluationConfig)
    autoStart: bool = False

    @model_validator(mode="after")
    def validate_combinations(self) -> "CreateExperimentRequest":
        if self.algorithm == "baseline" and self.mode == "training":
            raise ValueError("Traditional baseline does not support training mode; select evaluation mode.")
        if self.algorithm == "ppo":
            if self.mode == "training" and self.ppoMode == "evaluate":
                raise ValueError("PPO mode 'evaluate' requires experiment mode 'evaluation'.")
            if self.ppoMode in ("continue", "evaluate"):
                model_ref = (self.sourceModelId or self.evaluation.modelId or "").strip()
                if not model_ref:
                    raise ValueError(f"PPO mode '{self.ppoMode}' requires selecting an existing checkpoint model.")
        if self.ppo.minibatchSize > max(64, self.ppo.maxSteps * 10):
            # Keep minibatch valid without failing valid small runs; trainer also clamps to buffer len
            pass
        return self


class UpdateExperimentRequest(BaseModel):
    name: Optional[str] = Field(default=None, max_length=120)
    placementMode: Optional[str] = None
    seed: Optional[int] = Field(default=None, ge=0)
    ppo: Optional[PPOHyperparameters] = None
    showRewards: Optional[ShowRewardConfig] = None
    missionRewards: Optional[MissionRewardConfig] = None
    evaluation: Optional[EvaluationConfig] = None


class EvaluateExperimentRequest(BaseModel):
    runs: Optional[int] = Field(default=None, ge=1, le=50)
    seed: Optional[int] = Field(default=None, ge=0)
    maxSteps: Optional[int] = Field(default=None, ge=10, le=3000)
    modelId: Optional[str] = None
    compareBaseline: Optional[bool] = None


class SaveModelAsRequest(BaseModel):
    modelName: str = Field(..., min_length=1, max_length=80)


class CompareExperimentsRequest(BaseModel):
    track: TrackType
    experimentIds: list[str] = Field(..., min_length=1, max_length=12)


def get_defaults_payload() -> dict[str, Any]:
    return {
        "ppo": PPOHyperparameters().model_dump(),
        "showRewards": ShowRewardConfig().model_dump(),
        "missionRewards": MissionRewardConfig().model_dump(),
        "evaluation": EvaluationConfig().model_dump(),
        "showRewardLabels": [
            {"key": "formationAccuracy", "label": "Formation accuracy"},
            {"key": "progress", "label": "Progress"},
            {"key": "transitionCompletion", "label": "Transition completion"},
            {"key": "smoothMovement", "label": "Smooth movement"},
            {"key": "collisionAvoidance", "label": "Collision avoidance"},
            {"key": "safeSeparation", "label": "Safe separation"},
            {"key": "obstacleAvoidance", "label": "Obstacle avoidance"},
            {"key": "controlEffort", "label": "Control effort"},
        ],
        "missionRewardLabels": [
            {"key": "missionCompletion", "label": "Mission completion"},
            {"key": "waypointProgress", "label": "Waypoint progress"},
            {"key": "navigationEfficiency", "label": "Navigation efficiency"},
            {"key": "reducedTravelDistance", "label": "Reduced travel distance"},
            {"key": "obstacleAvoidance", "label": "Obstacle avoidance"},
            {"key": "collisionAvoidance", "label": "Collision avoidance"},
            {"key": "safeSeparation", "label": "Safe separation"},
            {"key": "smoothMovement", "label": "Smooth movement"},
        ],
    }
