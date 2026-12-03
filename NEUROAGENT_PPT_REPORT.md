# NeuroAgent | From EEG recording to a reviewed decision

**Presentation brief · 3 December 2026 · Phase 3 local research prototype**

Use each numbered heading as a slide title. The tables and diagram are slide material. The short presenter notes explain what to say aloud. The appendix contains demo instructions, terminology and evidence for questions.

## 1. What does NeuroAgent do?

**NeuroAgent reads an event-marked EEG recording, estimates which hand a participant imagined moving, and shows the evidence behind the result to a human reviewer.**

- **Input:** a recording with electrical signals from scalp electrodes and markers identifying when tasks occurred.
- **Output:** a predicted label, trial votes, signal-quality measurements, an automated verdict and a place to record a human decision.
- **Project contribution:** a working review system around a classifier. A visitor can follow the same job from the browser through an n8n execution and back to a reviewable report.

**Opening line:** “If eight trials vote left and seven vote right, should the website simply say ‘left hand’? Our system shows the split and explains why the result carries a warning.”

## 2. What happens to one upload?

```mermaid
flowchart LR
    U[Reviewer] -->|Upload EEG| UI[React console]
    UI -->|POST /demo/live-jobs| API[FastAPI]
    API -->|Save recording and job metadata| FS[(Local files)]
    API -->|Webhook with job ID| N[n8n in Docker]
    N -->|HTTP requests in workflow order| S[FastAPI agent endpoints]
    S -->|Read and write job artifacts| FS
    S -->|Predict trials| M[PyTorch FBCNet]
    M -->|Probabilities and votes| S
    S -->|Stage updates and final report| J[FastAPI job state]
    N -->|Execution history| DB[(n8n SQLite)]
    UI -->|Poll by job ID| J
    UI -->|Submit human decision| API
```

**Talk through the arrows:** FastAPI saves the original file once and gives it a job ID. n8n uses that ID to tell FastAPI which stage to run. The browser follows the same ID to show progress and retrieve results. Human review comes after the automated report.

## 3. Tools and their responsibilities

| Layer | Tools used | Responsibility in this project |
|---|---|---|
| Website | React 19, TypeScript, Tailwind CSS 4 | File selection, progress, result display, evidence checks and review form |
| Browser graphics | Three.js, WebGL | Renders the shared 3D sorting room, five named workers and the moving packet |
| Frontend build | Node.js, npm, Vite | Type-checks and bundles the website into static files served by FastAPI |
| API server | Python, FastAPI, Uvicorn, Pydantic | Receives uploads, validates request/report structures, serves the website and exposes stage endpoints |
| Workflow | n8n running in Docker, HTTP webhooks | Starts and routes each demo execution, passes the job ID and stage outputs, records execution history |
| EEG processing | MNE-Python, NumPy | Reads EEG files, filters signals, extracts time windows and measures signal quality |
| Machine learning | PyTorch, scikit-learn | PyTorch trains and serves FBCNet. Scikit-learn supports the classical comparison model |
| Storage | Local files, in-memory Python dictionaries, n8n SQLite | Keeps EEG artifacts, live job state and workflow history in different places |

**Implementation detail:** The repository also includes a LangGraph execution path and legacy routes. The presentation website submits to the dedicated n8n demo route. Python stage functions perform the scientific work. The five agents are defined software roles with known inputs and outputs.

## 4. What is in the dataset?

The main experiment uses the **PhysioNet EEG Motor Movement/Imagery Dataset**. It contains 109 participants, 14 recording runs per participant, 64 EEG channels and task-event annotations. The standard recording rate is 160 samples per second. Participants either perform a movement or imagine performing it.

| Runs | Task | T1 marker | T2 marker |
|---|---|---|---|
| R01, R02 | Eyes-open baseline (R01), eyes-closed baseline (R02) | — | — |
| R03, R07, R11 | Actual movement | Left fist | Right fist |
| **R04, R08, R12** | **Imagined movement used by the demo model** | **Imagined left fist** | **Imagined right fist** |
| R05, R09, R13 | Actual movement | Both fists | Both feet |
| R06, R10, R14 | Imagined movement | Both fists | Both feet |

For task runs, T0 denotes rest. The run type determines what T1 and T2 mean. A **trial** is one cued action within a recording, so one file can contain examples of both hands.

| Prepared task | Training trials | Validation trials | Test trials | Total |
|---|---:|---:|---:|---:|
| Imagined left/right hand | 3,420 | 789 | 708 | 4,917 |
| Eight actual/imagined actions | 13,680 | 3,163 | 2,830 | 19,673 |

**Presenter note:** Participants are split into 76 training, 17 validation and 16 test subjects. Keeping a participant’s trials together tests performance on unseen people. The project also contains Cho2017 and combined-dataset experiments; the demo scores below refer to PhysioNet.

