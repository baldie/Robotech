#!/usr/bin/env python3
"""Procedural generic fighter-pilot model (v4: v3 with the helmet shell and side flashes redone after refs/helmet_replica_side.png: parted, panelled shell on a black base with a long overhanging peak; large half-arrow flashes) -> rigged GLB.
Generic and faceless: visor down, no face/hair geometry, no personal insignia.
Units metres, +Y up, origin at feet, character faces +Z (its left hand is on +X), T-pose.
"""
import json, struct, sys
import numpy as np

OUT = sys.argv[1] if len(sys.argv) > 1 else "pilot_v4.glb"

MATERIALS = {
    #  name          baseColor (linear RGBA)        metallic roughness
    "suit_white": ((0.90, 0.90, 0.87, 1.0), 0.0, 0.85),
    "accent":     ((0.78, 0.05, 0.05, 1.0), 0.0, 0.70),   # helmet upper shell + crest + side flash: recolour per player
    "squadron":   ((0.95, 0.72, 0.03, 1.0), 0.0, 0.75),   # shoulder pads, boot toes, wrist patch: recolour per squadron
    "grey":       ((0.36, 0.38, 0.42, 1.0), 0.1, 0.70),
    "black":      ((0.035, 0.035, 0.045, 1.0), 0.0, 0.80),
    "navy":       ((0.045, 0.060, 0.115, 1.0), 0.0, 0.75),  # chest unit, belt, backpack
    "red":        ((0.78, 0.05, 0.05, 1.0), 0.0, 0.70),   # fixed red details (badge, buckle, lights); NOT recoloured with accent
    "visor":      ((0.02, 0.03, 0.06, 1.0), 0.6, 0.12),
}
MAT_ORDER = list(MATERIALS)

X = np.array([1.0, 0, 0]); Y = np.array([0, 1.0, 0]); Z = np.array([0, 0, 1.0])


def unit(v):
    v = np.asarray(v, float)
    return v / np.linalg.norm(v)


class Part:
    def __init__(self, V, F, mats, smooth=True):
        self.V = np.asarray(V, float)
        self.F = np.asarray(F, int).reshape(-1, 3)
        self.mats = [mats] * len(self.F) if isinstance(mats, str) else list(mats)
        self.smooth = smooth

    def mirrored(self):
        V = self.V * np.array([-1.0, 1, 1])
        return Part(V, self.F[:, ::-1], self.mats, self.smooth)


def signed_volume(parts):
    vol = 0.0
    for p in parts:
        a, b, c = p.V[p.F[:, 0]], p.V[p.F[:, 1]], p.V[p.F[:, 2]]
        vol += np.einsum("ij,ij->i", a, np.cross(b, c)).sum() / 6.0
    return vol


def fix_orientation(parts):
    if signed_volume(parts) < 0:
        for p in parts:
            p.F = p.F[:, ::-1].copy()
    return parts


def ring(c, u, v, ru, rv, n, p=2.0, angles=None):
    """angles (degrees) overrides the uniform spacing, e.g. to get narrow columns for piping."""
    a = np.arange(n) * 2 * np.pi / n if angles is None else np.radians(angles)
    ca, sa = np.cos(a), np.sin(a)
    x = np.sign(ca) * np.abs(ca) ** (2.0 / p)
    y = np.sign(sa) * np.abs(sa) ** (2.0 / p)
    return np.asarray(c, float) + ru * x[:, None] * u + rv * y[:, None] * v


def loft(rings, mat="suit_white", seg_mats=None, matfn=None, round_caps=(False, False), smooth=True,
         cap_mats=None):
    """rings: list of (n,3) arrays. Returns [side, cap0, cap1] parts, outward-oriented."""
    n = len(rings[0])
    V = np.vstack(rings)
    F, mats = [], []
    for i in range(len(rings) - 1):
        for j in range(n):
            a = i * n + j; b = i * n + (j + 1) % n
            c = (i + 1) * n + (j + 1) % n; d = (i + 1) * n + j
            m = seg_mats[i] if seg_mats else mat
            if matfn:
                cen = (V[a] + V[b] + V[c] + V[d]) / 4
                m = matfn(cen, i, j) or m
            F += [[a, b, c], [a, c, d]]; mats += [m, m]
    side = Part(V, F, mats, smooth)
    parts = [side]
    for end, rc in ((0, round_caps[0]), (-1, round_caps[1])):
        r = rings[end]
        cen = r.mean(axis=0)
        m = (seg_mats[end] if seg_mats else mat)
        if matfn:
            m = matfn(cen, 0 if end == 0 else len(rings) - 2, -1) or m
        if cap_mats:
            m = cap_mats[0 if end == 0 else 1] or m
        if rc:  # welded into the side so the tip shades smooth
            idx0 = 0 if end == 0 else (len(rings) - 1) * n
            ci = len(side.V)
            side.V = np.vstack([side.V, cen])
            for j in range(n):
                tri = [ci, idx0 + j, idx0 + (j + 1) % n]
                if end == 0:
                    tri = tri[::-1]
                side.F = np.vstack([side.F, tri]); side.mats.append(m)
        else:
            Vc = np.vstack([r, cen])
            Fc = [[n, (j + 1) % n, j] if end == 0 else [n, j, (j + 1) % n] for j in range(n)]
            parts.append(Part(Vc, Fc, m, False))
    return fix_orientation(parts)


def tube(points, radii, ref, n=12, p=2.0, tangent=None, angles=None, **kw):
    """Rings perpendicular to path. radii: list of (ru, rv); u ~ ref, v = t x u."""
    pts = [np.asarray(q, float) for q in points]
    rings = []
    for i, c in enumerate(pts):
        if tangent is not None:
            t = unit(tangent)
        else:
            a = pts[max(i - 1, 0)]; b = pts[min(i + 1, len(pts) - 1)]
            t = unit(b - a)
        u = unit(ref - np.dot(ref, t) * t)
        v = np.cross(t, u)
        ru, rv = radii[i]
        pp = p[i] if isinstance(p, (list, tuple)) else p
        rings.append(ring(c, u, v, ru, rv, n, pp, angles))
    return loft(rings, **kw)


