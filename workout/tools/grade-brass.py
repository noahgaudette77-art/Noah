"""The medals' post-process (DESIGN.md section 1 colours and their mixes only). Runs once on render-objects.mjs output.

  RENDER_OUT=tools/.raw/renders node tools/render-objects.mjs medal-iron medal-brass medal-iron-plain
  python3 -I tools/grade-brass.py tools/.raw/renders public/assets/objects/renders

Reads the ungraded stills medal-brass.webp, medal-iron.webp and medal-iron-plain.webp from <renders in> and writes
<id>.webp (1024 px) and <id>@512.webp to <renders out>:

  depit   the small dark pits of the matte field are filled from the field around them (the rim's grooves are kept)
  enamel  the record's ring (render-objects.mjs ENAMEL) is graded through soot, blood-dark, blood-deep and blood, its
          gloss a mix of blood and bone-hi
  brass   only: a matte brass. Luminance runs through soot, amber-deep and rust up to mixes of rust and amber-core; the
          brightest highlight stays below amber-core. The lamp hangs straight above, so the light falls off down the
          object: the upper bevel is lit and the lower rim falls to soot. The field under the figure stays bright
          enough for the struck figure (ink) to read at 4.5:1 or better.
  iron    no grade: its metal is its own grey.
  plain   the iron blank with no enamel (the medal not earned yet, Medal.tsx earned={false}): depitted as iron, then
          graded unlit as a solid disc. Its light is taken down towards soot, a little over half of it at the top
          and under a third down the lower rim (the lamp's falloff), its alpha kept whole, so the blank is one solid
          object with its rim and nothing behind it shows through; its shadow on the wall is soot, not black.

No turntable sheets: a medal is struck, not turned. It also updates the three renders' entries in
public/assets/manifest.json. Grading a file twice darkens it, so always start from the ungraded renders.
Needs numpy and Pillow.
"""
import datetime
import json
import os
import sys

import numpy as np
from PIL import Image, ImageFilter

SRC, OUT = sys.argv[1], sys.argv[2]

# DESIGN.md section 1
SOOT = (13, 11, 9)
INK = (16, 15, 14)
AMBER_DEEP = (154, 61, 20)
AMBER_CORE = (255, 212, 90)
RUST = (156, 74, 34)
BLOOD = (179, 18, 27)
BLOOD_DEEP = (138, 6, 17)
BLOOD_DARK = (74, 0, 6)
BONE_HI = (255, 250, 240)
DIM = (143, 136, 125)


def mix(a, b, t):
    return tuple(a[i] * (1 - t) + b[i] * t for i in range(3))


# luminance (after the lamp's falloff) -> colour. Brass: soot, amber-deep in shadow, rust, then rust warmed towards
# amber-core where the lamp falls on it, aged with a little dim (old brass, not new gold). The top stop is below
# amber-core.
def aged(c, t=0.2):
    return mix(c, DIM, t)


BRASS = [
    (0.00, SOOT),
    (0.10, mix(SOOT, AMBER_DEEP, 0.6)),
    (0.22, AMBER_DEEP),
    (0.33, aged(RUST, 0.08)),
    (0.44, aged(mix(RUST, AMBER_CORE, 0.38))),
    (0.60, aged(mix(RUST, AMBER_CORE, 0.58))),
    (0.80, aged(mix(RUST, AMBER_CORE, 0.78), 0.14)),
    (1.00, mix(RUST, AMBER_CORE, 0.88)),
]
# enamel: glass over metal, deep red with a gloss
ENAMEL = [
    (0.00, SOOT),
    (0.10, BLOOD_DARK),
    (0.18, BLOOD_DEEP),
    (0.30, BLOOD),
    (0.55, mix(BLOOD, BONE_HI, 0.35)),
    (1.00, mix(BLOOD, BONE_HI, 0.6)),
]

# the render's geometry (render-objects.mjs: fill 0.8, fov 20; the medal is 1 wide): px per model unit on the front
# face of a 1024 px still, and the enamel ring's radii (render-objects.mjs ENAMEL.r)
SCALE = 839.0
RING = (0.3835, 0.4105)
FIELD = 0.356


def ramp(lum, stops):
    out = np.zeros(lum.shape + (3,), dtype=np.float64)
    xs = [p for p, _ in stops]
    for c in range(3):
        out[..., c] = np.interp(lum, xs, [col[c] for _, col in stops])
    return out


def luminance(rgb):
    return (0.2126 * rgb[..., 0] + 0.7152 * rgb[..., 1] + 0.0722 * rgb[..., 2]) / 255.0


def median(rgb, size):
    img = Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8))
    return np.asarray(img.filter(ImageFilter.MedianFilter(size)), dtype=np.float64)


