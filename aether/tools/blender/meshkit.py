"""Small numpy mesh kit used by build_vehicle.py.

Every primitive returns (P, N, UV, F): positions, analytic normals, uvs, quads/tris.
Nothing here depends on Blender, so the shapes can be unit tested or reused.
"""
import numpy as np

EPS = 1e-9


def unit(a):
    return a / np.maximum(np.linalg.norm(a, axis=-1, keepdims=True), EPS)


class Part:
    """Accumulates primitives that end up in one mesh with one material."""

    def __init__(self):
        self.P, self.N, self.UV, self.F, self.n = [], [], [], [], 0

    def add(self, prim):
        P, N, UV, F = prim
        self.P.append(P); self.N.append(N); self.UV.append(UV)
        self.F.append(np.asarray(F) + self.n)
        self.n += len(P)
        return self

    def mirrored(self):
        out = Part()
        for P, N, UV, F in self.items():
            out.add(mirror((P, N, UV, F)))
        return out

    def items(self):
        off = 0
        for P, N, UV, F in zip(self.P, self.N, self.UV, self.F):
            yield P, N, UV, F - off
            off += len(P)

    def merged(self):
        faces = []
        for f in self.F:
            faces.extend(map(tuple, f.tolist()))
        return np.concatenate(self.P), np.concatenate(self.N), np.concatenate(self.UV), faces


def mirror(prim):
    P, N, UV, F = prim
    s = np.array([1, -1, 1.0])
    return P * s, N * s, UV, np.asarray(F)[:, ::-1]


def grid_faces(n, m, flip=False, wrap_n=False, wrap_m=False):
    i = np.arange(n if wrap_n else n - 1)
    j = np.arange(m if wrap_m else m - 1)
    I, J = np.meshgrid(i, j, indexing="ij")
    I, J = I.ravel(), J.ravel()
    I2, J2 = (I + 1) % n, (J + 1) % m
    f = np.stack([I * m + J, I2 * m + J, I2 * m + J2, I * m + J2], 1)
    return f[:, ::-1] if flip else f


def grid_normals(G):
    du = np.gradient(G, axis=0)
    dv = np.gradient(G, axis=1)
    return unit(np.cross(du, dv))


def sheet(G, uv=None, flip=False, normals=None):
    """Smooth surface from an (n, m, 3) grid."""
    n, m, _ = G.shape
    N = grid_normals(G) if normals is None else normals
    if flip:
        N = -N
    if uv is None:
        du = np.linalg.norm(np.diff(G, axis=0, prepend=G[:1]), axis=-1).cumsum(0)
        dv = np.linalg.norm(np.diff(G, axis=1, prepend=G[:, :1]), axis=-1).cumsum(1)
        uv = np.stack([du, dv], -1)
    return G.reshape(-1, 3), N.reshape(-1, 3), uv.reshape(-1, 2), grid_faces(n, m, flip)


def rbox(center, size, r=0.004, seg=2, rot=None):
    """Rounded box with smooth bevels."""
    size = np.asarray(size, float)
    r = min(r, size.min() / 2 * 0.98)
    h = size / 2 - r
    a = np.linspace(0, np.pi / 2, seg + 1)
    # 1d coordinate list per axis: rounded corner, flat, rounded corner
    t = np.concatenate([-np.cos(a), np.cos(a[::-1])])
    k = np.concatenate([-np.ones(seg + 1), np.ones(seg + 1)])
    Ps, Ns, UVs, Fs, off = [], [], [], [], 0
    # tan mapping keeps the rounded corners evenly spaced on every face
    g = np.concatenate([-np.tan(np.linspace(np.pi / 4, 0, seg + 1)), np.tan(np.linspace(0, np.pi / 4, seg + 1))])
    for ax in range(3):
        for s in (-1, 1):
            b, c = (ax + 1) % 3, (ax + 2) % 3
            U, V = np.meshgrid(g, g, indexing="ij")
            KU, KV = np.meshgrid(k, k, indexing="ij")
            d = np.zeros(U.shape + (3,))
            d[..., ax] = s; d[..., b] = U; d[..., c] = V
            nrm = unit(d)
            p = nrm * r
            p[..., ax] += s * h[ax]; p[..., b] += KU * h[b]; p[..., c] += KV * h[c]
            uv = np.stack([p[..., b], p[..., c]], -1)
            f = grid_faces(len(g), len(g), flip=(s < 0))
            Ps.append(p.reshape(-1, 3)); Ns.append(nrm.reshape(-1, 3)); UVs.append(uv.reshape(-1, 2)); Fs.append(f + off)
            off += U.size
    P, N = np.concatenate(Ps), np.concatenate(Ns)
    if rot is not None:
        P, N = P @ rot.T, N @ rot.T
    return P + np.asarray(center, float), N, np.concatenate(UVs), np.concatenate(Fs)


