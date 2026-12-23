import numpy as np
from PIL import Image

from orbyt.sources import earth

DESERT = (237, 227, 209)
FOREST = (168, 199, 173)
SEA = (122, 171, 209)


def world(colour, px=128):
    return np.full((px, px, 3), colour, dtype="uint8")


def test_ground_keeps_its_kind():
    lights = np.zeros((128, 128), dtype="uint8")
    desert, _ = earth.paint(world(DESERT), lights)
    forest, _ = earth.paint(world(FOREST), lights)
    sea, _ = earth.paint(world(SEA), lights)
    d, f, s = (p[64, 64].astype(int) for p in (desert, forest, sea))
    assert d[0] > d[1] > d[2]  # sand
    assert f[1] > f[0] and f[1] > f[2]  # green
    assert s[2] > s[1] > s[0]  # blue
    assert d.sum() > f.sum()


def test_night_is_dark_and_never_warm_so_no2_is_the_only_amber():
    dark = np.zeros((128, 128), dtype="uint8")
    for colour in (DESERT, FOREST, SEA):
        _, night = earth.paint(world(colour), dark)
        r, _, b = night[64, 64].astype(int)
        assert night.max() < 60
        assert b >= r


def test_lights_only_shine_where_there_is_light():
    lights = np.zeros((128, 128), dtype="uint8")
    lights[40, 50] = 255
    _, lit = earth.paint(world(FOREST), lights)
    _, unlit = earth.paint(world(FOREST), np.zeros_like(lights))
    changed = np.argwhere((lit != unlit).any(axis=-1))
    assert changed.tolist() == [[40, 50]]
    assert lit[40, 50].min() > 120


def test_warp_there_and_back_keeps_latitude():
    a = np.zeros((180, 360, 3), dtype="uint8")
    a[:60] = 200  # north of 30 degrees north
    merc = earth.to_mercator(Image.fromarray(a), 256)
    lat = earth.mercator_lat_deg(np.arange(256), 256)
    assert (merc[lat > 32] == 200).all() and (merc[lat < 28] == 0).all()
    back = np.asarray(earth.to_equirectangular(merc, 360))
    assert back[50, 10, 0] > 190 and back[70, 10, 0] < 10


def test_tiles_cover_every_zoom(tmp_path):
    total = earth.write_tiles(world(SEA, 1024), tmp_path, 1, 80)
    assert total > 0
    assert len(list(tmp_path.rglob("*.webp"))) == 1 + 4
