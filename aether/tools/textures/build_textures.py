"""Procedural texture generator. Writes PNG sources and KTX2 (Basis UASTC) for the web.

Terrain needs numba.

KTX binary: set KTX=/path/to/ktx (Khronos KTX-Software 4.4). Without it the PNGs are kept.
"""
import os, subprocess, shutil
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "..", "public", "textures"); os.makedirs(OUT, exist_ok=True)
TMP = os.path.join(HERE, "out"); os.makedirs(TMP, exist_ok=True)
KTX = os.environ.get("KTX") or shutil.which("ktx")
rng = np.random.default_rng(7)


def save_ktx(name, arr):
    png = os.path.join(TMP, name + ".png"); Image.fromarray(arr).save(png)
    dst = os.path.join(OUT, name + ".ktx2")
    if not KTX:
        shutil.copy(png, OUT); print("no ktx binary, png only:", name); return
    subprocess.run([KTX, "create", "--format", "R8G8B8_UNORM", "--assign-tf", "linear", "--assign-primaries", "none", "--generate-mipmap",
                    "--encode", "uastc", "--uastc-quality", "2", "--uastc-rdo", "--uastc-rdo-l", "1.5", "--zstd", "18", png, dst], check=True)
    print(name, arr.shape, os.path.getsize(dst) // 1024, "KB")


def normals(h, sx, sy, wrap=(True, True)):
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * .5 * sx
    dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * .5 * sy
    if not wrap[0]: dy[0] = dy[1]; dy[-1] = dy[-2]
    n = np.stack([-dx, -dy, np.ones_like(h)], -1)
    return n / np.linalg.norm(n, axis=-1, keepdims=True)


enc = lambda n: np.clip(n * 127.5 + 127.5 + .5, 0, 255).astype(np.uint8)

# ── carbon fibre, 2x2 twill ────────────────────────────────────────────────
N = 512; tows = 8
y, x = np.mgrid[0:N, 0:N] / N * tows
ix, iy = np.floor(x).astype(int), np.floor(y).astype(int); fx, fy = x % 1, y % 1
warp = ((ix + iy) % 4) < 2
across = np.where(warp, fx, fy); along = np.where(warp, (y + ix) % 2, (x - iy) % 2) / 2
fib = .06 * np.sin(across * np.pi * 2 * 14)
prof = np.sqrt(np.clip(1 - (2 * across - 1) ** 2, 0, 1)) * .9
h = prof + .12 * np.sin(along * np.pi) + fib * .35
n = normals(h, 9, 9)
save_ktx("carbon_normal", enc(n))

# ── brushed titanium: r roughness streaks, g fine scratches, b large variation ──
H, W = 512, 512
def streak(sc, k):
    f = np.fft.fft2(rng.standard_normal((H, W)))
    u, v = np.fft.fftfreq(W)[None], np.fft.fftfreq(H)[:, None]
    g = np.exp(-(u * sc) ** 2 - (v * k) ** 2)
    a = np.real(np.fft.ifft2(f * g)); a = (a - a.min()) / (a.max() - a.min()); return a
r = streak(260, 1.2) * .7 + streak(90, .8) * .3
g = streak(420, .4); b = streak(24, 24)
eq = lambda a: np.argsort(np.argsort(a.ravel())).reshape(a.shape) / a.size
save_ktx("brushed", (np.stack([eq(r), eq(g), eq(b)], -1) * 255).astype(np.uint8))

# ── silver mountains: stream power erosion, ranges drain into the central valley ──
import heapq
from numba import njit

M = 640; N = 1024


@njit(cache=False)
def evolve(h, U, K, m, dt, dx, steps):
    H, W = h.shape
    di = np.array([-1, 1, 0, 0, -1, -1, 1, 1]); dj = np.array([0, 0, -1, 1, -1, 1, -1, 1])
    dl = np.array([1, 1, 1, 1, 1.41421, 1.41421, 1.41421, 1.41421])
    base = H // 2
    for s_ in range(steps):
        rec = np.full(H * W, -1); order = np.empty(H * W, np.int64); k = 0
        seen = np.zeros(H * W, np.bool_); L = np.ones(H * W)
        q = [(0.0, 0)]; q.pop()
        for j in range(W):
            for i in (base - 1, base, base + 1):
                c = i * W + j; heapq.heappush(q, (h[i, j], c)); seen[c] = True
        while q:                                     # priority flood: every cell drains, no pits
            z, c = heapq.heappop(q); order[k] = c; k += 1
            i, j = c // W, c % W
            for n in range(8):
                a = i + di[n]; b = (j + dj[n]) % W
                if a < 0 or a >= H: continue
                e = a * W + b
                if not seen[e]:
                    seen[e] = True; rec[e] = c; L[e] = dl[n] * dx
                    heapq.heappush(q, (max(h[a, b], z + 1e-4), e))
        # steepest descent receiver among already drained neighbours
        A = np.full(H * W, dx * dx)
        for t in range(k - 1, -1, -1):
            c = order[t]
            if rec[c] >= 0: A[rec[c]] += A[c]
        for t in range(k):
            c = order[t]; r = rec[c]; i, j = c // W, c % W
            if r < 0: h[i, j] = 0.0; continue
            hr = h[r // W, r % W]; f = K * A[c] ** m * dt / L[c]
            h[i, j] = max((h[i, j] + U[i, j] * dt + f * hr) / (1 + f), hr)
        # hillslope creep
        for r_ in range(1):
            g = h.copy()
            for i in range(1, H - 1):
                for j in range(W):
                    lap = g[i - 1, j] + g[i + 1, j] + g[i, (j - 1) % W] + g[i, (j + 1) % W] - 4 * g[i, j]
                    h[i, j] += .035 * lap
    return h


def smooth(a, s_):
    f = np.fft.fft2(a); u, v = np.fft.fftfreq(a.shape[1])[None], np.fft.fftfreq(a.shape[0])[:, None]
    return np.real(np.fft.ifft2(f * np.exp(-2 * (np.pi * s_) ** 2 * (u * u + v * v))))

yy = np.abs(np.linspace(-1, 1, M))[:, None]
big = smooth(rng.standard_normal((M, M)), 34); big = (big - big.min()) / np.ptp(big)
U = np.clip((yy - .10) / .5, 0, 1) ** 1.1 * (.35 + 1.3 * big)
h = smooth(rng.standard_normal((M, M)), 3) * 4 + 5 * yy
h = evolve(h.astype(np.float64), U, .055, .46, 1.0, 1800 / M, 150)
up = lambda a: np.asarray(Image.fromarray(a.astype(np.float32)).resize((N, N), Image.BICUBIC))
h = up(h)
d1 = smooth(rng.standard_normal((N, N)), 1.6); d2 = smooth(rng.standard_normal((N, N)), 4)
h = h / np.percentile(h, 99.9)
h = np.clip(h + (d1 / d1.std() * .0012 + d2 / d2.std() * .003) * np.clip(h * 4, 0, 1), 0, 1)
WORLD, HEIGHT = 1800.0, 330.0          # metres per tile, metres at height 1 (keep in sync with Terrain.tsx)
n = normals(h * HEIGHT, N / WORLD, N / WORLD, (False, True))
save_ktx("terrain_normal", enc(n))
q = (np.asarray(Image.fromarray(h.astype(np.float32)).resize((512, 512), Image.BILINEAR)) * 65535).astype(np.uint16)
rgb = np.stack([q >> 8, q & 255, np.zeros_like(q)], -1).astype(np.uint8)
Image.fromarray(rgb).save(os.path.join(OUT, "terrain_height.png"), optimize=True)
print("terrain_height", os.path.getsize(os.path.join(OUT, "terrain_height.png")) // 1024, "KB")
l = np.clip((n * np.array([-.7, .3, .55])).sum(-1), 0, 1)
Image.fromarray((l * 255).astype(np.uint8)).resize((768, 768)).save(os.path.join(TMP, "relief.png"))
