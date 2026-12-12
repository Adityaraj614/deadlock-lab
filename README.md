
# DEADLOCK LAB
### A Multi-Agent Coordination and Simulation Platform

<p align="center">
  <strong>Configure · Simulate · Coordinate · Evaluate</strong>
</p>

Deadlock Lab is a modular platform designed to simulate and study coordination between multiple autonomous agents operating in shared environments.

When multiple agents work in the same environment, they may compete for space, paths or limited resources. This can lead to movement conflicts, waiting, congestion and deadlocks.

Deadlock Lab provides an interactive environment where we can configure scenarios, simulate agent behaviour, apply different coordination strategies, explore reinforcement learning and evaluate performance through measurable metrics.

The platform currently brings together three specialized laboratories:

- **Warehouse Lab** – Multi-robot navigation and coordination.
- **Hospitality Lab** – Service-agent coordination and shared-resource management.
- **Drone Lab** – Drone show design and 3D environment creation.

---

## Table of Contents

1. [Project Overview](#project-overview)
2. [Project Motivation](#project-motivation)
3. [Project Vision and Scope](#project-vision-and-scope)
4. [Laboratories](#laboratories)
5. [System Architecture](#system-architecture)
6. [Algorithms and Coordination Strategies](#algorithms-and-coordination-strategies)
7. [Reinforcement Learning](#reinforcement-learning)
8. [Simulation and Experiment Workflow](#simulation-and-experiment-workflow)
9. [Performance Metrics](#performance-metrics)
10. [Technology Stack](#technology-stack)
11. [Installation and Setup](#installation-and-setup)
12. [Research Value and Contribution](#research-value-and-contribution)
13. [Current Limitations](#current-limitations)
14. [Future Development](#future-development)

---

## Project Overview

Deadlock Lab follows a common workflow across its specialized laboratories:

```text
Environment Configuration
          |
          v
    Agent Setup
          |
          v
 Strategy Selection
          |
          v
 Simulation Execution
          |
          v
 Behaviour Observation
          |
          v
 Performance Evaluation
```

The goal is to make multi-agent coordination easier to visualize, experiment with and evaluate.

Instead of studying individual algorithms in isolation, the platform allows us to explore their behaviour in different application scenarios.

## Project Motivation

Consider three situations:

**Warehouse:** Two robots need to pass through the same narrow corridor.

**Hospitality:** Two service agents need access to the same kitchen station.

**Drone Show:** Multiple drones need to reach their assigned formation positions without interfering with each other.

In all these situations, finding a destination is not enough. Agents must also coordinate their actions with other agents.

This is the central problem that Deadlock Lab explores.

## Project Vision and Scope

Our long-term vision is to develop Deadlock Lab into a complete multi-agent development workflow.

We want users to be able to:

1. Create or configure an environment.
2. Define agents and their objectives.
3. Select coordination strategies or trained policies.
4. Run simulations.
5. Evaluate agent behaviour.
6. Validate policies.
7. Prepare policies for future deployment.

### Current Project Scope

| Laboratory | Current focus |
|---|---|
| Warehouse Lab | Grid-based simulation, coordination strategies, experiments and PPO workflows |
| Hospitality Lab | Service-agent simulation, shared resources, experiments and learning workflows |
| Drone Lab | Drone Show Designer and 3D Environment Builder |
| Deployment Lab | Planned future module |

Deployment Lab is not implemented yet. It is part of our future vision and is intended to support policy validation and deployment preparation.

---

# Laboratories

## 1. Warehouse Lab

Warehouse Lab focuses on multi-robot navigation and coordination inside a shared 2D grid environment.

Multiple robots move through the warehouse to reach their assigned destinations while avoiding obstacles and movement conflicts.

### Main Features

- 2D grid-based warehouse environment.
- Robot and goal configuration.
- Obstacle placement and scenario management.
- Pathfinding using A*.
- Multiple coordination strategies.
- Simulation controls and live visualization.
- Experiment execution and comparison.
- PPO-based training and policy evaluation workflows.

### Simulation Workflow

```text
Load Warehouse Scenario
          |
          v
Initialize Agents and Goals
          |
          v
Plan Routes Using A*
          |
          v
Coordinate Proposed Moves
          |
          v
Check Conflicts and Deadlocks
          |
          v
Update State and Metrics
          |
          v
Continue or Terminate
```

### Coordination Approaches

The Warehouse Lab allows us to study different coordination configurations, including:

- FULL
- PRIORITY
- RESERVATION
- DEADLOCK
- RL

The exact behaviour and availability of each approach depend on the selected simulation or experiment workflow.

### What We Study

- Multi-robot pathfinding.
- Movement conflicts.
- Deadlock detection and recovery.
- Agent waiting behaviour.
- Task completion.
- Coordination performance under congestion.

---

## 2. Hospitality Lab

Hospitality Lab simulates a service environment where multiple agents handle customer requests while sharing limited resources.

Unlike the Warehouse Lab, where agents mainly coordinate movement through grid cells, Hospitality Lab also considers service requests and resource availability.

### Main Features

- 2D grid-based hospitality environment.
- Customer request creation.
- Service-agent management.
- Shared service resources.
- Request assignment and execution.
- Simulation and experiment workflows.
- Coordination strategy comparison.
- PPO-based learning workflows.

### Shared Resources

The environment includes service resources such as:

- Kitchen Pass
- Drink Bar

These resources have limited availability, so agents need to coordinate their access.

### Service Workflow

```text
Create Customer Request
          |
          v
Set Task, Target and Priority
          |
          v
Assign Available Agent
          |
          v
Navigate to Service Station
          |
          v
Check Resource Availability
          |
          v
Serve Request and Update State
          |
          v
Record Completion and Metrics
```

### What We Study

- Customer request handling.
- Agent assignment.
- Shared-resource coordination.
- Waiting time.
- Service completion.
- Throughput and fairness.
- Deadlock-related behaviour.

---

## 3. Drone Lab

Drone Lab focuses on 3D drone show design and environment creation.

It provides tools for designing drone formations and creating 3D environments that can support future autonomous simulation workflows.

### A. Drone Show Designer

The Drone Show Designer provides an interactive workspace for creating and configuring drone formations.

### Main Features

- Formation creation and selection.
- Drone count configuration.
- Drone spacing configuration.
- Formation scale and rotation.
- Altitude and position configuration.
- Drone-to-position assignment.
- Formation sequencing.
- Show preview and saving.

### Show Design Workflow

```text
Open or Create a Show
          |
          v
Choose or Create Formation
          |
          v
Configure Drone Count and Spacing
          |
          v
Set Altitude, Scale and Position
          |
          v
Assign Drones to Formation Points
          |
          v
Arrange Formation Sequence
          |
          v
Preview and Save Show
```

### B. Environment Builder

The Environment Builder provides a 3D workspace for creating and editing environments.

It supports the creation and manipulation of environment objects and assets using an interactive 3D editor.

### Main Capabilities

- 3D environment creation.
- Object placement and editing.
- Selection and transformation.
- Environment organization.
- Import and export workflows.
- Support for multiple environment object types and assets.

### Future Drone Development

The long-term Drone Lab vision includes:

- Autonomous drone navigation.
- Point-to-point missions.
- Delivery and mapping scenarios.
- Search-and-rescue simulation.
- Trajectory planning.
- Collision avoidance.
- Multi-drone coordination.
- Safety evaluation.

These advanced autonomous mission capabilities are future development areas and should not be confused with the currently available design tools.

---

# System Architecture

Deadlock Lab uses a frontend-backend architecture.

The frontend provides the interactive interface and visualization, while the Python backend handles application APIs, simulation logic, coordination and learning workflows.

### High-Level Architecture

```mermaid
flowchart TD
    A[User Interface] --> B[Frontend]
    B --> C[FastAPI Backend]

    C --> D[Warehouse Lab]
    C --> E[Hospitality Lab]
    C --> F[Drone Lab]

    D --> G[Simulation and Coordination]
    E --> G
    F --> H[3D Design and Environment Tools]

    G --> I[Pathfinding and PPO]
    I --> J[Metrics and Evaluation]

    H --> K[Design Data and Environment Assets]

    J --> L[Results and Visualization]
    K --> L
    L --> B
```

### Frontend

The frontend manages:

- Navigation between laboratories.
- Environment configuration.
- Simulation controls.
- Agent visualization.
- Experiment interfaces.
- Metrics and result dashboards.
- 3D environment interaction.

### Backend

The backend manages:

- API communication.
- Simulation execution.
- Agent and task logic.
- Coordination strategies.
- Reinforcement-learning workflows.
- Experiment execution.
- Result collection and evaluation.

---

# Algorithms and Coordination Strategies

Deadlock Lab combines established pathfinding, coordination and reinforcement-learning techniques.

Our focus is on integrating these approaches into a common simulation platform and studying their behaviour.

| Algorithm / Approach | Purpose |
|---|---|
| A* | Finds a route from an agent's starting position to its destination. |
| FULL | Full coordination configuration available in the simulation. |
| PRIORITY | Uses agent precedence to manage competing movements. |
| RESERVATION | Uses planned cell or time reservations to reduce conflicts. |
| DEADLOCK | Includes deadlock-aware dependency checking and recovery behaviour. |
| Wait-for Graph | Represents waiting dependencies between agents; cycles can indicate deadlock. |
| PPO | Learns an agent policy through repeated interaction with the environment. |

### Important Concepts

**Pathfinding:** Determines a route from the starting point to the destination.

**Coordination:** Determines how multiple agents should move when their planned actions may interfere.

**Deadlock Detection:** Identifies situations where agents are unable to make progress because of their dependencies.

**Deadlock Recovery:** Attempts to restore progress when a deadlock condition is detected.

Pathfinding and coordination solve different problems. A valid route for one agent does not automatically guarantee safe movement when multiple agents follow their routes together.

---

# Reinforcement Learning

Deadlock Lab includes PPO-based reinforcement-learning workflows in its learning-enabled laboratories.

### PPO – Proximal Policy Optimization

PPO is a policy-gradient reinforcement-learning algorithm.

An agent interacts with an environment, observes its state, selects an action and receives a reward.

Through repeated training, the policy is updated to improve its decisions.

### Training Configuration

The training interfaces expose configurable parameters such as:

| Parameter | Purpose |
|---|---|
| Episodes | Number of training episodes |
| Maximum Steps | Maximum actions per episode |
| Learning Rate | Controls the size of policy updates |
| Gamma | Controls the importance of future rewards |
| GAE Lambda | Controls advantage estimation |
| PPO Epochs | Number of passes over collected training data |
| Batch Size | Number of samples processed together |
| Minibatch Size | Number of samples in each training batch |
| Rollout Steps | Number of environment transitions collected before updates |
| Clip Epsilon | Limits policy update changes |
| Entropy Coefficient | Controls exploration |
| Random Seed | Helps reproduce experiments |
| Device | Selects the computation device |

### PPO Workflow

```mermaid
flowchart TD
    A[Configure Training Parameters] --> B[Initialize Environment]
    B --> C[Observe Environment State]
    C --> D[Select Agent Action]
    D --> E[Execute Action]
    E --> F[Calculate Reward]
    F --> G[Collect Training Experience]
    G --> H[Update PPO Policy]
    H --> I{Training Complete?}
    I -- No --> C
    I -- Yes --> J[Evaluate Trained Policy]
```

The actual observation spaces, action spaces and training parameters depend on the laboratory implementation.

---

# Simulation and Experiment Workflow

Experiments allow us to compare coordination approaches under selected scenarios and configurations.

A typical experiment follows this process:

```mermaid
flowchart TD
    A[Select Scenario] --> B[Configure Experiment]
    B --> C[Choose Strategies]
    C --> D[Execute Simulation Runs]
    D --> E[Collect Metrics]
    E --> F[Aggregate Results]
    F --> G[Compare Strategies]
    G --> H[Analyse Performance]
```

Using experiments, we can investigate how different approaches behave under different workloads and environmental conditions.

---

# Performance Metrics

Deadlock Lab uses performance metrics to study agent behaviour and coordination quality.

| Metric | Meaning |
|---|---|
| Completion Rate | Percentage of tasks or agents successfully completed |
| Makespan | Total time or simulation steps required to finish tasks |
| Path Length | Distance travelled by agents |
| Waiting Time | Time agents spend waiting |
| Throughput | Rate of completed tasks |
| Deadlocks | Number of deadlock events |
| Blocked Events | Occurrences where agents cannot proceed |
| Collision Prevention | Potential collisions prevented by coordination |
| Recovery Attempts | Number of recovery attempts |
| Successful Recoveries | Number of successful recovery operations |
| Fairness | Measures how fairly service or progress is distributed |

Metric availability can differ between laboratories and experiment workflows.

---

# Technology Stack

The following technologies form the project's main development stack. Individual technologies are used in the laboratories where they are applicable.

| Category | Technology | Purpose |
|---|---|---|
| Frontend | HTML5 | Page structure |
| Frontend | CSS3 | Styling and layouts |
| Frontend | JavaScript | Interaction and frontend logic |
| 3D Visualization | Three.js | 3D environment and object visualization |
| 3D Controls | OrbitControls | Camera rotation, zoom and pan |
| Backend | Python | Simulation and application logic |
| Backend | FastAPI | Backend API development |
| Machine Learning | PyTorch | Neural networks and PPO workflows |
| Testing | Pytest | Backend testing |
| Development | Node.js | JavaScript development and test tooling |
| Version Control | Git | Source-code version management |
| Repository Hosting | GitHub | Project hosting and collaboration |

Warehouse and Hospitality primarily use JavaScript-based 2D grid visualization. Three.js is used for 3D work in Drone Lab.

---

# Installation and Setup

## Prerequisites

- Python 3.11 or the version specified by the project.
- Node.js, if required by the frontend tooling.
- Git.
- A modern web browser.

## 1. Clone the Repository

```bash
git clone https://github.com/Adityaraj614/deadlock-lab.git
cd deadlock-lab
```

## 2. Set Up the Python Environment

Windows:

```bash
python -m venv .venv
.venv\Scripts\activate
```

Linux / macOS:

```bash
python -m venv .venv
source .venv/bin/activate
```

## 3. Install Backend Dependencies

Use the dependency file provided in the backend or project root.

For example, if the backend contains `requirements.txt`:

```bash
pip install -r requirements.txt
```

## 4. Start the Backend

Start the FastAPI application using the Uvicorn command corresponding to the backend entry point in the repository.

## 5. Start the Frontend

Open the frontend using the project's supported local development server or static-file serving method.

Ensure the frontend API configuration points to the running backend.

> Note: Check the current repository's dependency-file locations, backend entry point and frontend configuration before running these commands. The exact paths can vary with the project structure.

---

# Research Value and Contribution

Deadlock Lab provides a platform for studying multi-agent coordination across different simulated environments.

The project allows us to investigate questions such as:

- How do coordination strategies behave under congestion?
- Can priority-based coordination reduce waiting?
- How do reservations affect movement conflicts?
- How effectively can deadlocks be detected and recovered?
- Can PPO learn better decisions through repeated interaction?
- Do coordination strategies behave differently across different environments?

### Project Contribution

Our main contribution is the integration of:

- Multiple multi-agent simulation environments.
- Pathfinding and coordination approaches.
- Reinforcement-learning workflows.
- Interactive simulation and visualization.
- Experiment execution and performance evaluation.

We use established algorithms rather than claiming to have invented them. The focus is on their integration, application and comparative evaluation within a modular platform.

---

# Current Limitations

Deadlock Lab is an ongoing engineering and research project.

Some advanced capabilities are still part of the future roadmap.

Current boundaries include:

- Drone Show Designer and Environment Builder are available as design-oriented workspaces; advanced autonomous mission simulation is future scope.
- Deployment Lab is planned but not implemented.
- Simulation results depend on the scenario, configuration and training conditions.
- Simulation performance does not by itself establish real-world safety or deployment readiness.

---

# Future Development

Our future plans include:

1. Improving existing coordination and recovery workflows.
2. Expanding multi-agent scenarios and experiment configurations.
3. Improving reinforcement-learning training and evaluation.
4. Connecting Drone Show Designer with simulation and safety testing.
5. Developing autonomous drone mission simulation.
6. Improving reproducibility and performance analysis.
7. Developing Deployment Lab.

### Deployment Lab – Planned Module

Deployment Lab is intended to be the next major stage of the platform.

Its future purpose is to help validate trained policies, check deployment compatibility and prepare policies for integration with external autonomous systems.

It will extend the workflow from simulation and evaluation toward real-world deployment preparation.

---

## Project Repository

**GitHub:**  
https://github.com/Adityaraj614/deadlock-lab

---

## Project Team

**Kumar Aditya Raj**  
**Kartik Chauhan**

B.Tech – Computer Science and Engineering  
Bennett University

---

<p align="center">
  <strong>DEADLOCK LAB</strong><br>
  Making Multiple Agents Work Together.
</p>
