from pathlib import Path

import cv2
import numpy as np
from PIL import Image


ROOT = Path(__file__).resolve().parent
OUTPUT = ROOT / "leonida-full.png"
TILE_ROOT = ROOT / "tiles"
OCEAN = (0xA8, 0x85, 0x20)  # OpenCV BGR for #2085a8
SOURCE_NAMES = ("map-north.jpg", "map-central.jpg", "map-south.jpg")


def clean_screenshot(path: Path) -> np.ndarray:
    image = cv2.imread(str(path), cv2.IMREAD_COLOR)
    if image is None:
        raise FileNotFoundError(path)

    height, width = image.shape[:2]
    top = 0
    while top < min(32, height):
        row = image[top]
        purple = np.mean((row[:, 2] > 100) & (row[:, 0] < 180) & (row[:, 1] < 100))
        if purple < 0.20:
            break
        top += 1

    left = min(6, width // 20)
    right = min(6, width // 20)
    cleaned = image[top:, left:width - right]
    return cleaned


def orb_vertical_offset(top_image: np.ndarray, bottom_image: np.ndarray) -> int:
    gray_top = cv2.cvtColor(top_image, cv2.COLOR_BGR2GRAY)
    gray_bottom = cv2.cvtColor(bottom_image, cv2.COLOR_BGR2GRAY)

    orb = cv2.ORB_create(nfeatures=3000, scaleFactor=1.2)
    top_keys, top_descriptors = orb.detectAndCompute(gray_top, None)
    bottom_keys, bottom_descriptors = orb.detectAndCompute(gray_bottom, None)
    if top_descriptors is None or bottom_descriptors is None:
        raise RuntimeError("Not enough overlap features for stitching")

    matches = cv2.BFMatcher(cv2.NORM_HAMMING).knnMatch(top_descriptors, bottom_descriptors, k=2)
    good = []
    for pair in matches:
        if len(pair) == 2 and pair[0].distance < 0.72 * pair[1].distance:
            good.append(pair[0])
    if len(good) < 12:
        raise RuntimeError("Overlap did not contain enough aligned features")

    top_points = np.float32([top_keys[m.queryIdx].pt for m in good])
    bottom_points = np.float32([bottom_keys[m.trainIdx].pt for m in good])
    dx = np.median(bottom_points[:, 0] - top_points[:, 0])
    dy = np.median(bottom_points[:, 1] - top_points[:, 1])

    if abs(dx) > 35:
        raise RuntimeError(f"Unexpected horizontal shift between screenshots: {dx:.1f}px")

    overlap_height = int(min(top_image.shape[0], bottom_image.shape[0]) * 0.75)
    candidate_dy = []
    for top_y in range(max(0, top_image.shape[0] - overlap_height), top_image.shape[0] - 30, 4):
        template = gray_top[top_y:top_y + 40]
        if template.shape[0] != 40:
            continue
        search_top = max(0, 0)
        search_bottom = min(gray_bottom.shape[0] - 40, overlap_height)
        if search_bottom <= search_top:
            continue
        result = cv2.matchTemplate(
            gray_bottom[search_top:search_bottom + 40],
            template,
            cv2.TM_CCOEFF_NORMED,
        )
        _, best_score, _, max_location = cv2.minMaxLoc(result)
        if best_score > 0.82:
            candidate_dy.append(search_top + max_location[1] - top_y)

    if candidate_dy:
        dy_template = float(np.median(candidate_dy))
        dy = dy_template

    return int(round(dy))


def stitch_vertical(images: list[np.ndarray]) -> np.ndarray:
    result = images[0].copy()
    current_center = result.shape[1] // 2

    for next_image in images[1:]:
        result_features = result[-min(260, result.shape[0]):]
        dy = orb_vertical_offset(result_features, next_image)

        next_top = result.shape[0] - (next_image.shape[0] - dy)
        next_top = max(0, next_top)

        if next_top > result.shape[0]:
            next_top = result.shape[0] - 80

        overlap = max(0, result.shape[0] - next_top)
        overlap = min(overlap, next_image.shape[0])
        next_top = result.shape[0] - overlap

        canvas_height = next_top + next_image.shape[0]
        canvas = np.full((canvas_height, result.shape[1], 3), OCEAN, dtype=np.uint8)
        canvas[:result.shape[0]] = result
        canvas[next_top:] = next_image

        if overlap > 0:
            feather = np.linspace(0.0, 1.0, overlap, dtype=np.float32)[:, None, None]
            feather = np.repeat(feather, 3, axis=2)
            old_overlap = result[result.shape[0] - overlap:]
            new_overlap = next_image[:overlap]
            blend = ((old_overlap.astype(np.float32) * (1.0 - feather))
                     + (new_overlap.astype(np.float32) * feather)).astype(np.uint8)
            canvas[result.shape[0] - overlap:result.shape[0]] = blend

        result = canvas

    return result


def make_tile_pyramid(image: np.ndarray) -> None:
    if TILE_ROOT.exists():
        for tile in TILE_ROOT.rglob("*.png"):
            tile.unlink()
    else:
        TILE_ROOT.mkdir(parents=True)

    height, width = image.shape[:2]
    max_dimension = max(width, height)
    max_zoom = int(np.ceil(np.log2(max_dimension / 256)))
    max_zoom = max(1, max_zoom)

    image_rgb = cv2.cvtColor(image, cv2.COLOR_BGR2RGB)

    for zoom in range(max_zoom + 1):
        dimension = 256 * (2 ** zoom)
        scale = dimension / max_dimension
        target_width = max(1, round(width * scale))
        target_height = max(1, round(height * scale))
        resized = cv2.resize(
            image_rgb,
            (target_width, target_height),
            interpolation=cv2.INTER_LANCZOS4 if zoom >= 3 else cv2.INTER_AREA,
        )
        columns = (dimension + 255) // 256

        zoom_dir = TILE_ROOT / str(zoom)
        zoom_dir.mkdir(parents=True, exist_ok=True)

        for y in range(columns):
            y_dir = zoom_dir / str(y)
            y_dir.mkdir(parents=True, exist_ok=True)
            for x in range(columns):
                tile = np.full((256, 256, 3), (168, 133, 32), dtype=np.uint8)
                # Pillow/PNG expects RGB, so the ocean is (32,133,168).
                tile[:, :] = (32, 133, 168)
                source_x = x * 256
                source_y = y * 256
                patch_width = max(0, min(256, target_width - source_x))
                patch_height = max(0, min(256, target_height - source_y))
                if patch_width > 0 and patch_height > 0:
                    tile[:patch_height, :patch_width] = resized[
                        source_y:source_y + patch_height,
                        source_x:source_x + patch_width
                    ]
                Image.fromarray(tile, "RGB").save(y_dir / f"{x}.png", optimize=True)


def main() -> None:
    cleaned = [clean_screenshot(ROOT / name) for name in SOURCE_NAMES]

    stitched = cleaned[0]
    offsets = []
    for next_image in cleaned[1:]:
        overlap_template = stitched[-min(260, stitched.shape[0]):]
        dy = orb_vertical_offset(overlap_template, next_image)
        offsets.append(dy)

        overlap = max(80, min(220, int(next_image.shape[0] * 0.45)))
        next_top = stitched.shape[0] - overlap
        canvas_height = next_top + next_image.shape[0]
        canvas = np.full((canvas_height, stitched.shape[1], 3), OCEAN, dtype=np.uint8)
        canvas[:next_top] = stitched[:next_top]

        old_overlap = stitched[next_top:]
        new_overlap = next_image[:overlap]
        feather = np.linspace(0.0, 1.0, overlap, dtype=np.float32)[:, None, None]
        feather = np.repeat(feather, 3, axis=2)
        blended = ((old_overlap.astype(np.float32) * (1.0 - feather))
                   + (new_overlap.astype(np.float32) * feather)).astype(np.uint8)
        canvas[next_top:next_top + overlap] = blended
        canvas[next_top + overlap:] = next_image[overlap:]
        stitched = canvas

    cv2.imwrite(str(OUTPUT), stitched)
    make_tile_pyramid(stitched)
    print(f"Stitched: {OUTPUT} ({stitched.shape[1]}x{stitched.shape[0]})")
    print(f"Offsets: {offsets}")
    print(f"Tiles: {TILE_ROOT}")


if __name__ == "__main__":
    main()