def box(center, size, mat="grey", rot=None, face_mats=None):
    """Flat shaded box. face_mats: dict of '+x','-x','+y','-y','+z','-z' -> material."""
    hx, hy, hz = np.asarray(size, float) / 2
    corners = np.array([[sx * hx, sy * hy, sz * hz] for sx in (-1, 1) for sy in (-1, 1) for sz in (-1, 1)])
    if rot is not None:
        corners = corners @ np.asarray(rot).T
    corners += np.asarray(center, float)
    idx = lambda sx, sy, sz: (sx > 0) * 4 + (sy > 0) * 2 + (sz > 0)
    quads = {
        "+x": [idx(1, -1, -1), idx(1, 1, -1), idx(1, 1, 1), idx(1, -1, 1)],
        "-x": [idx(-1, -1, -1), idx(-1, -1, 1), idx(-1, 1, 1), idx(-1, 1, -1)],
        "+y": [idx(-1, 1, -1), idx(-1, 1, 1), idx(1, 1, 1), idx(1, 1, -1)],
        "-y": [idx(-1, -1, -1), idx(1, -1, -1), idx(1, -1, 1), idx(-1, -1, 1)],
        "+z": [idx(-1, -1, 1), idx(1, -1, 1), idx(1, 1, 1), idx(-1, 1, 1)],
        "-z": [idx(-1, -1, -1), idx(-1, 1, -1), idx(1, 1, -1), idx(1, -1, -1)],
    }
    F, mats = [], []
    for k, q in quads.items():
        m = (face_mats or {}).get(k, mat)
        F += [[q[0], q[1], q[2]], [q[0], q[2], q[3]]]; mats += [m, m]
    return fix_orientation([Part(corners, F, mats, False)])


def rot_axis(axis, deg):
    a = unit(axis); t = np.radians(deg)
    K = np.array([[0, -a[2], a[1]], [a[2], 0, -a[0]], [-a[1], a[0], 0]])
    return np.eye(3) + np.sin(t) * K + (1 - np.cos(t)) * K @ K


# ------------------------------------------------------------------ skeleton
ARM_Y = 1.42
LEG_X = 0.095
JOINTS = [  # name, parent, world position
    ("hips", None, (0, 0.98, 0)),
    ("spine", "hips", (0, 1.08, 0)),
    ("chest", "spine", (0, 1.22, 0)),
    ("neck", "chest", (0, 1.47, 0)),
    ("head", "neck", (0, 1.53, 0)),
    ("upper_arm_L", "chest", (0.19, ARM_Y, 0)),
    ("lower_arm_L", "upper_arm_L", (0.47, ARM_Y, 0)),
    ("hand_L", "lower_arm_L", (0.73, ARM_Y, 0)),
    ("upper_arm_R", "chest", (-0.19, ARM_Y, 0)),
    ("lower_arm_R", "upper_arm_R", (-0.47, ARM_Y, 0)),
    ("hand_R", "lower_arm_R", (-0.73, ARM_Y, 0)),
    ("upper_leg_L", "hips", (LEG_X, 0.92, 0)),
    ("lower_leg_L", "upper_leg_L", (LEG_X, 0.52, 0)),
    ("foot_L", "lower_leg_L", (LEG_X, 0.08, 0)),
    ("upper_leg_R", "hips", (-LEG_X, 0.92, 0)),
    ("lower_leg_R", "upper_leg_R", (-LEG_X, 0.52, 0)),
    ("foot_R", "lower_leg_R", (-LEG_X, 0.08, 0)),
]
HAND_Y = ARM_Y - 0.004
KNUCKLE_X = 0.832
THUMB_BASE = np.array([0.748, HAND_Y - 0.006, 0.040])
for _s, _sx in (("L", 1), ("R", -1)):
    # fingers_1 = knuckle curl of all four fingers, fingers_2 = middle-joint curl, thumb = whole thumb.
    # No bind rotations: curl about the Z axis (-Z angle on the left hand, +Z on the right closes the fist).
    JOINTS += [("fingers_1_" + _s, "hand_" + _s, (_sx * KNUCKLE_X, HAND_Y - 0.002, 0.002)),
               ("fingers_2_" + _s, "fingers_1_" + _s, (_sx * 0.866, HAND_Y - 0.005, 0.002)),
               ("thumb_" + _s, "hand_" + _s, (_sx * THUMB_BASE[0], THUMB_BASE[1], THUMB_BASE[2]))]
JIDX = {j[0]: i for i, j in enumerate(JOINTS)}


