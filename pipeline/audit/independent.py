# ruff: noqa: E501
"""A second implementation of the Pollution Hunter estimate, written from METHODS.md section 3.

Used only by the science audit (docs/science-audit.md). It shares no code with core_math.py:
positions are great-circle positions on a sphere (not a flat map), the interpolation, the clipped
plane, the stack, the plume curve (a numerical convolution, not the closed form) and the
bootstrap are written again. Nothing in the pipeline imports this file.
"""

from __future__ import annotations

import math

import numpy as np
from scipy.optimize import least_squares

R_KM = 6371.0088
NO2_G_MOL = 14.0067 + 2 * 15.9994  # g per mol, from the atomic weights


def tonnes_per_year(no2_mol_s: float, f: float = 1.38, c: float = 1.61) -> float:
    """mol NO2 a second in the plume to tonnes NOx a year, counted as NO2."""
    grams_per_day = no2_mol_s * f * c * NO2_G_MOL * 86400.0
    return grams_per_day * 365.25 / 1e6


def mol_per_second(nox_t_yr: float, f: float = 1.38, c: float = 1.61) -> float:
    return nox_t_yr / tonnes_per_year(1.0, f, c)


def destination(lat0, lon0, east_km, north_km):
    """Great-circle end point of a move given by its distance and first bearing."""
    d = np.hypot(east_km, north_km) / R_KM
    b = np.arctan2(east_km, north_km)
    p0 = math.radians(lat0)
    sin_p = np.sin(p0) * np.cos(d) + np.cos(p0) * np.sin(d) * np.cos(b)
    dl = np.arctan2(np.sin(b) * np.sin(d) * np.cos(p0), np.cos(d) - np.sin(p0) * sin_p)
    return np.degrees(np.arcsin(sin_p)), lon0 + np.degrees(dl)


def offsets(lat0, lon0, lat, lon):
    """Inverse of ``destination``: east and north km (distance along the first bearing)."""
    p0, p1, dl = math.radians(lat0), np.radians(lat), np.radians(np.asarray(lon) - lon0)
    y = np.sin(dl) * np.cos(p1)
    x = np.cos(p0) * np.sin(p1) - np.sin(p0) * np.cos(p1) * np.cos(dl)
    d = R_KM * np.arctan2(
        np.hypot(x, y), np.sin(p0) * np.sin(p1) + np.cos(p0) * np.cos(p1) * np.cos(dl)
    )
    b = np.arctan2(y, x)
    return d * np.sin(b), d * np.cos(b)


def sample(field, lats, lons, lat, lon):
    """Bilinear reading. A missing corner or a point off the grid gives NaN."""
    i = (lat - lats[0]) / (lats[1] - lats[0])
    j = (lon - lons[0]) / (lons[1] - lons[0])
    i0, j0 = np.floor(i).astype(int), np.floor(j).astype(int)
    ok = (i0 >= 0) & (j0 >= 0) & (i0 < len(lats) - 1) & (j0 < len(lons) - 1)
    a, b = np.where(ok, i0, 0), np.where(ok, j0, 0)
    fi, fj = i - i0, j - j0
    out = (
        field[a, b] * (1 - fi) * (1 - fj)
        + field[a + 1, b] * fi * (1 - fj)
        + field[a, b + 1] * (1 - fi) * fj
        + field[a + 1, b + 1] * fi * fj
    )
    return np.where(ok, out, np.nan)


def along_wind(field, lats, lons, lat0, lon0, u, v, down_km, left_km):
    """Columns at ``down_km`` along the wind and ``left_km`` to its left: [left, down]."""
    s = math.hypot(u, v)
    e, n = u / s, v / s
    d, w = np.meshgrid(down_km, left_km)
    lat, lon = destination(lat0, lon0, d * e - w * n, d * n + w * e)
    return sample(field, lats, lons, lat, lon)


def day_flux(field, lats, lons, lat0, lon0, u, v, hours, left_km):
    """(column minus the day's background plane) times wind speed, on the travel-time axis."""
    nothing = np.full((len(left_km), len(hours)), np.nan)
    s = math.hypot(u, v)
    down = np.asarray(hours) * s * 3.6
    box = np.linspace(-70, -20, 26)
    up = along_wind(field, lats, lons, lat0, lon0, u, v, box, left_km)
    if np.count_nonzero(np.isfinite(up)) < 0.3 * up.size:
        return nothing
    z = along_wind(field, lats, lons, lat0, lon0, u, v, down, left_km)
    pts = []
    for grid, xs in ((z[np.abs(left_km) >= 60], down), (up, box)):
        ys = left_km[np.abs(left_km) >= 60] if grid.shape[0] != len(left_km) else left_km
        xx, yy = np.meshgrid(xs, ys)
        good = np.isfinite(grid)
        pts.append(np.column_stack([xx[good], yy[good], grid[good]]))
    p = np.vstack(pts)
    if len(p) < 50:
        return nothing
    use = np.ones(len(p), bool)
    for _ in range(3):
        if use.sum() < 50:
            break
        m = p[use].mean(axis=0)
        q = p[use] - m
        sxx, syy, sxy = (q[:, 0] ** 2).sum(), (q[:, 1] ** 2).sum(), (q[:, 0] * q[:, 1]).sum()
        sxz, syz = (q[:, 0] * q[:, 2]).sum(), (q[:, 1] * q[:, 2]).sum()
        det = sxx * syy - sxy**2
        bx, by = (sxz * syy - syz * sxy) / det, (syz * sxx - sxz * sxy) / det
        plane = (m[2] - bx * m[0] - by * m[1], bx, by)
        r = p[:, 2] - plane[0] - bx * p[:, 0] - by * p[:, 1]
        mid = np.median(r[use])
        mad = 1.4826 * np.median(np.abs(r[use] - mid))
        if mad <= 0:
            break
        use = np.abs(r - mid) <= 3 * mad
    xx, yy = np.meshgrid(down, left_km)
    return (z - plane[0] - plane[1] * xx - plane[2] * yy) * s