def dilate(mask, r):
    img = Image.fromarray((mask * 255).astype(np.uint8))
    return np.asarray(img.filter(ImageFilter.MaxFilter(2 * r + 1))) > 127


def blobs(mask, max_side, max_area):
    """Keep only small, compact components (pits); drop lines (the rim's grooves) and large areas."""
    keep = np.zeros_like(mask)
    seen = np.zeros_like(mask)
    h, w = mask.shape
    for y0, x0 in zip(*np.nonzero(mask)):
        if seen[y0, x0]:
            continue
        stack, comp = [(y0, x0)], []
        seen[y0, x0] = True
        while stack:
            y, x = stack.pop()
            comp.append((y, x))
            for dy in (-1, 0, 1):
                for dx in (-1, 0, 1):
                    ny, nx = y + dy, x + dx
                    if 0 <= ny < h and 0 <= nx < w and mask[ny, nx] and not seen[ny, nx]:
                        seen[ny, nx] = True
                        stack.append((ny, nx))
        ys = [p[0] for p in comp]
        xs = [p[1] for p in comp]
        if max(ys) - min(ys) < max_side and max(xs) - min(xs) < max_side and len(comp) <= max_area:
            for p in comp:
                keep[p] = True
    return keep


def depit(rgba, size, thresh, flat, grow, region=None, max_side=6, max_area=30, cap=0.5, floor=0.05):
    """Pits are small dark holes (with a lit lip) on the matte field: replace them with the field around them."""
    rgb = rgba[..., :3]
    a = rgba[..., 3]
    med = median(rgb, size)
    lum, mlum = luminance(rgb), luminance(med)
    # how flat the field is around a pixel: the spread of the smoothed image nearby (rims and edges are not flat)
    mimg = Image.fromarray(np.clip(mlum * 255, 0, 255).astype(np.uint8))
    hi = np.asarray(mimg.filter(ImageFilter.MaxFilter(size + 2)), dtype=np.float64) / 255
    lo = np.asarray(mimg.filter(ImageFilter.MinFilter(size + 2)), dtype=np.float64) / 255
    smooth = (hi - lo) < flat
    # the matte field only: darker than the polished rim
    field = (mlum < cap) & (a > 250) & smooth
    if region is not None:
        field &= region
    # in the darker part of the field a pit is less deep in absolute terms: the threshold follows the field's light
    need = np.maximum(floor, thresh * np.clip(mlum / 0.3, 0, 1))
    pit = blobs(((mlum - lum) > need) & field, max_side, max_area)
    mask = dilate(pit, grow) & field
    out = rgba.copy()
    out[mask, :3] = med[mask]
    return out, int(pit.sum()), int(mask.sum())


def smoothstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def geometry(n):
    yy, xx = np.mgrid[0:n, 0:n]
    k = n / 1024.0
    r = np.hypot(yy - n / 2 + 0.5, xx - n / 2 + 0.5) / (SCALE * k)
    v = (yy - n / 2 + 0.5) / (0.5 * SCALE * k)  # -1 at the medal's top edge, 1 at its bottom edge
    return r, v


def falloff(v):
    """The lamp is straight above: full light over the upper half, falling away down the lower half."""
    return 1.0 - 0.5 * smoothstep(-0.2, 1.05, v)


def enamel_mask(rgb, r):
    """The ring: inside its band, and red (the render's enamel is pure blood; brass and iron never are)."""
    red = rgb[..., 0] / np.maximum(rgb[..., 1], 4.0)
    band = smoothstep(RING[0] - 0.006, RING[0] - 0.002, r) * (1 - smoothstep(RING[1] + 0.002, RING[1] + 0.006, r))
    return band * smoothstep(1.8, 3.0, red)


def grade(rgba, brass):
    rgb = rgba[..., :3]
    r, v = geometry(rgba.shape[0])
    lum = luminance(rgb)
    lit = lum * falloff(v)
    em = enamel_mask(rgb, r)[..., None]
    out = rgba.copy()
    metal = ramp(lit, BRASS) if brass else rgb
    out[..., :3] = metal * (1 - em) + ramp(lit, ENAMEL) * em
    return out


# the blank's light: the share of each pixel's distance from soot it keeps, from the top of the disc to its lower rim
UNLIT = (0.55, 0.30)


def unlit(rgba):
    """The blank, not lit by the record yet: a solid iron disc taken down towards soot, the lamp's falloff kept."""
    _, v = geometry(rgba.shape[0])
    keep = UNLIT[0] - (UNLIT[0] - UNLIT[1]) * smoothstep(-0.6, 1.05, v)
    out = rgba.copy()
    soot = np.array(SOOT, dtype=np.float64)
    out[..., :3] = soot + (rgba[..., :3] - soot) * keep[..., None]
    # its shadow on the wall: soot, the darkest colour there is (the render casts it black)
    out[(rgba[..., :3].sum(-1) < 12) & (rgba[..., 3] < 250), :3] = soot
    return out