def sm(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def rigid(name):
    return lambda p: {name: 1.0}


def arm_w(side):
    s = "_" + side
    def f(p):
        ax = abs(p[0])
        if ax < 0.33:
            t = sm(0.15, 0.23, ax); return {"chest": 1 - t, "upper_arm" + s: t}
        if ax < 0.60:
            t = sm(0.43, 0.51, ax); return {"upper_arm" + s: 1 - t, "lower_arm" + s: t}
        t = sm(0.705, 0.745, ax); return {"lower_arm" + s: 1 - t, "hand" + s: t}
    return f


def finger_w(side, k2):
    """hand -> fingers_1 at the knuckle line, fingers_1 -> fingers_2 at this finger's middle joint (x = k2)."""
    s = "_" + side
    def f(p):
        ax = abs(p[0])
        t1 = sm(KNUCKLE_X - 0.008, KNUCKLE_X + 0.008, ax); t2 = sm(k2 - 0.008, k2 + 0.008, ax)
        return {"hand" + s: 1 - t1, "fingers_1" + s: t1 * (1 - t2), "fingers_2" + s: t1 * t2}
    return f


def thumb_w(side, d1):
    s = "_" + side
    def f(p):
        q = np.array([abs(p[0]), p[1], p[2]]) - THUMB_BASE
        t = sm(-0.004, 0.012, float(q @ d1))
        return {"hand" + s: 1 - t, "thumb" + s: t}
    return f


def leg_w(side):
    s = "_" + side
    def f(p):
        y = p[1]
        if y > 0.75:
            t = sm(1.0, 0.86, y); return {"hips": 1 - t, "upper_leg" + s: t}
        if y > 0.30:
            t = sm(0.57, 0.47, y); return {"upper_leg" + s: 1 - t, "lower_leg" + s: t}
        t = sm(0.13, 0.07, y); return {"lower_leg" + s: 1 - t, "foot" + s: t}
    return f


def torso_w(p):
    y = p[1]
    if y < 1.12:
        t = sm(0.99, 1.09, y); return {"hips": 1 - t, "spine": t}
    if y < 1.32:
        t = sm(1.15, 1.25, y); return {"spine": 1 - t, "chest": t}
    t = sm(1.45, 1.50, y); return {"chest": 1 - t, "neck": t}


GROUPS = {}  # node name -> list of (Part, weight fn)


def add(group, parts, wfn):
    GROUPS.setdefault(group, []).extend((p, wfn) for p in parts)


def add_lr(base, parts, wfn_factory):
    """parts are built for the left (+X) side; mirror for right."""
    add(base + "_L", parts, wfn_factory("L"))
    add(base + "_R", [p.mirrored() for p in parts], wfn_factory("R"))


# ------------------------------------------------------------------ helmet (v4)
def interp_prof(prof, t):
    """prof: rows sorted by first column; returns the linearly interpolated remaining columns at t."""
    prof = np.asarray(prof, float)
    return np.array([np.interp(t, prof[:, 0], prof[:, k]) for k in range(1, prof.shape[1])])


HZC = 0.005                    # helmet centre, z
HCEN = np.array([0.0, 1.63, HZC])
#          y      half-w  front   back   front exp  sweep-up  chin-drop  nape-rise
HPROF = [(1.496, 0.080, 0.083, 0.080, 2.0, 0.000, 0.000, 0.000),     # neck opening
         (1.527, 0.096, 0.127, 0.088, 1.6, 0.000, 0.027, 0.010),     # underside of the jaw guard (chin juts forward)
         (1.548, 0.108, 0.139, 0.108, 1.4, 0.000, 0.031, 0.006),     # chin point (pointed prow, dips below the cheeks)
         (1.579, 0.111, 0.130, 0.120, 1.5, 0.058, 0.000, 0.000),     # top edge of the jaw guard (V: low at the chin, high at the cheeks)
         (1.590, 0.111, 0.117, 0.122, 1.9, 0.056, 0.000, 0.000),     # visor seat (recessed behind the jaw guard)
         (1.632, 0.112, 0.121, 0.125, 2.0, 0.026, 0.000, 0.000),
         (1.668, 0.111, 0.117, 0.123, 2.0, 0.000, 0.000, 0.000),     # brow: top of the visor slot
         (1.700, 0.104, 0.105, 0.114, 2.0, 0.000, 0.000, 0.000),
         (1.730, 0.088, 0.085, 0.094, 2.0, 0.000, 0.000, 0.000),
         (1.750, 0.060, 0.057, 0.062, 2.0, 0.000, 0.000, 0.000),
         (1.757, 0.030, 0.028, 0.030, 2.0, 0.000, 0.000, 0.000)]
HTOP = HPROF[-1][0]
VIS_EDGE, TRIM_EDGE = 80.0, 88.0      # visor slot half-angle (v4: further back towards the temple); cheek frame behind it
CHEEK_TRIM = None                     # v3 had "accent" here; the replica's jaw guard and cheek frames are plain white
# The real body is pulled in under the shell (hidden there) so its curvature never pokes through the facets;
# the shell itself follows the un-shrunk profile, so it stays flush with the body sides below it.
UNDER_Y, UNDER_W, UNDER_DROP = 1.682, 0.93, 0.007


def body_row(y, actual):
    wx, zf, zb, pf = interp_prof(HPROF, y)[:4]
    if actual and y > UNDER_Y:
        k = 1 - (1 - UNDER_W) * min(1.0, (y - UNDER_Y) / 0.01)
        wx, zf = wx * k, zf * k
    return wx, zf, zb, pf


def helm_x(y, z, actual=False):
    """Half-width of the white body at height y, depth z (ignores the jaw-guard sweep; exact above the visor).
    actual=False: the nominal profile the shell is fitted to; True: the real, pulled-in body under the shell."""
    if actual and y > UNDER_Y:
        y = y + UNDER_DROP * min(1.0, (y - UNDER_Y) / 0.04)        # the real dome is also a little lower
    if y > HTOP or y < HPROF[0][0]:
        return 0.0
    wx, zf, zb, pf = body_row(y, actual)
    dz = z - HZC
    zd, p = (zf, pf) if dz > 0 else (zb, 2.2)
    if abs(dz) >= zd:
        return 0.0
    return wx * (1 - (abs(dz) / zd) ** p) ** (1 / p)


def helm_top(x, z):
    """Height of the body surface above (x, z), or None if the column misses the body."""
    best = None
    for y in np.arange(1.60, HTOP + 1e-9, 0.001):
        if helm_x(y, z, True) >= x:
            best = y
    return best


def helm_pt(y, deg, out=0.0):
    """Point on the body at height y, deg degrees round from the front (+Z) towards +X, pushed out radially."""
    wx, zf, zb, pf = interp_prof(HPROF, y)[:4]
    a = np.radians(deg); s, c = np.sin(a), np.cos(a)
    zd, p = (zf, pf) if c > 0 else (zb, 2.2)
    r = 1.0 / ((abs(s) / wx) ** p + (abs(c) / zd) ** p) ** (1.0 / p) + out
    return np.array([r * s, y, HZC + r * c])


def strip(rows, mats, smooth=False):
    """Open quad strip between consecutive rows of points; mats per segment (list per column, or a name).
    Wound so that it faces away from the helmet centre."""
    n = len(rows[0]); V = np.vstack(rows); F, M = [], []
    for i in range(len(rows) - 1):
        for j in range(n - 1):
            a, b, c, d = i * n + j, i * n + j + 1, (i + 1) * n + j + 1, (i + 1) * n + j
            m = mats[i] if not isinstance(mats, str) else mats
            m = m[j] if isinstance(m, (list, tuple)) else m
            F += [[a, b, c], [a, c, d]]; M += [m, m]
    F = np.array(F)
    tri = V[F]; fn = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0])
    if (np.einsum("ij,ij->i", fn, tri.mean(axis=1) - HCEN)).sum() < 0:
        F = F[:, ::-1].copy()
    return [Part(V, F, M, smooth)]


# ---- upper shell (v4), after the 1/1 replica: a black base slab wrapped over the crown, carrying four raised accent
#      panels (two top, two side) parted by black grooves, the centre one running front to back; the top panels run
#      forward into a long, thick, swept peak that overhangs the visor. Half cross-section at depth z, outside in:
#      U underside edge, A top of the rim, B bend between side and top facet, M crown point, C centre ridge.
SH_OFF, SH_RIM, PANEL_H = 0.006, 0.011, 0.007
SH_TIP_Z, SH_CORNER_Z, SH_KNEE_Z, SH_REAR_Z = 0.195, 0.115, 0.018, -0.045   # peak tip, peak corner, rear-bottom corner, rear edge
SH_TIP_W, SH_CORNER_W = 0.014, 0.104                                        # half-widths of the peak (swept front edge)
SH_CHAMFER = 0.70                                                           # rise/run of the rear-bottom chamfer (side view)
SH_TOP, SH_TIP_Y, SH_STEP = 1.778, 1.690, 0.012                             # ridge height, ridge at the tip, notch step at the top rear
SH_NOTCH_Z = -0.015
SH_Z = [0.195, 0.181, 0.160, 0.138, 0.115, 0.085, 0.050, 0.018, SH_NOTCH_Z, SH_NOTCH_Z - 0.002, -0.045]


def sh_yu(z):
    """underside of the shell edge: almost level, chamfered up behind the rear-bottom corner"""
    if z < SH_KNEE_Z:
        return 1.660 + (SH_KNEE_Z - z) * SH_CHAMFER
    return 1.660 + (z - SH_KNEE_Z) * 0.008 / (SH_TIP_Z - SH_KNEE_Z)


def sh_yc(z):
    if z >= 0:
        return SH_TOP - z * (SH_TOP - SH_TIP_Y) / SH_TIP_Z
    if z >= SH_NOTCH_Z:
        return SH_TOP
    return float(np.interp(z, [SH_REAR_Z, SH_NOTCH_Z - 0.002], [SH_TOP - SH_STEP - 0.006, SH_TOP - SH_STEP]))


_SEC = {}