def rot_axis(axis, ang):
    a = unit(np.asarray(axis, float))
    K = np.array([[0, -a[2], a[1]], [a[2], 0, -a[0]], [-a[1], a[0], 0]])
    return np.eye(3) + np.sin(ang) * K + (1 - np.cos(ang)) * K @ K


def catmull(pts, n):
    """Centripetal style resampling of a polyline into n smooth points."""
    from scipy.interpolate import CubicSpline
    pts = np.asarray(pts, float)
    d = np.sqrt(np.linalg.norm(np.diff(pts, axis=0), axis=1)).cumsum()
    t = np.concatenate([[0], d])
    return CubicSpline(t, pts, bc_type="natural")(np.linspace(0, t[-1], n))


def frames(path, up=(0, 0, 1)):
    T = unit(np.gradient(path, axis=0))
    up = np.asarray(up, float)
    B = np.empty_like(T)
    ref = up if abs(T[0] @ up) < 0.95 else np.array([0, 1.0, 0])
    b = unit(np.cross(T[0], ref))
    for i, t in enumerate(T):       # parallel transport, no twisting
        b = unit(b - t * (b @ t))
        B[i] = b
    return T, B, np.cross(B, T)


def tube(path, r, sides=10, caps=True, uvscale=1.0):
    path = np.asarray(path, float)
    n = len(path)
    r = np.broadcast_to(np.asarray(r, float), (n,))
    T, B, U = frames(path)
    a = np.linspace(0, 2 * np.pi, sides + 1)
    ring = np.cos(a)[None, :, None] * B[:, None] + np.sin(a)[None, :, None] * U[:, None]
    G = path[:, None] + ring * r[:, None, None]
    L = np.concatenate([[0], np.linalg.norm(np.diff(path, axis=0), axis=1).cumsum()])
    uv = np.stack(np.broadcast_arrays(L[:, None] * uvscale, a[None] / (2 * np.pi)), -1)
    P, N, UV, F = G.reshape(-1, 3), ring.reshape(-1, 3), uv.reshape(-1, 2), grid_faces(n, sides + 1)
    prim = (P, N, UV, F)
    # orientation check
    f = F[0]
    if np.dot(np.cross(P[f[1]] - P[f[0]], P[f[3]] - P[f[0]]), N[f[0]]) < 0:
        prim = (P, N, UV, F[:, ::-1])
    if caps:
        prim = join([prim, disc_cap(G[0, :-1], -T[0]), disc_cap(G[-1, :-1], T[-1])])
    return prim


def disc_cap(ring, normal):
    c = ring.mean(0)
    n = len(ring)
    P = np.vstack([ring, c])
    i = np.arange(n)
    j = (i + 1) % n
    f = np.stack([i, j, np.full(n, n), np.full(n, n)], 1)
    if np.dot(np.cross(ring[1] - ring[0], c - ring[0]), normal) < 0:
        f = f[:, ::-1]
    return P, np.tile(normal, (n + 1, 1)), np.zeros((n + 1, 2)), f


def join(prims):
    p = Part()
    for x in prims:
        p.add(x)
    return np.concatenate(p.P), np.concatenate(p.N), np.concatenate(p.UV), np.concatenate(p.F)


