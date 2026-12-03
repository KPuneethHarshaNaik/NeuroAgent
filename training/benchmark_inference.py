"""Compare the serving path with the training graph on binary validation subjects."""
from pathlib import Path
from time import perf_counter
from statistics import median

import numpy as np
import torch

from backend.inference import load_classifier
from training.train_fbcnet import indices_by_split


def main():
    torch.set_num_threads(4)
    classifier, error = load_classifier()
    if error:
        raise RuntimeError(error)
    root = Path("data/processed/motor_imagery")
    indices = indices_by_split(root / "manifest.csv", root / "subject_splits.json")["validation"]
    with np.load(root / "epochs.npz") as archive:
        epochs = archive["epochs"][indices]
        labels = torch.from_numpy(archive["labels"][indices])
    inputs = torch.from_numpy((epochs - classifier.normalization_mean) / classifier.normalization_std.clip(1e-6)).unsqueeze(1)
    outputs = []
    with torch.inference_mode():
        for method in (classifier.model.forward, classifier.model.inference_logits):
            method(inputs[:15])
            elapsed, logits = [], []
            for batch in inputs.split(15):
                start = perf_counter()
                logits.append(method(batch))
                elapsed.append(perf_counter() - start)
            outputs.append(torch.cat(logits))
            print(method.__name__, "median batch ms", round(1000 * median(elapsed), 2),
                  "correct", int((outputs[-1].argmax(1) == labels).sum()), "/", len(labels))
    torch.testing.assert_close(*outputs, atol=2e-4, rtol=1e-4)
    assert torch.equal(outputs[0].argmax(1), outputs[1].argmax(1))


if __name__ == "__main__":
    main()
