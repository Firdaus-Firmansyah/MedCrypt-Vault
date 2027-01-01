"""Deterministic generator for synthetic Brain MRI and Dental X-Ray phantoms.

Creates additional 512x512 8-bit grayscale medical imaging fixtures for Phase 8
multi-modality benchmarking and Phase 9 live classroom demonstrations without
modifying the existing chest_xray_512.png fixture.
"""

from __future__ import annotations

from pathlib import Path

import cv2
import numpy as np


def generate_brain_mri_phantom(
    width: int = 512,
    height: int = 512,
    *,
    seed: int = 42,
) -> np.ndarray:
    """Create a synthetic axial T2-like Brain MRI phantom (uint8 grayscale)."""
    rng = np.random.default_rng(seed)
    y, x = np.ogrid[:height, :width]
    cx, cy = width / 2.0, height / 2.0
    nx = (x - cx) / (width * 0.36)
    ny = (y - cy) / (height * 0.43)
    r = np.sqrt(nx ** 2 + ny ** 2)

    img = np.full((height, width), 12.0, dtype=np.float32)

    # Scalp & outer skull ring
    scalp = (r >= 0.90) & (r <= 1.00)
    skull = (r >= 0.83) & (r < 0.90)
    img[scalp] = 115.0 + 18.0 * np.exp(-((r[scalp] - 0.95) ** 2) / 0.0008)
    img[skull] = 28.0

    # Parenchyma (cerebral hemispheres) with subtle sulcal texture
    brain = r < 0.82
    cort = np.sin(nx * 16.0) * np.cos(ny * 14.0) * 14.0
    cort += np.sin((nx + ny) * 24.0) * 7.0
    base_tissue = 128.0 + cort - 18.0 * np.clip(r / 0.82, 0.0, 1.0) ** 2
    img[brain] = base_tissue[brain]

    # Interhemispheric fissure (midline dark separation)
    fissure = (np.abs(x - cx) < 3.5) & (r < 0.78)
    img[fissure] = 48.0

    # White matter brighter core
    wm_l = (((x - cx * 0.80) / 56.0) ** 2 + ((y - cy * 0.98) / 102.0) ** 2) < 1.0
    wm_r = (((x - cx * 1.20) / 56.0) ** 2 + ((y - cy * 0.98) / 102.0) ** 2) < 1.0
    img[wm_l | wm_r] += 26.0

    # Lateral ventricles (butterfly-shaped brighter CSF cavity)
    vl = (((x - cx * 0.89) / 16.0) ** 2 + ((y - cy * 0.96) / 48.0) ** 2) < 1.0
    vr = (((x - cx * 1.11) / 16.0) ** 2 + ((y - cy * 0.96) / 48.0) ** 2) < 1.0
    img[vl | vr] = 205.0

    # Subtle medical Rician-like grain
    noise = rng.normal(0.0, 4.0, (height, width))
    img = np.clip(img + noise, 8.0, 245.0).astype(np.uint8)
    return cv2.bilateralFilter(img, d=5, sigmaColor=18, sigmaSpace=18)


def generate_dental_xray_phantom(
    width: int = 512,
    height: int = 512,
    *,
    seed: int = 77,
) -> np.ndarray:
    """Create a synthetic panoramic Dental X-Ray phantom (uint8 grayscale)."""
    rng = np.random.default_rng(seed)
    y, x = np.ogrid[:height, :width]
    cx = width / 2.0

    # Dark radiographic soft-tissue gradient background
    img = 26.0 + 34.0 * np.exp(-(((y - height * 0.52) / (height * 0.34)) ** 2))
    img = np.broadcast_to(img, (height, width)).astype(np.float32).copy()

    # Subtle cervical spine glow in center
    spine = np.exp(-(((x - cx) / 30.0) ** 2)) * 28.0
    img += spine

    # Curved maxillary (upper) and mandibular (lower) arches
    norm_x = (x - cx) / (width * 0.42)
    arch_curve = 62.0 * (1.0 - norm_x ** 2)

    upper_y = height * 0.36 + arch_curve * 0.45
    lower_y = height * 0.62 - arch_curve * 0.45

    maxilla = np.exp(-(((y - upper_y) / 34.0) ** 2)) * 78.0 * (np.abs(norm_x) < 1.02)
    mandible = np.exp(-(((y - lower_y) / 38.0) ** 2)) * 88.0 * (np.abs(norm_x) < 1.05)
    img += maxilla + mandible

    # Mandibular canal dark stripe
    canal = np.exp(-(((y - (lower_y + 18.0)) / 6.0) ** 2)) * 24.0 * (np.abs(norm_x) < 0.90)
    img -= canal

    # Synthesize upper & lower tooth crowns/roots along arch
    for idx in range(-6, 7):
        tx = cx + idx * 30.0
        local_arch = 62.0 * (1.0 - ((tx - cx) / (width * 0.42)) ** 2)
        u_crown_y = height * 0.455 + local_arch * 0.40
        l_crown_y = height * 0.515 - local_arch * 0.40

        for cy_tooth, root_dir in ((u_crown_y, -1.0), (l_crown_y, 1.0)):
            crown = (((x - tx) / 10.5) ** 2 + ((y - cy_tooth) / 15.0) ** 2) < 1.0
            root = (
                ((x - tx) / 5.5) ** 2
                + ((y - (cy_tooth + root_dir * 26.0)) / 22.0) ** 2
            ) < 1.0
            pulp = (
                ((x - tx) / 2.2) ** 2
                + ((y - (cy_tooth + root_dir * 12.0)) / 13.0) ** 2
            ) < 1.0
            img[crown] = np.maximum(img[crown], 210.0)
            img[root] = np.maximum(img[root], 168.0)
            img[pulp] -= 42.0

    noise = rng.normal(0.0, 3.8, (height, width))
    img = np.clip(img + noise, 10.0, 245.0).astype(np.uint8)
    return cv2.bilateralFilter(img, d=5, sigmaColor=20, sigmaSpace=20)


if __name__ == "__main__":
    out_dir = Path(__file__).resolve().parent
    brain_path = out_dir / "brain_mri_512.png"
    dental_path = out_dir / "dental_xray_512.png"

    brain_img = generate_brain_mri_phantom(512, 512, seed=42)
    dental_img = generate_dental_xray_phantom(512, 512, seed=77)

    cv2.imwrite(str(brain_path), brain_img)
    cv2.imwrite(str(dental_path), dental_img)

    print(f"[SUCCESS] Created {brain_path.name}: shape={brain_img.shape}, dtype={brain_img.dtype}")
    print(f"[SUCCESS] Created {dental_path.name}: shape={dental_img.shape}, dtype={dental_img.dtype}")
