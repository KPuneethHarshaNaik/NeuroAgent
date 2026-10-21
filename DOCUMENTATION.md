# NeuroAgent — Project Documentation

Simple, point-by-point guide to what NeuroAgent is, how it works, and how to use it.

**Contents**

1. What is NeuroAgent?
2. The main idea in one line
3. Key words (glossary)
4. Entire architecture
5. The agents
6. How a recording flows through the system
7. The possible verdicts
8. The rules (policy gates and limits)
9. The AI model
10. Data used for training
11. Project folders
12. Backend files
13. Training files
14. Current experiments
15. The website
16. API (server URLs)
17. How to run it
18. How to train the model from scratch
19. Settings (environment variables)
20. Known limitations
21. Versions
22. More detail

---

## 1. What is NeuroAgent?

- NeuroAgent is a tool that **reviews EEG brain recordings**.
- EEG = a recording of electrical activity from the scalp, using many small sensors (called channels).
- The recordings we care about are **motor imagery** recordings: a person *imagines* moving their left hand or right hand.
- NeuroAgent reads the recording and answers three questions:
  1. Is this file usable?
  2. Is the signal clean enough to trust?
  3. Did the person imagine their **left hand** or **right hand**?
- It then gives a **verdict** (for example "Accept" or "Needs human review") and a full **evidence report** explaining why.
- A **human reviewer** always has the final say. Their decision is saved next to the automatic one, never on top of it.

---

## 2. The main idea in one line

> Upload a recording → five small agents check it one by one → a fixed rulebook decides the verdict → a human reviews it.

---

## 3. Key words (glossary)

| Word | Simple meaning |
|------|----------------|
| EEG | Brain signal recorded from the scalp. |
| Channel | One sensor on the head. Our model expects 64. |
| Motor imagery | Imagining a movement without actually moving. |
| Epoch / trial | A short slice of the recording around one imagined movement. |
| Band-pass filter (8–30 Hz) | Keeps only the brain-wave frequencies useful for movement; removes noise. |
| FBCNet | The small neural network (AI model) that predicts left vs right. |
| CSP+LDA | A simpler classic method we use as a comparison (baseline). |
| Calibration | Adjusting the model's confidence so "70% sure" really means about 70%. |
| Policy | A fixed set of rules that decides the final verdict. No AI is involved here. |
| Gate | One rule check inside the policy (pass or fail). |
| Evidence bundle | The full report showing every number and every rule result. |
| Job | One uploaded recording being processed. Each job has a unique ID. |
| Agent | One small worker that owns exactly one step of the review (see section 5). |
| LangGraph | The library that runs the agents in the right order and passes results between them. |
| FastAPI | The Python web server framework our backend is built with. |
| n8n | An optional outside automation tool that can drive the agents one step at a time. |
| Audit trail | A time-stamped log of everything that happened to a job. |

---

## 4. Entire architecture

### 4.1 The big picture

NeuroAgent is built in **five layers**. Each layer only talks to the one next to it.

```mermaid
graph TB
    subgraph L1["1. Website (browser)"]
        LAND["Landing page /"]
        TOOL["Review tool /app/"]
    end

    subgraph L2["2. Web server (FastAPI, port 8000)"]
        API["Public API<br/>/jobs, /live-jobs, /review, /signal-preview"]
        INT["Step API for n8n<br/>/internal/*"]
        STATIC["Serves the website files"]
    end

    subgraph L3["3. Pipeline (LangGraph)"]
        A1["Validation agent"] --> A2["Signal agent"] --> A3["Prediction agent"] --> A4["Decision agent"] --> A5["Report agent"]
    end

    subgraph L4["4. Brains: model + rules"]
        MODEL["FBCNet model<br/>+ calibration"]
        POLICY["Policy rulebook v2.1"]
        EVID["Evidence builder"]
    end

    subgraph L5["5. Storage"]
        RUN["runtime/ — uploads, job files, feedback"]
        LOGS["jobs/ — event logs"]
        MEM["Memory — live jobs and reports"]
        MOD["models/ — trained model files"]
    end

    N8N["n8n (optional)"]

    TOOL -->|upload + poll every 450 ms| API
    LAND --> STATIC
    TOOL --> STATIC
    API --> L3
    INT --> L3
    API -.->|optional hand-off| N8N
    N8N -.->|calls step by step| INT
    A3 --> MODEL
    A4 --> POLICY
    A5 --> EVID
    MODEL --> MOD
    L3 --> RUN
    L3 --> LOGS
    API --> MEM
```

