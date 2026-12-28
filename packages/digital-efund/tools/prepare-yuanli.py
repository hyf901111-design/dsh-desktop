# /// script
# requires-python = ">=3.12,<3.13"
# dependencies = ["numpy==2.5.5", "scipy==1.18.1", "fast-simplification==0.2.0", "embreex==4.4.0.post1"]
# ///
"""Offline only. Run uv run tools/prepare-yuanli.py /path/to/蓝猩猩.stl from digital-efund."""

import base64
import hashlib
import json
import sys
import zlib
from pathlib import Path

import fast_simplification
import numpy as np
from embreex.mesh_construction import TriangleMesh
from embreex.rtcore_scene import EmbreeScene
from scipy.sparse import csr_matrix
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree

SOURCE_SHA = '2ae517d91eef862bc8ba297852fd98c5b8275bca56fa74d3d6eb3107a418ce6f'
# Connected shells, ordered by original face count. Keep the fingers and toes.
# Body, arms, strap, star, hair, nose, hair, muzzle, visor, ears, hair.
BUDGET = [9800, 2680, 2680, 3100, 1550, 1250, 1380, 1250, 4400, 4320, 1320, 1320, 1070]
STONE, RIM = [165, 166, 165], [207, 206, 198]
TINT = {3: RIM, 4: [231, 229, 217], 6: [137, 139, 142], 8: [190, 189, 183]}


def shells(path):
    with path.open('rb') as file:
        if hashlib.file_digest(file, 'sha256').hexdigest() != SOURCE_SHA:
            raise ValueError('Expected the original 蓝猩猩.stl. Shell order and surface inlays are model-specific.')
    stl = np.memmap(path, mode='r', offset=84, dtype=[('n', '<3f'), ('xyz', '<9f'), ('rgb', '<u2')])
    xyz = stl['xyz'].copy().reshape(-1, 3)
    xyz[np.abs(xyz) < 1e-7] = 0
    welded, index = np.unique(xyz.view('V12'), return_inverse=True)
    points = welded.view('<f4').reshape(-1, 3)
    faces = index.reshape(-1, 3).astype('i')
    edges = faces.ravel(), np.roll(faces, 1, axis=1).ravel()
    graph = csr_matrix((np.ones(faces.size, 'B'), edges), shape=(len(points),) * 2)
    count, labels = connected_components(graph, directed=False)
    assert count == len(BUDGET)
    shell = labels[faces[:, 0]]
    for i, k in enumerate(np.argsort(-np.bincount(shell))):
        mask = shell == k
        part = faces[mask]
        if i == 4:  # Discard the star's long mounting pin, buried in the torso.
            part = part[np.max(points[part, 2], axis=1) > 15]
        ids, local = np.unique(part, return_inverse=True)
        v, f = fast_simplification.simplify(
            points[ids].astype('d'), local.reshape(-1, 3).astype('i'),
            target_count=BUDGET[i], agg=4 if i == 4 else 6,
        )
        tint = np.tile(TINT.get(i, STONE), (len(v), 1))
        if i == 9:  # Retain the original STL's two-tone lens boundary.
            dist, nearest = cKDTree(points[part].mean(1)).query(v, 8)
            red = (stl['rgb'][mask][nearest] >> 10 & 31) / 31
            weight = np.average(red, weights=1 / (.15 + dist), axis=1)
            blend = np.clip((weight - .1) / .78, 0, 1)[:, None]
            tint = np.rint((1 - blend) * [72, 76, 80] + blend * RIM)
        yield v, f, tint


def inlay(shell, x, y, rgb):
    """Fit the mascot artwork onto the blank visor and muzzle by ray intersection."""
    v, f, _ = shell
    a, b, c = v[f].transpose(1, 2, 0)
    b, c = b - a, c - a
    area = b[0] * c[1] - b[1] * c[0]
    front = area > 1e-7
    a, b, c, area = a[:, front], b[:, front], c[:, front], area[front]

    def height(u, w):
        dx, dy = u - a[0], w - a[1]
        s, t = (dx * c[1] - dy * c[0]) / area, (dy * b[0] - dx * b[1]) / area
        inside = (s >= -1e-7) & (t >= -1e-7) & (s + t <= 1 + 1e-7)
        return np.max((a[2] + s * b[2] + t * c[2])[inside])

    z = np.array([height(u, w) for u, w in zip(x.flat, y.flat)])
    assert min(z) > 15
    pts = np.column_stack((x.ravel(), y.ravel(), z + .07))
    start = np.arange(len(pts)).reshape(x.shape)[:-1, :-1].reshape(-1, 1)
    width = x.shape[1]
    tri = start + [0, 1, width, 1, 1 + width, width]
    return pts, tri.reshape(-1, 3), np.tile(rgb, (len(pts), 1))


