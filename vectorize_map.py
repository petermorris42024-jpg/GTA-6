from pathlib import Path

import cv2
import numpy as np


ROOT = Path(__file__).resolve().parent
SOURCE = ROOT / "leonida-full.png"
OUTPUT = ROOT / "leonida-map.svg"

WATER = "#2085a8"
COASTAL = "#2a97bd"
SAND = "#d8c38a"
FOREST = "#5c8a66"
MOUNTAIN = "#467051"
INLAND = "#2693b8"
URBAN = "#9ea9b5"
ROAD = "#e6ecf2"


def stretched_source() -> np.ndarray:
    image = cv2.imread(str(SOURCE), cv2.IMREAD_COLOR)
    if image is None:
        raise FileNotFoundError(SOURCE)
    stretched = cv2.resize(image, (988, 1240), interpolation=cv2.INTER_LANCZOS4)
    cv2.imwrite(str(SOURCE), stretched)
    return stretched


def contours(mask: np.ndarray, color: str, fill_rule: str = "evenodd",
             closed: bool = True, min_area: int = 10) -> str:
    mask = cv2.GaussianBlur(mask, (3, 3), 0)
    _, mask = cv2.threshold(mask, 127, 255, cv2.THRESH_BINARY)
    kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3))
    mask = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, kernel)
    all_contours, hierarchy = cv2.findContours(
        mask, cv2.RETR_CCOMP, cv2.CHAIN_APPROX_SIMPLE
    )
    if hierarchy is None:
        return ""

    elements = []
    hierarchy = hierarchy[0]
    for index, contour in enumerate(all_contours):
        if abs(cv2.contourArea(contour)) < min_area:
            continue
        epsilon = 0.0004 * cv2.arcLength(contour, closed)
        points = cv2.approxPolyDP(contour, epsilon, closed)
        if len(points) < 3:
            continue
        point_text = " ".join(f"{int(p[0][0])},{int(p[0][1])}" for p in points)
        elements.append(
            f'<polygon points="{point_text}" fill="{color}" fill-rule="{fill_rule}" />'
        )
    return "\n      ".join(elements)


def road_lines(rgb: np.ndarray) -> str:
    gray = cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY)
    gray = cv2.GaussianBlur(gray, (3, 3), 0)
    binary = cv2.adaptiveThreshold(
        gray, 255,
        cv2.ADAPTIVE_THRESH_GAUSSIAN_C,
        cv2.THRESH_BINARY,
        31,
        -7,
    )
    tophat = cv2.morphologyEx(
        binary,
        cv2.MORPH_TOPHAT,
        cv2.getStructuringElement(cv2.MORPH_RECT, (13, 13)),
    )
    road_mask = cv2.dilate(tophat, np.ones((2, 2), np.uint8), iterations=1)
    road_mask[gray < 75] = 0

    contours, _ = cv2.findContours(road_mask, cv2.RETR_LIST, cv2.CHAIN_APPROX_SIMPLE)
    paths = []
    for contour in contours:
        if cv2.arcLength(contour, True) < 18:
            continue
        epsilon = 0.0004 * cv2.arcLength(contour, True)
        smooth = cv2.approxPolyDP(contour, epsilon, True)
        if len(smooth) < 3:
            continue
        point_text = " ".join(f"{int(p[0][0])},{int(p[0][1])}" for p in smooth)
        paths.append(f'<polygon points="{point_text}" fill="{ROAD}" />')
    return "\n      ".join(paths)


