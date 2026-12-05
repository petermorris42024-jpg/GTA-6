from pathlib import Path
import shutil

import cv2
import numpy as np
from PIL import Image


ROOT = Path(__file__).resolve().parent
GRID = ROOT / "grid_3x10"
MASTER = ROOT / "leonida-hd.png"
TILES = ROOT / "tiles"
COLS = 3
ROWS = 10
OCEAN_BGR = (168, 133, 32)
OCEAN_RGB = (32, 133, 168)


def clean_tile(image: np.ndarray) -> np.ndarray:
    height, width = image.shape[:2]
    edge = 6
    if height <= edge * 2 or width <= edge * 2:
        return image.copy()
    return image[edge:height - edge, edge:width - edge].copy()


def orb_translation(left: np.ndarray, right: np.ndarray, horizontal: bool) -> tuple[float, float, int]:
    left_gray = cv2.cvtColor(left, cv2.COLOR_BGR2GRAY)
    right_gray = cv2.cvtColor(right, cv2.COLOR_BGR2GRAY)
    orb = cv2.ORB_create(nfeatures=3500, scaleFactor=1.2)
    left_keys, left_desc = orb.detectAndCompute(left_gray, None)
    right_keys, right_desc = orb.detectAndCompute(right_gray, None)

    if left_desc is None or right_desc is None:
        return 0.0, 0.0, 0

    matches = cv2.BFMatcher(cv2.NORM_HAMMING).knnMatch(left_desc, right_desc, k=2)
    good = []
    for pair in matches:
        if len(pair) == 2 and pair[0].distance < 0.72 * pair[1].distance:
            good.append(pair[0])
    if len(good) < 10:
        return 0.0, 0.0, 0

    left_points = np.float32([left_keys[m.queryIdx].pt for m in good]).reshape(-1, 1, 2)
    right_points = np.float32([right_keys[m.trainIdx].pt for m in good]).reshape(-1, 1, 2)
    affine, inliers = cv2.estimateAffinePartial2D(
        left_points,
        right_points,
        method=cv2.RANSAC,
        ransacReprojThreshold=3.0,
        maxIters=3000,
        confidence=0.995,
        refineIters=10,
    )
    if affine is None or inliers is None:
        return 0.0, 0.0, 0

    count = int(np.count_nonzero(inliers))
    if count < 8:
        return 0.0, 0.0, 0

    inlier_mask = inliers.ravel().astype(bool)
    matched_left = left_points[inlier_mask, 0]
    matched_right = right_points[inlier_mask, 0]
    if horizontal:
        dx = matched_left[:, 0] - matched_right[:, 0]
        tx = float(np.median(dx))
        ty = 0.0
    else:
        dy = matched_left[:, 1] - matched_right[:, 1]
        ty = float(np.median(dy))
        tx = 0.0
    return tx, ty, count


def phase_correlation(left: np.ndarray, right: np.ndarray, axis: str) -> float:
    left_gray = cv2.cvtColor(left, cv2.COLOR_BGR2GRAY)
    right_gray = cv2.cvtColor(right, cv2.COLOR_BGR2GRAY)
    if axis == "x":
        left_band = left_gray[:, -min(500, left_gray.shape[1]):]
        right_band = right_gray[:, :min(500, right_gray.shape[1])]
        left_band = cv2.resize(left_band, (min(500, left_band.shape[1]), left_band.shape[0]))
        right_band = cv2.resize(right_band, (min(500, right_band.shape[1]), right_band.shape[0]))
        left_band = cv2.resize(left_band, (256, min(256, left_band.shape[0])))
        right_band = cv2.resize(right_band, (256, min(256, right_band.shape[0])))
    else:
        left_band = left_gray[-min(500, left_gray.shape[0]):, :]
        right_band = right_gray[:min(500, right_gray.shape[0]), :]
        left_band = cv2.resize(left_band, (left_band.shape[1], 256))
        right_band = cv2.resize(right_band, (right_band.shape[1], 256))

    if left_band.shape != right_band.shape:
        height = min(left_band.shape[0], right_band.shape[0])
        width = min(left_band.shape[1], right_band.shape[1])
        left_band = left_band[:height, :width]
        right_band = right_band[:height, :width]
    shift, response = cv2.phaseCorrelate(
        np.float32(left_band),
        np.float32(right_band),
    )
    if response < 0.08:
        return 0.0
    return float(shift[0] if axis == "x" else shift[1])