def sh_section(z):
    """-> dict of half-section points (x, y) U, A, B, M, C"""
    z = round(float(z), 5)
    if z in _SEC:
        return _SEC[z]
    yu = sh_yu(z); ya = yu + SH_RIM
    fit = max(helm_x(y, z) for y in np.linspace(yu, ya, 3)) + SH_OFF
    brim = float(np.interp(z, [0.05, SH_CORNER_Z, SH_TIP_Z], [0.104, SH_CORNER_W, SH_TIP_W])) if z > 0.05 else 0.0
    xa = max(fit, brim)
    ya_c = sh_yu(SH_CORNER_Z) + SH_RIM
    yb = max(float(np.interp(z, [SH_REAR_Z, SH_CORNER_Z], [1.752, ya_c])), ya)
    xb = min(xa, max(helm_x(yb, z) + SH_OFF, xa - (yb - ya) * 0.45)) if yb > ya + 1e-6 else xa
    def top(x):
        t = helm_top(x, z)
        return -1.0 if t is None else t
    yc = max(sh_yc(z), top(0.002) + 0.004)
    xm = 0.5 * xb; ym = 0.5 * (yb + yc) + 0.004           # slight crown
    def clear():
        for t in np.linspace(0.05, 0.95, 10):
            x = xb * (1 - t)
            y = yb + (ym - yb) * (xb - x) / (xb - xm) if x >= xm else ym + (yc - ym) * (xm - x) / xm
            if y < top(x) + 0.003:
                return False
        return True
    while not clear():
        ym += 0.002
    _SEC[z] = dict(U=(xa, yu), A=(xa, ya), B=(xb, yb), M=(xm, ym), C=(0.0, yc))
    return _SEC[z]


def sh_ring(z):
    s = sh_section(z)
    half = [s[k] for k in "UABM"]
    pts = half + [s["C"]] + [(-x, y) for x, y in half[::-1]]
    return np.array([[x, y, z] for x, y in pts])


def poly_at(pts, s):
    """point at arc length s along the 2D polyline pts"""
    pts = [np.asarray(p, float) for p in pts]
    for p, q in zip(pts[:-1], pts[1:]):
        L = np.linalg.norm(q - p)
        if s <= L or q is pts[-1]:
            return p + (q - p) * (s / L if L > 1e-9 else 0.0)
        s -= L


def panel_row(z, pts, s0, s1, inner):
    """one cross-row of a raised panel on the section polyline pts, from arc length s0 to s1 (plus the polyline's
    inner vertices): [base0, top0, ..., topN, baseN] in 3D. inner: indices of pts to keep as panel vertices."""
    L = sum(np.linalg.norm(np.subtract(q, p)) for p, q in zip(pts[:-1], pts[1:]))
    b = [poly_at(pts, s0)] + [np.asarray(pts[i], float) for i in inner] + [poly_at(pts, L - s1)]
    nrm = []
    for p, q in zip(b[:-1], b[1:]):
        d = q - p; n = np.array([d[1], -d[0]]); nrm.append(n / (np.linalg.norm(n) + 1e-12))
    vn = [nrm[0]] + [unit(nrm[i] + nrm[i + 1]) for i in range(len(nrm) - 1)] + [nrm[-1]]
    t = [p + PANEL_H * n for p, n in zip(b, vn)]
    row = [b[0]] + t + [b[-1]]
    return np.array([[x, y, z] for x, y in row])


def panel(rows, mat="accent"):
    """rows from panel_row, front to back -> top + long skirts + two end caps"""
    parts = strip(rows, mat)
    for r in (rows[0], rows[-1]):
        k = len(r) - 2
        base = np.array([r[0]] + [r[0] + (r[-1] - r[0]) * j / (k - 1) for j in range(1, k - 1)] + [r[-1]])
        parts += strip([base, r[1:-1]], mat)
    return parts


def build_helmet():
    # ---- white body: horizontal rings. Angles in degrees from the front (+Z) towards +X.
    A = np.array([5, 22, 42, 62, VIS_EDGE, TRIM_EDGE, 99, 112, 135, 158, 180,
                  202, 225, 248, 261, 360 - TRIM_EDGE, 360 - VIS_EDGE, 298, 318, 338, 355.0])
    off_v = np.minimum(A, 360 - A)                                    # degrees off the front, per vertex
    sweep = np.where(off_v <= VIS_EDGE, (off_v / VIS_EDGE) ** 1.0,
                     np.clip((112 - off_v) / (112 - TRIM_EDGE), 0, 1))   # jaw guard top edge rises to the cheek frames
    nape = np.clip((off_v - 95) / 60, 0, 1)                           # underside rises towards the nape
    chin = np.clip(1 - off_v / 62, 0, 1)                              # jaw guard underside drops to a point at the chin
    rings = []
    for y, _, _, _, _, sw, cd, nr in HPROF:
        wx, zf, zb, pf = body_row(y, True)
        if y > UNDER_Y:
            y -= UNDER_DROP * min(1.0, (y - UNDER_Y) / 0.04)
        a = np.radians(A); s, c = np.sin(a), np.cos(a)
        zd = np.where(c > 0, zf, zb); p = np.where(c > 0, pf, 2.2)
        r = 1.0 / ((np.abs(s) / wx) ** p + (np.abs(c) / zd) ** p) ** (1.0 / p)
        rings.append(np.stack([r * s, y + sw * sweep - cd * chin + nr * nape, HZC + r * c], axis=1))
    mid = (A + np.roll(A, -1) + np.where(np.roll(A, -1) < A, 360, 0)) / 2 % 360
    off = np.minimum(mid, 360 - mid)                                  # column centre, degrees off the front
    def mf(cen, i, j):
        if j < 0:
            return "black" if i == 0 else None
        if i in (4, 5) and off[j] < VIS_EDGE:
            return "visor"                                           # opaque visor, always down
        if (i in (3, 4, 5) and VIS_EDGE < off[j] < TRIM_EDGE) or (i == 3 and 5 < off[j] < VIS_EDGE):
            return CHEEK_TRIM                                        # trim along the cheek frames, meeting at the chin
        if i <= 2 and off[j] < 5:
            return "black"                                           # centre stripe down the jaw guard
        return None
    add("head_helmet", loft(rings, matfn=mf, round_caps=(False, True)), rigid("head"))

    # ---- upper shell: black base slab (trim, grooves, underside of the peak)
    add("head_helmet", loft([sh_ring(z) for z in SH_Z], mat="black", smooth=False), rigid("head"))
    # ---- raised accent panels, mirrored: top panel (bend -> centre parting), side panel (rim -> bend)
    G_BEND, G_CEN, G_RIM, G_END = 0.005, 0.005, 0.007, 0.008     # half groove widths / margins from the slab edges
    ztop = [SH_TIP_Z - 0.016] + [z for z in SH_Z if SH_REAR_Z + G_END < z < SH_TIP_Z - 0.016] + [SH_REAR_Z + G_END]
    rows = []
    for z in ztop:
        s = sh_section(z)
        m_out = G_BEND if z < 0.085 else float(np.interp(z, [0.085, SH_CORNER_Z], [G_BEND, 0.012]))   # wider black edge round the peak
        rows.append(panel_row(z, [s["B"], s["M"], s["C"]], m_out, G_CEN, [1]))
    pn = panel(rows)
    def side_len(z):
        s = sh_section(z); return float(np.hypot(*np.subtract(s["B"], s["A"])))
    zend = max(z for z in np.arange(0.0, SH_CORNER_Z, 0.001) if side_len(z) >= G_RIM + G_BEND + 0.006)
    zside = [zend] + [z for z in SH_Z if SH_REAR_Z + G_END < z < zend] + [SH_REAR_Z + G_END]
    rows = []
    for z in zside:
        s = sh_section(z)
        rows.append(panel_row(z, [s["A"], s["B"]], G_RIM, G_BEND, []))
    pn += panel(rows)
    add("head_helmet", pn + [p.mirrored() for p in pn], rigid("head"))

    # ---- half-arrow flash on the rear side of the body, behind and below the shell: vertical rear edge, level
    #      bottom edge, diagonal top edge parallel to the shell's rear-bottom chamfer, point forward
    AR_TIP_Z, AR_TIP_Y, AR_BACK, AR_SLOPE, AR_SAG = 0.0, 1.628, 136.0, 0.60, 0.012
    def zdeg(deg):
        return helm_pt(AR_TIP_Y + 0.02, deg)[2]
    tipdeg = min(np.arange(80, 120, 0.25), key=lambda d: abs(zdeg(d) - AR_TIP_Z))
    degs = list(np.linspace(AR_BACK, tipdeg, 7))
    rows = []
    for deg in degs:
        run = max(0.0, AR_TIP_Z - zdeg(deg)); t = run / (AR_TIP_Z - zdeg(AR_BACK))
        yb, yt = AR_TIP_Y - AR_SAG * t, AR_TIP_Y + 0.005 + run * AR_SLOPE          # blunt 5 mm tip keeps the triangles sound
        rows.append(np.array([helm_pt(y, deg, 0.003) for y in np.linspace(yb, yt, 3)]))
    fl = strip(rows, "accent")
    add("head_helmet", fl + [p.mirrored() for p in fl], rigid("head"))

    # ---- grey ear pieces: boxy headphone-like units with two dark slots, on a short yoke
    ey, ez = 1.566, HZC - 0.012
    ear = box((0.114, ey, ez), (0.024, 0.052, 0.040), "grey")
    ear += box((0.109, ey + 0.034, ez), (0.016, 0.018, 0.024), "grey")
    for dy in (0.012, -0.012):
        ear += box((0.1265, ey + dy, ez), (0.003, 0.013, 0.024), "black")
    add("head_helmet", ear + [p.mirrored() for p in ear], rigid("head"))
    # ---- neck seal
    neck = tube([(0, 1.43, 0.0), (0, 1.50, 0.005)], [(0.066, 0.070), (0.070, 0.074)], X, n=10, tangent=Y, mat="black")
    add("head_helmet", neck, rigid("neck"))


