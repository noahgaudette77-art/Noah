#!/usr/bin/env python3
"""Bodoni Moda with its W kerned (DESIGN.md section 2: display type kerns).

The self-hosted Bodoni Moda (@fontsource-variable/bodoni-moda, latin subset, opsz axis) kerns V against the lowercase
(Ve -235, Va -237 at the titles' instance) but has no pair at all for W and a lowercase letter, so every title that
starts with a W ("Week", "Weight", "Weigh-in", "Workout") shows a gap after it. At the titles' instance (wght 560,
opsz 28) the space W leaves under its right arm across the x-height is within a few percent of V's, so W takes V's
own pairs, scaled by the ratio of those two spaces: the font's designer already chose how much that shape closes up.

  python3 tools/kern-bodoni.py

Reads the package's latin face from node_modules (and keeps an unprocessed copy in tools/.raw/), adds one GPOS pair
lookup (W against every lowercase and punctuation class V is kerned against in its class lookup) to every 'kern'
feature, and writes src/styles/fonts/bodoni-moda-latin-opsz-normal-kern.woff2, which src/styles/index.css serves in
place of the package's latin face. Nothing else in the font changes. Deterministic: a rerun writes the same bytes.
Bodoni Moda is under the SIL Open Font License 1.1 with no Reserved Font Name; the modified face stays under it.
"""
import os
import shutil
import sys

from fontTools.ttLib import TTFont
from fontTools.ttLib.tables import otTables as ot
from fontTools.varLib.instancer import instantiateVariableFont

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
SRC = os.path.join(ROOT, 'node_modules/@fontsource-variable/bodoni-moda/files/bodoni-moda-latin-opsz-normal.woff2')
RAW = os.path.join(HERE, '.raw/bodoni-moda-latin-opsz-normal.woff2')
OUT = os.path.join(ROOT, 'src/styles/fonts/bodoni-moda-latin-opsz-normal-kern.woff2')
# where the titles are set (index.css: .t-display-*, weight 560, font-variation-settings 'opsz' 28)
TITLES = {'wght': 560, 'opsz': 28}


def flat(glyph_set, name):
    """The glyph's outline as straight segments (quadratic splines flattened)."""
    from fontTools.pens.recordingPen import DecomposingRecordingPen
    pen = DecomposingRecordingPen(glyph_set)
    glyph_set[name].draw(pen)
    segs, cur, start = [], None, None
    for op, args in pen.value:
        if op == 'moveTo':
            cur = start = args[0]
        elif op == 'lineTo':
            segs.append((cur, args[0]))
            cur = args[0]
        elif op == 'qCurveTo':
            pts = [cur] + list(args)
            seq = [pts[0]]
            for i in range(1, len(pts) - 1):
                seq.append(pts[i])
                if i < len(pts) - 2:
                    seq.append(((pts[i][0] + pts[i + 1][0]) / 2, (pts[i][1] + pts[i + 1][1]) / 2))
            seq.append(pts[-1])
            p0 = seq[0]
            for j in range(1, len(seq) - 1, 2):
                c, p1 = seq[j], seq[j + 1]
                prev = p0
                for k in range(1, 9):
                    t = k / 8
                    q = ((1 - t) ** 2 * p0[0] + 2 * (1 - t) * t * c[0] + t * t * p1[0], (1 - t) ** 2 * p0[1] + 2 * (1 - t) * t * c[1] + t * t * p1[1])
                    segs.append((prev, q))
                    prev = q
                p0 = p1
            cur = args[-1]
        elif op in ('closePath', 'endPath') and cur is not None and start is not None:
            segs.append((cur, start))
    return segs


def right_space(font, name, x_height):
    """The mean space between the glyph's right edge and its advance, across the x-height (font units)."""
    gs = font.getGlyphSet()
    segs = flat(gs, name)
    adv = font['hmtx'][name][0]
    spaces = []
    for k in range(11):
        y = x_height * k / 10
        xs = [a[0] + (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) for a, b in segs if (a[1] - y) * (b[1] - y) <= 0 and a[1] != b[1]]
        if xs:
            spaces.append(adv - max(xs))
    return sum(spaces) / len(spaces)