def feather_mask(width: int, height: int, left: int, right: int, top: int, bottom: int) -> np.ndarray:
    mask = np.ones((height, width), dtype=np.float32)
    if left > 0:
        mask[:, :left] *= np.linspace(0.0, 1.0, left, dtype=np.float32)[None, :]
    if right > 0:
        mask[:, width - right:] *= np.linspace(1.0, 0.0, right, dtype=np.float32)[None, :]
    if top > 0:
        mask[:top, :] *= np.linspace(0.0, 1.0, top, dtype=np.float32)[:, None]
    if bottom > 0:
        mask[height - bottom:, :] *= np.linspace(1.0, 0.0, bottom, dtype=np.float32)[:, None]
    return mask


def main() -> None:
    full_map_source = Path(
        r"C:\Users\peter\AppData\Roaming\Code\agentSessionData\62203dd9-8053-4b69-830c-7bcee4806776"
        r"\attachments\75f0604d-87f0-4138-bbc9-7a994454c425\Pasted Image.png"
    )
    if full_map_source.exists():
        source = cv2.imread(str(full_map_source), cv2.IMREAD_UNCHANGED)
        if source is not None:
            if source.shape[2] == 4:
                source = cv2.cvtColor(source, cv2.COLOR_BGRA2BGR)
            cv2.imwrite(str(MASTER), source)

            if TILES.exists():
                shutil.rmtree(TILES)
            TILES.mkdir(parents=True)
            Image.new("RGB", (256, 256), OCEAN_RGB).save(TILES / "ocean.png", optimize=True)

            source_rgb = cv2.cvtColor(source, cv2.COLOR_BGR2RGB)
            source_width, source_height = source.shape[1], source.shape[0]
            for zoom in range(7):
                canvas_size = 256 * (2 ** zoom)
                scale = 10 * (2 ** (zoom - 6))
                target_width = max(1, round(source_width * scale))
                target_height = max(1, round(source_height * scale))
                fitted = cv2.resize(
                    source_rgb,
                    (target_width, target_height),
                    interpolation=cv2.INTER_LANCZOS4 if zoom >= 2 else cv2.INTER_AREA,
                )
                canvas = np.full((canvas_size, canvas_size, 3), OCEAN_RGB, dtype=np.uint8)
                x_offset = 0
                y_offset = 0
                canvas[y_offset:y_offset + target_height, x_offset:x_offset + target_width] = fitted

                zoom_dir = TILES / str(zoom)
                zoom_dir.mkdir(parents=True)
                columns = canvas_size // 256
                for y in range(columns):
                    y_dir = zoom_dir / str(y)
                    y_dir.mkdir(parents=True)
                    for x in range(columns):
                        tile = canvas[y * 256:(y + 1) * 256, x * 256:(x + 1) * 256]
                        Image.fromarray(tile, "RGB").save(y_dir / f"{x}.png", optimize=True)

            print(f"Master: {MASTER} ({source_width}x{source_height})")
            print("Using full-map attachment: no grid seams")
            print(f"Tiles: {TILES}")
            return

    if not GRID.exists():
        raise FileNotFoundError(GRID)

    files = [GRID / f"{index}.png" for index in range(1, 31)]
    missing = [str(path) for path in files if not path.exists()]
    if missing:
        raise FileNotFoundError("\n".join(missing))

    cleaned = [clean_tile(cv2.imread(str(path), cv2.IMREAD_COLOR)) for path in files]
    if any(image is None for image in cleaned):
        raise RuntimeError("One or more grid screenshots could not be decoded")

    widths = [image.shape[1] for image in cleaned]
    heights = [image.shape[0] for image in cleaned]
    median_width = int(np.median(widths))
    median_height = int(np.median(heights))
    cleaned = [
        cv2.resize(image, (median_width, median_height), interpolation=cv2.INTER_LANCZOS4)
        for image in cleaned
    ]

    horizontal_steps = []
    for row in range(ROWS):
        for col in range(COLS - 1):
            left = cleaned[row * COLS + col]
            right = cleaned[row * COLS + col + 1]
            tx, _, count = orb_translation(left, right, True)
            if count >= 8:
                horizontal_steps.append((col, tx))

    vertical_steps = []
    for row in range(ROWS - 1):
        for col in range(COLS):
            top = cleaned[row * COLS + col]
            bottom = cleaned[(row + 1) * COLS + col]
            _, ty, count = orb_translation(top, bottom, False)
            if count >= 8:
                vertical_steps.append((row, ty))

    horizontal_values = [step for _, step in horizontal_steps]
    vertical_values = [step for _, step in vertical_steps]

    horizontal_step = (
        int(round(np.median(horizontal_values)))
        if horizontal_values else median_width
    )
    vertical_step = (
        int(round(np.median(vertical_values)))
        if vertical_values else median_height
    )

    if abs(horizontal_step - median_width) > median_width * 0.35:
        horizontal_step = median_width
    if abs(vertical_step - median_height) > median_height * 0.35:
        vertical_step = median_height

    horizontal_by_pair = [horizontal_step, horizontal_step]
    vertical_by_pair = [vertical_step] * (ROWS - 1)

    x_positions = [0]
    x_positions.append(horizontal_step)
    x_positions.append(x_positions[1] + horizontal_step)

    y_positions = [0]
    for step in vertical_by_pair:
        y_positions.append(y_positions[-1] + step)

    master_width = x_positions[-1] + median_width
    master_height = y_positions[-1] + median_height

    accumulator = np.full((master_height, master_width, 3), OCEAN_BGR, dtype=np.float32)
    weight = np.zeros((master_height, master_width), dtype=np.float32)

    overlap_x = 90
    overlap_y = 90
    for row in range(ROWS):
        for col in range(COLS):
            index = row * COLS + col
            x = x_positions[col]
            y = y_positions[row]
            left = overlap_x if col > 0 else 0
            right = overlap_x if col < COLS - 1 else 0
            top = overlap_y if row > 0 else 0
            bottom = overlap_y if row < ROWS - 1 else 0
            mask = feather_mask(median_width, median_height, left, right, top, bottom)

            region = accumulator[y:y + median_height, x:x + median_width]
            region_weight = weight[y:y + median_height, x:x + median_width]
            rgb = cleaned[index].astype(np.float32)
            region[:] = (
                region * region_weight[..., None] + rgb * mask[..., None]
            ) / np.maximum(region_weight[..., None] + mask[..., None], 1e-6)
            region_weight[:] = region_weight + mask

    master = np.clip(accumulator, 0, 255).astype(np.uint8)
    cv2.imwrite(str(MASTER), master)

    if TILES.exists():
        shutil.rmtree(TILES)
    TILES.mkdir(parents=True)

    Image.new("RGB", (256, 256), OCEAN_RGB).save(TILES / "ocean.png", optimize=True)

    master_rgb = cv2.cvtColor(master, cv2.COLOR_BGR2RGB)
    for zoom in range(7):
        canvas_size = 256 * (2 ** zoom)
        target_scale = canvas_size / max(master_width, master_height)
        target_width = max(1, round(master_width * target_scale))
        target_height = max(1, round(master_height * target_scale))
        fitted = cv2.resize(
            master_rgb,
            (target_width, target_height),
            interpolation=cv2.INTER_LANCZOS4 if zoom >= 4 else cv2.INTER_AREA,
        )
        canvas = np.full((canvas_size, canvas_size, 3), OCEAN_RGB, dtype=np.uint8)
        x_offset = (canvas_size - target_width) // 2
        y_offset = (canvas_size - target_height) // 2
        canvas[
            y_offset:y_offset + target_height,
            x_offset:x_offset + target_width,
        ] = fitted

        zoom_dir = TILES / str(zoom)
        zoom_dir.mkdir(parents=True)
        columns = canvas_size // 256
        for y in range(columns):
            y_dir = zoom_dir / str(y)
            y_dir.mkdir(parents=True)
            for x in range(columns):
                tile = canvas[
                    y * 256:(y + 1) * 256,
                    x * 256:(x + 1) * 256,
                ]
                Image.fromarray(tile, "RGB").save(
                    y_dir / f"{x}.png",
                    optimize=True,
                )

    print(f"Master: {MASTER} ({master_width}x{master_height})")
    print(f"Horizontal steps: {horizontal_by_pair}")
    print(f"Vertical steps: {vertical_by_pair}")
    print(f"Tiles: {TILES}")


if __name__ == "__main__":
    main()