## 5. From raw EEG to model input

1. **Validate the recording.** Accept EDF, FIF or BDF. Read duration, sampling rate, EEG channel count and event markers. Preserve the original file and compute its SHA-256 hash so the report can identify its input.
2. **Prepare the signal.** The signal stage applies an 8–30 Hz band-pass filter and average reference. Average referencing subtracts the across-electrode average. The demo reports that ICA artifact removal was not applied.
3. **Measure quality.** For quality checks, examine 0–2 seconds after event markers. Measure peak-to-peak amplitude, near-flat channels and the fraction of windows exceeding the amplitude limit.
4. **Extract classification trials.** The prediction path reproduces the training setup: 160 Hz, 8–30 Hz, average reference, and 0.5–3.5 seconds after T1/T2 cues. With both endpoints included, each input has **64 channels × 481 samples**. Apply the checkpoint’s training-set normalization.

**Why there are two counts on screen:** The quality stage can inspect rest and task events. The classifier scores task trials only. A quality-window count of 30 and a model-trial count of 15 can both be correct. The reported fraction exceeding the quality limit describes the recording; it does not mean those exact windows were removed from model inference.

## 6. What the model learns and how it was evaluated

**Model path:** EEG trial → learned temporal filters → spatial filters across electrodes → log-variance features → linear classifier → calibrated left/right probabilities.

- The binary FBCNet checkpoint has **4,294 trainable parameters**, four learned filter bands and eight spatial filters per band. The temporal filters capture patterns over time. The spatial filters combine information from electrodes. Log variance summarizes how signal power changes within each trial.
- The saved binary run used batches of 64, an initial learning rate of 0.001 and a maximum of 100 training epochs. Its history contains 40 epochs. The training code selects the best validation checkpoint and supports early stopping.
- The classical baseline uses **Common Spatial Patterns (CSP)** to extract spatial features and **Linear Discriminant Analysis (LDA)** to classify them. It provides a comparison on the same binary split.
- The eight-class experiment trains a separate output for each combination of actual/imagined movement and left fist/right fist/both fists/both feet. Three configurations were compared using validation accuracy.

| Experiment | Validation accuracy | Held-out test accuracy | Role |
|---|---:|---:|---|
| **Binary FBCNet** | **64.89%** | **61.02%** | Model used by the website |
| Binary CSP + LDA | 59.19% | 55.37% | Classical baseline |
| Eight-class FBCNet | 22.04% | 20.32% | Experimental all-actions classifier |

**What to say about accuracy:** “The website’s model correctly classified 432 of 708 individual test trials. It scored 5.65 percentage points above the binary baseline on this split.” The eight-class task is harder and has a different chance level (12.5% with uniform random guessing). Its score belongs on a separate row.

**Speed result:** On the recorded four-thread CPU benchmark, applying spatial projection before temporal filtering reduced median model time per batch of about 15 trials from **32.58 ms to 17.43 ms**. Both paths made identical class predictions on all 789 validation trials. This measures model computation; upload, signal processing, n8n handoffs and animation add separate delays.

## 7. How n8n runs the five agents

| Agent | Receives | Does | Produces |
|---|---|---|---|
| Validation | Job ID and stored recording | Checks the file, electrodes and markers | Validation status and metadata |
| Signal | Valid recording | Filters, references, epochs and checks amplitude/flatness | Cleaned signal artifact and quality report |
| Prediction | Recording and trained checkpoint | Extracts compatible task trials and runs FBCNet | Label, probabilities, votes, agreement and calibration context |
| Decision | Validation, quality and prediction evidence | Applies fixed rules in priority order | Verdict, passed/failed checks and permitted next actions |
| Report | Stage results and policy outcome | Assembles the evidence and publishes the result | Final job report for the browser and audit log |

**Workflow to show on screen:** In the published **NeuroAgent Demo** workflow, the webhook accepts a job ID. HTTP Request nodes call the stage endpoints. Conditional nodes check validation and signal status, so an invalid recording or a failed stage can take a different route to a decision and report. The Report Agent publishes the result back to FastAPI’s job store.

**Which workflow to open:** The demo copy uses the webhook `/webhook/neuroagent-demo`. The original **NeuroAgent Pipeline v2** uses `/webhook/neuroagent-run`. Website demo executions appear under **NeuroAgent Demo → Executions**. If n8n fails to acknowledge the demo upload, the site reports an error. The demo route requires n8n.

## 8. Backend and API contract