# ------------------------------------------------------------------ torso
TORSO_A = [0, 20, 40, 60, 80, 100, 120, 140, 160, 180, 200, 220, 236, 251, 256, 270, 284, 289, 304, 320, 340]
PIPE_COLS = (13, 16)          # narrow columns 251-256 and 284-289 deg (front is 270): piping down the chest


TORSO_PROF = [(0.875, 0.090, 0.075, 0.000, 2.4),
            (0.920, 0.160, 0.105, -0.004, 2.6),
            (0.980, 0.170, 0.112, -0.006, 2.6),
            (1.040, 0.152, 0.100, -0.002, 2.6),
            (1.110, 0.140, 0.094, 0.000, 2.6),
            (1.200, 0.152, 0.104, 0.002, 2.6),
            (1.270, 0.170, 0.116, 0.004, 2.6),
            (1.350, 0.182, 0.122, 0.004, 2.6),
            (1.410, 0.180, 0.112, 0.000, 2.5),
            (1.455, 0.140, 0.090, -0.004, 2.3),
            (1.475, 0.092, 0.084, -0.002, 2.0)]


def torso_surf(y, deg, out=0.0):
    """Point on the torso surface at height y, deg degrees round from the front towards +X, pushed out along the normal."""
    w, d, zo, p = interp_prof(TORSO_PROF, y)
    sn, cs = np.sin(np.radians(deg)), np.cos(np.radians(deg))
    x = w * np.sign(sn) * abs(sn) ** (2 / p); z = d * np.sign(cs) * abs(cs) ** (2 / p)
    n = unit([np.sign(x) * abs(x / w) ** (p - 1) / w, 0, np.sign(z) * abs(z / d) ** (p - 1) / d])
    return np.array([x, y, z + zo]) + n * out, n


def build_torso():
    prof = TORSO_PROF
    def mf(cen, i, j):
        return "black" if (j in PIPE_COLS and 0.99 < cen[1] < 1.34) else None
    body = tube([(0, y, zo) for y, w, d, zo, p in prof], [(w, d) for y, w, d, zo, p in prof], X, n=len(TORSO_A),
                p=[q[4] for q in prof], tangent=Y, matfn=mf, angles=TORSO_A)
    add("torso", body, torso_w)
    collar = tube([(0, 1.462, 0), (0, 1.492, 0.002), (0, 1.50, 0.002)], [(0.094, 0.090), (0.088, 0.086), (0.076, 0.076)],
                  X, n=12, tangent=Y, mat="suit_white")
    add("torso", collar, rigid("chest"))
    # belt with buckle box (red triangle) and two pouches
    belt = tube([(0, 1.020, -0.003), (0, 1.028, -0.003), (0, 1.068, -0.002), (0, 1.076, -0.002)],
                [(0.150, 0.100), (0.164, 0.112), (0.160, 0.110), (0.146, 0.098)], X, n=16, p=2.6, tangent=Y, mat="navy")
    add("torso", belt, torso_w)
    add("torso", box((0, 1.048, 0.110), (0.090, 0.062, 0.030), "navy"), rigid("hips"))
    add("torso", tube([(0, 1.046, 0.122), (0, 1.046, 0.129)], [(0.017, 0.017)] * 2, X, tangent=Z, angles=[-90, 30, 150],
                      mat="red", smooth=False), rigid("hips"))
    for sx in (1, -1):
        add("torso", box((sx * 0.102, 1.048, 0.096), (0.052, 0.052, 0.030), "navy", rot=rot_axis(Y, sx * 24)), rigid("hips"))
    # chest unit with round badge
    add("torso", box((0, 1.330, 0.130), (0.176, 0.058, 0.038), "navy"), rigid("chest"))
    add("torso", tube([(0, 1.332, 0.140), (0, 1.332, 0.160)], [(0.040, 0.040)] * 2, X, n=12, tangent=Z, mat="navy"),
        rigid("chest"))
    add("torso", tube([(0, 1.332, 0.158), (0, 1.332, 0.165)], [(0.029, 0.029)] * 2, X, n=12, tangent=Z, mat="red"),
        rigid("chest"))
    # harness strap from the chest unit round the left side (hugs the body), and the hose below it
    st = [(28, 1.318, 0.036), (48, 1.288, 0.034), (68, 1.265, 0.031), (90, 1.252, 0.028), (122, 1.256, 0.028)]
    cs = [torso_surf(y, a, 0.007) for a, y, hw in st]
    rings = []
    for k, (a, y, hw) in enumerate(st):
        c, n = cs[k]
        t = unit(cs[min(k + 1, len(st) - 1)][0] - cs[max(k - 1, 0)][0])
        wd = unit(np.cross(n, t))
        rings.append(np.array([c + wd * hw + n * 0.006, c - wd * hw + n * 0.006, c - wd * hw - n * 0.008, c + wd * hw - n * 0.008]))
    add("torso", loft(rings, mat="grey", smooth=False), rigid("chest"))
    hp = [torso_surf(y, a, 0.011)[0] for a, y in ((12, 1.300), (17, 1.225), (40, 1.170), (82, 1.168), (128, 1.200), (152, 1.228))]
    add("torso", tube(hp, [(0.008, 0.008)] * len(hp), Y, n=5, mat="black"), torso_w)
    build_pads()


