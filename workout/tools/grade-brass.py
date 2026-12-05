"""The brass medal's grade and clean-up (DESIGN.md section 1 mixes only). Runs once on render-objects.mjs output.

  python3 -I tools/grade-brass.py <renders in> <renders out>
  e.g. python3 -I tools/grade-brass.py tools/.raw/renders public/assets/objects/renders

Reads medal-brass.webp and medal-brass-spin.webp from <renders in> (the ungraded renders from
tools/render-objects.mjs) and writes medal-brass.webp, medal-brass@512.webp and medal-brass-spin.webp to
<renders out>: luminance mapped through soot, amber-deep, amber-core and bone-hi, and the small dark pits of the
matte field filled from the field around them (the rim's grooves are kept). Grading a file twice darkens it, so
always start from the ungraded renders. Needs numpy and Pillow.
"""
import sys
import numpy as np
from PIL import Image, ImageFilter

SRC, OUT = sys.argv[1], sys.argv[2]

# DESIGN.md section 1
SOOT = (13, 11, 9)
AMBER_DEEP = (154, 61, 20)
AMBER_CORE = (255, 212, 90)
BONE_HI = (255, 250, 240)


def mix(a, b, t):
    return tuple(a[i] * (1 - t) + b[i] * t for i in range(3))


# luminance -> colour: soot, amber-deep in shadow, amber-deep, the two mixed, amber-core, bone-hi at the speculars
RAMP = [
    (0.00, SOOT),
    (0.16, mix(SOOT, AMBER_DEEP, 0.55)),
    (0.30, AMBER_DEEP),
    (0.52, mix(AMBER_DEEP, AMBER_CORE, 0.5)),
    (0.80, AMBER_CORE),
    (1.00, BONE_HI),
]


def ramp(lum):
    out = np.zeros(lum.shape + (3,), dtype=np.float64)
    xs = [p for p, _ in RAMP]
    for c in range(3):
        out[..., c] = np.interp(lum, xs, [col[c] for _, col in RAMP])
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


def depit(rgba, size, thresh, flat, grow, region=None, max_side=6, max_area=30, cap=0.5):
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
    need = np.maximum(0.05, thresh * np.clip(mlum / 0.3, 0, 1))
    pit = blobs(((mlum - lum) > need) & field, max_side, max_area)
    mask = dilate(pit, grow) & field
    out = rgba.copy()
    out[mask, :3] = med[mask]
    return out, int(pit.sum()), int(mask.sum())


def grade(rgba, strength=1.0):
    rgb = rgba[..., :3]
    lum = luminance(rgb)
    graded = ramp(lum)
    out = rgba.copy()
    out[..., :3] = rgb * (1 - strength) + graded * strength
    return out


def load(path):
    return np.asarray(Image.open(path).convert('RGBA'), dtype=np.float64)


def save(arr, path, q=90):
    Image.fromarray(np.clip(np.round(arr), 0, 255).astype(np.uint8), 'RGBA').save(path, 'WEBP', quality=q, method=6, alpha_quality=100)


# ---- the still: pits out, then the grade ----
still = load(f'{SRC}/medal-brass.webp')
yy, xx = np.mgrid[0:1024, 0:1024]
infield = np.hypot(yy - 512, xx - 512) < 0.283 * 1024
clean, n, m = depit(still, 11, 0.18, 0.16, 3, region=infield, max_side=14, max_area=120, cap=1.0)
print('still pits', n, 'pixels replaced', m)
graded = grade(clean)
save(graded, f'{OUT}/medal-brass.webp')
half = Image.fromarray(np.clip(np.round(graded), 0, 255).astype(np.uint8), 'RGBA').resize((512, 512), Image.LANCZOS)
half.save(f'{OUT}/medal-brass@512.webp', 'WEBP', quality=90, method=6, alpha_quality=100)

# ---- the turntable: cell by cell (320 px cells), smaller pits ----
sheet = load(f'{SRC}/medal-brass-spin.webp')
total = 0
for r in range(4):
    for c in range(6):
        y, x = r * 320, c * 320
        cell = sheet[y:y + 320, x:x + 320]
        cc, n, m = depit(cell, 5, 0.12, 0.12, 1, max_side=6, max_area=24, cap=0.62)
        total += n
        sheet[y:y + 320, x:x + 320] = cc
print('sheet pits', total)
save(grade(sheet), f'{OUT}/medal-brass-spin.webp', q=88)
print('done')