| Caller | Endpoint | Purpose |
|---|---|---|
| Browser | `POST /demo/live-jobs` | Upload a file, create its job ID, start n8n and return live job status |
| n8n | `POST /internal/validate`, `/internal/signal`, `/internal/predict` | Run the analysis stages for that ID |
| n8n | `POST /internal/decide`, `/internal/report` | Evaluate the policy and assemble the report |
| Browser | `GET /live-jobs/{job_id}` | Poll for stage updates and the final report, approximately every 450 ms during processing |
| Browser | `GET /jobs/{job_id}` | Retrieve a report available in the current API process |
| Reviewer | `POST /jobs/{job_id}/review` | Record an approval, an uncertain result or an override with a comment |

**Presenter note:** The browser uploads the recording to FastAPI. The webhook sends the job ID to n8n. Agents reuse the file on the backend, avoiding repeated transfers of the raw EEG between workflow nodes. The job ID links the browser, Python logs and n8n execution.

## 9. Which database stores what?

| Information | Current storage | What persists |
|---|---|---|
| Workflow definitions and execution history | **SQLite inside the local n8n installation** (`/home/node/.n8n/database.sqlite` in the demo container) | The database used by n8n’s editor and Executions view. Backups and retention depend on the n8n deployment |
| Uploaded EEG and metadata | **Backend filesystem** under `runtime/<job_id>/` | The unchanged recording and `job.json`, including its identifying metadata |
| Intermediate processing artifacts | `runtime/<job_id>/internal/` | Stage state in `state.json` and artifacts such as the cleaned EEG in FIF format |
| Audit trail | Append-only `events.jsonl` under both `runtime/<job_id>/` and `jobs/<job_id>/` | Timestamped events, stage updates and the automated report; JSONL stores one JSON record per line |
| Current live status and report lookup | Python dictionaries named `live_jobs` and `jobs` | Available while the API process runs. Files can survive a restart even when an old browser job URL stops resolving |
| Human feedback | `runtime/reviewer_feedback.jsonl` | Job ID, input hash, model label, review action, reviewed label, comment and time |
| Training data and model artifacts | `data/processed/` and `models/` | NumPy epoch archives, manifests, split definitions, PyTorch checkpoints, metrics and calibration JSON |

**Answer if asked “What is your database?”:** “n8n uses SQLite for workflows and executions. NeuroAgent stores EEG recordings and audit artifacts in files, and serves live job status from Python memory.” A future application database could support searchable histories and recovery of live reports across restarts.

## 10. How the website presents a run

1. The reviewer opens the **EEG console**, selects a file, then clicks **Start analysis**.
2. React polls the live-job endpoint. Three.js shows five workers in a shared sorting room. A parcel represents the job moving through the workflow. The actual signal processing runs in Python.
3. As n8n stages advance, the parcel pauses at each bench and travels to the next. The animation gives the audience time to follow handoffs. Its timing is independent of the scientific processing time.
4. When the backend report is ready **and** the parcel reaches the Report Agent, the console reveals the verdict, evidence checks and stage details.
5. The reviewer can **approve**, **mark uncertain** or **override** a label. The review is recorded alongside the automated decision and can later be audited as feedback.

**Suggested slide visual:** a screenshot of the sorting room while a recording is running, followed by the review panel after delivery. Use an n8n execution screenshot on slide 7 to show the actual HTTP calls behind that visualization.

## 11. How the system decides what to trust

| Evidence | Rule or interpretation |
|---|---|
| File validity | Missing EEG channels or event markers leads to rejection. Missing model-compatible trials can produce an uncertain outcome |
| Signal quality | An epoch is flagged above **300 µV** peak-to-peak. More than **25%** flagged epochs, or any near-flat channel, classifies the recording as poor quality |
| Trial count and agreement | At least **5** classified trials are required. Agreement below **60%** triggers a warning when higher-priority checks allow a prediction |
| Confidence calibration | Validation-fitted temperature scaling reduced test expected calibration error from **0.1226 to 0.0785**. It changes the probabilities while preserving the predicted class |
| Human review | A reviewer can record a different conclusion. The original prediction and policy verdict remain available for comparison |

The policy can **accept**, **accept with warning**, **request a quality recheck**, **return uncertain**, **request human review**, or **reject invalid input**. A recheck verdict requests an action. It does not, by itself, establish that a second analysis ran.

**Three quantities worth distinguishing aloud:** *Confidence* is the model’s probability for the selected label. *Agreement* is the share of trials voting for that label within one upload. *Accuracy* is the share of correctly labelled trials across a dataset with known answers.

## 12. Walk through one finished demo

**Recording:** `S001R04.edf` · **Job:** `3a45028a-b182-4bee-89a6-88f9571b09dc`

| What the audience sees | What happened |
|---|---|
| Acceptable signal quality | The recording passed the signal-quality check |
| 15 classified trials | FBCNet voted left on 8 trials and right on 7 |
| Summary label: imagined left hand | Mean calibrated probabilities were **51.64% left** and **48.36% right** |
| Automated verdict: **ACCEPT_WITH_WARNING** | Only **53.33%** of trial votes supported the summary label, below the 60% agreement requirement |