def curve(days, hours, left_km, mean_wind):
    """The stacked curve in mol/s: day mean of each cell, summed over the fan."""
    seen = np.isfinite(days)
    count = seen.sum(axis=0)
    total = np.where(seen, days, 0.0).sum(axis=0)
    with np.errstate(invalid="ignore", divide="ignore"):
        mean = np.where(count >= 0.3 * len(days), total / count, np.nan)
    out = np.full(len(hours), np.nan)
    step_m = (left_km[1] - left_km[0]) * 1000
    for k, t in enumerate(hours):
        half = min(20 + 0.3 * mean_wind * abs(t) * 3.6, 76)
        cells = mean[np.abs(left_km) <= half + 1e-9, k]
        good = cells[np.isfinite(cells)]
        if len(good) >= 0.8 * len(cells) and len(good):
            out[k] = good.mean() * len(cells) * step_m
    return out


_G = np.polynomial.legendre.leggauss(80)


def plume_curve(t, q, tau, sigma, t0, b):
    """Decay exp(-s/tau) from the source, blurred by a Gaussian, by numerical integration."""
    t = np.asarray(t, float)[:, None]
    hi = np.maximum(t - t0 + 8 * sigma, 0.0)
    lo = np.maximum(t - t0 - 8 * sigma, 0.0)
    s = lo + (hi - lo) * (_G[0] + 1) / 2
    g = np.exp(-0.5 * ((t - t0 - s) / sigma) ** 2) / (sigma * math.sqrt(2 * math.pi))
    return q * ((np.exp(-s / tau) * g) @ _G[1]) * ((hi - lo)[:, 0] / 2) + b


def fit(hours, y, starts=None):
    """Bounded least squares from many starts, so a local minimum shows."""
    ok = np.isfinite(y)
    if ok.sum() < 12:
        return None
    t, y = np.asarray(hours)[ok], y[ok]
    top = max(y.max(), 1e-9)
    lo, hi = [0, 0.5, 0.05, -1.5, -1], [10, 12, 3, 1.5, 1]
    starts = starts or [
        (1.0, tau, sg, t0, 0.0) for tau in (1.0, 3.0, 8.0) for sg in (0.2, 1.0) for t0 in (0.0, 0.7)
    ]
    best = None
    for s in starts:
        r = least_squares(
            lambda p: plume_curve(t, *p) - y / top,
            s,
            bounds=(lo, hi),
            x_scale=[1, 3, 0.5, 0.5, 0.3],
        )
        if best is None or r.cost < best.cost:
            best = r
    q, tau, sigma, t0, b = best.x
    r2 = 1 - 2 * best.cost * top**2 / ((y - y.mean()) ** 2).sum()
    return dict(q=q * top, tau=tau, sigma=sigma, t0=t0, b=b * top, r2=r2)


def gates(est, n_days, lo, hi):
    out = []
    if n_days < 40:
        out.append("too_few_days")
    if est["r2"] < 0.85:
        out.append("poor_fit")
    if abs(est["t0"]) > 0.5:
        out.append("source_offset")
    if est["tau"] < 1 or est["tau"] > 8:
        out.append("lifetime_out_of_range")
    if not est["t"] >= 3 * (hi - lo) / 3.92:
        out.append("low_signal_to_noise")
    return out


def compare(value, lo, hi, reported, u_sys=0.40):
    """Ratio, its 95% interval and the call, METHODS.md section 6."""
    s = math.hypot(math.log(hi / lo) / 3.92, u_sys)
    r = value / reported
    a, b = r / math.exp(1.96 * s), r * math.exp(1.96 * s)
    return r, a, b, "higher" if a > 1.25 else "lower" if b < 0.80 else "consistent"


def scene(lats, lons, lat0, lon0, no2_mol_s, tau_h, u, v, spread0_km=3.0, growth=0.10):
    """Columns of a steady plume, mol/m2, from great-circle geometry (known truth)."""
    lo, la = np.meshgrid(lons, lats)
    e, n = offsets(lat0, lon0, la, lo)
    s = math.hypot(u, v)
    x, y = (e * u + n * v) / s, (-e * v + n * u) / s
    xp = np.clip(x, 0, None)
    sig = np.hypot(spread0_km, growth * xp) * 1000
    col = no2_mol_s / s * np.exp(-((y * 1000) ** 2) / (2 * sig**2)) / (sig * math.sqrt(2 * math.pi))
    return np.where(x >= 0, col * np.exp(-xp / (s * 3.6) / tau_h), 0.0)