### 4.2 What each layer does

1. **Website (browser)**
   - Built with React. Source code in `web/`, built files in `frontend/`.
   - The landing page explains the project.
   - The review tool uploads files, shows live progress, and collects the human review.
   - It only talks to the server through HTTP (the API). It has no logic for the verdict.

2. **Web server (FastAPI)** — `backend/main.py`
   - One process, one port (8000). It does three things:
     - Serves the website files.
     - Offers the public API (upload, progress, report, review, signal preview).
     - Offers the step-by-step API (`/internal/*`) for n8n.
   - Checks uploads: only `.edf`, `.fif`, `.bdf`; not empty; max 250 MB.
   - Runs each job in a background thread so the website never freezes.

3. **Pipeline (LangGraph)** — `backend/graph.py`
   - Runs the five agents in order.
   - Decides the route: if the file is invalid or a step fails, it skips ahead to the decision.
   - Collects every agent's status update and every audit event.

4. **Brains: model + rules**
   - **FBCNet model** (`backend/inference.py`) — predicts left vs right hand.
   - **Policy** (`backend/policy.py`) — the fixed rulebook that picks the verdict.
   - **Evidence builder** (`backend/evidence.py`) — packs all numbers and rule results into one report.

5. **Storage**
   - See section 4.6.

### 4.3 Life of one job (step by step)

This is what happens when you upload a file in the review tool:

1. The browser sends the file to `POST /live-jobs`.
2. The server checks the file type and size.
3. The server creates a **job ID**, saves the file unchanged in `runtime/<job_id>/`, and computes its **SHA-256 fingerprint**.
4. The server creates a "live job" entry in memory with status `processing`.
5. The server replies **immediately** with the job ID (it does not wait for the result).
6. In the background, the pipeline starts and the five agents run one by one.
7. Each agent posts status updates ("working", then "completed" / "blocked" / "failed").
8. Every update is also written to two log files (`runtime/<job_id>/events.jsonl` and `jobs/<job_id>/events.jsonl`).
9. Meanwhile, the browser asks `GET /live-jobs/<job_id>` every **450 ms** and redraws the panels.
10. When the report agent finishes, the final **job report** is stored and the live status changes to `completed` (or `invalid_input` / `processing_failed`).
11. The browser stops polling and shows the verdict and evidence.
12. The reviewer submits a decision to `POST /jobs/<job_id>/review`.
13. The review is attached to the report and appended to `runtime/reviewer_feedback.jsonl`.

### 4.4 Three ways the pipeline can run

All three use the **same agent code**, so they give the same result.

| Way | When it is used | How it works |
|-----|-----------------|--------------|
| **LangGraph (default)** | Normal use. `USE_LANGGRAPH=1`. | The five agents run as a graph inside the server. |
| **Legacy** | `USE_LANGGRAPH=0`. | Same five agents, called one after another with plain Python. Kept as a fallback. |
| **n8n step-by-step** | `N8N_WEBHOOK_URL` is set. | The server sends the job ID to n8n. n8n calls `/internal/validate` → `/signal` → `/predict` → `/decide` → `/report`. Between steps, work is saved to disk in `runtime/<job_id>/internal/`. If n8n can't be reached, the server runs the job itself. |

### 4.5 Two ways to submit a job

| Route | Behaviour | Used by |
|-------|-----------|---------|
| `POST /jobs` | Waits until the whole review is done, then returns the report. | Scripts and tests. |
| `POST /live-jobs` | Returns the job ID at once; you poll for progress. | The website. |

### 4.6 Where data is stored

| What | Where | Kept after restart? |
|------|-------|---------------------|
| Uploaded file (unchanged) | `runtime/<job_id>/original_eeg.<ext>` | Yes |
| Job details (name, hash, path) | `runtime/<job_id>/` | Yes |
| Event log | `runtime/<job_id>/events.jsonl` and `jobs/<job_id>/events.jsonl` | Yes |
| n8n step files (cleaned signal, state) | `runtime/<job_id>/internal/` | Yes |
| Reviewer feedback | `runtime/reviewer_feedback.jsonl` | Yes |
| Live progress and final reports | Server memory | **No** |
| Trained models | `models/` | Yes (but not in git) |
| Prepared training data | `data/processed/` | Yes (but not in git) |

