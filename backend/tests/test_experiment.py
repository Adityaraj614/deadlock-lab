from app.experiment import run_comparative_experiment, run_experiment
from app.simulation.multi_agent_executor import CoordinationStrategy
from app.simulation.session import SimulationSession


def _comparable_result(result: dict) -> dict:
    return {
        key: value
        for key, value in result.items()
        if key not in {"run_id", "execution_time"}
    }


def test_each_strategy_runs_and_returns_valid_result():
    for strategy in CoordinationStrategy:
        result = run_experiment("simple_warehouse", strategy=strategy, max_steps=100)

        assert result["strategy"] == strategy.value
        assert result["total_agents"] >= 0
        assert 0 <= result["completed_agents"] <= result["total_agents"]
        assert 0 <= result["completion_rate"] <= 100
        for key in (
            "current_step",
            "total_path_length",
            "waiting_steps",
            "blocked_events",
            "blocked_steps",
            "deadlocks_detected",
            "deadlock_recovery_attempts",
            "successful_recoveries",
            "recovery_attempts",
            "execution_time",
            "collisions_prevented",
        ):
            assert result[key] >= 0


def test_comparative_experiment_returns_all_strategies_with_consistent_shape():
    results = run_comparative_experiment("simple_warehouse", max_steps=100)

    assert set(results) == {strategy.value for strategy in CoordinationStrategy}
    keys = {frozenset(result) for result in results.values()}
    assert len(keys) == 1
    assert all(result["scenario"] == "simple_warehouse" for result in results.values())


def test_deterministic_experiment_outcomes_are_repeatable():
    first = run_experiment(
        "narrow_corridor", strategy=CoordinationStrategy.FULL, max_steps=100
    )
    second = run_experiment(
        "narrow_corridor", strategy=CoordinationStrategy.FULL, max_steps=100
    )

    assert _comparable_result(first) == _comparable_result(second)


def test_experiment_does_not_contaminate_a_later_simulation_session():
    before = SimulationSession()
    before.load("simple_warehouse", strategy=CoordinationStrategy.FULL)
    before.step()
    expected = before.serialize_state()

    run_experiment("congested_warehouse", strategy=CoordinationStrategy.DEADLOCK)

    after = SimulationSession()
    after.load("simple_warehouse", strategy=CoordinationStrategy.FULL)
    after.step()
    actual = after.serialize_state()

    assert actual["agents"] == expected["agents"]
    assert actual["current_step"] == expected["current_step"]
    assert {
        key: value
        for key, value in actual["metrics"].items()
        if key != "execution_time"
    } == {
        key: value
        for key, value in expected["metrics"].items()
        if key != "execution_time"
    }