def build_pads():
    """Shoulder pads: wide yokes from the chest unit over the shoulders to the backpack, flaring to an upswept tip.
    Rigid to the chest so they stay put when the arms move."""
    T = 0.012
    #      y      z      normal(y,z)    x_in   x_out  tip lift  outer skirt
    st = [(1.356, 0.134, (0.15, 0.99), 0.040, 0.084, 0.000, 0.006),
          (1.412, 0.127, (0.38, 0.92), 0.058, 0.168, 0.005, 0.022),
          (1.468, 0.082, (0.80, 0.60), 0.080, 0.256, 0.020, 0.036),
          (1.486, 0.000, (1.00, 0.00), 0.092, 0.300, 0.034, 0.048),
          (1.468, -0.082, (0.80, -0.60), 0.080, 0.256, 0.020, 0.036),
          (1.412, -0.124, (0.38, -0.92), 0.058, 0.160, 0.005, 0.022),
          (1.362, -0.128, (0.15, -0.99), 0.045, 0.100, 0.000, 0.006)]
    fr = [0, 0.05, 0.27, 0.34, 0.56, 0.63, 0.93, 1.0]
    cm = ["black", "squadron", "black", "squadron", "black", "squadron", "black", "suit_white", "suit_white", "black"]
    rings = []
    for y, z, nrm, xi, xo, lift, skirt in st:
        n = unit([0, nrm[0], nrm[1]]); c = np.array([0, y, z])
        top = [c + [xi + f * (xo - xi), 0, 0] + n * lift * f for f in fr]
        rings.append(np.array(top + [top[-1] + [0.010, 0, 0] - n * skirt, top[0] - n * T]))
    pad = loft(rings, matfn=lambda cen, i, j: cm[j] if j >= 0 else "black", smooth=False)
    y, z, nrm, xi, xo, lift, skirt = st[3]
    dot = tube([(xo + 0.003, y + lift - 0.024, 0), (xo + 0.012, y + lift - 0.025, 0)], [(0.014, 0.017)] * 2, Y, n=8,
               tangent=X, mat="red")
    for sx in (1, -1):
        parts = pad + dot
        add("torso", parts if sx > 0 else [p.mirrored() for p in parts], rigid("chest"))


def build_backpack():
    zb = -0.201
    add("backpack", box((0, 1.300, -0.158), (0.200, 0.200, 0.086), "navy"), rigid("chest"))        # main body
    add("backpack", box((0, 1.427, -0.143), (0.140, 0.066, 0.066), "navy"), rigid("chest"))        # top block
    add("backpack", box((0, 1.183, -0.150), (0.120, 0.040, 0.060), "navy"), rigid("chest"))        # lower block
    add("backpack", tube([(0, 1.305, zb), (0, 1.305, zb - 0.014)], [(0.060, 0.060)] * 2, X, n=12, tangent=-Z,
                         mat="black"), rigid("chest"))                                             # round centre plate
    add("backpack", tube([(0.040, 1.440, -0.176), (0.040, 1.440, -0.183)], [(0.016, 0.016)] * 2, X, n=8, tangent=-Z,
                         mat="red"), rigid("chest"))                                               # top light
    for sx in (1, -1):
        noz = tube([(0.070, 1.200, -0.150), (0.088, 1.172, -0.153), (0.104, 1.146, -0.156)],
                   [(0.014, 0.014), (0.017, 0.017), (0.027, 0.027)], Z, n=8, mat="grey")
        add("backpack", noz if sx > 0 else [p.mirrored() for p in noz], rigid("chest"))


# ------------------------------------------------------------------ arms (left, mirrored)
def build_arm():
    #        x      ry     rz
    prof = [(0.140, 0.036, 0.036), (0.168, 0.058, 0.058), (0.200, 0.060, 0.062), (0.240, 0.056, 0.057),
            (0.290, 0.052, 0.053), (0.380, 0.049, 0.050), (0.440, 0.046, 0.047), (0.470, 0.045, 0.045),
            (0.496, 0.046, 0.047),
            # flared forearm gauntlet: black rim just below the elbow, striped patch near the wrist
            (0.498, 0.055, 0.056), (0.508, 0.055, 0.056), (0.598, 0.060, 0.061), (0.605, 0.0603, 0.0613),
            (0.623, 0.061, 0.062), (0.630, 0.0613, 0.0623), (0.648, 0.062, 0.063), (0.655, 0.0623, 0.0633),
            (0.668, 0.063, 0.064), (0.668, 0.052, 0.053), (0.640, 0.040, 0.042)]
    seg = ["suit_white"] * (len(prof) - 1)
    seg[9] = "black"; seg[17] = seg[18] = "black"
    patch = {11: "black", 12: "squadron", 13: "black", 14: "squadron", 15: "black"}
    def mf(cen, i, j):
        if j in (0, 13) and i in patch:       # the two top-facing columns (+Y in T-pose = outside of the forearm)
            return patch[i]
        return None
    parts = tube([(x, ARM_Y, 0) for x, a, b in prof], [(a, b) for x, a, b in prof], Y, n=14, tangent=X, seg_mats=seg,
                 matfn=mf, cap_mats=(None, "black"))
    parts += tube([(0.560, ARM_Y + 0.054, 0), (0.560, ARM_Y + 0.062, 0)], [(0.009, 0.009)] * 2, X, n=6, tangent=Y,
                  mat="red")
    add_lr("arm", parts, arm_w)


