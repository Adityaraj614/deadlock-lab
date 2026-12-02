from __future__ import annotations

from pathlib import Path
from typing import Any

import yaml


_CONFIG_PATH = Path(__file__).resolve().parents[3] / "configs" / "hospitality_scenarios.yaml"


def load_hospitality_scenarios(config_path: Path | None = None) -> dict[str, dict[str, Any]]:
    """Load predefined Hospitality Lab maps from YAML configuration."""
    path = config_path or _CONFIG_PATH
    with open(path, "r", encoding="utf-8") as file:
        data = yaml.safe_load(file) or {}
    if not isinstance(data, dict):
        raise ValueError("Hospitality scenarios config must be a mapping")
    return data


def get_hospitality_scenario(map_id: str, config_path: Path | None = None) -> dict[str, Any]:
    """Return a single Hospitality Lab map definition or raise KeyError."""
    scenarios = load_hospitality_scenarios(config_path)
    if map_id not in scenarios:
        raise KeyError(f"Unknown hospitality scenario '{map_id}'")
    return scenarios[map_id]
