# Contact sheets from a capture folder: one sheet per state with the three sizes side by side (fold),
# full-page sheets at 390, and an intro strip. Usage: sheets.py <captureDir> <outDir>
import sys, os, glob
from PIL import Image, ImageDraw
src, out = sys.argv[1], sys.argv[2]
os.makedirs(out, exist_ok=True)
names = sorted({os.path.basename(p).split('-', 1)[1].rsplit('-fold.png', 1)[0] for p in glob.glob(f'{src}/390-*-fold.png')})
H = 800
def fit(im, h): return im.resize((max(1, round(im.width * h / im.height)), h), Image.LANCZOS)
def row(ims, pad=16, bg=(34, 34, 34)):
    W = sum(i.width for i in ims) + pad * (len(ims) + 1); Hh = max(i.height for i in ims) + pad * 2
    s = Image.new('RGB', (W, Hh), bg); x = pad
    for i in ims: s.paste(i, (x, pad)); x += i.width + pad
    return s
for n in names:
    ims = []
    for sz in ('360', '390', '430'):
        p = f'{src}/{sz}-{n}-fold.png'
        if os.path.exists(p): ims.append(fit(Image.open(p).convert('RGB'), H))
    if ims: row(ims).save(f'{out}/fold-{n}.jpg', quality=86)
    p = f'{src}/390-{n}-full.png'
    if os.path.exists(p):
        im = Image.open(p).convert('RGB'); im = im.resize((390, round(im.height * 390 / im.width)), Image.LANCZOS)
        # split a long page into columns of 1400px
        cols = [im.crop((0, y, 390, min(im.height, y + 1400))) for y in range(0, im.height, 1400)]
        row(cols).save(f'{out}/full-{n}.jpg', quality=86)
fr = sorted(glob.glob(f'{src}/intro-*.png'))
if fr:
    ims = [fit(Image.open(p).convert('RGB'), 600) for p in fr]
    half = (len(ims) + 1) // 2
    a, b = row(ims[:half]), row(ims[half:])
    s = Image.new('RGB', (max(a.width, b.width), a.height + b.height), (34, 34, 34)); s.paste(a, (0, 0)); s.paste(b, (0, a.height)); s.save(f'{out}/intro-strip.jpg', quality=86)
print(len(names), 'states;', len(os.listdir(out)), 'sheets')