### 4.7 Design rules the whole system follows

1. **Agents recommend, only the policy decides.** No agent can set the verdict on its own.
2. **The original file is never changed.** It is saved as-is and fingerprinted before anything reads it.
3. **Nothing crashes the job.** If a step fails, the job still finishes with a clear "failed at step X" report.
4. **Every number is traceable.** Each value in the report says which step produced it.
5. **Rules are fixed and recorded.** All limits are written into each report.
6. **Humans and machines are kept separate.** The human review is stored next to the automatic verdict, never replacing it.
7. **No language model (LLM) is used.** All decisions come from the trained FBCNet model and fixed rules.

### 4.8 Technology used

| Layer | Technology |
|-------|-----------|
| Website | React 19, Vite 8, TailwindCSS 4, Three.js, Radix UI |
| Server | Python, FastAPI, Uvicorn |
| Pipeline | LangGraph |
| Signal processing | MNE, NumPy |
| AI model | PyTorch (FBCNet) |
| Baseline model | scikit-learn (CSP+LDA) |
| Data shapes | Pydantic |
| Optional automation | n8n |

---

## 5. The agents

### 5.1 What is an "agent" here?

- An agent is a **small worker with one job**.
- There are **five agents**, one per step: Validation, Signal, Prediction, Decision, Report.
- They are **not chatbots** and do not use any language model. Each is plain Python code with clear inputs and outputs.
- Each agent:
  - Takes the results of the previous agents.
  - Does its one task.
  - Returns its result **and** a short status update for the screen.
- They are kept small on purpose so every step is easy to check and audit.
- Code: the agents live in `backend/agents.py`, and their LangGraph versions (called "nodes") live in `backend/graph.py`.

### 5.2 The five agents at a glance

| # | Agent | Main question | Uses | Produces |
|---|-------|---------------|------|----------|
| 1 | **Validation** | Can this file be used? | `eeg.validate` | Validation report |
| 2 | **Signal** | Is the signal clean? | `eeg.preprocess`, `eeg.epoch_and_measure` | Cleaned signal, trials, quality report |
| 3 | **Prediction** | Left hand or right hand? | `inference.classify` (FBCNet) | Classification report |
| 4 | **Decision** | What is the verdict? | `policy.evaluate` | Verdict + allowed actions |
| 5 | **Report** | How do we explain it? | `evidence.build_evidence` | Evidence bundle + final job report |

### 5.3 Each agent in detail

**1. Validation agent**

- **Input:** the uploaded file.
- **Does:**
  - Opens the file (`.edf`, `.fif`, or `.bdf`).
  - Counts EEG channels.
  - Counts event markers (the left/right cues).
- **Output:** a validation report (`valid` or `invalid`) with sampling rate, channel count, event count, and warnings.
- **Screen message:** "EEG channels and event markers are ready." or "The recording cannot be used for trial-based analysis."
- **Status:** `completed` if valid, `blocked` if not.
- **If invalid:** the Signal and Prediction agents are skipped.

**2. Signal agent**

- **Input:** the opened recording.
- **Does:**
  - Filters the signal to 8–30 Hz.
  - Applies an average reference (removes noise shared by all channels).
  - Cuts the signal into 0–2 second trials around each cue.
  - Measures quality: signal size per trial, flat (dead) channels, share of bad trials.
- **Output:** cleaned signal, trial details, and a quality report (`acceptable`, `warning`, or `poor`).
- **Screen message:** "Created N epochs; signal quality is X."
- **Status:** `completed`.

**3. Prediction agent**

- **Input:** the opened recording.
- **Does:**
  - Prepares the trials exactly like the training data (160 Hz, 8–30 Hz, 0.5–3.5 s, alignment if the model uses it).
  - Runs FBCNet on every trial.
  - Applies calibration so confidence is realistic.
  - Combines the trial votes into one answer.
- **Output:** a classification report — predicted label, probabilities, vote counts, agreement, number of trials, calibration info.
- **Screen message:** "Predicted left_hand from 45 trials." or the reason it could not predict.
- **Status:** `completed` if it predicted, `blocked` if not (e.g. no model, wrong channel count).

**4. Decision agent**