def lathe(profile, sides=64, axis="y", center=(0, 0, 0), a0=0.0, a1=2 * np.pi, sharp=0.6, caps=False):
    """Revolve [(radius, offset)...] around an axis. Corners sharper than `sharp` rad are split."""
    pr = np.asarray(profile, float)
    seg = unit(np.diff(pr, axis=0))
    rows, nr = [], []
    for i in range(len(pr)):
        prev = seg[max(i - 1, 0)]
        nxt = seg[min(i, len(seg) - 1)]
        n0 = np.array([prev[1], -prev[0]]); n1 = np.array([nxt[1], -nxt[0]])
        if 0 < i < len(pr) - 1 and np.arccos(np.clip(prev @ nxt, -1, 1)) > sharp:
            rows += [pr[i], pr[i]]; nr += [n0, n1]
        else:
            rows.append(pr[i]); nr.append(unit(n0 + n1))
    rows, nr = np.array(rows), np.array(nr)
    a = np.linspace(a0, a1, sides + 1)
    c, s = np.cos(a), np.sin(a)
    if axis == "y":
        G = np.stack([np.outer(rows[:, 0], c), np.repeat(rows[:, 1:2], len(a), 1), np.outer(rows[:, 0], s)], -1)
        N = np.stack([np.outer(nr[:, 0], c), np.repeat(nr[:, 1:2], len(a), 1), np.outer(nr[:, 0], s)], -1)
    elif axis == "x":
        G = np.stack([np.repeat(rows[:, 1:2], len(a), 1), np.outer(rows[:, 0], c), np.outer(rows[:, 0], s)], -1)
        N = np.stack([np.repeat(nr[:, 1:2], len(a), 1), np.outer(nr[:, 0], c), np.outer(nr[:, 0], s)], -1)
    else:
        G = np.stack([np.outer(rows[:, 0], c), np.outer(rows[:, 0], s), np.repeat(rows[:, 1:2], len(a), 1)], -1)
        N = np.stack([np.outer(nr[:, 0], c), np.outer(nr[:, 0], s), np.repeat(nr[:, 1:2], len(a), 1)], -1)
    L = np.concatenate([[0], np.linalg.norm(np.diff(rows, axis=0), axis=1).cumsum()])
    uv = np.stack(np.broadcast_arrays(a[None] / (2 * np.pi), L[:, None]), -1)
    F = grid_faces(len(rows), len(a))
    P, Nn = G.reshape(-1, 3), N.reshape(-1, 3)
    p0 = P[F[:, 0]]
    fn = np.cross(P[F[:, 2]] - p0, P[F[:, 3]] - P[F[:, 1]])
    keep = np.linalg.norm(fn, axis=1) > 1e-12
    F, fn = F[keep], fn[keep]
    bad = np.einsum("ij,ij->i", fn, Nn[F].mean(1)) < 0
    F[bad] = F[bad][:, ::-1]
    return P + np.asarray(center, float), Nn, uv.reshape(-1, 2), F


def xform(prim, R=None, t=(0, 0, 0)):
    P, N, UV, F = prim
    if R is not None:
        P, N = P @ R.T, N @ R.T
    return P + np.asarray(t, float), N, UV, F


