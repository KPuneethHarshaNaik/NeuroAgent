"""How accurate left/right imagery is when the model learns from that same person.

Two honest tests, both on data/processed/motor_imagery:

- leave-one-run-out: train on two of a subject's runs, score the third. This is the
  accuracy available once a person has recorded more than one session.
- single-run: train on part of the only run a public upload would contain, score the
  rest. This is what one file can support.

The cue labels are used only to fit. A trial is never scored with a model that trained
on it.
"""

from __future__ import annotations

import csv
import json
from pathlib import Path

import mne
import numpy as np
from sklearn.discriminant_analysis import LinearDiscriminantAnalysis
from sklearn.model_selection import StratifiedKFold
from sklearn.pipeline import Pipeline


def model() -> Pipeline:
    return Pipeline(
        [
            ("csp", mne.decoding.CSP(n_components=4, reg="ledoit_wolf", log=True, norm_trace=False)),
            ("lda", LinearDiscriminantAnalysis(solver="lsqr", shrinkage="auto")),
        ]
    )


def score(train_x: np.ndarray, train_y: np.ndarray, test_x: np.ndarray, test_y: np.ndarray) -> tuple[int, int] | None:
    if len(np.unique(train_y)) < 2 or len(test_y) == 0:
        return None
    prediction = model().fit(train_x, train_y).predict(test_x)
    return int((prediction == test_y).sum()), int(len(test_y))


def summarize(name: str, correct: list[int], total: list[int], people: list[float]) -> dict:
    pooled = sum(correct) / sum(total) if sum(total) else 0.0
    ordered = np.sort(np.asarray(people))
    return {
        "split": name,
        "subjects": len(people),
        "pooled_accuracy": round(float(pooled), 4),
        "mean_subject_accuracy": round(float(ordered.mean()), 4) if len(ordered) else 0.0,
        "median_subject_accuracy": round(float(np.median(ordered)), 4) if len(ordered) else 0.0,
        "subjects_at_or_above_80": int((ordered >= 0.80).sum()) if len(ordered) else 0,
        "subjects_at_or_above_90": int((ordered >= 0.90).sum()) if len(ordered) else 0,
    }


def evaluate(data_dir: Path) -> dict:
    archive = np.load(data_dir / "epochs.npz")
    epochs, labels = archive["epochs"], archive["labels"]
    rows = list(csv.DictReader((data_dir / "manifest.csv").open(encoding="utf-8")))
    by_subject: dict[str, dict[str, list[int]]] = {}
    for row in rows:
        by_subject.setdefault(row["subject_id"], {}).setdefault(row["source_run"], []).append(int(row["epoch_index"]))

    run_correct, run_total, run_people = [], [], []
    file_correct, file_total, file_people = [], [], []
    for subject, runs in sorted(by_subject.items()):
        print(subject, flush=True)
        run_names = sorted(runs)
        subject_hit, subject_n = 0, 0
        for held in run_names:
            train_index = [index for run, indexes in runs.items() if run != held for index in indexes]
            test_index = runs[held]
            result = score(epochs[train_index], labels[train_index], epochs[test_index], labels[test_index])
            if result is None:
                continue
            hit, count = result
            subject_hit += hit
            subject_n += count
        if subject_n:
            run_correct.append(subject_hit)
            run_total.append(subject_n)
            run_people.append(subject_hit / subject_n)

        file_hit, file_n = 0, 0
        for indexes in runs.values():
            index = np.asarray(indexes)
            y = labels[index]
            if len(index) < 8 or len(np.unique(y)) < 2:
                continue
            folds = min(4, int(np.bincount(y).min()))
            for train_at, test_at in StratifiedKFold(n_splits=folds, shuffle=True, random_state=7).split(index, y):
                result = score(epochs[index[train_at]], y[train_at], epochs[index[test_at]], y[test_at])
                if result is None:
                    continue
                hit, count = result
                file_hit += hit
                file_n += count
        if file_n:
            file_correct.append(file_hit)
            file_total.append(file_n)
            file_people.append(file_hit / file_n)

    return {
        "task": "left_hand versus right_hand, learned per person",
        "leave_one_run_out": summarize("leave_one_run_out", run_correct, run_total, run_people),
        "single_run": summarize("single_run", file_correct, file_total, file_people),
    }


def main() -> None:
    report = evaluate(Path("data/processed/motor_imagery"))
    Path("models").mkdir(exist_ok=True)
    Path("models/within_subject_csp.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
