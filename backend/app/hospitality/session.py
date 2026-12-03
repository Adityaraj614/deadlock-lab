"""In-memory live simulation session for the Hospitality Lab API."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any

from app.hospitality.engine import HospitalityEngine
from app.hospitality.models import (
    HospitalityMetrics,
    HospitalityState,
    HospitalityStrategy,
)
from app.hospitality.scenario_loader import build_hospitality_state


@dataclass
class HospitalitySession:
    map_id: str | None = None
    strategy: HospitalityStrategy = HospitalityStrategy.FULL
    max_steps: int = 120
    seed: int = 0
    engine: HospitalityEngine | None = None
    replay: list[dict[str, Any]] = field(default_factory=list)

    @property
    def loaded(self) -> bool:
        return self.engine is not None

    @property
    def state(self) -> HospitalityState:
        if self.engine is None:
            raise RuntimeError("Load a hospitality scenario first")
        return self.engine.state

    @property
    def metrics(self) -> HospitalityMetrics:
        if self.engine is None:
            return HospitalityMetrics()
        return self.engine.state.metrics

    def _snapshot(self) -> None:
        self.replay.append(self.serialize_state())

    def serialize_state(self) -> dict[str, Any]:
        return self.state.model_dump(mode="json")

    def load(
        self,
        map_id: str,
        strategy: str | HospitalityStrategy = HospitalityStrategy.FULL,
        max_steps: int = 120,
        seed: int = 0,
    ) -> HospitalityState:
        if max_steps < 1:
            raise ValueError("max_steps must be at least 1")
        strategy_enum = (
            strategy
            if isinstance(strategy, HospitalityStrategy)
            else HospitalityStrategy(str(strategy).lower())
        )
        initial_state = build_hospitality_state(
            map_id=map_id,
            strategy=strategy_enum,
            max_steps=max_steps,
            seed=seed,
        )
        self.map_id = map_id
        self.strategy = strategy_enum
        self.max_steps = max_steps
        self.seed = seed
        self.engine = HospitalityEngine(initial_state)
        self.replay = []
        self._snapshot()
        return self.state

    def set_strategy(self, strategy: str | HospitalityStrategy) -> HospitalityState:
        if self.engine is None:
            raise RuntimeError("Load a hospitality scenario first")
        strategy_enum = (
            strategy
            if isinstance(strategy, HospitalityStrategy)
            else HospitalityStrategy(str(strategy).lower())
        )
        self.strategy = strategy_enum
        self.engine.set_strategy(strategy_enum)
        self.engine.log_event(f"Switched coordination strategy to {strategy_enum.value.upper()}")
        return self.state

    def step(self) -> HospitalityState:
        if self.engine is None:
            raise RuntimeError("Load a hospitality scenario first")
        if self.state.status in ("completed", "max_steps_reached", "deadlocked", "paused"):
            return self.state
        self.engine.step()
        self._snapshot()
        return self.state

    def run(self, steps: int | None = None) -> HospitalityState:
        if self.engine is None:
            raise RuntimeError("Load a hospitality scenario first")
        if steps is not None and steps < 1:
            raise ValueError("steps must be a positive integer")
        target_limit = (
            min(self.state.max_steps, self.state.current_step + steps)
            if steps is not None
            else self.state.max_steps
        )
        while (
            self.state.current_step < target_limit
            and self.state.status not in ("completed", "max_steps_reached", "deadlocked", "paused")
        ):
            self.step()
        return self.state

    def pause(self) -> HospitalityState:
        if self.engine is None:
            raise RuntimeError("Load a hospitality scenario first")
        self.engine.pause()
        return self.state

    def resume(self) -> HospitalityState:
        if self.engine is None:
            raise RuntimeError("Load a hospitality scenario first")
        self.engine.resume()
        return self.state

    def reset(self) -> HospitalityState:
        if self.engine is None or self.map_id is None:
            raise RuntimeError("Load a hospitality scenario first")
        return self.load(
            map_id=self.map_id,
            strategy=self.strategy,
            max_steps=self.max_steps,
            seed=self.seed,
        )

    def inject_request(
        self,
        *,
        target_id: str | None = None,
        station_id: str | None = None,
        priority: int = 2,
        label: str | None = None,
        request_type: str | None = None,
    ) -> HospitalityState:
        if self.engine is None:
            raise RuntimeError("Load a hospitality scenario first")
        self.engine.inject_request(
            target_id=target_id,
            station_id=station_id,
            priority=priority,
            label=label,
            request_type=request_type,
        )
        self._snapshot()
        return self.state
