"""Per-subject Euclidean alignment for cross-subject EEG.

Different heads stretch the same motor pattern into different covariances. Whitening each
subject by their own average trial covariance puts every recording in a shared space.
No labels are used, so the same transform is valid on a new upload.
"""

from __future__ import annotations

import numpy as np


def euclidean_align(trials: np.ndarray) -> np.ndarray:
    """Whiten ``(trials, channels, samples)`` so their mean covariance is the identity."""
    data = np.asarray(trials, dtype=np.float64)
    if len(data) == 0:
        return data.astype(np.float32)
    centered = data - data.mean(axis=-1, keepdims=True)
    covariances = np.einsum("nct,ndt->ncd", centered, centered) / centered.shape[-1]
    mean = covariances.mean(axis=0)
    shrink = 0.1
    scale = np.trace(mean) / mean.shape[0]
    mean = (1.0 - shrink) * mean + shrink * scale * np.eye(mean.shape[0])
    values, vectors = np.linalg.eigh(mean)
    whitener = (vectors * (1.0 / np.sqrt(np.clip(values, 1e-6, None)))) @ vectors.T
    return np.einsum("ij,njt->nit", whitener, centered).astype(np.float32)


def align_by_subject(epochs: np.ndarray, subject_ids: list[str]) -> np.ndarray:
    """Align each subject independently. ``subject_ids[i]`` owns ``epochs[i]``."""
    if len(subject_ids) != len(epochs):
        raise ValueError(f"Expected {len(epochs)} subject ids, got {len(subject_ids)}.")
    aligned = np.empty_like(epochs, dtype=np.float32)
    order = np.asarray(subject_ids)
    for subject in dict.fromkeys(subject_ids):
        index = np.flatnonzero(order == subject)
        aligned[index] = euclidean_align(epochs[index])
    return aligned