**Presenter note:** This recording contains cues for both hands. The website’s single label summarizes predictions across the recording. A close vote can reflect a mixture of tasks. The warning describes the vote split; it does not establish how many individual predictions were correct. This file illustrates the workflow. Use the held-out test results on slide 6 to discuss accuracy.

## 13. What has been demonstrated, and what comes next?

| Demonstrated in the prototype | Next engineering or research step |
|---|---|
| One recording can travel through the website, n8n, five Python stages and a human review form | Recover historical reports after a server restart and add authenticated, role-based access before broader deployment |
| Binary FBCNet exceeded the classical baseline on a subject-wise test split | Evaluate on independent recordings, report uncertainty across subjects and show results per trial for mixed-task uploads |
| Eight action classes have a prepared dataset, trained model and recorded metrics | Improve class-specific performance and validate before offering eight-action predictions in the demo |
| Reports link inputs, thresholds, predictions and decisions through a job ID | Evaluate whether the quality and review rules improve decisions with real reviewers |

**Closing line:** “Our strongest result is an end-to-end reviewable EEG workflow. The binary model reached 61.02% test accuracy, and the system makes it possible to inspect the signal, votes and rules behind a particular outcome.”

---

## Appendix A. Live demonstration checklist

1. Open the [local demo console](http://127.0.0.1:8015/app/) and the [NeuroAgent Demo executions](http://localhost:6060/workflow/NeuroAgentDemo15/executions) in separate tabs on the demo machine. The backend listens on port **8015**, and the n8n editor uses host port **6060**.
2. Choose `eeg-motor-movementimagery-dataset-1.0.0/files/S001/S001R04.edf` and click **Start analysis**. A fresh upload creates a fresh job ID and n8n execution.
3. In n8n, open the newest execution. Select the Validation, Prediction and Report nodes to show their inputs and outputs. In the browser, follow the parcel until results appear.
4. Explain the vote count, recording summary and policy verdict in that order. If demonstrating review, show the reviewer’s field beside the automated result.
5. If the run does not appear, check the [API health endpoint](http://127.0.0.1:8015/health), the selected n8n workflow, its active webhook and the backend URL used by its HTTP nodes. The demo uses `http://127.0.0.1:6060/webhook/neuroagent-demo` from FastAPI and `http://host.docker.internal:8015` from inside Docker. A healthy API alone does not prove that a workflow execution succeeded.

## Appendix B. Quick answers for presentation questions

- **Why use n8n and FastAPI together?** n8n exposes the execution order, branches and history. FastAPI exposes the Python functions that understand EEG signals and run the model.
- **Why a human reviewer?** The held-out result leaves substantial room for error. The reviewer can inspect signal quality, conflicting trial votes and policy warnings before recording a conclusion.
- **Does it learn immediately from an override?** The system appends the feedback to an audit file. Using it for training would require checking the label, preparing a dataset, retraining and evaluating a new checkpoint.
- **What does “epoch” mean?** In EEG preprocessing, an epoch is a time window around one event. In neural-network training, an epoch is one pass through the training examples.
- **What can the demo claim?** It analyzes labelled-task, event-marked recordings with a compatible electrode montage. The result is a research-prototype interpretation, not clinical validation or unrestricted thought decoding.

## Appendix C. Evidence behind the slides

- **Website, scene and reveal timing:** [React console](web/src/tool/Tool.tsx), [3D sorting room](web/src/tool/pipeline/Instrument.tsx), [frontend API](web/src/lib/api.ts), [live polling](web/src/tool/useLiveJob.ts), [frontend dependencies](package.json).
- **Backend, workflow callbacks and storage:** [FastAPI implementation](backend/main.py), [agent functions](backend/agents.py), [graph nodes](backend/graph.py), [review feedback writer](backend/feedback.py), [Python dependencies](requirements.txt).
- **Signal, inference and verification:** [EEG processing](backend/eeg.py), [inference](backend/inference.py), [policy rules](backend/policy.py), [evidence builder](backend/evidence.py).
- **Data preparation and training:** [PhysioNet data preparation](training/prepare_dataset.py), [all-action label mapping](training/prepare_all_actions.py), [FBCNet architecture](training/fbcnet.py), [trainer](training/train_fbcnet.py), [inference benchmark](training/benchmark_inference.py).
- **Presentation numbers:** [binary model results](models/fbcnet_v1.json), [CSP + LDA comparison](models/csp_lda_v1.json), [eight-action results](models/fbcnet_all_actions_v1.json), [calibration measurements](models/fbcnet_v1_calibration.json).
- **Worked example:** [saved job audit log](runtime/3a45028a-b182-4bee-89a6-88f9571b09dc/events.jsonl). The final report event contains the votes, probabilities, quality status and failed agreement check quoted on slide 12.
