# NeuroAgent – Project Overview (Current Version)

> **TL;DR:** NeuroAgent is a Python-based pipeline for automated EEG motor-imagery review, combining signal preprocessing, quality assessment, inference with a trained FBCNet model, and a deterministic policy that produces an evidence bundle for downstream reviewers. The repository also contains tooling for data preparation, model training, calibration, a lightweight FastAPI backend, and a Vite-based frontend UI.

---

## System Architecture at a Glance

Everything below is a single process boundary except the browser and the optional n8n webhook: one
FastAPI app serves both the JSON API and the built React pages from the same port (8000).

```mermaid
graph TB
    subgraph BROW["Browser"]
        L["/ landing<br/>web/src/landing/main.tsx"]
        T["/app/ review tool<br/>web/src/tool/main.tsx"]
        V["/legacy/ vanilla UI<br/>frontend/legacy/app.js"]
    end

    subgraph FASTAPI["FastAPI backend — backend/main.py (port 8000)"]
        ST["StaticFiles(directory=frontend, html=True) mounted at /"]
        API["JSON routes<br/>/health · /jobs · /live-jobs · review · signal-preview"]
        INTA["/internal/* step API<br/>validate · signal · predict · decide · report"]
    end

    subgraph PIPE["Pipeline — backend/graph.py (LangGraph StateGraph, USE_LANGGRAPH=1)"]
        N1["validation<br/>eeg.validate"]
        N2["signal<br/>eeg.preprocess + epoch_and_measure"]
        N3["prediction<br/>inference.classify"]
        N4["decision<br/>policy.evaluate"]
        N5["report<br/>evidence.build_evidence"]
        CTX["RunContext<br/>raw / epochs / cleaned held outside state"]
    end

    subgraph BRAIN["Model layer — models/ (gitignored)"]
        M1["FBCNet v1 — served<br/>test accuracy 0.6102"]
        M2["CSP+LDA v2 — baseline only<br/>test accuracy 0.5537"]
        CAL["fbcnet_v1_calibration.json<br/>temperature 1.6995 · ECE 0.0785"]
    end

    subgraph POL["Policy — backend/policy.py (v2.1, deterministic)"]
        GATES["6 gates<br/>input_valid · signal_quality · classification_available<br/>enough_trials · trial_agreement · confidence_discriminative"]
        VERD["verdicts<br/>ACCEPT · ACCEPT_WITH_WARNING · RECHECK_QUALITY<br/>RETURN_UNCERTAIN · REQUEST_HUMAN_REVIEW · REJECT_INVALID_INPUT"]
    end

    subgraph STORE["Persistence (all gitignored except builds)"]
        R1["runtime/&lt;job_id&gt;/ — upload + internal/ state + signal_cleaned_eeg.fif"]
        R2["runtime/reviewer_feedback.jsonl — labelled corrections"]
        R3["jobs/ — per-job event logs"]
        R4["data/processed/ — prepared epoch datasets"]
        R5["in-memory live-job store — cleared on restart"]
    end

    EXT["n8n webhook (optional)<br/>N8N_WEBHOOK_URL"]

    L --> ST
    T --> ST
    V --> ST
    T -->|polls| API
    API --> PIPE
    INTA --> PIPE
    API -.->|hand-off when set, falls back in-process| EXT
    N1 --> N2 --> N3 --> N4 --> N5
    CTX -.- N2
    N3 --> M1
    M1 --> CAL
    M2 -. baseline comparison, off-path .-> M1
    N4 --> GATES --> VERD
    N5 --> R1
    API --> R5
    N5 --> R2
    N1 -. events .-> R3
    M1 -. trained from .-> R4
```

| Layer | Technology | Entry point |
|-------|-----------|-------------|
| Frontend (landing + tool) | React 19, Vite 8, TailwindCSS 4, Three.js (HeroScene), Radix UI | `web/index.html`, `web/app/index.html` |
| Legacy UI | Vanilla JS, parked under `frontend/legacy/` | `frontend/legacy/app.js` |
| HTTP API | FastAPI + uvicorn, 12 paths | `backend/main.py` |
| Orchestration | LangGraph `StateGraph` (5 nodes, conditional routing); legacy path when `USE_LANGGRAPH=0` | `backend/graph.py` |
| Agent wrappers | Uniform `AgentUpdate` emitters around the core functions | `backend/agents.py` |
| Signal processing | MNE + NumPy, 160 Hz, 8–30 Hz band-pass, average reference | `backend/eeg.py` |
| Model | FBCNet v1 (PyTorch) + temperature calibration; CSP+LDA baseline | `backend/inference.py`, `training/fbcnet.py` |
| Policy | Deterministic gates + verdicts, version 2.1 | `backend/policy.py` |
| Evidence | Immutable bundle (schema 1.0) written into every `JobReport` | `backend/evidence.py` |
| Contracts | Pydantic models for every request, response and update | `backend/schemas.py` |
| Reviewer loop | JSONL append-only feedback store | `backend/feedback.py` |
| External orchestrator | Optional n8n webhook; built-in pipeline is the fallback | `N8N_WEBHOOK_URL` |