- **Input:** the validation, quality, and classification reports.
- **Does:** passes them through the fixed policy rulebook (section 8).
- **Output:** the verdict (e.g. `ACCEPT`), gate results, and the list of allowed next actions.
- **Screen message:** "Policy decision: accept with warning."
- **Status:** `completed`.
- **Note:** this agent does not "think". It only applies the rules.

**5. Report agent**

- **Input:** everything the earlier agents produced.
- **Does:**
  - Builds the evidence bundle (provenance, measurements, plain-language signals, gates, allowed actions).
  - Builds the final job report with all updates and the audit trail.
- **Output:** the final job report, with status `completed`, `invalid_input`, or `processing_failed`.
- **Screen message:** "Evidence bundle prepared for reviewer."
- **Status:** `completed`.

### 5.4 How agents pass work to each other

```mermaid
graph LR
    START((Start)) --> V[Validation]
    V -->|valid| S[Signal]
    V -->|invalid or failed| D[Decision]
    S -->|ok| P[Prediction]
    S -->|failed| D
    P --> D
    D --> R[Report]
    R --> END((End))
```

- **Shared state:** small results (reports, verdict, updates, audit events) are kept in a shared "state" that every agent can read.
- **Heavy data:** large signal objects are kept in a separate side box (`RunContext`) so they don't slow the graph down. They are cleared when the job ends.
- **Routing rules:**
  - After Validation: go to Signal if valid, otherwise jump to Decision.
  - After Signal: go to Prediction if OK, otherwise jump to Decision.
  - Prediction, Decision, and Report always run in order after that.

### 5.5 Agent status updates

Every agent sends updates that the website shows live. Each update has:

| Field | Meaning |
|-------|---------|
| `agent` | Which agent (validation, signal, prediction, decision, report). |
| `status` | `working`, `completed`, `blocked`, or `failed`. |
| `message` | A short sentence for humans. |
| `findings` | Key numbers (e.g. number of trials, quality, prediction). |
| `timestamp` | When it happened. |
| `duration_ms` | How long the agent took. |

**Status meanings:**

- `working` — the agent has started.
- `completed` — the agent finished normally.
- `blocked` — the agent finished but could not do its job (e.g. invalid file, no prediction possible). The job continues.
- `failed` — the agent hit an unexpected error. The job jumps to the end and reports which agent failed.

### 5.6 Safety built around the agents

- Every agent is wrapped by a safety layer (the `stage` wrapper in `graph.py`) that:
  - Sends the "working" update when the agent starts.
  - Catches any error and turns it into a clean `failed` result instead of a crash.
- Agents never call each other directly. Only the graph moves work from one agent to the next.
- Only the Decision agent can produce a verdict, and only by using the policy.
- The policy also has an `authorize()` check that refuses any action not allowed by the verdict.

---

## 6. How a recording flows through the system

1. **Upload** — You upload an EEG file (`.edf`, `.fif`, or `.bdf`) on the web page.
2. **Save and fingerprint** — The file is saved unchanged and given a unique hash (fingerprint) and a job ID.
3. **Step 1: Validation** — Checks the file has EEG channels and event markers (the "left"/"right" cues).
4. **Step 2: Signal** — Cleans the signal (8–30 Hz filter, average reference), cuts it into trials, and measures quality.
5. **Step 3: Prediction** — The FBCNet model predicts left hand or right hand for each trial, then combines them.
6. **Step 4: Decision** — The rulebook (policy) checks all the results and picks a verdict.
7. **Step 5: Report** — Builds the evidence bundle and the final job report.
8. **Human review** — A reviewer can **approve**, **mark uncertain**, or **override** the result.
9. **Feedback saved** — The reviewer's decision is saved to a file for future model improvement.

Notes:

- If validation fails, the signal and prediction steps are skipped and it goes straight to the decision.
- If any step crashes, the job does not crash. It is reported as failed with the step name.

---

## 7. The possible verdicts

| Verdict | What it means |
|---------|---------------|
| `ACCEPT` | Everything passed. The result can be trusted and published. |
| `ACCEPT_WITH_WARNING` | Result is usable, but something is weak (e.g. trials disagree, or confidence is not reliable). |
| `RECHECK_QUALITY` | Signal quality is poor. Try checking it again once. |
| `REQUEST_HUMAN_REVIEW` | Quality is still poor after the recheck. A human must look. |
| `RETURN_UNCERTAIN` | No prediction was possible, or too few trials. |
| `REJECT_INVALID_INPUT` | The file is not usable (missing EEG channels or markers). |