def build_glove():
    hy = HAND_Y
    parts = []
    # wrist (emerges from the gauntlet) + squarish palm. u = Y (thickness), v = Z (width)
    wprof = [(0.640, 0.036, 0.040), (0.705, 0.036, 0.041), (0.722, 0.030, 0.038)]
    parts += tube([(x, ARM_Y, 0) for x, a, b in wprof], [(a, b) for x, a, b in wprof], Y, n=10, tangent=X)
    pprof = [(0.712, 0.024, 0.034), (0.740, 0.027, 0.047), (0.790, 0.025, 0.053), (0.826, 0.021, 0.051), (0.840, 0.014, 0.047)]
    parts += tube([(x, hy, 0.002) for x, a, b in pprof], [(a, b) for x, a, b in pprof], Y, n=10, p=3.2, tangent=X)
    add_lr("glove", parts, arm_w)
    # fingers: relaxed curl, chunky; skinned to fingers_1 / fingers_2
    fingers = [(0.037, 0.088, 0.0135), (0.0125, 0.098, 0.0140), (-0.0120, 0.091, 0.0135), (-0.0355, 0.072, 0.0125)]
    for z, L, r in fingers:
        base = np.array([0.822, hy - 0.002, z + 0.002])
        pts = [base]
        for frac, ang in ((0.46, -4), (0.32, -15), (0.26, -28)):
            a = np.radians(ang)
            pts.append(pts[-1] + L * frac * np.array([np.cos(a), np.sin(a), 0]))
        a = np.radians(-28)
        pts.append(pts[-1] + 0.007 * np.array([np.cos(a), np.sin(a), 0]))
        radii = [(r, r), (r * 0.98, r * 0.98), (r * 0.92, r * 0.92), (r * 0.82, r * 0.82), (r * 0.45, r * 0.45)]
        fp = tube(pts, radii, Y, n=6, round_caps=(False, True))
        k2 = pts[1][0]
        add("glove_L", fp, finger_w("L", k2)); add("glove_R", [p.mirrored() for p in fp], finger_w("R", k2))
    d1 = unit([0.50, -0.22, 0.84]); d2 = unit([0.80, -0.30, 0.52])
    tb = THUMB_BASE
    tp = [tb - d1 * 0.008, tb + d1 * 0.040, tb + d1 * 0.040 + d2 * 0.032, tb + d1 * 0.040 + d2 * 0.039]
    th = tube(tp, [(0.0165, 0.0165), (0.0150, 0.0150), (0.0125, 0.0125), (0.006, 0.006)], Y, n=6, round_caps=(False, True))
    add("glove_L", th, thumb_w("L", d1)); add("glove_R", [p.mirrored() for p in th], thumb_w("R", d1))


# ------------------------------------------------------------------ legs (left, mirrored)
LEG_A = [0, 32, 64, 86, 104, 111, 138, 170, 205, 240, 270, 300, 330]     # front is 90; column 104-111 = piping


def build_leg():
    prof = [(0.965, 0.070, 0.075, 0.000), (0.900, 0.086, 0.096, -0.004), (0.800, 0.081, 0.090, -0.002),
            (0.640, 0.067, 0.073, 0.000), (0.550, 0.058, 0.062, 0.002), (0.500, 0.057, 0.060, 0.000),
            (0.445, 0.053, 0.057, -0.004)]
    parts = tube([(LEG_X, y, zo) for y, a, b, zo in prof], [(a, b) for y, a, b, zo in prof], X, n=len(LEG_A),
                 tangent=-Y, angles=LEG_A, matfn=lambda cen, i, j: "black" if j == 4 else None)
    add_lr("leg", parts, leg_w)


def build_boot():
    # ---- tall bell-shaped boot: black top band, V piping line on the shin, hem arched up at the front
    bell = [(0.480, 0.061, 0.065, -0.002), (0.400, 0.064, 0.071, -0.004), (0.250, 0.079, 0.092, -0.008),
            (0.120, 0.091, 0.112, -0.012), (0.060, 0.093, 0.116, -0.014)]
    bell = sorted(bell)
    ang = np.radians(np.arange(12) * 30.0)                      # front (+Z) is index 3
    front = np.maximum(0, 1 - np.abs(np.degrees(ang) - 90) / 75)
    def bring(y0, dip=0.0, grow=0.0, scale=1.0, arch=0.0):
        pts = []
        for a, f in zip(ang, front):
            y = y0 - dip * f + arch * max(0.0, np.sin(a)) ** 2
            rx, rz, zo = interp_prof(bell, y)
            pts.append([LEG_X + (rx + grow) * scale * np.cos(a), y, zo + (rz + grow) * scale * np.sin(a)])
        return np.array(pts)
    rings = [bring(0.480, scale=0.9), bring(0.478, grow=0.004), bring(0.458, grow=0.004), bring(0.455),
             bring(0.440, dip=0.105), bring(0.426, dip=0.105), bring(0.290), bring(0.180),
             bring(0.078, arch=0.078), bring(0.078, arch=0.078, scale=0.86), bring(0.150, arch=0.03, scale=0.50)]
    seg = ["black", "black", "suit_white", "suit_white", "black", "suit_white", "suit_white", "suit_white", "black", "black"]
    shaft = loft(rings, seg_mats=seg, cap_mats=("black", "black"),
                 matfn=lambda cen, i, j: "suit_white" if (i == 4 and not 0 <= j <= 5) else None)   # V line on the front only
    for y in (0.365, 0.255):                                    # red dots on the outside of the boot
        rx = interp_prof(bell, y)[0]
        shaft += tube([(LEG_X + rx - 0.004, y, -0.005), (LEG_X + rx + 0.008, y, -0.005)], [(0.011, 0.011)] * 2, Y, n=6,
                      tangent=X, mat="red")
    add_lr("boot", shaft, lambda s: rigid("lower_leg_" + s))
    ankle = tube([(LEG_X, 0.200, -0.006), (LEG_X, 0.060, -0.004)], [(0.044, 0.050), (0.046, 0.054)], X, n=8, tangent=-Y,
                 mat="black")
    add_lr("boot", ankle, leg_w)
    # ---- foot: white, black sole, yellow/black striped toe band, white toe tip
    fprof = [(-0.088, 0.040, 0.040), (-0.060, 0.054, 0.054), (0.020, 0.056, 0.060), (0.100, 0.058, 0.046),
             (0.170, 0.054, 0.036), (0.208, 0.038, 0.026)]
    zs = [-0.088, -0.060, 0.020, 0.092, 0.099, 0.117, 0.123, 0.141, 0.147, 0.165, 0.172, 0.190, 0.208]
    seg = ["suit_white"] * 3 + ["black", "squadron", "black", "squadron", "black", "squadron", "black"] + ["suit_white"] * 2
    fp = [(z,) + tuple(interp_prof(fprof, z)) for z in zs]
    foot = tube([(LEG_X, h, z) for z, w, h in fp], [(w, h) for z, w, h in fp], X, n=12, p=3.5, tangent=Z, seg_mats=seg,
                matfn=lambda cen, i, j: "black" if cen[1] < 0.022 else None)
    foot += box((LEG_X, 0.012, -0.055), (0.100, 0.024, 0.075), "black")       # heel block
    add_lr("boot", foot, lambda s: rigid("foot_" + s))


