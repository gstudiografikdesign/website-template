"""AETHER 01, procedural vehicle generator.

Run:   python3 tools/blender/build_vehicle.py [--preview DIR] [--no-bake]
Needs: Python 3.13, pip install bpy scipy numpy

Coordinates while modelling: +X front, +Y left, +Z up, metres. The glTF exporter
converts to Y-up, so in three.js the car faces +X and its left side is at -Z.

Node naming contract: <group>__<part>__<material>[_L|_R]
see src/vehicle/vehicle.config.ts for the mapping to materials and animation.
"""
import os, sys, math
import numpy as np
import bpy
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from meshkit import *  # noqa

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
RAW = os.path.join(ROOT, "tools", "blender", "out", "aether01.raw.glb")
ARGS = sys.argv[1:]

FX, RX = 1.38, -1.38                 # axle positions
FR, RR = 0.345, 0.365                # tyre radii
FAR, RAR = 0.388, 0.408              # wheel arch radii
FW, RW = 0.265, 0.325                # tyre widths
FY, RY = 0.985, 1.005                # outer wheel face

# ───────────────────────── master body surface ─────────────────────────
X = [2.30, 2.12, 1.82, 1.38, 0.95, 0.45, 0.0, -0.5, -0.95, -1.40, -1.80, -2.15, -2.32]
DX = np.zeros((13, 8))
DX[0] = [0, -.012, -.05, -.13, -.24, -.31, -.355, -.375]
DX[1] = [0, -.01, -.03, -.08, -.15, -.20, -.235, -.245]
DX[2] = [0, 0, 0, -.01, -.03, -.05, -.05, -.05]
DX[11] = [0, 0, 0, .01, .03, .05, .06, .06]
DX[12] = [0, 0, .01, .04, .09, .13, .15, .15]
Yc = np.array([
    # nose                                                               tail
    [0.0] * 13,
    [.32, .32, .32, .32, .32, .32, .32, .32, .32, .32, .32, .32, .32],
    [.58, .58, .58, .58, .57, .56, .56, .57, .58, .60, .60, .60, .59],
    [.77, .79, .81, .82, .79, .75, .75, .78, .83, .86, .85, .82, .79],
    [.88, .92, .965, .985, .93, .885, .885, .925, .995, 1.02, 1.00, .95, .91],
    [.91, .955, .995, 1.015, .975, .945, .94, .965, 1.03, 1.055, 1.035, .98, .935],
    [.915, .955, .985, .995, .905, .835, .83, .885, .985, 1.02, 1.00, .945, .895],
    [.92, .955, .975, .985, .955, .945, .945, .955, .975, .99, .96, .90, .85],
])
Zc = np.array([
    [.455, .515, .585, .645, .690, .720, .740, .780, .825, .850, .845, .835, .850],
    [.455, .515, .585, .645, .690, .720, .740, .780, .825, .850, .845, .835, .850],
    [.450, .505, .590, .675, .700, .700, .715, .770, .845, .885, .865, .840, .850],
    [.440, .520, .690, .845, .800, .690, .690, .790, .940, 1.00, .935, .860, .848],
    [.425, .490, .620, .755, .700, .610, .615, .705, .835, .885, .845, .805, .812],
    [.390, .430, .490, .555, .520, .470, .480, .535, .620, .665, .665, .690, .710],
    [.250, .270, .300, .330, .320, .300, .300, .330, .380, .420, .450, .490, .520],
    [.115, .115, .115, .120, .120, .120, .120, .125, .140, .170, .230, .320, .370],
])
ctrl = np.stack([np.array(X)[:, None] + DX, Yc.T, Zc.T], -1)
S = BSurf(ctrl)

NU, NV = 601, 401
_u, _v = np.linspace(0, 1, NU), np.linspace(0, 1, NV)
TAB = S(_u[:, None], _v[None])


def u_at(x, v):
    """Solve u for a longitudinal position at parameter v."""
    x, v = np.broadcast_arrays(np.asarray(x, float), np.abs(np.asarray(v, float)))
    out = np.empty(x.shape)
    for k in np.ndindex(x.shape):
        jf = v[k] * (NV - 1); j = min(int(jf), NV - 2); f = jf - j
        col = TAB[:, j, 0] * (1 - f) + TAB[:, j + 1, 0] * f
        out[k] = np.interp(-x[k], -col, _u)
    return out


def _row(u):
    uf = np.clip(u, 0, 1) * (NU - 1); i = min(int(uf), NU - 2); f = uf - i
    return TAB[i] * (1 - f) + TAB[i + 1] * f


def v_at_y(u, y):
    """Solve v for a lateral position on the upper surface (above the shoulder)."""
    r = _row(u); k = int(np.argmax(r[:, 1] > .9)) or NV
    return np.interp(y, r[:k, 1], _v[:k])


def v_at_z(u, z):
    r = _row(u); k = int(.55 * NV)
    return np.interp(-z, -r[k:, 2], _v[k:])


# canopy plan and side profile
CX0, CX1 = 1.06, -1.86


def belt_y(x):
    x = np.asarray(x, float)
    f = .635 * np.sqrt(np.clip(1 - ((x - .10) / (CX0 - .10)) ** 2, 0, 1))
    t = np.clip((.10 - x) / (.10 - CX1), 0, 1)
    b = .635 * (1 - t ** 2.3) ** .85
    return np.where(x > .10, f, b)


from scipy.interpolate import CubicSpline, PchipInterpolator
_rx = np.array([CX1, -1.5, -1.1, -.7, -.35, -.05, .25, .55, .82, CX0])
_rz = np.array([.846, .905, .985, 1.050, 1.088, 1.092, 1.045, .935, .800, .676])
roof_z = CubicSpline(_rx, _rz)


def belt_v(x):
    u = float(u_at(x, 0.3))
    return v_at_y(u, float(belt_y(x)))


def canopy(x, w):
    """Teardrop greenhouse. w = 0 roof centre, |w| = 1 beltline."""
    x, w = np.broadcast_arrays(np.asarray(x, float), np.asarray(w, float))
    P = np.empty(x.shape + (3,))
    cache = {}
    for k in np.ndindex(x.shape):
        xx = round(float(x[k]), 6)
        if xx not in cache:
            yb = float(belt_y(xx))
            u = float(u_at(xx, .3)); zb = float(S(np.array([u]), np.array([v_at_y(u, yb)]))[0, 2]) - .004
            cache[xx] = (yb, zb, max(float(roof_z(xx)), zb + .001))
        yb, zb, zr = cache[xx]
        h = zr - zb
        t = abs(w[k])
        a = np.array([[0, zr], [yb * .54, zr], [yb * .84, zb + .64 * h], [yb, zb]])
        c = (1 - t) ** 3 * a[0] + 3 * (1 - t) ** 2 * t * a[1] + 3 * (1 - t) * t * t * a[2] + t ** 3 * a[3]
        P[k] = (xx, c[0] * (1 if w[k] >= 0 else -1), c[1])
    return P


def canopy_n(x, w, e=.006):
    x, w = np.broadcast_arrays(np.asarray(x, float), np.asarray(w, float))
    a = np.abs(w)
    Sx = canopy(np.clip(x + e, CX1, CX0 - .002), a) - canopy(np.clip(x - e, CX1, CX0), a)
    Sw = canopy(x, np.clip(a + e, 0, 1)) - canopy(x, np.clip(a - e, 0, 1))
    N = unit(np.cross(Sx, Sw))
    N[..., 1] = np.where(a < 1e-6, 0, np.abs(N[..., 1]) * np.where(w < 0, -1, 1))
    N[..., 2] = np.abs(N[..., 2])
    return unit(N)


# ───────────────────────── panel builder ─────────────────────────
GAP, LIP = .0028, .0045