**Order of checking (first match wins):**

1. Invalid file → Reject
2. Poor quality, recheck still available → Recheck
3. Poor quality, no recheck left → Human review
4. No prediction or fewer than 5 trials → Uncertain
5. Quality warning → Accept with warning
6. Less than 60% of trials agree → Accept with warning
7. Confidence not reliable → Accept with warning
8. All good → Accept

---

## 8. The rules (policy gates and limits)

**Six gates are checked:**

1. **Input valid** — EEG channels and event markers exist. *(must pass)*
2. **Signal quality** — Quality is not "poor". *(must pass)*
3. **Classification available** — The model produced a prediction. *(must pass)*
4. **Enough trials** — At least 5 trials. *(must pass)*
5. **Trial agreement** — At least 60% of trials agree with the final answer. *(warning only)*
6. **Confidence reliable** — The model's confidence was shown to be meaningful on test data. *(warning only)*

**Fixed limits:**

- Minimum trials: **5**
- Minimum agreement: **60%**
- Maximum signal size per trial: **300 µV** (bigger = likely noise/artifact)
- Flat (dead) channels allowed: **0**
- Maximum share of bad trials: **25%**
- Rechecks allowed: **1**

**Important:** These rules never change at runtime and are written into every report, so nobody can quietly change what "acceptable" means.

---

## 9. The AI model

**Served model: FBCNet v1** (file `models/fbcnet_v1.pt`)

- Task: left hand vs right hand imagery.
- Very small: about **4,300 parameters**.
- Test accuracy: **61.0%** (on 708 trials from people the model never saw).
- Left hand accuracy: 63.0%. Right hand accuracy: 59.0%.
- Calibrated: confidence error dropped from 0.12 to **0.08** after calibration.
- When the model is most confident (top 25%), accuracy rises to **71.2%**.

**Baseline: CSP+LDA**

- Same data, same split.
- Test accuracy: **55.4%**.
- FBCNet beats it by about 5.6 points.

**Before the model runs, the recording is prepared exactly like the training data:**

- Resampled to 160 Hz
- Filtered to 8–30 Hz
- Average reference
- Trials cut from 0.5 s to 3.5 s after each cue (T1 = left, T2 = right)
- If the checkpoint was trained with alignment, the trials are also aligned (see section 14)

**When the model cannot run, the job still finishes.** The prediction is marked "unavailable" with a reason:

- `no_model` — the model file is missing
- `no_annotations` — no left/right cues in the recording
- `montage_mismatch` — wrong number of channels (must be 64, PhysioNet layout)
- `trial_window` — trials don't fit the expected length

**Why only 61%?** Brain signals differ a lot between people. A model trained on some people and tested on new people is a hard task. See section 14 for per-person results.

---

## 10. Data used for training

| Dataset | People | Channels | Notes |
|---------|--------|----------|-------|
| PhysioNet EEG Motor Movement/Imagery | 109 | 64 | Main dataset. Runs 4, 8, 12 used. T1 = left, T2 = right. |
| Cho2017 | 52 | 64 | Extra dataset used for cross-checking. Resampled 512 → 160 Hz. |

- Data is split **by person**: 70% train, 15% validation, 15% test.
- This means the test people are never seen in training (honest result).
- Training: 3,420 trials. Validation: 789. Test: 708.

---

## 11. Project folders

| Folder | What's inside |
|--------|---------------|
| `backend/` | The Python server and the full review pipeline. |
| `web/` | Source code of the website (React). |
| `frontend/` | The built website that the server actually shows. Don't edit by hand. |
| `training/` | Scripts to prepare data, train models, and calibrate them. |
| `tests/` | Automated tests. |
| `models/` | Trained model files. *(not in git)* |
| `data/` | Prepared datasets. *(not in git)* |
| `runtime/` | Uploaded files and job working files. *(not in git)* |
| `jobs/` | Event logs per job. |
| `scripts/` | Small build helper (`clean-web.mjs`). |

---

## 12. Backend files (what each one does)