def sweep(path, section, up=(0, 0, 1), scale=None, caps=True, frame=None):
    """Sweep a closed 2d section [(b, u)...] (counter clockwise) along a path."""
    path = np.asarray(path, float)
    n = len(path)
    if frame is None:
        T = unit(np.gradient(path, axis=0))
        B = unit(np.cross(T, np.asarray(up, float)))
        U = np.cross(B, T)
    else:
        T, B, U = frame
    S = np.asarray(section, float)
    if S.ndim == 2:
        S = np.repeat(S[None], n, 0)
    if scale is not None:
        S = S * np.asarray(scale, float).reshape(n, -1)[:, None, :]
    m = S.shape[1]
    G = path[:, None] + S[..., :1] * B[:, None] + S[..., 1:] * U[:, None]
    # faceted section edges, smooth along the path
    A = G
    C = np.roll(G, -1, axis=1)
    en = unit(np.cross(np.gradient(A, axis=0) + 1e-12, C - A))
    ctr = G.mean(1, keepdims=True)
    if np.einsum("ijk,ijk->", en, (A + C) / 2 - ctr) < 0:
        en = -en
    # smooth normals across section edges that bend by less than ~40 degrees
    prv = np.roll(en, 1, axis=1); nxt = np.roll(en, -1, axis=1)
    na = np.where((np.einsum("ijk,ijk->ij", en, prv) > 0.76)[..., None], unit(en + prv), en)
    nc = np.where((np.einsum("ijk,ijk->ij", en, nxt) > 0.76)[..., None], unit(en + nxt), en)
    P = np.stack([A, C], 2).reshape(n, -1, 3)
    N = np.stack([na, nc], 2).reshape(n, -1, 3)
    L = np.concatenate([[0], np.linalg.norm(np.diff(path, axis=0), axis=1).cumsum()])
    per = np.linalg.norm(C - A, axis=-1).cumsum(1)
    uvv = np.stack([per - np.linalg.norm(C - A, axis=-1), per], 2).reshape(n, -1)
    uv = np.stack(np.broadcast_arrays(L[:, None], uvv), -1)
    M = 2 * m
    i, j = np.meshgrid(np.arange(n - 1), np.arange(0, M, 2), indexing="ij")
    i, j = i.ravel(), j.ravel()
    F = np.stack([i * M + j, (i + 1) * M + j, (i + 1) * M + j + 1, i * M + j + 1], 1)
    Pf, Nf = P.reshape(-1, 3), N.reshape(-1, 3)
    fn = np.cross(Pf[F[:, 2]] - Pf[F[:, 0]], Pf[F[:, 3]] - Pf[F[:, 1]])
    bad = np.einsum("ij,ij->i", fn, Nf[F].mean(1)) < 0
    F[bad] = F[bad][:, ::-1]
    prim = (Pf, Nf, uv.reshape(-1, 2), F)
    if caps:
        prim = join([prim, disc_cap(G[0], -T[0]), disc_cap(G[-1], T[-1])])
    return prim


def rrect(w, h, r, seg=3):
    """Rounded rectangle section, counter clockwise."""
    r = min(r, w / 2 * .99, h / 2 * .99)
    out = []
    for cx, cy, a in ((w/2-r, h/2-r, 0), (-w/2+r, h/2-r, 90), (-w/2+r, -h/2+r, 180), (w/2-r, -h/2+r, 270)):
        for k in np.linspace(0, 90, seg + 1):
            t = np.radians(a + k)
            out.append((cx + r*np.cos(t), cy + r*np.sin(t)))
    return np.array(out)


class BSurf:
    """Clamped uniform tensor product cubic B-spline surface."""

    def __init__(self, ctrl):
        self.C = np.asarray(ctrl, float)
        self.nu, self.nv = self.C.shape[:2]
        self.ku, self.kv = self._knots(self.nu), self._knots(self.nv)

    @staticmethod
    def _knots(n, k=3):
        return np.concatenate([np.zeros(k), np.linspace(0, 1, n - k + 1), np.ones(k)])

    def _basis(self, t, x):
        from scipy.interpolate import BSpline
        x = np.clip(x, 0, 1 - 1e-9)
        return BSpline.design_matrix(x.ravel(), t, 3).toarray()

    def __call__(self, u, v):
        u, v = np.broadcast_arrays(np.asarray(u, float), np.asarray(v, float))
        s = np.sign(v) + (v == 0)
        B, D = self._basis(self.ku, u), self._basis(self.kv, np.abs(v))
        P = np.einsum("pi,pj,ijk->pk", B, D, self.C, optimize=True).reshape(u.shape + (3,))
        P[..., 1] *= s
        return P

    def normal(self, u, v, e=1.5e-3):
        u, v = np.broadcast_arrays(np.asarray(u, float), np.asarray(v, float))
        s = np.sign(v) + (v == 0)
        a = np.abs(v)
        Su = self(np.clip(u + e, 0, 1), a) - self(np.clip(u - e, 0, 1), a)
        Sv = self(u, np.clip(a + e, 0, 1)) - self(u, np.clip(a - e, 0, 1))
        N = -unit(np.cross(Su, Sv))
        # symmetry plane: no lateral normal component
        N[..., 1] = np.where(a < 1e-6, 0, N[..., 1])
        N = unit(N)
        N[..., 1] *= s
        return N