def panel(U, V, lips="", surf=None, normal=None, depth=.022, off=None):
    """Grid of surface parameters -> panel with rolled edges on the named sides.

    U, V   (n, m) parameter grids.   lips  any of 'n0 n1 m0 m1'.
    off    optional (n, m) displacement along the normal.
    """
    surf = surf or S; normal = normal or S.normal
    P, N = surf(U, V), normal(U, V)
    if off is not None:
        P = P + N * off[..., None]
        g = grid_normals(P)
        g *= np.sign(np.einsum("ijk,ijk->ij", g, N))[..., None]
        N = g
    pull = GAP + LIP
    lips = lips.split()
    edge = {"n0": (np.s_[0], np.s_[1]), "n1": (np.s_[-1], np.s_[-2]), "m0": (np.s_[:, 0], np.s_[:, 1]), "m1": (np.s_[:, -1], np.s_[:, -2])}
    T = {}
    for k in lips:
        e, i = edge[k]
        d = P[e] - P[i]
        d = d - N[e] * np.einsum("ij,ij->i", d, N[e])[:, None]
        # use the true in-surface perpendicular of the edge, not the grid direction
        along = unit(np.gradient(P[e], axis=0))
        q = np.cross(N[e], along); q *= np.sign(np.einsum("ij,ij->i", q, d))[:, None]
        T[k] = unit(q)
    for k in lips:
        e, _ = edge[k]
        P[e] = P[e] - T[k] * pull
    p, n, uv, f = sheet(P, flip=False, normals=N)
    fn = np.cross(p[f[:, 2]] - p[f[:, 0]], p[f[:, 3]] - p[f[:, 1]])
    if np.einsum("ij,ij->i", fn, n[f].mean(1)).sum() < 0:      # majority vote, robust at degenerate corners
        f = f[:, ::-1]
    out = [(p, n, uv, f)]
    for k in lips:
        e, _ = edge[k]
        p, n, t = P[e], N[e], T[k]
        r = LIP; q = math.sqrt(.5)
        rows = np.stack([p, p + t * r * q - n * r * (1 - q), p + t * r - n * r, p + t * r - n * depth])
        nrm = np.stack([n, unit(n + t), t, t])
        a, b, c, f = sheet(rows, normals=nrm)
        i = f[len(f) // 2]
        if np.dot(np.cross(a[i[1]] - a[i[0]], a[i[3]] - a[i[0]]), b[i].mean(0)) < 0:
            f = f[:, ::-1]
        out.append((a, b, c, f))
    return join(out)


def both(prim):
    return [prim, mirror(prim)]


def lerp_grid(a, b, m):
    t = np.linspace(0, 1, m)
    return np.asarray(a)[:, None] * (1 - t) + np.asarray(b)[:, None] * t


OBJ = {}


def put(name, *prims, pivot=None):
    p = OBJ.setdefault(name, {"part": Part(), "pivot": pivot})
    for x in prims:
        if isinstance(x, list):
            for y in x: p["part"].add(y)
        else:
            p["part"].add(x)


def side(name, prim):
    """Store a left hand primitive and its mirror as _L and _R objects."""
    put(name + "_L", prim); put(name + "_R", mirror(prim))


# ───────────────────────── exterior panels ─────────────────────────
V_H = .335                                   # hood / fender shut line
V_SILL = .945


def arch_v(u, xc, zc, R):
    r = _row(u); k0 = int(.40 * NV)
    d = (r[k0:, 0] - xc) ** 2 + (r[k0:, 2] - zc) ** 2 - R * R
    i = int(np.argmax(d < 0))
    if d[i] >= 0:
        return None
    if i == 0:
        return _v[k0]
    f = d[i - 1] / (d[i - 1] - d[i])
    return _v[k0 + i - 1] + f * (_v[1])


def arch_u(v, xc, zc, R, sgn):
    """Front (sgn=+1) or rear (-1) vertical edge of the arch opening for v below the axle."""
    return u_at(xc + sgn * R, v)


def arch_patch(v_top, xc, zc, R, n, m, lips, off=None):
    """Body side above a wheel opening."""
    va = .72
    for _ in range(12):
        ue = float(arch_u(va, xc, zc, R, 1)); va = float(v_at_z(ue, zc))
    vb = .72
    for _ in range(12):
        ur = float(arch_u(vb, xc, zc, R, -1)); vb = float(v_at_z(ur, zc))
    th = np.linspace(0, np.pi, n)
    us = (ue + ur) / 2 - (ur - ue) / 2 * np.cos(th)
    vl = np.empty(n); vl[0], vl[-1] = va, vb
    for i in range(1, n - 1):
        a = arch_v(us[i], xc, zc, R); vl[i] = a if a is not None else (va if i < n / 2 else vb)
    vt = v_top(us) if callable(v_top) else np.full(n, v_top)
    U = np.repeat(us[:, None], m, 1); V = lerp_grid(vt, vl, m)
    return (ue, va), (ur, vb), U, V


def arch_flare(U, V, w=.016):
    """Slight outward flare toward the wheel opening."""
    m = U.shape[1]
    t = np.linspace(0, 1, m)
    return np.repeat((w * np.clip((t - .72) / .28, 0, 1) ** 2)[None], U.shape[0], 0)


u_nose = lambda v: u_at(2.055, 0) + 0 * np.asarray(v)
UN = float(u_at(2.09, 0.0))
X_D1, X_D2 = .70, -.60                      # door shut lines at the belt


def belt_u_front(v):
    """u where the canopy outline crosses surface parameter v, front half."""
    xs = np.linspace(CX0, .12, 160)
    vs = np.array([belt_v(x) for x in xs])
    return u_at(np.interp(v, vs, xs), .3)


def belt_u_rear(v):
    xs = np.linspace(CX1, -.05, 160)
    vs = np.array([belt_v(x) for x in xs])
    return u_at(np.interp(v, vs, xs), .3)


# nose cap, full width
v = np.concatenate([-np.linspace(1, 0, 60)[:-1], np.linspace(0, 1, 60)])
U = lerp_grid(np.zeros(len(v)), np.full(len(v), UN), 12); V = np.repeat(v[:, None], 12, 1)
put("body__nose__paint", panel(U, V, "m1"))

# hood
v = np.linspace(-V_H, V_H, 61)
ub = belt_u_front(np.abs(v))
U = lerp_grid(np.full(61, UN), ub, 64); V = np.repeat(v[:, None], 64, 1)
xs = S(U, V)[..., 0]
# two sculpted channels that release air ahead of the windscreen
ch = np.exp(-((np.abs(V) - .175) / .055) ** 2) * np.clip((U - UN) / (ub[:, None] - UN), 0, 1) ** 1.6
put("body__hood__paint", panel(U, V, "n0 n1 m0 m1", off=-.020 * ch))

# front fender
(ue, va), (ur, vb), U, V = arch_patch(V_H, FX, FR, FAR, 57, 30, "")
put_f = [panel(U, V, "m0 m1", off=arch_flare(U, V), depth=.035)]
va_ = lerp_grid([V_H], [1.0], 40)[0]
uf = np.where(va_ < va, ue, u_at(FX + FAR, va_))
put_f.append(panel(lerp_grid(np.full(40, UN), uf, 12).T, np.repeat(va_[None], 12, 0), "n0 m0 m1"))
# trailing part: opens progressively into the side channel
xr = X_D1 + .015 + .105 * np.clip((va_ - .42) / .35, 0, 1) ** 1.5
ur_ = np.where(va_ < vb, ur, u_at(FX - FAR, va_))
put_f.append(panel(lerp_grid(ur_, u_at(xr, va_), 14).T, np.repeat(va_[None], 14, 0), "n1 m0 m1"))
# the wheel edge of front and rear parts
side("body__fender__paint", join(put_f))

# door
vd = np.linspace(0, 1, 46)
xd1 = X_D1 - .055 * vd ** 1.5
xd2 = X_D2 + .02 + .10 * np.sin(vd * np.pi) * .6
nU = 60
U = np.empty((nU, 46)); V = np.empty((nU, 46))
for i, t in enumerate(np.linspace(0, 1, nU)):
    xm = xd1 * (1 - t) + xd2 * t
    vb_ = belt_v(xm[0]) if belt_y(xm[0]) > 0 else 0
    V[i] = np.linspace(max(vb_, V_H if xm[0] > .6 else 0), V_SILL, 46)
    U[i] = u_at(xm, V[i])
put_d = panel(U, V, "n0 n1 m0 m1")
side("body__door__paint", put_d)

# rear quarter with floating intake blade
def q_top(us):
    xs = S(us, np.full(len(us), .3))[..., 0]
    return np.maximum([belt_v(x) for x in xs], .27 + 0 * xs)

def blade(U, V):
    x = S(U, V)[..., 0]
    a = np.clip((x + 1.02) / .42, 0, 1) ** 1.8
    b = np.exp(-(((V - .62) / .17) ** 4))
    return .075 * a * b

(ue, va), (ur, vb), U, V = arch_patch(q_top, RX, RR, RAR, 65, 36, "")
Q = [panel(U, V, "m0 m1", off=arch_flare(U, V, .02) + blade(U, V), depth=.035)]
n = 46; s = np.linspace(0, 1, n)
nU = 22
U = np.empty((nU, n)); V = np.empty((nU, n))
for i, t in enumerate(np.linspace(0, 1, nU)):
    # start line leans back toward the sill, end line is the wheel opening
    for _ in range(1):
        x0 = X_D2 - .012 + .10 * np.sin(s * np.pi) * .6 + .02
    vt = max(belt_v(X_D2 + (S(np.array([ue]), np.array([.3]))[0, 0] - X_D2) * t), .27)
    vv = vt + (1 - vt) * s
    ub_ = np.where(vv < va, ue, u_at(RX + RAR, vv))
    ua_ = u_at(x0 - .004, vv)
    U[i] = ua_ * (1 - t) + ub_ * t; V[i] = vv
Q.append(panel(U, V, "n0 m0 m1", off=blade(U, V)))
uT = float(u_at(-2.19, 0.0))
vt = np.linspace(.27, 1, n)
ua_ = np.where(vt < vb, ur, u_at(RX - RAR, vt))
U = lerp_grid(ua_, np.full(n, uT), 16).T; V = np.repeat(vt[None], 16, 0)
Q.append(panel(U, V, "n1 m0 m1"))
side("body__quarter__paint", join(Q))

# rear deck between the quarters, behind the canopy tail
v = np.linspace(-.27, .27, 49)
U = lerp_grid(belt_u_rear(np.abs(v)), np.full(49, uT), 40); V = np.repeat(v[:, None], 40, 1)
put("body__deck__paint", panel(U, V, "n0 n1 m0 m1"))

# tail cap
v = np.concatenate([-np.linspace(1, 0, 60)[:-1], np.linspace(0, 1, 60)])
U = lerp_grid(np.full(len(v), uT), np.ones(len(v)), 10); V = np.repeat(v[:, None], 10, 1)
put("body__tail__paint", panel(U, V, "m0"))

# recessed carbon side skirt below the door
vv = np.linspace(V_SILL - .03, 1, 10)
side("body__skirt__carbon", panel(lerp_grid(u_at(FX - FAR - .10, vv), u_at(-.72, vv), 60).T, np.repeat(vv[None], 60, 0), "", off=np.full((60, 10), -.012)))

# sill blades
xs = np.linspace(FX - FAR - .02, RX + RAR + .02, 60)
prof = rrect(.05, .035, .012)
pth = np.array([[x, S(np.array([float(u_at(x, .97))]), np.array([.97]))[0, 1] + .018 - .05 * np.clip((x - .8) / .3, 0, 1) ** 2, .112] for x in xs])
side("body__sill__carbon", sweep(pth, rrect(.085, .024, .010), scale=np.stack([1 + 0 * xs, 1 + 0 * xs], -1)))

# dark inner skin that closes every shut line and backs the air channels
IN = -.040
def inner(U, V, o=IN):
    P = S(U, V) + S.normal(U, V) * o
    G = P; N = S.normal(U, V)
    p, nn, uv, f = sheet(G, normals=N)
    i = f[len(f) // 2]
    if np.dot(np.cross(p[i[1]] - p[i[0]], p[i[3]] - p[i[0]]), nn[i].mean(0)) < 0: f = f[:, ::-1]
    return p, nn, uv, f

v = np.linspace(-V_H - .03, V_H + .03, 41)
U = lerp_grid(np.full(41, .02), belt_u_front(np.clip(np.abs(v), 0, V_H + .03)) - .002, 30)
put("body__inner__black", inner(U, np.repeat(v[:, None], 30, 1), -.060))
vv = np.linspace(.33, 1, 24)
ii = [inner(lerp_grid(u_at(1.02, vv), u_at(-1.0, vv), 40).T, np.repeat(vv[None], 40, 0))]
(ue, va), (ur, vb), U, V = arch_patch(V_H - .02, FX, FR, FAR + .02, 41, 12, "")
ii.append(inner(U, V, -.03))
(ue2, va2), (ur2, vb2), U, V = arch_patch(.24, RX, RR, RAR + .02, 41, 12, "")
ii.append(inner(U, V, -.03))
ii.append(inner(lerp_grid(np.full(24, .02), u_at(FX + FAR, vv), 10).T, np.repeat(vv[None], 10, 0), -.03))
ii.append(inner(lerp_grid(u_at(RX - RAR, vv), np.full(24, .985), 10).T, np.repeat(vv[None], 10, 0), -.03))
for p in ii: put("body__inner__black", both(p))
v = np.linspace(-.30, .30, 31)
U = lerp_grid(belt_u_rear(np.abs(v)), np.full(31, .985), 20)
put("body__inner__black", inner(U, np.repeat(v[:, None], 20, 1), -.03))

# wheel housings
def liner(xc, zc, R, y0, y1):
    return lathe([(R, y1), (R, y0 + .02), (R - .02, y0), (.10, y0)], 48, "y", (xc, 0, zc), -.35, np.pi + .35)
side("body__liner__black", liner(FX, FR, FAR + .012, .60, .955))
side("body__liner__black", liner(RX, RR, RAR + .012, .58, .985))
for k in ("body__liner__black_L", "body__liner__black_R"):       # visible from inside the arch
    pr = OBJ[k]["part"]
    for i in range(len(pr.F)):
        pr.F[i] = pr.F[i][:, ::-1]; pr.N[i] = -pr.N[i]

# ───────────────────────── front fascia ─────────────────────────
def edge_curve(vs, end=0.0):
    P = S(np.full(len(vs), end), vs); return P

vs = np.concatenate([-np.linspace(.94, 0, 48)[:-1], np.linspace(0, .94, 48)])
E = edge_curve(vs, 0.0)
def fascia_rows(E, rows, sx=1):
    """rows of (dx, dz_abs or None, dz, inset_y)"""
    out = []
    for dx, zabs, dz, iy in rows:
        p = E.copy()
        p[:, 0] -= sx * dx
        p[:, 1] *= (1 - iy)
        z = E[:, 2] + dz
        if zabs is not None:
            f = np.clip((E[:, 2] - .115) / (.455 - .115), 0, 1)
            z = .115 + (zabs - .115) * f
        p[:, 2] = z
        out.append(p)
    return np.stack(out)

R = fascia_rows(E, [(0, None, 0, 0), (.004, .447, 0, .002), (.012, .442, 0, .006), (.05, .438, 0, .02)])
put("body__noseEdge__paint", sheet(R, flip=False))
R = fascia_rows(E, [(.05, .438, 0, .02), (.075, .400, 0, .03), (.12, .33, 0, .05), (.20, .22, 0, .08), (.24, .115, 0, .09)])
put("body__noseCavity__mesh", sheet(R))

# slim light blades: one per side, segmented by uv.x in the shader
def arc_y(E, y0, y1, n, dx, z, inset=.0):
    Es = edge_curve(np.linspace(0, .94, 400), 0.0)
    k = np.argmax(Es[:, 1] > .905) or len(Es)
    ys = np.linspace(y0, y1, n)
    x = np.interp(ys, Es[:k, 1], Es[:k, 0]) - dx
    zz = np.interp(ys, Es[:k, 1], Es[:k, 2]) - .455 + z
    return np.stack([x, ys, zz], -1)

def light_uv(prim, y0, y1):
    P, N, UV, F = prim
    UV = np.stack([(np.abs(P[:, 1]) - y0) / (y1 - y0), P[:, 2]], -1)
    return P, N, UV, F

L = arc_y(E, .20, .862, 70, .030, .4255)
side("lights__head__lightHead", light_uv(sweep(L, rrect(.012, .0085, .003), caps=True), .20, .862))
for z_, h_ in ((.4365, .004), (.4145, .004)):
    side("lights__headFrame__alu", sweep(arc_y(E, .185, .872, 70, .027, z_), rrect(.034, h_, .0015)))
# projector lenses set into the outer end of the blade
for j, y in enumerate((.60, .675, .75, .82)):
    c = arc_y(E, y, y + .01, 2, .060, .388)[0]
    side("lights__lens__lightLens", lathe([(.0001, .012), (.010, .010), (.017, .005), (.0205, 0)], 28, "x", tuple(c)))
    side("lights__lensRing__alu", lathe([(.0205, -.02), (.0205, .004), (.0235, .006), (.0245, .003), (.0245, -.02)], 28, "x", tuple(c)))

# chin blade in body colour, vertical curtains, splitter
C = arc_y(E, -.0, .865, 60, .030, .262)
C = np.concatenate([C[1:][::-1] * [1, -1, 1], C])
sc = np.stack([.55 + .45 * np.clip(np.abs(C[:, 1]) / .6, 0, 1), .45 + .75 * np.clip((np.abs(C[:, 1]) - .15) / .7, 0, 1) ** 1.5], -1)
put("body__chin__paint", sweep(C, rrect(.075, .046, .014, 4), scale=sc))
for y in (.50, .895):
    c = arc_y(E, y, y + .01, 2, .085 if y < .8 else .07, .27)[0]
    side("body__curtain__carbon", rbox(c, (.12, .008, .27), .003))
Sp = arc_y(E, 0, .90, 60, -.035, .10)
Sp[:, 2] = .098 + .010 * np.clip((Sp[:, 1] - .6) / .3, 0, 1) ** 2
Sp = np.concatenate([Sp[1:][::-1] * [1, -1, 1], Sp])
back = Sp.copy(); back[:, 0] = 1.76; back[:, 1] *= .97
top = np.stack([Sp * (1 - t) + back * t for t in np.linspace(0, 1, 10)])
bot = top.copy(); bot[..., 2] -= .013
lead = np.stack([top[0], top[0] + [.004, 0, -.0065], bot[0]])
put("body__splitter__carbon", sheet(top), sheet(bot, flip=True), sheet(lead, flip=True))
side("body__winglet__carbon", rbox((1.985, .905, .135), (.20, .008, .075), .003, rot=None))

# ───────────────────────── rear fascia ─────────────────────────
T = edge_curve(vs, 1.0)
def tail_rows(rows):
    out = []
    for dx, zabs, iy in rows:
        p = T.copy(); p[:, 0] += dx; p[:, 1] *= (1 - iy)
        lo = .37; f = np.clip((T[:, 2] - lo) / (.85 - lo), 0, 1)
        if zabs is not None: p[:, 2] = lo + (zabs - lo) * f
        out.append(p)
    return np.stack(out)
R = tail_rows([(0, None, 0), (-.006, .846, 0), (-.004, .838, .003), (.05, .832, .015)])
put("body__tailEdge__paint", sheet(R, flip=True))
R = tail_rows([(.05, .832, .015), (.075, .77, .03), (.10, .66, .05), (.13, .52, .07), (.16, .38, .08)])
put("body__tailCavity__mesh", sheet(R, flip=True))
def tail_arc(y0, y1, n, dx, z):
    Es = edge_curve(np.linspace(0, .9, 400), 1.0)
    k = np.argmax(Es[:, 1] > .90) or len(Es)
    ys = np.linspace(y0, y1, n)
    x = np.interp(ys, Es[:k, 1], Es[:k, 0]) + dx
    zz = np.interp(ys, Es[:k, 1], Es[:k, 2]) - .85 + z
    return np.stack([x, ys, zz], -1)
A = tail_arc(0, .87, 70, .028, .800); A = np.concatenate([A[1:][::-1] * [1, -1, 1], A])
put("lights__tail__lightTail", light_uv(sweep(A, rrect(.012, .008, .003)), 0, .87))
for z_ in (.812, .788):
    A = tail_arc(0, .88, 60, .034, z_); A = np.concatenate([A[1:][::-1] * [1, -1, 1], A])
    put("lights__tailFrame__alu", sweep(A, rrect(.040, .004, .0015)))
# rear bumper blade
A = tail_arc(0, .86, 50, .035, .545); A = np.concatenate([A[1:][::-1] * [1, -1, 1], A])
sc = np.stack([1 + 0 * A[:, 0], .5 + .9 * np.clip((np.abs(A[:, 1]) - .2) / .6, 0, 1) ** 1.4], -1)
put("body__rearBlade__paint", sweep(A, rrect(.085, .055, .016, 4), scale=sc))
# diffuser: rising floor with seven strakes
ys = np.linspace(-.80, .80, 41); ts = np.linspace(0, 1, 18)
D = np.stack([np.stack([np.full(41, -1.55 - .74 * t), ys * (1 - .04 * t), np.full(41, .115 + .27 * t ** 1.7)], -1) for t in ts])
put("body__diffuser__carbon", sheet(D, flip=False), sheet(D + [0, 0, .010], flip=True),
    sheet(np.stack([D[-1], D[-1] + [0, 0, .010]]), flip=False))
for y in np.linspace(-.66, .66, 7):
    tt = np.linspace(0, 1, 14)
    path = np.stack([-1.62 - .70 * tt, np.full(14, y), .115 + .27 * tt ** 1.7 - .035 * np.sin(np.clip(tt * 1.15, 0, 1) * np.pi * .5)], -1)
    put("body__diffuser__carbon", sweep(path, rrect(.006, .085, .002), scale=np.stack([np.ones(14), .25 + .75 * tt], -1)))
# central rear cooling outlet
for i in range(5):
    A = tail_arc(0, .50 - i * .02, 24, .062 + i * .008, .735 - i * .036); A = np.concatenate([A[1:][::-1] * [1, -1, 1], A])
    put("body__rearLouvre__black", sweep(A, rrect(.05, .006, .002)))

# underbody
put("body__floor__carbon", rbox((-.02, 0, .108), (3.1, 1.12, .016), .004))
for s_ in (1, -1):
    put("body__floor__carbon", rbox((0, s_ * .74, .108), (1.90, .40, .016), .004))

# side channel vanes behind the front wheel
for k, z in enumerate((.24, .33, .42)):
    pth = np.stack([np.linspace(.96, .70, 10), .90 + .0 * np.linspace(0, 1, 10) - .035 * np.linspace(0, 1, 10) ** 2, np.full(10, z) + .02 * np.linspace(0, 1, 10)], -1)
    side("body__vane__carbon", sweep(pth, rrect(.055, .007, .002)))
# intake vanes in the rear quarter
for k, z in enumerate((.40, .50, .60)):
    pth = np.stack([np.linspace(-.60, -.86, 8), np.linspace(.93, .955, 8), np.full(8, z)], -1)
    side("body__vane__carbon", sweep(pth, rrect(.09, .006, .002)))

# camera pods instead of mirrors
pth = catmull([(.60, .66, .735), (.575, .75, .785), (.545, .86, .815), (.53, .955, .822)], 18)
sc = np.stack([np.linspace(1, .72, 18), np.linspace(1, .8, 18)], -1)
side("body__pod__carbon", sweep(pth, rrect(.085, .017, .007, 3), scale=sc, up=(0, 0, 1)))
side("body__podTip__paint", rbox((.525, .985, .823), (.115, .075, .032), .013, 4))
side("body__podLens__glassDark", lathe([(.0001, .003), (.008, .002), (.0095, 0)], 20, "x", (.466, .99, .823), 0, 2*np.pi))

# ───────────────────────── canopy ─────────────────────────
XA = lambda w: .62 - .34 * (1 - np.abs(w)) ** 1.2      # A pillar line
XE = lambda w: -.70 - .10 * (1 - np.abs(w))            # rear end of the glass
WS = .56
cg = dict(surf=canopy, normal=canopy_n, depth=.010)
w = np.linspace(-1, 1, 81); t = np.linspace(0, 1, 44) ** .75
Xg = CX0 - .004 + (XA(w)[:, None] - CX0 + .004) * t[None]
put("canopy__windscreen__glass", panel(Xg, np.repeat(w[:, None], 44, 1), "m1", **cg))
w = np.linspace(-WS, WS, 49)
put("canopy__roof__glass", panel(lerp_grid(XA(w), XE(w), 44), np.repeat(w[:, None], 44, 1), "n0 n1 m0 m1", **cg))
w = np.linspace(WS, 1, 22)
side("canopy__sideGlass__glass", panel(lerp_grid(XA(w), XE(w), 44), np.repeat(w[:, None], 44, 1), "n0 m0 m1", **cg))
# structure under the glass
def strip(xs, ws, width, lat=False, o=-.013):
    P = canopy(xs, ws); N = canopy_n(xs, ws)
    T_ = unit(np.gradient(P, axis=0)); B_ = np.cross(N, T_)
    P = P + N * o
    return sweep(P, rrect(width, .016, .006), frame=(T_, B_, N))
w = np.linspace(-1, 1, 70)
put("canopy__frame__carbon", strip(XA(w), w, .045), strip(XE(w), w, .06))
for s_ in (1, -1):
    x_ = np.linspace(float(XA(WS)), float(XE(WS)), 40)
    put("canopy__frame__carbon", strip(x_, np.full(40, s_ * WS), .040))
# tail of the teardrop: carbon engine cover with louvres and spine
w = np.linspace(-1, 1, 65); t = np.linspace(0, 1, 40)
Xg = XE(w)[:, None] + (CX1 + .02 - XE(w)[:, None]) * t[None]
put("canopy__cover__carbon", panel(Xg, np.repeat(w[:, None], 40, 1), "m0", **cg))
for i in range(6):
    x_ = -.96 - i * .095
    ww = np.linspace(-.42 + i * .03, .42 - i * .03, 24)
    P = canopy(np.full(24, x_), ww); N = canopy_n(np.full(24, x_), ww)
    put("canopy__louvre__black", sweep(P + N * .006, rrect(.052, .005, .002), frame=(np.tile([0, 1., 0], (24, 1)), np.tile([.97, 0, .24], (24, 1)), np.tile([-.24, 0, .97], (24, 1)))))
x_ = np.linspace(-.86, -2.05, 50)
zt = np.array([max(float(roof_z(max(q, CX1))), .84) for q in x_])
hgt = .012 + .085 * np.clip((-.8 - x_) / 1.2, 0, 1) ** 1.3
G = np.stack([x_, 0 * x_, zt + hgt / 2 - .006], -1)
put("canopy__spine__paint", sweep(G, rrect(1, 1, .35, 3), scale=np.stack([np.interp(np.linspace(0, 1, 50), [0, .3, 1], [.004, .022, .012]), hgt + .012], -1), frame=(np.tile([-1., 0, 0], (50, 1)), np.tile([0, 1., 0], (50, 1)), np.tile([0, 0, 1.], (50, 1)))))

# ───────────────────────── chassis ─────────────────────────
def shell(xs, half, zb, zt, name, th=.03):
    pass
# monocoque: floor tray, sills, tunnel, bulkheads
put("chassis__tub__carbon", rbox((.02, 0, .135), (1.92, 1.24, .022), .008))
for s_ in (1, -1):
    pth = np.stack([np.linspace(.98, -.96, 30), s_ * (.70 + .03 * np.sin(np.linspace(0, np.pi, 30))), .215 + .03 * np.linspace(-1, 1, 30) ** 2], -1)
    put("chassis__tub__carbon", sweep(pth, rrect(.13, .185, .035, 4)))
put("chassis__tub__carbon", rbox((.93, 0, .36), (.035, 1.28, .46), .015))
put("chassis__tub__carbon", rbox((-.72, 0, .46), (.035, 1.24, .62), .015))
for s_ in (1, -1):       # roll hoops and A pillars roots
    pth = catmull([(-.76, s_ * .58, .55), (-.75, s_ * .56, .80), (-.72, s_ * .40, .975), (-.72, 0, 1.015)], 24)
    put("chassis__hoop__carbon", tube(pth, .020, 12))
# aluminium subframes
def pipe(*pts, r=.014, n=None, smooth=False, sides=10):
    pts = np.array(pts, float)
    return tube(catmull(pts, n or len(pts) * 8) if smooth else pts, r, sides)
for s_ in (1, -1):
    for z0, z1 in ((.22, .20), (.47, .43)):
        put("chassis__subframe__alu", pipe((.94, s_ * .42, z0), (1.45, s_ * .36, z1), (1.90, s_ * .33, z1), r=.016))
        put("chassis__subframe__alu", pipe((-.73, s_ * .45, z0 + .02), (-1.35, s_ * .37, z1 + .03), (-1.98, s_ * .32, z1 + .06), r=.018))
    put("chassis__subframe__alu", pipe((1.18, s_ * .39, .21), (1.42, s_ * .36, .43), (1.66, s_ * .34, .20), r=.011))
    put("chassis__subframe__alu", pipe((-1.02, s_ * .41, .23), (-1.36, s_ * .37, .46), (-1.68, s_ * .345, .24), r=.012))
for x_, y_ in ((1.90, .33), (-1.98, .32)):
    for z_ in (.21, .44):
        put("chassis__subframe__alu", pipe((x_, -y_, z_ + (.03 if x_ < 0 else 0)), (x_, y_, z_ + (.03 if x_ < 0 else 0)), r=.016))
put("chassis__crash__carbon", rbox((2.00, 0, .32), (.17, .72, .10), .02), rbox((-2.06, 0, .36), (.10, .74, .10), .02))

# ───────────────────────── battery (cells are instanced at runtime) ─────────────────────────
BX0, BX1, BY = -.66, .84, .57
put("battery__tray__alu", rbox(((BX0 + BX1) / 2, 0, .156), (BX1 - BX0 + .06, BY * 2 + .06, .012), .004))
for y in (BY + .022, -BY - .022):
    put("battery__tray__alu", rbox(((BX0 + BX1) / 2, y, .20), (BX1 - BX0 + .06, .014, .10), .004))
for x in (BX0 - .022, BX1 + .022):
    put("battery__tray__alu", rbox((x, 0, .20), (.014, BY * 2 + .03, .10), .004))
# one cell, origin at its base, r 23 mm, h 80 mm
put("battery__cell__cell", lathe([(.0001, .0015), (.0205, .0015), (.0222, .003), (.0225, .006), (.0225, .072), (.0215, .0755), (.0225, .0785), (.0205, .080), (.0165, .080), (.0160, .0775), (.0095, .0775), (.0090, .0815), (.0001, .0818)], 20, "z", (0, 0, 0)))
# cooling ribbons between cell rows (serpentine)
PITCH = .050
ny = int(2 * BY / PITCH); nx = int((BX1 - BX0) / PITCH)
for j in range(0, ny + 1, 2):
    y = -BY + j * PITCH * (2 * BY / (ny * PITCH))
    xs_ = np.linspace(BX0, BX1, 90)
    pth = np.stack([xs_, y + .0025 * np.sin((xs_ - BX0) / PITCH * 2 * np.pi), np.full(90, .198)], -1)
    put("battery__cooling__cooling", sweep(pth, rrect(.0035, .062, .0015, 1)))
for x in (BX0 - .004, BX1 + .004):
    put("battery__cooling__cooling", pipe((x, -BY, .235), (x, BY, .235), r=.009))
# copper bus bars over the cells
for i in range(0, nx, 2):
    x = BX0 + (i + 1) * (BX1 - BX0) / nx
    put("battery__busbar__copper", rbox((x, 0, .2455), (.020, BY * 2 - .03, .0025), .001, 1))
for y in (-.20, .20):
    put("battery__spine__carbon", rbox(((BX0 + BX1) / 2, y, .252), (BX1 - BX0, .030, .010), .003))
# high voltage junction box
put("battery__hvbox__alu", rbox((-.60, 0, .315), (.20, .36, .11), .012, 3))
for i in range(9):
    put("battery__hvbox__alu", rbox((-.68 + i * .02, 0, .375), (.006, .30, .016), .002, 1))

# ───────────────────────── electric drive units ─────────────────────────
def motor(cx, cz, y_out, y_in, R, pre, cut=True):
    """Cutaway radial flux machine, axis along Y. y_out is the open, visible end."""
    s_ = np.sign(y_out); L_ = abs(y_out - y_in); c = (cx, 0, cz)
    a0, a1 = (np.radians(20), np.radians(312)) if cut else (0, 2 * np.pi)
    ya, yb = y_in, y_out
    lo, hi = min(ya, yb), max(ya, yb)
    # housing with machined ribs, 292 degree wrap leaves the section open
    prof = [(R * 1.16, lo), (R * 1.16, lo + .012)]
    k = 9
    for i in range(k):
        z0 = lo + .016 + i * (L_ - .032) / k; dz = (L_ - .032) / k
        prof += [(R * 1.115, z0), (R * 1.115, z0 + dz * .45), (R * 1.15, z0 + dz * .5), (R * 1.15, z0 + dz * .95)]
    prof += [(R * 1.16, hi - .012), (R * 1.16, hi), (R * 1.06, hi), (R * 1.06, lo), (R * 1.16, lo)]
    put(f"drivetrain__{pre}Housing__alu", lathe(prof, 72, "y", c, a0, a1))
    for a in (a0, a1):       # cut faces
        d = np.array([np.cos(a), 0, np.sin(a)])
        G = np.stack([np.array([[cx, lo, cz], [cx, hi, cz]]) + d * R * 1.06, np.array([[cx, lo, cz], [cx, hi, cz]]) + d * R * 1.15])
        nrm = np.cross(d, [0, 1, 0]) * (1 if a == a0 else -1)
        put(f"drivetrain__{pre}Housing__alu", sheet(G, normals=np.tile(nrm, (2, 2, 1))), sheet(G, normals=np.tile(nrm, (2, 2, 1)), flip=True))
    # water jacket helix
    th = np.linspace(a0 + .05, a1 - .05, 60)
    for i in range(6):
        y = lo + .025 + (i + .5) * (L_ - .05) / 6
        put(f"drivetrain__{pre}Jacket__cooling", tube(np.stack([cx + np.cos(th) * R * 1.045, np.full(60, y), cz + np.sin(th) * R * 1.045], -1), R * .035, 8))
    # laminated stator: thin rings
    nl = 26
    for i in range(nl):
        y = lo + .034 + i * (L_ - .068) / nl; w_ = (L_ - .068) / nl * .72
        put(f"drivetrain__{pre}Stator__lam", lathe([(R * .72, y), (R, y), (R, y + w_), (R * .72, y + w_), (R * .72, y)], 48, "y", c))
    # hairpin windings: 48 slots, two layers, crowned end turns
    ns = 48
    for i in range(ns):
        for lay, rr in enumerate((.765, .845, .925)):
            a = 2 * np.pi * (i + .5 * (lay % 2)) / ns
            sk = (1 if lay % 2 else -1) * 2 * np.pi / ns * 1.9
            t_ = np.linspace(0, 1, 6)
            for ye, dr in ((yb, s_), (ya, -s_)):
                y0 = ye - dr * .036
                pth = np.stack([cx + R * rr * np.cos(a + sk * t_), y0 + dr * (.034 * np.sin(t_ * np.pi)), cz + R * rr * np.sin(a + sk * t_)], -1)
                put(f"drivetrain__{pre}Windings__copper", sweep(pth, np.array([(.5, .5), (-.5, .5), (-.5, -.5), (.5, -.5)]) * [R * .045, R * .06], frame=_radial(pth, cx, cz), caps=False))
    # rotor, shaft, bearing
    put(f"drivetrain__{pre}Rotor__steel", lathe([(R * .30, lo + .036), (R * .69, lo + .036), (R * .70, lo + .038), (R * .70, hi - .038), (R * .69, hi - .036), (R * .30, hi - .036)], 72, "y", (0, 0, 0)), pivot=(cx, 0, cz))
    ye = hi if s_ > 0 else lo
    for i in range(16):
        a = 2 * np.pi * i / 16
        R_ = rot_axis((0, 1, 0), -a)
        put(f"drivetrain__{pre}Rotor__steel", rbox(R_ @ np.array([R * .56, ye - s_ * .034, 0]), (R * .07, .006, R * .17), .002, 1, rot=R_ @ rot_axis((0, 1, 0), .5)))
    put(f"drivetrain__{pre}Rotor__steel", lathe([(.0001, lo - .01), (R * .13, lo - .01), (R * .16, lo), (R * .16, hi + .004), (R * .13, hi + .012), (.0001, hi + .012)], 40, "y"))
    for i in range(6):
        a = 2 * np.pi * i / 6
        put(f"drivetrain__{pre}Rotor__steel", lathe([(R * .035, ye - s_ * .036), (R * .035, ye - s_ * .028), (.0001, ye - s_ * .027)] if s_ > 0 else [(.0001, ye - s_ * .027), (R * .035, ye - s_ * .028), (R * .035, ye - s_ * .036)], 6, "y", (np.cos(a) * R * .37, 0, np.sin(a) * R * .37), sharp=.2))
    put(f"drivetrain__{pre}Bearing__alu", lathe([(R * .20, ye - s_ * .012), (R * .29, ye - s_ * .012), (R * .29, ye + s_ * .002), (R * .20, ye + s_ * .002), (R * .20, ye - s_ * .012)], 48, "y", c))
    for i in range(14):
        a = 2 * np.pi * i / 14
        q = (cx + np.cos(a) * R * .245, ye, cz + np.sin(a) * R * .245)
        put(f"drivetrain__{pre}Bearing__alu", _ball(q, R * .034))


def _radial(pth, cx, cz):
    T_ = unit(np.gradient(pth, axis=0))
    r = unit(pth - np.array([cx, 0, cz]) * [1, 0, 1] - pth * [0, 1, 0])
    B_ = unit(r - T_ * np.einsum("ij,ij->i", r, T_)[:, None])
    return T_, B_, np.cross(B_, T_)


def _ball(c, r, n=8):
    a = np.linspace(-np.pi / 2, np.pi / 2, n)
    return lathe([(max(r * np.cos(t), 1e-5), r * np.sin(t)) for t in a], 12, "y", c, sharp=2)


MZ, MX = .385, -1.02
motor(MX, MZ, .335, .050, .165, "rearL")
motor(MX, MZ, -.335, -.050, .165, "rearR")
motor(1.40, .33, .30, .04, .118, "frontL")
motor(1.40, .33, -.30, -.04, .118, "frontR")
# reduction gear cases to the axles
for s_ in (1, -1):
    put("drivetrain__gearcase__alu", rbox((-1.29, s_ * .20, .37), (.26, .13, .22), .04, 4))
    for i in range(5):
        put("drivetrain__gearcase__alu", rbox((-1.29, s_ * (.15 + .025 * i), .485), (.20, .007, .02), .002, 1))
    put("suspension__halfshaft__steel" + ("_L" if s_ > 0 else "_R"), tube(np.array([[RX, s_ * .26, RR], [RX, s_ * .70, RR]]), .016, 14), tube(np.array([[RX, s_ * .27, RR], [RX, s_ * .34, RR]]), .040, 16), tube(np.array([[RX, s_ * .62, RR], [RX, s_ * .70, RR]]), .042, 16))
    put("suspension__halfshaft__steel" + ("_L" if s_ > 0 else "_R"), tube(np.array([[FX, s_ * .30, FR], [FX, s_ * .72, FR]]), .014, 14))
# inverters
for x_, z_ in ((-.86, .60), (1.16, .46)):
    put("drivetrain__inverter__alu", rbox((x_ if x_ < 0 else x_, 0, z_), (.20, .46, .070), .010, 3))
    for i in range(20):
        put("drivetrain__inverter__alu", rbox((x_, -.20 + i * .021, z_ + .042), (.17, .005, .020), .0015, 1))
# high voltage cables: the only parts that carry the energy pulses
def cable(*pts, r=.0095):
    p = catmull(pts, 44)
    prim = tube(p, r, 10)
    P, N, UV, F = prim
    L_ = max(UV[:, 0].max(), EPS)
    return P, N, np.stack([UV[:, 0], UV[:, 1]], -1), F
for s_ in (1, -1):
    for k in range(3):
        o = (k - 1) * .034
        a = 2.1 + k * .18
        put("drivetrain__cable__energy", cable((-.80 + o * .3, s_ * (.16 + k * .03), .575), (-.79 + o, s_ * (.24 + k * .02), .53), (-.84 + o, s_ * (.29 + k * .012), .49), (MX + .175 * np.cos(np.pi - a), s_ * .318, MZ + .175 * np.sin(a))))
        put("drivetrain__cable__energy", cable((1.16 + o, s_ * .17, .425), (1.22 + o, s_ * .24, .43), (1.34 + o * .6, s_ * .275, .40 + .035), r=.007))
    put("drivetrain__cable__energy", cable((-.62, s_ * .10, .37), (-.68, s_ * .11, .45), (-.78, s_ * .12, .53), (-.84, s_ * .12, .57), r=.013))
    put("drivetrain__cable__energy", cable((-.52, s_ * .05, .335), (-.30, s_ * .06, .285), (.10, s_ * .06, .275), (.60, s_ * .06, .275), (.88, s_ * .07, .30), (1.02, s_ * .08, .40), (1.10, s_ * .10, .44), r=.013))
    put("drivetrain__coolant__rubber", pipe((.86, s_ * .30, .235), (1.02, s_ * .30, .26), (1.30, s_ * .25, .26), (1.70, s_ * .24, .32), r=.014, smooth=True))
    put("drivetrain__radiator__black", rbox((1.80, s_ * .24, .32), (.05, .36, .20), .006))
    for i in range(22):
        put("drivetrain__radiatorFin__alu", rbox((1.828, s_ * .24, .23 + i * .0085), (.004, .34, .0022), .0008, 1))

# ───────────────────────── suspension ─────────────────────────
def corner(xc, zr, yhub, tag, front):
    n_ = f"suspension__{tag}"
    def add(m, *p):
        for q in p: side(f"{n_}{m}", q)
    yi = .37
    up_ = np.array([xc, yhub - .055, zr])
    # billet upright
    add("Upright__alu", rbox(up_, (.085, .045, .27), .012, 3), lathe([(.030, yhub - .10), (.062, yhub - .10), (.066, yhub - .06), (.066, yhub - .025), (.030, yhub - .025)], 36, "y", (xc, 0, zr)))
    for dz, w_, r in ((-.12, .19, .011), (.125, .155, .010)):
        z = zr + dz
        add("Arm__titanium", tube(np.array([[xc + w_, yi, z + .015], [xc + .02, yhub - .06, z]]), r, 12), tube(np.array([[xc - w_, yi, z + .015], [xc - .02, yhub - .06, z]]), r, 12))
        add("Arm__titanium", _ball((xc, yhub - .06, z), .020), _ball((xc + w_, yi, z + .015), .018), _ball((xc - w_, yi, z + .015), .018))
    add("Arm__titanium", tube(np.array([[xc + (.10 if front else -.10), yi, zr - .02], [xc + (.075 if front else -.075), yhub - .06, zr - .01]]), .008, 10))
    # coilover
    a = np.array([xc + .015, yhub - .13, zr - .085]); b = np.array([xc + .015, yi + .03, zr + (.22 if front else .27)])
    d = b - a; Ln = np.linalg.norm(d); d /= Ln
    add("Damper__alu", tube(np.stack([a, a + d * Ln * .55]), .021, 16), tube(np.stack([a + d * Ln * .5, b]), .009, 12), tube(np.stack([a + d * Ln * .20, a + d * Ln * .225]), .036, 20), tube(np.stack([b - d * .03, b - d * .012]), .036, 20))
    e1 = unit(np.cross(d, [1, 0, 0])); e2 = np.cross(d, e1)
    t_ = np.linspace(0, 1, 150); an = t_ * 2 * np.pi * 7
    pth = (a + d * Ln * .225)[None] + d[None] * (Ln * .775 - .03) * t_[:, None] + .031 * (np.cos(an)[:, None] * e1 + np.sin(an)[:, None] * e2)
    add("Spring__titanium", tube(pth, .0048, 8))
    # brake caliper, wraps the rear or front of the disc
    ca = np.radians(150 if front else 30)
    rc = .172
    sec = []
    th = np.linspace(ca - .46, ca + .46, 22)
    pth = np.stack([xc + np.cos(th) * rc, np.full(22, yhub - .012), zr + np.sin(th) * rc], -1)
    add("Caliper__caliper", sweep(pth, rrect(.050, .088, .014, 3), frame=_radial(pth, xc, zr), scale=np.stack([1 - .25 * np.linspace(-1, 1, 22) ** 6, 1 - .25 * np.linspace(-1, 1, 22) ** 6], -1)))

corner(FX, FR, FY - FW / 2 - .030, "front", True)
corner(RX, RR, RY - RW / 2 - .030, "rear", False)
put("suspension__antiroll__titanium", pipe((1.62, -.60, .26), (1.70, -.45, .27), (1.71, 0, .27), (1.70, .45, .27), (1.62, .60, .26), r=.011, smooth=True))
put("suspension__antiroll__titanium", pipe((-1.62, -.60, .30), (-1.72, -.45, .31), (-1.73, 0, .31), (-1.72, .45, .31), (-1.62, .60, .30), r=.012, smooth=True))

# ───────────────────────── wheels (local space, outer face +Y) ─────────────────────────
def wheel(tag, R, W, Rr):
    n_ = f"wheels__{tag}"
    h = W / 2
    # tyre: outer half profile mirrored, with four circumferential grooves
    tread = []
    gs = [-.62, -.22, .22, .62]
    ys_ = [-.93]
    crown = lambda q: R - .011 * abs(q) ** 3.2
    tread.append((crown(-.93), -.93 * h))
    for g in gs:
        gw = .045
        tread += [(crown(g - gw), (g - gw) * h), (crown(g) - .008, (g - gw * .7) * h), (crown(g) - .008, (g + gw * .7) * h), (crown(g + gw), (g + gw) * h)]
    tread.append((crown(.93), .93 * h))
    sidew = [(R - .020, .985 * h), (R - .038, 1.02 * h), ((R + Rr) / 2, 1.035 * h), (Rr + .016, 1.0 * h), (Rr + .004, .955 * h), (Rr - .008, .93 * h)]
    prof = [(r, -y) for r, y in sidew[::-1]] + tread + sidew
    put(n_ + "__tyre__rubber", lathe(prof, 96, "y", sharp=.5))
    # barrel and stepped lip
    put(n_ + "__barrel__rimDark", lathe([(Rr - .002, -.95 * h), (Rr - .012, -.95 * h), (Rr - .030, -.80 * h), (Rr - .040, -.1 * h), (Rr - .026, .62 * h), (Rr - .014, .88 * h), (Rr - .012, .955 * h)], 96, "y", sharp=.9))
    pb = OBJ[n_ + "__barrel__rimDark"]["part"]                     # the inside of the barrel is what you see
    pb.F[-1] = pb.F[-1][:, ::-1]; pb.N[-1] = -pb.N[-1]
    put(n_ + "__lip__rim", lathe([(Rr - .016, .90 * h), (Rr - .014, .955 * h), (Rr - .010, .972 * h), (Rr + .004, .972 * h), (Rr + .007, .955 * h), (Rr + .005, .93 * h)], 128, "y", sharp=.7))
    # ten split blades, machined faces
    ns = 10
    dish = .30 * h
    for i in range(ns):
        a = 2 * np.pi * i / ns
        for br in (-1, 1):
            t_ = np.linspace(0, 1, 16)
            r_ = .046 + (Rr - .018 - .046) * t_
            split = br * .150 * np.clip((t_ - .20) / .80, 0, 1) ** 1.25
            y_ = .94 * h - dish * (1 - t_) ** 2.1 - .010 * t_ ** 6
            an = a + split + .10 * t_ ** 1.6
            pth = np.stack([r_ * np.cos(an), y_ - .012, r_ * np.sin(an)], -1)
            T_ = unit(np.gradient(pth, axis=0)); up_ = np.array([0, 1., 0])
            B_ = unit(np.cross(T_, up_)); U_ = np.cross(B_, T_)
            wd = .031 - .0145 * np.clip(t_ / .75, 0, 1) + .005 * np.clip((t_ - .85) / .15, 0, 1)
            sec = np.array([(.5, .30), (.32, .5), (-.32, .5), (-.5, .30), (-.36, -.5), (.36, -.5)])
            put(n_ + "__spokes__rim", sweep(pth, sec, frame=(T_, B_, U_), scale=np.stack([wd, .034 - .012 * t_], -1), caps=False))
    # hub, centre lock, brake disc
    yh = .94 * h - dish
    put(n_ + "__hub__rim", lathe([(.066, yh - .045), (.068, yh - .012), (.062, yh - .002), (.050, yh + .002), (.043, yh + .002), (.041, yh - .004), (.036, yh - .004)], 60, "y"))
    put(n_ + "__lock__titanium", lathe([(.036, yh - .006), (.036, yh + .016), (.032, yh + .020), (.022, yh + .020), (.020, yh + .012), (.0001, yh + .012)], 12, "y", sharp=.3))
    yd = -.030 - (0 if tag == "front" else .0)
    put(n_ + "__disc__brake", lathe([(.085, yd - .015), (.186, yd - .015), (.186, yd - .004), (.180, yd - .004), (.180, yd + .004), (.186, yd + .004), (.186, yd + .015), (.085, yd + .015)], 96, "y"))
    put(n_ + "__bell__alu", lathe([(.095, yd + .015), (.092, yd + .019), (.078, yd + .021), (.070, yd + .045), (.040, yd + .050)], 60, "y"))
    for ring, nn in ((.105, 18), (.127, 22), (.150, 26), (.171, 30)):
        for i in range(nn):
            a = 2 * np.pi * (i + ring * 30) / nn
            for sd in (1,):
                put(n_ + "__discHoles__black", lathe([(.0036, .0153), (.0001, .0153)], 8, "y", (ring * np.cos(a), yd, ring * np.sin(a))))

wheel("front", FR, FW, .268)
wheel("rear", RR, RW, .282)

# ───────────────────────── interior ─────────────────────────
def seat(yc):
    # shell sections: (x, z, half width, bolster depth)
    ctr = catmull([(.14, 0, .300), (.02, 0, .272), (-.16, 0, .262), (-.29, 0, .30), (-.38, 0, .44), (-.45, 0, .62), (-.515, 0, .80), (-.545, 0, .895)], 44)
    s_ = np.linspace(0, 1, 44)
    hw = np.interp(s_, [0, .15, .4, .55, .72, .86, .93, 1], [.19, .235, .235, .225, .25, .20, .115, .095])
    bol = np.interp(s_, [0, .12, .35, .5, .7, .85, 1], [.01, .055, .075, .085, .105, .045, .008])
    T_ = unit(np.gradient(ctr, axis=0)); N_ = np.cross([0, 1., 0], T_) * -1
    N_ = np.where((N_ @ np.array([.6, 0, .8]))[:, None] < 0, -N_, N_)
    q = np.linspace(-1, 1, 33)
    prof = np.abs(q) ** 3.2
    G = ctr[:, None] + q[None, :, None] * hw[:, None, None] * np.array([0, 1., 0]) + (prof[None] * bol[:, None])[..., None] * N_[:, None]
    Gb = G - N_[:, None] * .028
    G[..., 1] += yc; Gb[..., 1] += yc
    fr = sheet(G)
    if (fr[1] @ np.array([.6, 0, .8])).mean() < 0: fr = sheet(G, flip=True)
    bk = sheet(Gb)
    if (bk[1] @ np.array([.6, 0, .8])).mean() > 0: bk = sheet(Gb, flip=True)
    rim = np.concatenate([np.stack([G[:, 0], Gb[:, 0]], 0), ], 0)
    ed = tube(np.concatenate([G[:, 0] - N_ * .014, G[-1, 1:-1] - N_[-1] * .014, (G[:, -1] - N_ * .014)[::-1]]), .0145, 10)
    # quilted inserts
    ins = []
    for k in range(9):
        j = 5 + k * 4
        p_ = G[j, 7:26] + N_[j] * .004
        ins.append(tube(p_, .010, 8))
    put("interior__seat__leather", fr, *ins)
    put("interior__seatShell__carbon", bk, ed)
    for d in (-.07, .07):
        put("interior__seatStrap__trim", tube(catmull([(-.44, yc + d, .665), (-.375, yc + d * .95, .545), (-.30, yc + d * .7, .40), (-.23, yc + d * .3, .318)], 18), .007, 8))
for y in (.31, -.31): seat(y)
# dashboard blade
xsn = np.linspace(-.66, .66, 50)
pth = np.stack([.60 - .13 * (np.abs(xsn) / .66) ** 2.2, xsn, .585 - .02 * (np.abs(xsn) / .66) ** 2], -1)
put("interior__dash__leather", sweep(pth, rrect(.23, .085, .036, 5)))
put("interior__dashTrim__alu", sweep(pth + [-.112, 0, -.012], rrect(.010, .008, .003)))
put("interior__dashLower__carbon", sweep(pth + [.02, 0, -.11], rrect(.16, .12, .03, 4)))
# floating screen, driver on the left
def screen(c, w_, h_, tilt):
    R_ = rot_axis((0, 1, 0), tilt)
    put("interior__screenBody__black", rbox(c, (.010, w_ + .012, h_ + .012), .004, 2, rot=R_))
    a = np.array([[-.0062, w_ / 2, h_ / 2], [-.0062, -w_ / 2, h_ / 2], [-.0062, w_ / 2, -h_ / 2], [-.0062, -w_ / 2, -h_ / 2]]) @ R_.T + c
    G = a.reshape(2, 2, 3)
    uv = np.array([[0, 1], [1, 1], [0, 0], [1, 0]], float)
    nrm = np.tile(R_ @ [-1., 0, 0], (2, 2, 1))
    p_, n2, _, f = sheet(G, normals=nrm)
    i = f[0]
    if np.dot(np.cross(p_[i[1]] - p_[i[0]], p_[i[3]] - p_[i[0]]), n2[0]) < 0: f = f[:, ::-1]
    put("interior__screen__screen", (p_, n2, uv, f))
screen(np.array([.475, .31, .655]), .34, .085, .18)
screen(np.array([.445, 0, .545]), .150, .200, .42)
# yoke
c = np.array([.265, .31, .565]); ax = unit(np.array([-.93, 0, .36])); e1 = np.array([0, 1., 0]); e2 = np.cross(ax, e1); e2 *= np.sign(e2[2])
def yk(a, b): return c + e1 * a + e2 * b
pts = [yk(-.085, .062), yk(-.140, .058), yk(-.166, .02), yk(-.160, -.035), yk(-.115, -.066), yk(0, -.072), yk(.115, -.066), yk(.160, -.035), yk(.166, .02), yk(.140, .058), yk(.085, .062)]
put("interior__yoke__leather", tube(catmull(pts, 60), .0145, 14))
for a in (-1, 1):
    put("interior__yokeSpoke__alu", tube(np.stack([yk(a * .150, -.004), yk(a * .035, -.006)]), .008, 10))
R_ = np.stack([ax, e1, e2], 1)
put("interior__yokeSpoke__alu", rbox(c, (.030, .090, .060), .012, 3, rot=R_))
put("interior__yokeSpoke__alu", tube(np.stack([c, c - ax * .24]), .020, 14))
# centre tunnel with machined selector
pth = np.stack([np.linspace(.44, -.66, 30), 0 * np.linspace(0, 1, 30), np.interp(np.linspace(0, 1, 30), [0, .25, .7, 1], [.42, .335, .330, .42])], -1)
put("interior__console__carbon", sweep(pth, rrect(.150, .115, .030, 5)))
put("interior__consoleTop__leather", sweep(pth[14:27] + [0, 0, .058], rrect(.125, .020, .009, 3)))
put("interior__selector__alu", lathe([(.026, 0), (.026, .016), (.023, .019), (.0001, .019)], 48, "z", (.10, 0, .392)), rbox((.02, 0, .394), (.075, .05, .006), .002))
# door cards, floor, pedals, ambient line
xs_ = np.linspace(.56, -.60, 40)
G = np.stack([np.stack([xs_, np.full(40, .665) - .02 * k, np.full(40, z)], -1) for k, z in ((.0, .66), (1.2, .58), (1.0, .48), (1.4, .36), (.6, .27))])
side("interior__doorCard__leather", sheet(G, flip=False))
side("interior__armrest__carbon", sweep(np.stack([np.linspace(.40, -.45, 24), np.full(24, .615), .50 + .02 * np.linspace(-1, 1, 24) ** 2], -1), rrect(.06, .030, .012, 3)))
side("interior__ambient__lightAmbient", tube(np.stack([np.linspace(.48, -.52, 30), np.full(30, .632), np.full(30, .562)], -1), .0025, 6))
put("interior__ambient__lightAmbient", tube(pth_ := np.stack([.60 - .13 * (np.abs(xsn) / .66) ** 2.2 - .118, xsn, .572 - .02 * (np.abs(xsn) / .66) ** 2 - .026], -1), .0022, 6))
put("interior__floor__trim", rbox((0, 0, .262), (1.36, 1.22, .010), .004))
put("interior__rearWall__trim", rbox((-.685, 0, .56), (.02, 1.18, .58), .01))
for y in (.26, .345):
    put("interior__pedal__alu", rbox((.72, y, .36), (.012, .055, .115), .004, 2, rot=rot_axis((0, 1, 0), .5)))


# ───────────────────────── into Blender ─────────────────────────
MATERIALS = {   # preview only, the web app assigns its own physically based set
    "paint": ((.55, .56, .57), 1, .28), "carbon": ((.02, .021, .023), 0, .32), "glass": ((.01, .012, .015), 0, .04),
    "glassDark": ((.01, .01, .01), 0, .05), "black": ((.012, .012, .013), 0, .55), "mesh": ((.01, .01, .011), 0, .6),
    "rubber": ((.018, .018, .019), 0, .75), "rim": ((.32, .33, .34), 1, .25), "rimDark": ((.03, .03, .033), 1, .45),
    "alu": ((.62, .63, .65), 1, .35), "titanium": ((.45, .44, .42), 1, .3), "steel": ((.4, .4, .41), 1, .25), "lam": ((.2, .2, .21), 1, .4),
    "copper": ((.75, .33, .16), 1, .28), "energy": ((.05, .06, .07), 0, .4), "cooling": ((.35, .42, .48), 1, .35), "cell": ((.35, .36, .38), 1, .35),
    "leather": ((.03, .031, .034), 0, .6), "trim": ((.02, .02, .022), 0, .8), "screen": ((.01, .01, .012), 0, .1),
    "brake": ((.12, .12, .125), 0, .5), "caliper": ((.05, .05, .055), 1, .35),
    "lightHead": ((1, 1, 1), 0, .3), "lightLens": ((.6, .7, .8), 0, .05), "lightTail": ((.6, .02, .02), 0, .3), "lightAmbient": ((.6, .8, 1), 0, .3),
}
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
mats = {}
for k, (c, m, r) in MATERIALS.items():
    mt = bpy.data.materials.new(k); mt.use_nodes = True
    b = mt.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*c, 1); b.inputs["Metallic"].default_value = m; b.inputs["Roughness"].default_value = r
    if k == "paint": b.inputs["Coat Weight"].default_value = 1
    if k.startswith("light") and k != "lightLens":
        b.inputs["Emission Color"].default_value = (*c, 1); b.inputs["Emission Strength"].default_value = 4
    mats[k] = mt

root = bpy.data.objects.new("AETHER_01", None); scene.collection.objects.link(root)


def to_mesh(name, part, mat):
    P, N, UV, F = part.merged()
    # weld coincident vertices with equal normal and uv, drops helper duplicates
    key = np.round(np.hstack([P * 2e4, N * 200, UV * 2e3])).astype(np.int64)
    _, idx, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
    inv = inv.ravel()
    P, N, UV = P[idx], N[idx], UV[idx]
    faces = []
    for f in F:
        q = []
        for i in f:
            j = int(inv[i])
            if j not in q: q.append(j)
        if len(q) >= 3: faces.append(q)
    me = bpy.data.meshes.new(name)
    me.from_pydata(P.tolist(), [], faces)
    me.shade_smooth()
    me.normals_split_custom_set_from_vertices(N.tolist())
    ul = me.uv_layers.new(name="UVMap")
    li = np.empty(len(me.loops), int); me.loops.foreach_get("vertex_index", li)
    ul.data.foreach_set("uv", UV[li].astype(np.float32).ravel())
    me.materials.append(mats[mat])
    return me


objs = {}
tris = 0
for name, o in OBJ.items():
    mat = name.split("__")[-1].split("_")[0]
    me = to_mesh(name, o["part"], mat)
    tris += sum(len(p.vertices) - 2 for p in me.polygons)
    ob = bpy.data.objects.new(name, me)
    if o["pivot"]: ob.location = o["pivot"]
    scene.collection.objects.link(ob); ob.parent = root
    objs[name] = ob

# four wheels share two sets of meshes
for tag, xc, zc, yo, w_ in (("front", FX, FR, FY, FW), ("rear", RX, RR, RY, RW)):
    for sd in (1, -1):
        e = bpy.data.objects.new(f"wheel_{'F' if tag == 'front' else 'R'}{'L' if sd > 0 else 'R'}", None)
        e.location = (xc, sd * (yo - w_ / 2), zc)
        if sd < 0: e.rotation_euler = (0, 0, math.pi)
        scene.collection.objects.link(e); e.parent = root
        for name in [k for k in list(objs) if k.startswith(f"wheels__{tag}__")]:
            ob = objs[name] if sd > 0 else bpy.data.objects.new(name + "_R", objs[name].data)
            if sd < 0: scene.collection.objects.link(ob)
            ob.parent = e
bpy.context.view_layer.update()
print(f"objects {len(OBJ)}  triangles (unique) {tris}")
for k in sorted(objs, key=lambda k: -len(objs[k].data.polygons))[:14]: print("   ", k, len(objs[k].data.polygons))

scene.render.engine = "CYCLES"
scene.cycles.device = "CPU"

# ───────────────────────── ambient occlusion → COLOR_0 ─────────────────────────
if "--no-bake" not in ARGS:
    if scene.world is None: scene.world = bpy.data.worlds.new("w")
    scene.world.light_settings.distance = .55
    scene.cycles.samples = 48
    scene.render.bake.target = "VERTEX_COLORS"
    BARE = ("chassis", "battery", "drivetrain")
    for ob in list(scene.objects):
        if ob.type != "MESH" or ob.name.endswith("_R") and ob.name.startswith("wheels"): continue
        g = ob.name.split("__")[0]
        a = ob.data.color_attributes.new("AO", "BYTE_COLOR", "POINT")
        ob.data.color_attributes.active_color = a
        for o2 in scene.objects:
            if o2.type != "MESH": continue
            g2 = o2.name.split("__")[0]
            hide = (g in BARE and g2 not in BARE + ("suspension",)) or o2.name.split("__")[-1].startswith("glass")
            if g == "interior": hide = hide or g2 == "canopy"
            if "battery__cell" in o2.name: hide = True
            o2.hide_render = hide and o2 is not ob
        bpy.ops.object.select_all(action="DESELECT")
        ob.select_set(True); bpy.context.view_layer.objects.active = ob
        if "glass" in ob.name or "battery__cell" in ob.name or "light" in ob.name.split("__")[-1]:
            a.data.foreach_set("color", np.ones(len(ob.data.vertices) * 4, np.float32)); continue
        bpy.ops.object.bake(type="AO")
    for o2 in scene.objects: o2.hide_render = False
    print("AO baked")

if "--preview" in ARGS:
    out = ARGS[ARGS.index("--preview") + 1]; os.makedirs(out, exist_ok=True)
    scene.cycles.samples = 40; scene.cycles.use_denoising = True
    w = scene.world or bpy.data.worlds.new("w"); scene.world = w; w.use_nodes = True
    bg = w.node_tree.nodes.get("Background") or w.node_tree.nodes.new("ShaderNodeBackground")
    bg.inputs[0].default_value = (.05, .055, .06, 1)
    def area(loc, size, e, rot):
        l = bpy.data.lights.new("a", "AREA"); l.shape = "RECTANGLE"; l.size, l.size_y = size; l.energy = e
        o = bpy.data.objects.new("a", l); o.location = loc; o.rotation_euler = rot; scene.collection.objects.link(o)
    area((0, 0, 4), (6, 1.6), 260, (0, 0, 0)); area((0, -5, 2.2), (7, 1.0), 200, (math.radians(75), 0, 0)); area((6, 1, 1.8), (3, .8), 90, (0, math.radians(80), 0)); area((-6, 1, 1.8), (3, .8), 90, (0, math.radians(-80), 0)); area((0, 5, 2.2), (7, 1.0), 120, (math.radians(-75), 0, 0))
    bpy.ops.mesh.primitive_plane_add(size=60); pl = bpy.context.object
    pm = bpy.data.materials.new("fl"); pm.use_nodes = True; pm.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (.03, .03, .032, 1); pm.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = .25
    pl.data.materials.append(pm)
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam")); scene.collection.objects.link(cam); scene.camera = cam
    from mathutils import Vector
    scene.render.resolution_x, scene.render.resolution_y = 1100, 560
    cell = objs["battery__cell__cell"]; cell.hide_render = True
    shots = {"front34": ((5.6, -4.4, 1.5), (0, 0, .45), 50), "side": ((0, -8.2, .85), (0, 0, .5), 50), "rear34": ((-5.4, -4.2, 1.7), (0, 0, .45), 50), "front": ((8, 0, .75), (0, 0, .5), 60), "top": ((.01, -2.5, 8), (0, 0, .3), 45)}
    only = ARGS[ARGS.index("--shots") + 1].split(",") if "--shots" in ARGS else list(shots)
    if "--naked" in ARGS:
        for o in scene.objects:
            if o.name.startswith(("body", "canopy")): o.hide_render = True
    for k in only:
        p, t_, f = shots[k]
        cam.location = p; cam.data.lens = f
        cam.rotation_euler = (Vector(t_) - Vector(p)).to_track_quat("-Z", "Y").to_euler()
        scene.render.filepath = os.path.join(out, k + ".png"); bpy.ops.render.render(write_still=True)
else:
    os.makedirs(os.path.dirname(RAW), exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=RAW, export_format="GLB", export_yup=True, export_normals=True, export_texcoords=True,
                              export_vertex_color="ACTIVE", export_all_vertex_colors=False, export_materials="EXPORT", export_animations=False)
    print("raw", os.path.getsize(RAW) // 1024, "KB")