| File | Job |
|------|-----|
| `backend/main.py` | The web server. Defines all URLs (API routes) and serves the website. |
| `backend/graph.py` | Runs the five steps in order using LangGraph. |
| `backend/agents.py` | Small wrappers around each step that produce status updates. |
| `backend/eeg.py` | Loads the file, validates it, cleans the signal, measures quality. |
| `backend/inference.py` | Loads the FBCNet model and makes predictions. |
| `backend/policy.py` | The rulebook. Decides the verdict. |
| `backend/evidence.py` | Builds the evidence bundle. |
| `backend/schemas.py` | Defines the shape of all data (requests, reports, updates). Also lists all action labels the system understands. |
| `backend/feedback.py` | Saves reviewer decisions to `runtime/reviewer_feedback.jsonl`. |

---

## 13. Training files (what each one does)

| File | Job |
|------|-----|
| `training/prepare_dataset.py` | Turns PhysioNet files into ready-to-train trials (left/right). |
| `training/prepare_cho2017.py` | Same, for the Cho2017 dataset. |
| `training/prepare_all_actions.py` | Builds the 8-action dataset (see section 14). |
| `training/merge_datasets.py` | Combines prepared datasets into one. |
| `training/audit_dataset.py` | Checks a prepared dataset for mistakes. |
| `training/fbcnet.py` | The FBCNet model design. |
| `training/train_fbcnet.py` | Trains FBCNet. Needs an NVIDIA GPU. |
| `training/train_csp_lda.py` | Trains the CSP+LDA baseline. |
| `training/calibrate_fbcnet.py` | Calibrates the model's confidence and checks if it's reliable. |
| `training/tune_all_actions_fbcnet.py` | Tries different settings for the 8-action model. |
| `training/align.py` | Aligns each person's signal into a shared space (new). |
| `training/evaluate_within_subject.py` | Measures accuracy when the model learns from the same person (new). |

---

## 14. Current experiments (work in progress)

These are newer changes that are not part of the main served model yet.

**a) Euclidean alignment (`training/align.py`)**

- Problem: every person's head and brain produce differently shaped signals.
- Fix: "whiten" each person's trials using their own average, so all people look more alike.
- No labels are needed, so it also works on a new upload.
- Turn it on in training with `--align`. The model file remembers it, and prediction applies it automatically.

**b) 8-action model**

- Classifies 8 actions instead of 2: actual/imagined × left hand, right hand, both fists, both feet.
- Current aligned result: **20.5%** accuracy (random guessing = 12.5%).
- Telling "actual vs imagined": 57.3%. Telling "which movement": 35.7%.
- Still experimental. Never replaces the left/right model.
- The backend now accepts any of these 8 labels (plus `left_hand`/`right_hand`) when a reviewer overrides.

**c) Per-person accuracy (`training/evaluate_within_subject.py`)**

- Question: how accurate is it if the model learns from the same person?
- Train on 2 of a person's sessions, test on the 3rd: **61.6%** average. 15 of 109 people reach 80%+.
- Train and test inside one single file: **58.1%** average. 7 of 109 people reach 80%+.
- Result saved to `models/within_subject_csp.json`.

---

## 15. The website

**Three pages:**

| Address | Page |
|---------|------|
| `/` | Landing page — explains the project, shows a sample report and model accuracy. |
| `/app/` | The review tool — where you actually upload and review recordings. |
| `/legacy/` | Old version of the tool, kept for reference. |

**The review tool has five panels:**

1. **Upload** — choose and upload an EEG file.
2. **Evidence checks** — one row per step with status, message, and time taken. Gate results appear below.
3. **Agent pipeline** — a visual diagram of the five steps with an animated hand-off between them. Click a step to see its raw details.
4. **Signal Lens** — shows cleaned brain-wave traces for channels C3, Cz, C4 (when available).
5. **Review brief** — the verdict, probabilities, confidence, warnings, and the reviewer form.

**Tips:**

- Reopen a job any time with `/app/?job=<job_id>`.
- The tool checks job progress every 450 ms while it runs.

**Tech used:** React 19, Vite 8, TailwindCSS 4, Three.js (3D hero animation), Radix UI.

---

## 16. API (server URLs)

**Main routes:**

