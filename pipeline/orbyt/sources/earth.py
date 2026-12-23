"""The Earth under the NO2: one dark picture for the map, one daylit picture for the home screen.

Natural Earth I (land cover, shaded relief and sea floor, 10,800 x 5,400 px, public domain) gives
the shape and the colour, NASA Black Marble (``black_marble.py``) the city lights.

    uv run python -m orbyt.sources.black_marble   # once, writes the lights under data/
    uv run python -m orbyt.sources.earth

Natural Earth I is a pale palette for paper maps. ``daylight`` reads its tint as a land cover
class and gives each class the colour a satellite sees there, then puts the relief back. This is
a picture to know the Earth by. It is not data, and nothing on the site is measured from it.
``night`` takes that picture down to a dark, cool version and adds the lights.

Writes web/public/tiles/earth/{z}/{x}/{y}.webp (512 px, zoom 0 to 4) and
web/public/img/earth-day.webp (equirectangular). Terms: DATA_LICENSES.md.
"""

from __future__ import annotations

import argparse
from pathlib import Path
from urllib.request import Request, urlopen

import numpy as np
from PIL import Image

from orbyt.sources import black_marble

REPO_ROOT = Path(__file__).resolve().parents[3]
CACHE = REPO_ROOT / "data" / "natural_earth"
TILES_DIR = REPO_ROOT / "web" / "public" / "tiles" / "earth"
DAY_IMAGE = REPO_ROOT / "web" / "public" / "img" / "earth-day.webp"

# The Natural Earth team's own repository, at a fixed commit.
RASTER_URL = (
    "https://raw.githubusercontent.com/nvkelso/natural-earth-raster/"
    "f04832c819e7a203d159dffe93cd9245332d6b33/50m_rasters/NE1_50M_LC_SR_W/NE1_50M_LC_SR_W.tif"
)

TILE_PX = 512
MAX_ZOOM = 4  # 8,192 px round the equator, 4.9 km a pixel, the same as the lights
WORLD_PX = TILE_PX << MAX_ZOOM
MAX_LAT_DEG = 85.051129
DAY_WIDTH_PX = 2048
TILE_QUALITY = 86
DAY_QUALITY = 78

LUMA = np.array([0.2126, 0.7152, 0.0722], dtype="float32")

# Natural Earth I tint, as red and blue over luma, and the colour of that ground from space in
# linear light. None is snow and ice near the poles and bare high ground elsewhere: the source
# paints both the same near white.
GROUND: tuple[tuple[tuple[float, float], tuple[float, float, float] | None], ...] = (
    ((0.888, 0.905), (0.020, 0.038, 0.013)),  # tropical forest
    ((0.907, 0.897), (0.021, 0.036, 0.015)),  # taiga
    ((0.935, 0.880), (0.030, 0.044, 0.018)),  # mixed woodland
    ((0.960, 0.872), (0.048, 0.060, 0.023)),  # woodland and fields
    ((0.995, 0.841), (0.082, 0.084, 0.036)),  # farmland
    ((1.014, 0.838), (0.125, 0.108, 0.048)),  # dry farmland, prairie
    ((1.031, 0.859), (0.205, 0.150, 0.070)),  # Sahel
    ((1.054, 0.869), (0.250, 0.125, 0.060)),  # red outback
    ((1.063, 0.920), (0.255, 0.165, 0.095)),  # Gobi
    ((1.045, 0.938), (0.250, 0.175, 0.110)),  # dry mountains
    ((1.035, 0.919), (0.390, 0.265, 0.145)),  # desert
    ((1.011, 0.930), (0.460, 0.335, 0.200)),  # pale sand
    ((0.996, 0.957), (0.130, 0.115, 0.088)),  # tundra
    ((0.991, 1.008), None),
    ((0.974, 1.045), None),
)
ICE = np.array([0.70, 0.76, 0.83], dtype="float32")
HIGH_GROUND = np.array([0.25, 0.225, 0.195], dtype="float32")
TINT_WIDTH = 0.014

# How dark the night is, in linear light. Kept low so NO2 added on top keeps its legend colour.
NIGHT_LEVEL = 0.42
RELIEF_BLUR_PX = 24


def smoothstep(lo: float, hi: float, v: np.ndarray) -> np.ndarray:
    t = np.clip((v - lo) / (hi - lo), 0, 1)
    return t * t * (3 - 2 * t)


def mercator_lat_deg(rows: np.ndarray, world_px: int) -> np.ndarray:
    """Latitude of the middle of each pixel row of a square Web Mercator world."""
    return np.degrees(np.arctan(np.sinh(np.pi * (1 - 2 * (rows + 0.5) / world_px))))