build_helmet(); build_torso(); build_backpack(); build_arm(); build_glove(); build_leg(); build_boot()

# ------------------------------------------------------------------ assemble primitives
def prim_arrays(items, mat):
    P, N, W = [], [], []
    I = []
    base = 0
    for part, wfn in items:
        sel = [i for i, m in enumerate(part.mats) if m == mat]
        if not sel:
            continue
        F = part.F[sel]
        tri = part.V[F]                                   # (m,3,3)
        fn = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0])
        keep = np.linalg.norm(fn, axis=1) > 1e-12         # drop degenerate (flat-base clamp etc.)
        F, tri, fn = F[keep], tri[keep], fn[keep]
        if len(F) == 0:
            continue
        if part.smooth:
            used, inv = np.unique(F, return_inverse=True)
            inv = inv.reshape(F.shape)
            vn = np.zeros((len(used), 3))
            for c in range(3):
                np.add.at(vn, inv[:, c], fn)              # area weighted
            ln = np.linalg.norm(vn, axis=1, keepdims=True); ln[ln < 1e-12] = 1
            pos = part.V[used]; nor = vn / ln; idx = inv
        else:
            pos = tri.reshape(-1, 3)
            nor = np.repeat(fn / np.linalg.norm(fn, axis=1, keepdims=True), 3, axis=0)
            idx = np.arange(len(pos)).reshape(-1, 3)
        P.append(pos); N.append(nor); I.append(idx + base); base += len(pos)
        W += [wfn(p) for p in pos]
    if not P:
        return None
    P = np.vstack(P).astype(np.float32); N = np.vstack(N).astype(np.float32); I = np.vstack(I)
    J = np.zeros((len(P), 4), np.uint8); Wt = np.zeros((len(P), 4), np.float32)
    for i, w in enumerate(W):
        it = sorted(((v, k) for k, v in w.items() if v > 1e-4), reverse=True)[:4]
        tot = sum(v for v, k in it)
        for c, (v, k) in enumerate(it):
            J[i, c] = JIDX[k]; Wt[i, c] = v / tot
    return P, N, J, Wt, I


blob = bytearray()
bufferViews, accessors = [], []
CT = {np.dtype(np.float32): 5126, np.dtype(np.uint16): 5123, np.dtype(np.uint8): 5121, np.dtype(np.uint32): 5125}


def push(arr, typ, target=None, minmax=False):
    arr = np.ascontiguousarray(arr)
    while len(blob) % 4:
        blob.append(0)
    bv = {"buffer": 0, "byteOffset": len(blob), "byteLength": arr.nbytes}
    if target:
        bv["target"] = target
    blob.extend(arr.tobytes())
    bufferViews.append(bv)
    acc = {"bufferView": len(bufferViews) - 1, "componentType": CT[arr.dtype], "count": int(arr.shape[0]), "type": typ}
    if minmax:
        acc["min"] = [float(v) for v in arr.min(axis=0)]; acc["max"] = [float(v) for v in arr.max(axis=0)]
    accessors.append(acc)
    return len(accessors) - 1


nodes, meshes = [], []
# joints first
for name, parent, pos in JOINTS:
    pp = np.zeros(3) if parent is None else np.array(JOINTS[JIDX[parent]][2], float)
    nodes.append({"name": name, "translation": [float(v) for v in (np.array(pos, float) - pp)]})
for name, parent, pos in JOINTS:
    if parent is not None:
        nodes[JIDX[parent]].setdefault("children", []).append(JIDX[name])
ibm = np.zeros((len(JOINTS), 4, 4), np.float32)
for i, (name, parent, pos) in enumerate(JOINTS):
    m = np.eye(4, dtype=np.float32); m[3, :3] = -np.array(pos, np.float32)   # column-major: translation in last column
    ibm[i] = m
ibm_acc = push(ibm.reshape(-1, 16), "MAT4")
skins = [{"name": "pilot_rig", "joints": list(range(len(JOINTS))), "skeleton": 0, "inverseBindMatrices": ibm_acc}]

total_tris = 0
stats = {}
scene_nodes = [0]
ORDER = ["head_helmet", "torso", "backpack", "arm_L", "arm_R", "glove_L", "glove_R", "leg_L", "leg_R", "boot_L", "boot_R"]
assert set(ORDER) == set(GROUPS), set(GROUPS) ^ set(ORDER)
for g in ORDER:
    prims = []; gt = 0
    for mi, mat in enumerate(MAT_ORDER):
        r = prim_arrays(GROUPS[g], mat)
        if r is None:
            continue
        P, N, J, Wt, I = r
        prims.append({"attributes": {"POSITION": push(P, "VEC3", 34962, True), "NORMAL": push(N, "VEC3", 34962),
                                     "JOINTS_0": push(J, "VEC4", 34962), "WEIGHTS_0": push(Wt, "VEC4", 34962)},
                      "indices": push(I.astype(np.uint16).reshape(-1), "SCALAR", 34963), "material": mi, "mode": 4})
        gt += len(I)
    meshes.append({"name": g, "primitives": prims})
    nodes.append({"name": g, "mesh": len(meshes) - 1, "skin": 0})
    scene_nodes.append(len(nodes) - 1)
    stats[g] = gt; total_tris += gt

materials = [{"name": n, "pbrMetallicRoughness": {"baseColorFactor": list(c), "metallicFactor": m, "roughnessFactor": r}}
             for n, (c, m, r) in MATERIALS.items()]
while len(blob) % 4:
    blob.append(0)
gltf = {"asset": {"version": "2.0", "generator": "build_pilot_v4.py (procedural)"},
        "scene": 0, "scenes": [{"name": "pilot_v4", "nodes": scene_nodes}],
        "nodes": nodes, "meshes": meshes, "skins": skins, "materials": materials,
        "accessors": accessors, "bufferViews": bufferViews, "buffers": [{"byteLength": len(blob)}]}
js = json.dumps(gltf, separators=(",", ":")).encode()
js += b" " * ((4 - len(js) % 4) % 4)
with open(OUT, "wb") as f:
    f.write(struct.pack("<4sII", b"glTF", 2, 12 + 8 + len(js) + 8 + len(blob)))
    f.write(struct.pack("<I4s", len(js), b"JSON")); f.write(js)
    f.write(struct.pack("<I4s", len(blob), b"BIN\x00")); f.write(blob)
print("wrote", OUT, "bytes", 28 + len(js) + len(blob))
print("triangles", total_tris, stats)
print("primitives", sum(len(m["primitives"]) for m in meshes), "materials", len(materials), "joints", len(JOINTS))