def main() -> None:
    bgr = stretched_source()
    height, width = bgr.shape[:2]
    rgb = cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB)
    hsv = cv2.cvtColor(bgr, cv2.COLOR_BGR2HSV)

    # Separate source colors into terrain families before contour tracing.
    pixels = rgb.reshape((-1, 3)).astype(np.float32)
    criteria = (cv2.TERM_CRITERIA_EPS + cv2.TERM_CRITERIA_MAX_ITER, 40, 0.5)
    _, labels, centers = cv2.kmeans(
        pixels,
        14,
        None,
        criteria,
        3,
        cv2.KMEANS_PP_CENTERS,
    )

    families = {
        "ocean": (32, 133, 168),
        "coastal": (42, 151, 189),
        "sand": (216, 195, 138),
        "forest": (92, 138, 102),
        "mountain": (70, 112, 81),
        "urban": (158, 169, 181),
        "inland": (38, 147, 184),
    }
    masks = {name: np.zeros((height, width), dtype=np.uint8) for name in families}
    label_map = labels.reshape((height, width))
    for cluster_index, center in enumerate(centers):
        nearest = min(
            families,
            key=lambda name: np.linalg.norm(center - np.array(families[name], dtype=np.float32)),
        )
        masks[nearest][label_map == cluster_index] = 255

    ocean = masks["ocean"]
    forest = masks["forest"]
    mountain = masks["mountain"]
    sand = masks["sand"]
    inland = masks["inland"]
    urban = masks["urban"]

    # Reconstruct a continuous green land base beneath beaches, inland water and cities.
    land = cv2.subtract(
        cv2.bitwise_not(ocean),
        cv2.dilate(ocean, np.ones((5, 5), np.uint8), iterations=1),
    )
    land = cv2.subtract(land, inland)
    land = cv2.subtract(land, sand)
    forest = cv2.bitwise_or(forest, land)
    forest = cv2.morphologyEx(forest, cv2.MORPH_CLOSE, np.ones((9, 9), np.uint8))
    mountain = cv2.morphologyEx(mountain, cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8))
    urban_gray = cv2.inRange(hsv, (0, 0, 145), (179, 58, 240))
    urban = cv2.bitwise_and(urban, urban_gray)
    urban = cv2.erode(urban, np.ones((5, 5), np.uint8), iterations=2)
    urban = cv2.dilate(urban, np.ones((2, 2), np.uint8), iterations=1)

    coastal = cv2.dilate(ocean, np.ones((5, 5), np.uint8), iterations=1)
    coastal = cv2.subtract(coastal, ocean)

    ocean_paths = contours(coastal, COASTAL, min_area=20)
    forest_paths = contours(forest, FOREST, min_area=30)
    land_contours, _ = cv2.findContours(
        cv2.dilate(land, np.ones((7, 7), np.uint8), iterations=2),
        cv2.RETR_EXTERNAL,
        cv2.CHAIN_APPROX_SIMPLE,
    )
    if land_contours:
        largest = max(land_contours, key=cv2.contourArea)
        epsilon = 0.0004 * cv2.arcLength(largest, True)
        largest = cv2.approxPolyDP(largest, epsilon, True)
        if len(largest) >= 3:
            land_points = " ".join(
                f"{int(point[0][0])},{int(point[0][1])}" for point in largest
            )
            forest_paths = (
                f'<polygon points="{land_points}" fill="{FOREST}" fill-rule="evenodd" />\n'
                f"      {forest_paths}"
            )
    mountain_paths = contours(mountain, MOUNTAIN, min_area=25)
    sand_paths = contours(sand, SAND, min_area=18)
    inland_paths = ""
    urban_paths = ""
    road_paths = road_lines(rgb)

    svg = f'''<svg xmlns="http://www.w3.org/2000/svg" width="{width}" height="{height}" viewBox="0 0 {width} {height}" preserveAspectRatio="xMidYMid meet">
  <g id="layer-1-ocean" fill="{WATER}">
    <rect width="{width}" height="{height}" fill="{WATER}" />
  </g>
  <g id="layer-1-coastal-water" fill="{COASTAL}">
    {ocean_paths}
  </g>
  <g id="layer-2-base-land-forests" fill="{FOREST}">
    {forest_paths}
  </g>
  <g id="layer-2-mountain-shading" fill="{MOUNTAIN}">
    {mountain_paths}
  </g>
  <g id="layer-3-sandy-beaches" fill="{SAND}">
    {sand_paths}
  </g>
  <g id="layer-4-inland-lakes-rivers" fill="{INLAND}">
    {inland_paths}
  </g>
  <g id="layer-5-urban-city-blocks" fill="{URBAN}">
    {urban_paths}
  </g>
  <g id="layer-6-highways-roads" fill="{ROAD}" stroke="{ROAD}" stroke-linecap="round" stroke-linejoin="round">
    {road_paths}
  </g>
</svg>
'''
    OUTPUT.write_text(svg, encoding="utf-8")
    print(f"Vectorized: {OUTPUT}")
    print(f"ViewBox: 0 0 {width} {height}")


if __name__ == "__main__":
    main()