def to_mercator(image: Image.Image, world_px: int) -> np.ndarray:
    """An equirectangular world image as a square Web Mercator one, uint8."""
    height = image.height
    a = np.asarray(image.resize((world_px, height), Image.Resampling.LANCZOS))
    lat = mercator_lat_deg(np.arange(world_px), world_px)
    row = (90 - lat) / 180 * height - 0.5
    top = np.clip(np.floor(row).astype(int), 0, height - 2)
    share = (row - top)[:, None, None]
    out = np.empty((world_px, *a.shape[1:]), dtype="uint8")
    for s in range(0, world_px, 512):
        k = slice(s, s + 512)
        out[k] = np.rint(a[top[k]] * (1 - share[k]) + a[top[k] + 1] * share[k])
    return out


def to_equirectangular(mercator: np.ndarray, width: int) -> Image.Image:
    """The other way round. Past the edge of Web Mercator the last row goes on to the pole."""
    height = width // 2
    image = Image.fromarray(mercator).resize((width, width * 2), Image.Resampling.LANCZOS)
    a = np.asarray(image)
    lat = np.clip(90 - (np.arange(height) + 0.5) / height * 180, -MAX_LAT_DEG, MAX_LAT_DEG)
    row = (1 - np.arcsinh(np.tan(np.radians(lat))) / np.pi) / 2 * a.shape[0]
    return Image.fromarray(a[np.clip(row.astype(int), 0, a.shape[0] - 1)])


def sea_share(rgb: np.ndarray) -> np.ndarray:
    """1 on water, 0 on land. Water is the only blue in Natural Earth I."""
    return smoothstep(0.10, 0.16, rgb[..., 2] - rgb[..., 0])