def v_pairs(font):
    """V's class pairs (second glyphs and the advance change) in the class lookup that holds them, at this instance."""
    gpos = font['GPOS'].table
    for index, lookup in enumerate(gpos.LookupList.Lookup):
        if lookup.LookupType != 2:
            continue
        for st in lookup.SubTable:
            if st.Format != 2 or 'V' not in st.Coverage.glyphs:
                continue
            row = st.Class1Record[st.ClassDef1.classDefs.get('V', 0)]
            out = []
            for c2, rec in enumerate(row.Class2Record):
                dx = getattr(rec.Value1, 'XAdvance', 0) if rec.Value1 else 0
                if not dx or c2 == 0:
                    continue
                seconds = sorted(g for g, c in st.ClassDef2.classDefs.items() if c == c2)
                out.append((dx, seconds))
            if out:
                return index, lookup.LookupFlag, out
    sys.exit('no class pairs for V: has the package changed?')


def main():
    os.makedirs(os.path.dirname(RAW), exist_ok=True)
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    shutil.copyfile(SRC, RAW)
    font = TTFont(SRC)
    order = font.getGlyphOrder()
    # measure at the titles' instance
    inst = instantiateVariableFont(TTFont(SRC), TITLES)
    xh = inst['OS/2'].sxHeight
    ratio = right_space(inst, 'W', xh) / right_space(inst, 'V', xh)
    _, flag, pairs = v_pairs(inst)
    # W against the lowercase and punctuation V is kerned against (its capitals are its own business: W A exists)
    kerned = {}
    for dx, seconds in pairs:
        if any(g[:1].isupper() for g in seconds):
            continue
        for g in seconds:
            kerned[g] = int(round(dx * ratio))
    # one PairPos (format 1) lookup: W, then each second glyph in glyph order
    st = ot.PairPos()
    st.Format = 1
    st.Coverage = ot.Coverage()
    st.Coverage.glyphs = ['W']
    st.ValueFormat1 = 4  # XAdvance
    st.ValueFormat2 = 0
    pset = ot.PairSet()
    pset.PairValueRecord = []
    for g in sorted(kerned, key=order.index):
        rec = ot.PairValueRecord()
        rec.SecondGlyph = g
        rec.Value1 = ot.ValueRecord()
        rec.Value1.XAdvance = kerned[g]
        pset.PairValueRecord.append(rec)
    pset.PairValueCount = len(pset.PairValueRecord)
    st.PairSet = [pset]
    st.PairSetCount = 1
    lookup = ot.Lookup()
    lookup.LookupType = 2
    lookup.LookupFlag = flag
    lookup.SubTable = [st]
    lookup.SubTableCount = 1
    gpos = font['GPOS'].table
    gpos.LookupList.Lookup.append(lookup)
    gpos.LookupList.LookupCount = len(gpos.LookupList.Lookup)
    new = gpos.LookupList.LookupCount - 1
    for fr in gpos.FeatureList.FeatureRecord:
        if fr.FeatureTag == 'kern':
            fr.Feature.LookupListIndex.append(new)
            fr.Feature.LookupCount = len(fr.Feature.LookupListIndex)
    font.flavor = 'woff2'
    font.save(OUT, reorderTables=True)
    print(f'W takes V\'s pairs x {ratio:.3f}: ' + ', '.join(f'{g} {v}' for g, v in sorted(kerned.items(), key=lambda kv: order.index(kv[0]))[:12]) + f' ... ({len(kerned)} pairs)')
    print(f'wrote {os.path.relpath(OUT, ROOT)} ({os.path.getsize(OUT)} bytes)')


if __name__ == '__main__':
    main()