def load(path):
    return np.asarray(Image.open(path).convert('RGBA'), dtype=np.float64)


def save(arr, path, q=90):
    Image.fromarray(np.clip(np.round(arr), 0, 255).astype(np.uint8), 'RGBA').save(path, 'WEBP', quality=q, method=6, alpha_quality=100)
    return os.path.getsize(path)


def contrast(rgba, fig=INK):
    """The struck figure (ink) against the median of the field where the figure sits."""
    r, v = geometry(rgba.shape[0])
    yy, xx = np.mgrid[0:rgba.shape[0], 0:rgba.shape[1]]
    zone = (r < FIELD * 0.9) & (np.abs(v) < 0.24) & (rgba[..., 3] > 250)
    med = np.median(rgba[zone][:, :3], axis=0)

    def rel(c):
        c = np.asarray(c, dtype=np.float64) / 255
        c = np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
        return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]

    return med, (rel(med) + 0.05) / (rel(fig) + 0.05)


sizes = {}
KINDS = ('brass', 'iron', 'iron-plain')
for kind in KINDS:
    still = load(f'{SRC}/medal-{kind}.webp')
    r, _ = geometry(1024)
    infield = r < FIELD * 0.97
    if kind == 'brass':
        clean, n, m = depit(still, 11, 0.18, 0.16, 3, region=infield, max_side=14, max_area=120, cap=1.0)
    else:
        # the iron field is dark: its pits are shallow in absolute terms
        clean, n, m = depit(still, 11, 0.12, 0.12, 3, region=infield, max_side=14, max_area=120, cap=1.0, floor=0.025)
    print(f'{kind}: pits {n}, pixels replaced {m}')
    graded = grade(clean, kind == 'brass')
    if kind == 'iron-plain':
        graded = unlit(graded)
    if kind == 'brass':
        med, cr = contrast(graded)
        print(f'{kind}: field under the figure {tuple(int(x) for x in med)}, ink figure {cr:.2f}:1')
    sizes[kind] = save(graded, f'{OUT}/medal-{kind}.webp')
    half = Image.fromarray(np.clip(np.round(graded), 0, 255).astype(np.uint8), 'RGBA').resize((512, 512), Image.LANCZOS)
    half.save(f'{OUT}/medal-{kind}@512.webp', 'WEBP', quality=90, method=6, alpha_quality=100)
    print(f'{kind}: {sizes[kind] // 1024} KB, @512 {os.path.getsize(f"{OUT}/medal-{kind}@512.webp") // 1024} KB')

# the manifest: what the three renders now are (paths relative to public/)
manifest = os.path.join(os.path.dirname(os.path.abspath(OUT.rstrip('/'))), '..', 'manifest.json')
manifest = os.path.normpath(manifest)
if os.path.basename(os.path.dirname(os.path.abspath(OUT.rstrip('/')))) == 'objects' and os.path.exists(manifest):
    with open(manifest) as f:
        m = json.load(f)
    today = datetime.date.today().isoformat()
    NOTES = {
        'brass': 'lamp straight overhead, satin metal, a blood enamel ring; graded to matte brass with the lamp\'s falloff, depitted; no turntable',
        'iron': 'lamp straight overhead, satin metal, a blood enamel ring; depitted, no grade; no turntable',
        'iron-plain': 'the unearned medal: the iron blank with no enamel, lamp straight overhead, satin metal; depitted, graded unlit as a solid disc (55% of its light at the top, 30% down the lower rim, towards soot)',
    }
    for kind in KINDS:
        key = f'obj-render-medal-{kind}'
        e = m['generated'].get(key, {})
        e.update({
            'tool': 'three.js in headless Chromium (tools/render-objects.mjs), then tools/grade-brass.py',
            'source': f'assets/objects/medal-{kind.split("-")[0]}.glb',
            'files': [f'assets/objects/renders/medal-{kind}.webp', f'assets/objects/renders/medal-{kind}@512.webp'],
            'note': NOTES[kind],
            'cost': 'free',
            # a rerun that changes nothing keeps the entry's date
            'updated': e['updated'] if e.get('updated') and e.get('note') == NOTES[kind] else today,
        })
        m['generated'][key] = e
    with open(manifest, 'w') as f:
        f.write(json.dumps(m, indent=2, ensure_ascii=False) + '\n')
    print('manifest updated')
print('done')