**Two execution paths, one pipeline.** `POST /jobs` (sync, 201) and `POST /live-jobs` (async, 202 — the
path the React tool uses) both run the same node functions, either in-process or via the `/internal/*`
step API when an external orchestrator drives the job. `POST /live-jobs` is **multipart** (`file`) — a
JSON body is a 422.

**Where accuracy lives.** The served model is FBCNet v1 at 0.6102 test accuracy (61.0%) on 708 held-out
epochs; the CSP+LDA baseline scores 0.5537 (55.4%) on the same split. Both are detailed in
[The two models in numbers](#the-two-models-in-numbers).

---

## Table of Contents

0. [System Architecture at a Glance](#system-architecture-at-a-glance)
1. [Project Structure](#project-structure)
2. [Key Backend Components](#key-backend-components)
3. [Pipeline Architecture](#pipeline-architecture)
4. [Frontend (Web UI)](#frontend-web-ui)
5. [Data & Models](#data--models)
6. [Training & Calibration Scripts](#training--calibration-scripts)
7. [Testing Suite](#testing-suite)
8. [Running the Application](#running-the-application)
9. [Configuration & Environment](#configuration--environment)
10. [Dependencies](#dependencies)

---

## Project Structure

```
NeuroAgent/
├── .env.example                      # Example environment variables
├── .gitignore
├── README.md
├── requirements.txt                  # Python dependencies
├── package.json                      # Node package manifest (frontend)
├── vite.config.ts                    # Vite config for the frontend
├── components.json                   # UI component registry
│
├── backend/
│   ├── __init__.py
│   ├── main.py                       # FastAPI application, routes, internal step-wise API
│   ├── graph.py                      # LangGraph orchestration of the review pipeline
│   ├── agents.py                     # Small auditable agents (validation, signal, prediction, decision, report)
│   ├── eeg.py                        # EEG loading, validation, preprocessing, epoching
│   ├── evidence.py                   # Build immutable evidence bundle for reviewers
│   ├── inference.py                  # FBCNet motor-imagery inference + calibration
│   ├── policy.py                     # Deterministic acceptance policy (v2.1)
│   ├── schemas.py                    # Pydantic models for all data structures
│   └── feedback.py                   # Persist reviewer corrections as JSONL
│
├── frontend/
│   ├── index.html                    # Entry point (served by FastAPI)
│   ├── app/                          # Built application assets
│   ├── assets/                       # Static assets
│   └── legacy/                       # Legacy UI components
│
├── web/
│   ├── index.html                    # Alternate web entry point
│   └── src/
│       ├── index.css                 # Global styles
│       ├── components/               # React UI components
│       ├── landing/                  # Landing page module
│       ├── lib/                      # Shared utilities
│       └── tool/                     # Tool-specific UI
│
├── training/
│   ├── __init__.py
│   ├── fbcnet.py                     # FBCNet architecture definition
│   ├── train_fbcnet.py               # Training loop with multi-task support
│   ├── calibrate_fbcnet.py           # Temperature calibration & discrimination analysis
│   ├── prepare_dataset.py            # Prepare PhysioNet EEGMMIDB epochs
│   ├── prepare_cho2017.py            # Convert Cho2017 MATLAB structs → NPZ
│   ├── prepare_all_actions.py        # Prepare 8-class all-actions dataset
│   ├── merge_datasets.py             # Merge multiple prepared datasets
│   ├── audit_dataset.py              # Audit dataset integrity
│   ├── train_csp_lda.py              # CSP+LDA baseline classifier
│   └── tune_all_actions_fbcnet.py    # Hyperparameter tuning for all-actions FBCNet
│
├── tests/
│   ├── test_agents.py
│   ├── test_calibration.py
│   ├── test_csp_lda.py
│   ├── test_eeg.py
│   ├── test_evidence.py
│   ├── test_fbcnet.py
│   ├── test_feedback.py
│   ├── test_graph.py
│   ├── test_inference.py
│   ├── test_jobs_api.py
│   ├── test_policy.py
│   ├── test_prepare_cho2017.py
│   └── test_prepare_dataset.py
│
├── models/                           # Trained checkpoints + calibration metadata (gitignored)
│   ├── fbcnet_v1.pt                  # Primary FBCNet checkpoint
│   ├── fbcnet_v1_calibration.json    # Temperature-calibrated confidence metadata
│   ├── csp_lda_binary_v2.pkl         # CSP+LDA baseline
│   └── (many candidate/variant checkpoints)
│
├── data/
│   └── processed/                    # Prepared epoch datasets
│
├── runtime/                          # Transient job artifacts (gitignored)
├── jobs/                             # Job event logs (gitignored)
└── scripts/
    └── clean-web.mjs                 # Build cleanup helper
```

---

## Key Backend Components

### `backend/main.py` — FastAPI Application

The HTTP layer exposes two parallel execution paths:

| Route | Method | Purpose |
|-------|--------|---------|
| `GET /health` | Health check | Returns pipeline version (`0.2.0`) and policy version (`2.1`). |
| `POST /jobs` | Synchronous job | Uploads an EEG file, runs the full pipeline, returns `JobReport`. |
| `POST /live-jobs` | Async job | Starts processing in background; returns immediately with `LiveJobStatus`. |
| `GET /live-jobs/{job_id}` | Poll progress | Returns current `AgentUpdate` stream for a running job. |
| `GET /jobs/{job_id}` | Fetch result | Returns the completed `JobReport`. |
| `POST /jobs/{job_id}/review` | Human review | Records an approve/override/mark_uncertain decision. |
| `GET /jobs/{job_id}/signal-preview` | Signal viewer | Returns decimated C3/Cz/C4 traces in µV for the cleaned recording. |

**Internal step-wise API** (for external orchestrators like n8n):

| Route | Wraps |
|-------|-------|
| `POST /internal/validate` | `graph.validation_node` → `eeg.validate()` |
| `POST /internal/signal` | `graph.signal_node` → `eeg.preprocess()` + `eeg.epoch_and_measure()` |
| `POST /internal/predict` | `graph.prediction_node` → `inference.classify()` |
| `POST /internal/decide` | `graph.decision_node` → `policy.evaluate()` |
| `POST /internal/report` | `graph.report_node` → `evidence.build_evidence()` + `JobReport` assembly |

The internal API persists each step's state under `runtime/<job_id>/internal/`: MNE objects as **double-precision `.fif`** (`internal_save_raw` — single precision would perturb the signal and change the probabilities) plus a JSON pipeline state, so an external orchestrator can drive the five steps independently over HTTP while reusing the exact node functions LangGraph calls. `internal_commit` publishes *every* update the node returned, which is why the `/internal/*` path streams a complete update list where the built-in path does not (see Known Gaps #1).

`GET /jobs/{job_id}/signal-preview` reads the cleaned continuous recording that only this path persists (`internal/signal_cleaned_eeg.fif`), returns `C3`/`Cz`/`C4` decimated to 700 points in µV, and sets `matched=false` when the montage does not expose those three names.

**N8N orchestrator support:** When `N8N_WEBHOOK_URL` is set, `POST /jobs` hands the job off to an external webhook instead of running the built-in pipeline. Falls back to the in-process pipeline if the hand-off fails.

---

### `backend/graph.py` — LangGraph Pipeline

The pipeline is a **LangGraph `StateGraph`** with five nodes and conditional routing:

```mermaid
graph LR
    START --> validation
    validation -->|valid| signal
    validation -->|invalid/failed| decision
    signal -->|ok| prediction
    signal -->|failed| decision
    prediction --> decision
    decision --> report
    report --> END
```

**State type:** `PipelineState` (TypedDict) with reducer accumulators for `agent_updates` and `audit_events` (using `operator.add`).

**`RunContext`:** A dataclass carrying heavy non-serializable MNE objects (`raw`, `epochs`, `cleaned`) outside graph state, passed via `config["configurable"]["ctx"]`.

**`stage()` decorator:** Every node is wrapped to emit a "working" `AgentUpdate` via `get_stream_writer()` and to capture uncaught exceptions into a uniform `{status: "failed", failed_stage: ...}` return.

**Key functions:**
- `stream_pipeline()` — Generator that yields `AgentUpdate` and final `JobReport` items. Custom-mode writes carry the five `working` updates (via `get_stream_writer()`); the `updates` mode is meant to carry each node's `completed` update but currently slices four of them away (Known Gaps #1).
- `run_pipeline()` — Blocking wrapper that consumes the generator and returns the `JobReport`.
- `build_graph(mode="rules")` — Compiles the state graph (mode `"rules"` only; others reserved for Phase 2).

---

### `backend/eeg.py` — EEG Processing

| Function | Input | Output | Details |
|----------|-------|--------|---------|
| `load_raw(path)` | `.fif`, `.edf`, or `.bdf` file | `mne.io.BaseRaw` | Auto-dispatches to the correct MNE reader. |
| `validate(raw, extension)` | Raw recording | `ValidationReport` | Checks for EEG channels and event markers. |
| `preprocess(raw)` | Raw recording | `(cleaned_raw, preprocessing_dict)` | 8–30 Hz band-pass + average reference. |
| `epoch_and_measure(raw)` | Cleaned recording | `(epoching_dict, QualityReport)` | 0–2 s event-locked epochs; measures peak-to-peak amplitude, flat channels, rejected epoch ratio. |

---

### `backend/inference.py` — FBCNet Classification

Performs left/right motor-imagery classification with a trained FBCNet checkpoint.

**Preprocessing mirrors training exactly:**
- Resample to 160 Hz
- 8–30 Hz band-pass
- Average reference
- Extract T1/T2 motor-imagery trials (0.5–3.5 s windows)

**Failure modes** (all degrade gracefully to `status="unavailable"` with a machine-readable `reason_code`):
- `no_model` — Checkpoint file missing
- `no_annotations` — No T1/T2 motor-imagery annotations found
- `montage_mismatch` — Recording has wrong number of EEG channels
- `trial_window` — Sample count doesn't match checkpoint expectations

**Calibration:** When `<checkpoint>_calibration.json` exists:
- Logits are divided by the learned temperature before softmax
- `CalibrationInfo` reports the confidence band, observed accuracy, and whether confidence is discriminative

**Output:** `ClassificationReport` with predicted label, per-class probabilities, vote counts, trial-level agreement, and calibration metadata.

---

### `backend/policy.py` — Deterministic Acceptance Policy (v2.1)

> *"Agents may recommend; only this module authorizes."*

**Thresholds (`PolicyThresholds`):**

| Parameter | Default |
|-----------|---------|
| `minimum_trials` | 5 |
| `minimum_agreement` | 0.6 (60%) |
| `maximum_peak_to_peak_uv` | 300.0 µV |
| `maximum_flat_channels` | 0 |
| `maximum_rejected_epoch_ratio` | 0.25 (25%) |
| `recheck_limit` | 1 |

**Decision precedence (strict order):**

```
1. Invalid input                      → REJECT_INVALID_INPUT
2. Quality poor + recheck available   → RECHECK_QUALITY
3. Quality poor + no recheck          → REQUEST_HUMAN_REVIEW
4. No classification / too few trials → RETURN_UNCERTAIN
5. Quality warning                    → ACCEPT_WITH_WARNING
6. Low agreement                      → ACCEPT_WITH_WARNING
7. Confidence not discriminative      → ACCEPT_WITH_WARNING
8. All gates pass                     → ACCEPT
```

**Allowed actions per verdict:**

| Decision | Allowed Actions |
|----------|----------------|
| `ACCEPT` | `report`, `publish` |
| `ACCEPT_WITH_WARNING` | `report`, `publish_with_warning` |
| `RECHECK_QUALITY` | `recheck_quality` |
| `RETURN_UNCERTAIN` | `report`, `report_uncertain`, `request_human_review` |
| `REQUEST_HUMAN_REVIEW` | `request_human_review` |
| `REJECT_INVALID_INPUT` | `reject` |

**Six gates** are evaluated and recorded in the evidence bundle:
1. `input_valid` — EEG channels and event markers present (blocking)
2. `signal_quality` — Quality better than "poor" (blocking)
3. `classification_available` — A motor-imagery prediction exists (blocking)
4. `enough_trials` — At least 5 trials (blocking)
5. `trial_agreement` — ≥60% of trials agree (non-blocking)
6. `confidence_discriminative` — Held-out confidence separates correct/incorrect (non-blocking)

---

### `backend/evidence.py` — Evidence Bundle

Constructs an immutable `EvidenceBundle` (schema v1.0) containing:
- **Provenance:** job ID, input hash, pipeline version (0.2.0), policy version (2.1), model name, preprocessing details, thresholds
- **Measurements:** All numeric metrics (sampling rate, channel counts, epoch count, peak-to-peak, agreement, probabilities, calibration data)
- **Signals:** Plain-language observations for reviewer reasoning
- **Gates:** Pass/fail results for each policy gate
- **Recheck budget:** Remaining diagnostic re-runs
- **Allowed actions:** What the verdict permits

---

### `backend/schemas.py` — Data Models

All Pydantic `BaseModel` definitions:

| Model | Purpose |
|-------|---------|
| `ValidationReport` | Recording metadata and validity status |
| `QualityReport` | Signal quality metrics (peak-to-peak, flat channels, rejected epochs) |
| `CalibrationInfo` | Temperature calibration and confidence band metadata |
| `ClassificationReport` | Prediction result with probabilities, votes, agreement, calibration |
| `GateResult` | One policy gate's pass/fail with observed vs. required values |
| `EvidenceBundle` | Complete evidence artifact for reviewer consumption |
| `HumanReviewRequest` / `HumanReview` | Reviewer decision recording |
| `AgentUpdate` | Visible status update from one pipeline agent |
| `JobReport` | Final job output (status, validation, decision, evidence, audit trail) |
| `LiveJobStatus` | Short-lived polling view while a job runs |

---

### `backend/feedback.py` — Reviewer Feedback

Appends reviewer corrections as JSON lines to a file (`runtime/reviewer_feedback.jsonl`). Each record captures:
- `job_id`, `input_hash`
- `automated_label` (what the model predicted)
- `review_action` (approve / mark_uncertain / override)
- `reviewed_label` (what the reviewer chose)
- `comment`, `created_at`

This creates a labelled dataset for future supervised fine-tuning.

---

### `backend/agents.py` — Agent Wrappers

Five thin, auditable agents that wrap core functions and produce uniform `AgentUpdate` objects:

| Agent | Wraps | Returns |
|-------|-------|---------|
| `validation_agent` | `eeg.validate()` | `(ValidationReport, AgentUpdate)` |
| `signal_agent` | `eeg.preprocess()` + `eeg.epoch_and_measure()` | `(cleaned, preprocessing, epochs, QualityReport, AgentUpdate)` |
| `prediction_agent` | `inference.classify()` | `(ClassificationReport, AgentUpdate)` |
| `decision_agent` | `policy.evaluate()` | `(PolicyOutcome, AgentUpdate)` |
| `report_agent` | — | `AgentUpdate` (confirmation) |

Used by the legacy (non-LangGraph) pipeline path and by the LangGraph nodes.

---

## Pipeline Architecture

```mermaid
graph TD
    subgraph "Upload"
        A[EEG File Upload<br>.fif / .edf / .bdf] --> B[save_upload<br>SHA-256 hash + job ID]
    end

    subgraph "Pipeline (LangGraph or Legacy)"
        B --> C[Validation Node<br>eeg.validate]
        C -->|valid| D[Signal Node<br>eeg.preprocess + epoch_and_measure]
        C -->|invalid| F[Decision Node<br>policy.evaluate]
        D --> E[Prediction Node<br>inference.classify via FBCNet]
        D -->|failed| F
        E --> F
        F --> G[Report Node<br>evidence.build_evidence + JobReport]
    end

    subgraph "Output"
        G --> H[JobReport<br>status + evidence bundle]
        H --> I[Human Review<br>approve / override / mark_uncertain]
        I --> J[Feedback Store<br>reviewer_feedback.jsonl]
    end
```

---

## Frontend (Web UI)

- **Stack:** React 19 + Vite 8 + TailwindCSS 4 + Three.js + Radix UI + Lucide icons
- **Source:** `web/` — **build output:** `frontend/` (committed; this is what FastAPI serves)
- **Entry:** `frontend/index.html` (served by FastAPI's `StaticFiles(directory="frontend", html=True)` mount at `/`)
- **Dev server:** `npm run dev` (Vite binds IPv6 only on `localhost:5173`)

**Routes** — no router: Vite is configured `appType: "mpa"` with two HTML entries, so every route is a
real file served by the same `StaticFiles` mount (`html=True` resolves `/app/` → `frontend/app/index.html`).

| Route | Served file | Page |
|-------|-------------|------|
| `/` | `frontend/index.html` | Landing — narrative, sample evidence brief, model accuracy story |
| `/app/` | `frontend/app/index.html` | The review tool — upload, live pipeline panel, signal lens, evidence panel, review brief |
| `/legacy/` | `frontend/legacy/index.html` | The parked vanilla-JS UI, kept for reference |

During `npm run dev` Vite proxies `/health`, `/live-jobs`, `/jobs` and `/internal` to
`http://127.0.0.1:8000`, so the dev server is a drop-in for the built page.

**Features:**
- Upload EEG recordings
- Live agent update stream (polls `/live-jobs/{job_id}`)
- Evidence bundle visualization
- Signal preview (C3/Cz/C4 traces)
- Reviewer feedback form

---

## Data & Models

### Datasets

| Dataset | Source | Channels | Rate | Trials |
|---------|--------|----------|------|--------|
| **PhysioNet EEGMMIDB** | 109 subjects, runs 4/8/12 | 64 EEG | 160 Hz | T1 (left fist) / T2 (right fist) |
| **Cho2017** | 52 subjects, MATLAB structs | 64 EEG | 512 Hz → 160 Hz | Left/right imagery |

### Trained Models

| Checkpoint | Architecture | Task | Held-out test accuracy | Notes |
|------------|-------------|------|------------------------|-------|
| `fbcnet_v1.pt` | FBCNet (64ch, 481 samples) | Binary left/right | **0.6102** (61.0%) | Primary production model (served) |
| `csp_lda_binary_v2.pkl` | CSP+LDA | Binary left/right | **0.5537** (55.4%) | Baseline comparison (not served) |
| `fbcnet_all_actions_v1.pt` | FBCNet | 8-class all-actions | 0.2032 (20.3%) | Experimental |
| `fbcnet_cho2017.pt` | FBCNet | Binary (Cho2017) | 0.5000 (50.0%) | Cross-dataset validation |
| `fbcnet_cho2017_improved.pt` | FBCNet | Binary (Cho2017) | 0.6146 (61.5%) | Cross-dataset validation |
| `fbcnet_physionet_improved.pt` | FBCNet | Binary left/right | 0.5876 (58.8%) | Variant |
| `fbcnet_binary_4_40.pt` | FBCNet | Binary left/right | 0.5636 (56.4%) | Variant |
| `fbcnet_combined_v1.pt` | FBCNet | Binary (merged sets) | 0.5504 (55.0%) | Variant |
| `fbcnet_handside_ie.pt` | FBCNet | Binary left/right | 0.6216 (62.2%) | Variant |

Only `fbcnet_v1.pt` is wired into the runtime (`NEUROAGENT_MODEL_PATH`, default `models/fbcnet_v1.pt`);
everything else in `models/` is an experiment. The whole directory is **gitignored** — the artifacts
are local to the checkout and must be re-trained/re-calibrated from `training/` on a fresh clone.

**How many models is that, exactly?** Three answers, all true:

| Reading | Count | Which |
|---------|-------|-------|
| Models the product loads | **1** | `fbcnet_v1.pt` |
| Trained left/right classifiers | **2** | FBCNet v1 (0.6102) and the CSP+LDA baseline (0.5537) |
| Distinct artifacts on disk | **14** | 13 distinct FBCNet checkpoints + 1 CSP+LDA |

The 16 files reduce to 14 distinct artifacts because two pairs are byte-identical copies:
`fbcnet_all_actions_v1.pt` == `fbcnet_all_actions_candidate_2.pt` (same MD5), and
`csp_lda_binary_v2.pkl` == `csp_lda_v1.pkl` (same MD5) — so the two CSP+LDA metric files describe *one*
trained model and differ only in their JSON header keys and in reported F1 (0.5916/0.5530 vs
0.6025/0.5707) despite identical accuracies and confusion matrices.

### The two models in numbers

**1. FBCNet v1 — the served model** (`models/fbcnet_v1.pt`, metrics in `models/fbcnet_v1.json`,
calibration in `models/fbcnet_v1_calibration.json`)

| Metric | Value |
|--------|-------|
| Test accuracy | **0.6102** (61.0%) |
| Best validation accuracy | 0.6489 (64.9%) |
| Test loss | 0.8367 |
| Per-class accuracy | left_hand 0.6303, right_hand 0.5897 |
| Split sizes | 3420 train / 789 validation / 708 test epochs (subject-wise) |
| Parameters | 4,294 (bands=4, spatial_filters=8, temporal_kernel=65, stride=16, dropout=0.5) |
| Confidence calibration | temperature 1.6995 fitted on validation; ECE 0.1226 → **0.0785**, Brier 0.521 → 0.4944 |
| Discrimination | top-quartile accuracy 0.7119 vs base rate 0.6102, gain **+0.1017** → `confidence_discriminative: true` |
| Reliability bands (test) | low <0.55 → 0.5972 (n=144); medium 0.55–0.65 → 0.5797 (n=276); high ≥0.65 → 0.6458 (n=288) |

Temperature scaling does not change argmax decisions, so accuracy is identical before and after
calibration — only ECE/Brier improve.

**2. CSP+LDA v2 — the baseline** (`models/csp_lda_binary_v2.pkl`, metrics in
`models/csp_lda_binary_v2.json`; the JSON's own header still says `csp_lda_v1`)

| Metric | Validation | Test |
|--------|-----------|------|
| Accuracy | 0.5919 (59.2%) | **0.5537** (55.4%) |
| Balanced accuracy | 0.5918 | 0.5540 |
| F1 | 0.5916 | 0.5530 |
| Epochs | 789 | 708 |

Same preprocessing and same subject-wise split as FBCNet, which makes it a like-for-like baseline:
CSP+LDA loses ~5.7 accuracy points to the served FBCNet on the held-out split.

> **Stale artifact warning:** `models/fbcnet_v1_metrics.json` reports 0.5975 test accuracy — that is a
> leftover copy of the older `fbcnet_binary_v2` run (identical numbers and confusion matrix), not the
> shipped `fbcnet_v1` result. Nothing in the backend or tests reads it. The authoritative accuracy for
> the served model is the 0.6102 in `models/fbcnet_v1.json` / `models/fbcnet_v1_calibration.json`,
> which is the figure the landing page and review brief quote.

### FBCNet Architecture (`training/fbcnet.py`)

```
Input: (batch, 1, channels, samples)
  → Conv2d filter bank (1 → bands, temporal kernel)
  → Conv2d spatial filters (bands → bands×spatial_filters, per-band groups)
  → BatchNorm2d
  → Log-variance pooling (stride-based)
  → Dropout → Linear classifier
```

Parameters: `bands=4`, `spatial_filters=8`, `temporal_kernel=65`, `stride=16`, `dropout=0.5`

---

## Training & Calibration Scripts

| Script | Purpose |
|--------|---------|
| `training/prepare_dataset.py` | Process PhysioNet EEGMMIDB into uniform NPZ epochs with 70/15/15 subject-wise splits. |
| `training/prepare_cho2017.py` | Convert Cho2017 MATLAB `.mat` files into the same NPZ format. |
| `training/prepare_all_actions.py` | Build 8-class all-actions dataset from PhysioNet. |
| `training/merge_datasets.py` | Merge multiple prepared datasets into one. |
| `training/audit_dataset.py` | Validate dataset integrity (shapes, labels, manifest consistency). |
| `training/train_fbcnet.py` | Full training loop: multi-task support (`all_actions`, `movement_type`, `effector`, `hand_side`), Gaussian noise augmentation, per-epoch normalization, CSV logging, checkpoint saving. |
| `training/train_csp_lda.py` | Train a CSP+LDA baseline classifier. |
| `training/calibrate_fbcnet.py` | Fit temperature scaling on validation split, evaluate ECE and Brier score, measure discrimination (top-quartile accuracy gain), produce `*_calibration.json`. |
| `training/tune_all_actions_fbcnet.py` | Hyperparameter search for all-actions FBCNet. |

---

## Testing Suite

13 test files under `tests/`:

| Test File | Coverage |
|-----------|----------|
| `test_agents.py` | Agent update generation, failure handling |
| `test_calibration.py` | Temperature scaling, ECE, Brier score, discrimination |
| `test_csp_lda.py` | CSP+LDA training and prediction |
| `test_eeg.py` | Loading, validation, preprocessing, quality metrics |
| `test_evidence.py` | Evidence bundle construction, provenance, measurements |
| `test_fbcnet.py` | FBCNet forward pass, output shapes |
| `test_feedback.py` | JSONL persistence of reviewer decisions |
| `test_graph.py` | End-to-end LangGraph streaming, conditional routing |
| `test_inference.py` | Classification paths, error handling, calibration |
| `test_jobs_api.py` | FastAPI route testing (upload, retrieve, review) |
| `test_policy.py` | Every decision branch, gate evaluation, authorization |
| `test_prepare_cho2017.py` | Cho2017 data preparation |
| `test_prepare_dataset.py` | PhysioNet data preparation |

Run:

```bash
pytest -q
```

---

## Running the Application

### Prerequisites

- **Python 3.11+** (virtual environment recommended)
- **Node 20+** (for frontend build)

### Install Dependencies

```bash
# Python
pip install -r requirements.txt

# Node
npm install
```

### Development

```bash
# Backend (auto-reload)
uvicorn backend.main:app --reload

# Frontend (separate terminal)
npm run dev
```

### Production

```bash
npm run build
uvicorn backend.main:app --host 0.0.0.0 --port 8000
```

### Data Preparation (one-time)

```bash
# PhysioNet EEGMMIDB
python -m training.prepare_dataset --dataset-root path/to/MMIDB --output-dir data/processed/physionet

# Cho2017
python -m training.prepare_cho2017 --dataset-dir path/to/cho2017 --output-dir data/processed/cho2017
```

### Model Calibration (one-time)

```bash
python -m training.calibrate_fbcnet --checkpoint models/fbcnet_v1.pt --output models/fbcnet_v1_calibration.json
```

---

## Configuration & Environment

| Variable | Default | Description |
|----------|---------|-------------|
| `NEUROAGENT_MAX_UPLOAD_MB` | `250` | Maximum upload size (MB) |
| `NEUROAGENT_RUNTIME_DIR` | `runtime` | Directory for transient job artifacts |
| `NEUROAGENT_MODEL_PATH` | `models/fbcnet_v1.pt` | Path to the FBCNet checkpoint |
| `N8N_WEBHOOK_URL` | _(empty)_ | External orchestrator webhook URL |
| `USE_LANGGRAPH` | `1` | Set to `0` to use legacy (non-LangGraph) pipeline |

Copy `.env.example` to `.env` and adjust as needed.

---

## Dependencies

### Python (`requirements.txt`)

```
fastapi>=0.115,<1
uvicorn[standard]>=0.30,<1
mne>=1.8,<2
numpy>=1.26,<3
pydantic>=2.7,<3
python-multipart>=0.0.9,<1
torch>=2.4,<3
scikit-learn>=1.5,<2
langgraph>=1.2,<2
```

### Node (`package.json`)

**Runtime:** React 19, React DOM, Radix UI, Lucide React, Three.js, CVA, clsx, tailwind-merge

**Dev:** Vite 8, TailwindCSS 4, TypeScript 7, @vitejs/plugin-react

### Build Scripts

| Script | Command |
|--------|---------|
| Dev server | `npm run dev` |
| Production build | `npm run build` |
| Preview build | `npm run preview --port 4173` |
| Type check | `npm run typecheck` |

---

## Known Gaps & Caveats (current tree)

These are real behaviours of the code as it stands, not aspirations — worth knowing before drawing the
arrows, because three of them are invisible from the route surface alone.

1. **The live stream drops four of the five `completed` updates.** Root cause is in
   `stream_pipeline` (`backend/graph.py`): every node returns `"agent_updates": [upd.model_dump()]` — a
   one-element list holding only its own update; the `operator.add` reducer accumulates updates in graph
   *state*, not in the node return. `stream_pipeline` treats the return as cumulative and slices
   `node_update["agent_updates"][emitted_count:]` with a single counter that never advances past 1, so
   after the validation node every later node's list slices to empty; `report_node` returns no
   `agent_updates` key at all. Net effect on `GET /live-jobs/{id}`: five `working` rows plus only
   validation's `completed`; the other four `completed` updates appear solely in the final `JobReport`.
   The React tool reconciles this client-side (`mergeUpdates` in `web/src/tool/useLiveJob.ts`, which
   treats the finished report as authority), so the UI settles correctly. Minimal fix: yield every entry
   of each node's list and drop `emitted_count`.
2. **`signal-preview` only works for jobs driven through `/internal/*`.** `signal_cleaned_eeg.fif` is
   written by `internal_save_raw` under `runtime/<job_id>/internal/`; the built-in pipeline clears
   `ctx.cleaned` in `stream_pipeline`'s `finally`, so `GET /jobs/{id}/signal-preview` returns **404**
   with an explanatory `detail` for any built-in job. The Signal Lens treats that 404 as its empty state.
3. **Every job store is in memory.** `jobs` and `live_jobs` in `backend/main.py` are module-level dicts,
   so all reports and live statuses vanish on restart (a `GET /jobs/{id}` then 404s). The only durable
   job artefacts are the audit streams `runtime/<job_id>/events.jsonl` and `jobs/<job_id>/events.jsonl`,
   plus `runtime/reviewer_feedback.jsonl` for reviewer decisions.
4. **Five tests and two docstrings still describe the pre-refit calibration.** The shipped
   `models/fbcnet_v1_calibration.json` was re-fit and now says `confidence_discriminative: true` with a
   top-quartile gain of +0.1017, but `pytest -q` currently reports **65 passed, 5 failed** (36.7 s):
   `test_calibration.py` (×3), `test_inference.py`, `test_jobs_api.py:65` — all asserting the older
   "confidence is not discriminative → `ACCEPT_WITH_WARNING`" world. The module docstrings of
   `backend/policy.py` ("The shipped checkpoint is not [discriminative], so plain `ACCEPT` is
   unreachable") and `backend/inference.py` (`confidence_discriminative: false`) are stale for the same
   reason. The runtime reads the JSON artefact, so behaviour follows the calibration file, not the prose.
5. **Model artefacts and datasets are gitignored.** `models/`, `data/`, `runtime/`, `jobs/`, `*.edf` and
   `eeg-motor-movementimagery-dataset-1.0.0/` never reach the remote, so a fresh clone has no checkpoint:
   classification degrades to `status="unavailable"` / `reason_code="no_model"` until
   `prepare_dataset.py` → `train_fbcnet.py` → `calibrate_fbcnet.py` are re-run.
   `models/fbcnet_v1_metrics.json` is a stale leftover of the older `fbcnet_binary_v2` run (test 0.5975)
   and is read by nothing. `README.md` also documents
   `python -m training.train_csp_lda --model-path models\csp_lda_all_actions.pkl`, an artifact that does
   not exist on disk.
6. **Built frontend is committed; its source is a separate npm project.** `frontend/` is tracked because
   FastAPI serves it, while `web/` builds into it; `scripts/clean-web.mjs` deletes only emitted paths and
   never `frontend/legacy/`. `package-lock.json` is gitignored on purpose.

---

## Version History

| Component | Version |
|-----------|---------|
| Pipeline | `0.2.0` |
| Policy | `2.1` |
| Evidence Schema | `1.0` |
| FastAPI App | Phase 3 |