def expression(parts):
    for x, y, w, h in [(-6.65, 14.3, 3, 3), (6.65, 14.3, 3, 3), (-6.65, 18, 6, 1.5),
                       (6.65, 19.5, 3, 1.5), (4.4, 18, 1.5, 1.5), (8.9, 18, 1.5, 1.5)]:
        cols = np.linspace(x - w / 2, x + w / 2, 1 + int(w * 2))
        rows = np.linspace(y - h / 2, y + h / 2, 1 + int(h * 2))
        yield inlay(parts[9], *np.meshgrid(cols, rows), [255, 253, 244])
    # Taper the ends of the smile and follow the surface normal in profile.
    u, a = np.meshgrid(np.linspace(0, 1, 40), np.linspace(-1, 1, 4))
    x, y = -2.95 + 10 * u, .75 - 1.34 * u + 1.54 * u**2 + 3.15 * u**3
    slope = (-1.34 + 3.08 * u + 9.45 * u**2) / 10
    w = (.10 + .39 * u) * np.sqrt(1 - (2 * u - 1)**18)
    w[:, 0], w[:, -1] = .035, .13
    k = a * w / np.sqrt(1 + slope**2)
    yield inlay(parts[8], x - slope * k, y + k, [100, 101, 100])


def occlusion(v, f):
    """Cosine-weighted visibility with a short falloff on the stone, including the base."""
    scene = EmbreeScene()
    TriangleMesh(scene, v.astype('f'), f.astype('i'))
    a, b, c = v[f].transpose(1, 0, 2)
    face_normals = np.cross(b - a, c - a)
    n = np.zeros_like(v)
    for corner in f.T:
        np.add.at(n, corner, face_normals)
    n /= np.linalg.norm(n, axis=1, keepdims=True).clip(1e-9)
    blocked, total = np.zeros(len(v)), np.zeros(len(v))
    for i in range(256):
        y = (i + .5) / 128 - 1
        theta, r = i * np.pi * (3 - np.sqrt(5)), np.sqrt(1 - y*y)
        direction = np.array([r * np.cos(theta), y, r * np.sin(theta)])
        weight = n @ direction
        mask = weight > 0
        start = (v[mask] + n[mask] * .04).astype('f')
        rays = np.tile(direction.astype('f'), (len(start), 1))
        distance = scene.run(start, rays, query='DISTANCE')
        if y < 0:
            distance = np.minimum(distance, start[:, 1] / -y)
        blocked[mask] += weight[mask] * np.exp(-distance / 6.4)
        total[mask] += weight[mask]
    return 1 - .86 * blocked / total.clip(.01)


def encode(array):
    return base64.b64encode(zlib.compress(array.tobytes(), 9, wbits=-15)).decode()


def build(src):
    parts = list(shells(src))
    parts.extend(expression(parts))
    vertices, faces, colors = zip(*parts)
    v = np.vstack(vertices)
    v[:, 1] = np.maximum(0, v[:, 1] + 33.769352)
    offsets = np.cumsum([0] + list(map(len, vertices)))
    f = np.vstack([face + start for face, start in zip(faces, offsets)])
    rgb = np.vstack(colors) / 255
    linear = np.where(rgb > .04045, ((rgb + .055) / 1.055)**2.4, rgb / 12.92)
    ao = occlusion(v, f[:sum(map(len, faces[:len(BUDGET)]))])
    # Welding after quantization also removes collapsed triangles inside the star.
    pos = np.rint(v * 256).astype('i')
    _, first, merged = np.unique(pos, axis=0, return_index=True, return_inverse=True)
    f = merged[f]
    a, b, c = pos[first][f].transpose(1, 0, 2)
    valid = np.any(np.cross(b - a, c - a), axis=1)
    used, start, inv = np.unique(f[valid], return_index=True, return_inverse=True)
    # Order vertices by first use to improve locality in the index buffer.
    traversal = np.argsort(start)
    order = first[used[traversal]]
    indices = np.argsort(traversal)[inv]
    assert len(order) < 65536 and np.max(abs(pos)) < 32768
    return dict(source=src.name, sha256=SOURCE_SHA, height=70 * 256,
                position=encode(pos[order].astype('<i2')),
                color=encode(np.rint((linear * ao[:, None])[order] * 255).astype('u1')),
                index=encode(indices.astype('<u2')))


if __name__ == '__main__':
    target = Path(__file__).resolve().parents[1] / 'assets' / 'yuanli-stone.json'
    target.write_text(json.dumps(build(Path(sys.argv[1])), ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
