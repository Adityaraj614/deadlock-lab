"""Coordinated Discrete(73) pair-assignment action space and masking for Hospitality RL."""

from __future__ import annotations

from typing import Optional

import numpy as np

from app.hospitality.models import CustomerRequest, HospitalityState
from app.hospitality.rl.observations import MAX_AGENTS, MAX_REQUESTS

ACTION_DIM = MAX_AGENTS * MAX_REQUESTS + 1  # 73
DEFER_ACTION_IDX = MAX_AGENTS * MAX_REQUESTS  # 72


def encode_action(agent_slot: int, req_slot: int) -> int:
    """Encode ``(agent_slot, req_slot)`` into a flat action index in ``0..71``."""
    if not (0 <= agent_slot < MAX_AGENTS and 0 <= req_slot < MAX_REQUESTS):
        raise ValueError(f"Slot out of bounds: ({agent_slot}, {req_slot})")
    return agent_slot * MAX_REQUESTS + req_slot


def decode_action(action_idx: int) -> tuple[Optional[int], Optional[int]]:
    """Decode action index; returns ``(None, None)`` for DEFER or ``(agent_slot, req_slot)``."""
    if action_idx == DEFER_ACTION_IDX:
        return None, None
    if not 0 <= action_idx < DEFER_ACTION_IDX:
        raise ValueError(f"Action index {action_idx} out of range [0, {DEFER_ACTION_IDX}]")
    return action_idx // MAX_REQUESTS, action_idx % MAX_REQUESTS


def build_action_mask(
    state: HospitalityState,
    slot_requests: list[Optional[CustomerRequest]],
) -> np.ndarray:
    """Return bool mask of length 73 enforcing availability, compatibility, and no duplicates."""
    mask = np.zeros(ACTION_DIM, dtype=bool)
    mask[DEFER_ACTION_IDX] = True

    station_ids = {s.id for s in state.stations}
    target_ids = {t.id for t in state.targets}

    agents = state.agents[:MAX_AGENTS]
    for a_idx, agent in enumerate(agents):
        if agent.phase != "idle" or agent.assigned_request_id is not None:
            continue
        for r_idx, req in enumerate(slot_requests[:MAX_REQUESTS]):
            if req is None:
                continue
            if (
                req.status == "pending"
                and req.assigned_agent_id is None
                and req.created_step <= state.current_step
                and req.station_id in station_ids
                and req.target_id in target_ids
            ):
                mask[a_idx * MAX_REQUESTS + r_idx] = True

    return mask


def count_feasible_pairs(mask: np.ndarray) -> int:
    """Return the number of valid non-DEFER ``(agent, request)`` assignment pairs."""
    return int(np.sum(mask[:DEFER_ACTION_IDX]))