def _blur(plane: np.ndarray, r: int) -> np.ndarray:
    h, w = plane.shape
    small = Image.fromarray(plane).resize((max(8, w // r), max(8, h // r)), Image.Resampling.BOX)
    return np.asarray(small.resize((w, h), Image.Resampling.BICUBIC), dtype="float32")


def daylight(rgb: np.ndarray, sea: np.ndarray, lat_deg: np.ndarray) -> np.ndarray:
    """Natural Earth I, sRGB 0 to 1 [h, w, 3], as the Earth in daylight, linear light."""
    luma = rgb @ LUMA
    land = 1 - sea
    around = _blur(luma * land, RELIEF_BLUR_PX) / np.maximum(_blur(land, RELIEF_BLUR_PX), 0.02)
    relief = np.where(land > 0.5, luma / np.maximum(around, 0.05), 1)
    relief = np.clip(relief, 0.6, 1.35) ** 3.2

    red = rgb[..., 0] / np.maximum(luma, 0.05)
    blue = rgb[..., 2] / np.maximum(luma, 0.05)
    polar = smoothstep(56, 62, np.abs(lat_deg)).astype("float32")[:, None, None]
    white = polar * ICE + (1 - polar) * HIGH_GROUND
    total = np.zeros_like(luma)
    ground = np.zeros_like(rgb)
    for (r, b), colour in GROUND:
        k = np.exp(-((red - r) ** 2 + (blue - b) ** 2) / (2 * TINT_WIDTH**2)) + 1e-7
        total += k
        ground += k[..., None] * (white if colour is None else np.array(colour, dtype="float32"))
    ground *= (relief / total)[..., None]

    shelf = smoothstep(0.44, 0.70, luma)[..., None]
    shallow = smoothstep(0.62, 0.76, luma)[..., None]
    deep = np.array([0.0015, 0.0065, 0.028], dtype="float32")
    water = (
        deep * (1 - shelf)
        + np.array([0.0055, 0.042, 0.115], dtype="float32") * shelf
        + np.array([0.012, 0.060, 0.090], dtype="float32") * shallow
    )
    s = sea[..., None]
    return (ground * (1 - s) + water * s).astype("float32")


def night(day: np.ndarray, sea: np.ndarray, lights: np.ndarray) -> np.ndarray:
    """The daylit Earth after dark, with the city lights (0 to 1). Linear light."""
    luma = (day @ LUMA)[..., None]
    f32 = lambda *v: np.array(v, dtype="float32")  # noqa: E731
    # Four fifths moonlight, which has no colour of its own, and one fifth of the ground's.
    cool = luma**0.75 * f32(0.030, 0.052, 0.085) + f32(0.0010, 0.0024, 0.0046)
    warm = day**0.80 * f32(0.062, 0.066, 0.080) + f32(0.0010, 0.0017, 0.0030)
    cool_sea = day * f32(0.16, 0.24, 0.26) + f32(0.0003, 0.0008, 0.0020)
    warm_sea = day * f32(0.16, 0.17, 0.19) + f32(0.0004, 0.0009, 0.0022)
    s = sea[..., None]
    ground = (0.8 * cool + 0.2 * warm) * (1 - s) + (0.8 * cool_sea + 0.2 * warm_sea) * s
    glow = lights[..., None] ** 1.6 * f32(1.0, 0.84, 0.62) * 0.8
    return ground * NIGHT_LEVEL + glow


def encode(linear: np.ndarray) -> np.ndarray:
    return (np.clip(linear, 0, 1) ** (1 / 2.2) * 255 + 0.5).astype("uint8")


def read_lights(folder: Path) -> np.ndarray:
    """The night lights tiles of black_marble.py as one square image, 0 to 255."""
    z, px = black_marble.MAX_ZOOM, 256
    n = 2**z
    out = np.zeros((n * px, n * px), dtype="uint8")
    steps = [p * 255 for p, _ in black_marble.LIGHT_RAMP]
    reds = [c[0] for _, c in black_marble.LIGHT_RAMP]
    for x in range(n):
        for y in range(n):
            with Image.open(folder / str(z) / str(x) / f"{y}.png") as im:
                red = np.asarray(im.convert("RGB"))[..., 0]
            out[y * px : (y + 1) * px, x * px : (x + 1) * px] = np.interp(red, reds, steps).round()
    return out


def paint(ground: np.ndarray, lights: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """Both pictures of the whole world, strip by strip to keep the memory down."""
    world = ground.shape[0]
    day_px = np.empty_like(ground)
    night_px = np.empty_like(ground)
    strip, rim = 1024, 128  # the rim gives the relief's blur its neighbours
    for y in range(0, world, strip):
        lo, hi = max(0, y - rim), min(world, y + strip + rim)
        rgb = ground[lo:hi].astype("float32") / 255
        sea = sea_share(rgb)
        day = daylight(rgb, sea, mercator_lat_deg(np.arange(lo, hi), world))
        dark = night(day, sea, lights[lo:hi].astype("float32") / 255)
        keep = slice(y - lo, y - lo + strip)
        day_px[y : y + strip] = encode(day[keep])
        night_px[y : y + strip] = encode(dark[keep])
    return day_px, night_px


def write_tiles(world: np.ndarray, out: Path, max_zoom: int, quality: int) -> int:
    image = Image.fromarray(world)
    total = 0
    for z in range(max_zoom + 1):
        size = TILE_PX << z
        level = image
        if size != image.width:
            level = image.resize((size, size), Image.Resampling.LANCZOS)
        for x in range(2**z):
            (out / str(z) / str(x)).mkdir(parents=True, exist_ok=True)
            for y in range(2**z):
                left, top = x * TILE_PX, y * TILE_PX
                path = out / str(z) / str(x) / f"{y}.webp"
                level.crop((left, top, left + TILE_PX, top + TILE_PX)).save(
                    path, quality=quality, method=5
                )
                total += path.stat().st_size
    return total


def raster(cache: Path) -> Path:
    path = cache / Path(RASTER_URL).name
    if not path.exists():
        path.parent.mkdir(parents=True, exist_ok=True)
        request = Request(RASTER_URL, headers={"User-Agent": black_marble.USER_AGENT})
        with urlopen(request, timeout=300) as response:
            path.write_bytes(response.read())
    return path


def main() -> None:
    parser = argparse.ArgumentParser(description="Paint the Earth for the globe")
    parser.add_argument("--lights", type=Path, default=black_marble.OUT_DIR)
    parser.add_argument("--cache", type=Path, default=CACHE)
    args = parser.parse_args()

    Image.MAX_IMAGE_PIXELS = 10800 * 5400
    with Image.open(raster(args.cache)) as im:
        ground = to_mercator(im.convert("RGB"), WORLD_PX)
    day, dark = paint(ground, read_lights(args.lights))
    total = write_tiles(dark, TILES_DIR, MAX_ZOOM, TILE_QUALITY)
    to_equirectangular(day, DAY_WIDTH_PX).save(DAY_IMAGE, quality=DAY_QUALITY, method=6)
    print(f"tiles {total / 1e6:.1f} MB, day image {DAY_IMAGE.stat().st_size / 1e3:.0f} KB")


if __name__ == "__main__":
    main()