| Method + URL | What it does |
|--------------|--------------|
| `GET /health` | Checks the server is running. Shows versions. |
| `POST /jobs` | Upload a file and wait for the full result. |
| `POST /live-jobs` | Upload a file and get a job ID immediately (used by the website). |
| `GET /live-jobs/{job_id}` | Check progress of a running job. |
| `GET /jobs/{job_id}` | Get the finished report. |
| `POST /jobs/{job_id}/review` | Save a human review (approve / mark_uncertain / override). |
| `GET /jobs/{job_id}/signal-preview` | Get cleaned C3/Cz/C4 traces for the Signal Lens. |

- Uploads must be sent as a **file form field named `file`**, not JSON.
- `approve` fails if there is no prediction.
- `override` must include a valid label.

**Step-by-step routes (for n8n automation):**

| URL | Step |
|-----|------|
| `POST /internal/validate` | Step 1 |
| `POST /internal/signal` | Step 2 |
| `POST /internal/predict` | Step 3 |
| `POST /internal/decide` | Step 4 |
| `POST /internal/report` | Step 5 |

- Each takes `{ "job_id": "..." }`.
- They run the exact same code as the normal pipeline, one step at a time.
- If `N8N_WEBHOOK_URL` is set, `POST /jobs` sends the job to n8n. If n8n fails, it runs locally instead.

---

## 17. How to run it

**You need:**

- Python 3.11 or newer
- Node 20 or newer (only to rebuild the website)
- An NVIDIA GPU (only to train models)

**Start the app (Windows PowerShell):**

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
uvicorn backend.main:app --reload
```

Then open `http://127.0.0.1:8000`.

**Rebuild the website after changing `web/`:**

```powershell
npm install
npm run build
```

**Run the website in dev mode (live reload):**

```powershell
npm run dev
```

Opens on `http://localhost:5173` and forwards API calls to the server on port 8000.

**Run the tests:**

```powershell
pytest -q
```

---

## 18. How to train the model from scratch

Needed on a fresh copy, because model files are not stored in git.

1. **Prepare the data:**

```powershell
python -m training.prepare_dataset --dataset-root "<path to PhysioNet files>" --output-dir data\processed\motor_imagery
```

2. **Train FBCNet:**

```powershell
python -m training.train_fbcnet --data-dir data\processed\motor_imagery
```

Add `--align` to use Euclidean alignment. Add `--patience 0` to run all epochs without early stopping.

3. **Calibrate confidence:**

```powershell
python -m training.calibrate_fbcnet --data-dir data\processed\motor_imagery
```

4. **(Optional) Train the baseline:**

```powershell
python -m training.train_csp_lda --data-dir data\processed\motor_imagery
```

5. **(Optional) Per-person evaluation:**

```powershell
python -m training.evaluate_within_subject
```

---

## 19. Settings (environment variables)

| Setting | Default | Meaning |
|---------|---------|---------|
| `NEUROAGENT_MAX_UPLOAD_MB` | `250` | Largest file you can upload (MB). |
| `NEUROAGENT_RUNTIME_DIR` | `runtime` | Where job files are stored. |
| `NEUROAGENT_MODEL_PATH` | `models/fbcnet_v1.pt` | Which model file to use. |
| `N8N_WEBHOOK_URL` | empty | If set, jobs are sent to n8n. |
| `USE_LANGGRAPH` | `1` | Set to `0` to use the older, simpler pipeline. |

Copy `.env.example` to `.env` to set these.

---

## 20. Known limitations

1. **Jobs are kept in memory.** Restarting the server clears all jobs and reports. Reviewer feedback and event logs are kept on disk.
2. **Signal Lens only works for n8n jobs.** For normal jobs, the cleaned signal is not saved, so the panel shows an empty state.
3. **Live progress is incomplete during a run.** The server only sends some "completed" updates live. The website fixes this when the final report arrives.
4. **Model files are not in git.** A fresh copy has no model until you train one (section 18). Until then, predictions show "unavailable".
5. **Some tests are outdated.** A few tests still expect the old calibration result and fail.
6. **Only 64-channel PhysioNet-style recordings** can be classified. Other layouts are reported as "montage mismatch".
7. **Recheck is counted but not performed.** The rulebook tracks the recheck limit, but nothing re-runs the check automatically yet.

---

## 21. Versions

| Part | Version |
|------|---------|
| Pipeline | 0.2.0 |
| Policy (rulebook) | 2.1 |
| Evidence report format | 1.0 |

---

## 22. More detail

- `README.md` — setup, routes, and n8n workflow import.
- `PROJECT_OVERVIEW.md` — the full technical deep dive with diagrams.
