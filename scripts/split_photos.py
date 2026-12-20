"""Découpe des images « deux photos côte à côte » en photos de départ et de fin.

Usage :
    python3 scripts/split_photos.py DOSSIER_IMAGES [--sheet apercu.jpg]

Chaque image est rattachée à un exercice par son nom de fichier (nom anglais ou
identifiant, la casse et la ponctuation sont ignorées). La moitié gauche (ou haute)
devient photos/<exercice>/start.jpg, l'autre moitié photos/<exercice>/end.jpg.
Le script régénère ensuite js/seed/photos.js et sw-photos.js.
"""

import argparse
import json
import re
import sys
import unicodedata
from pathlib import Path

from PIL import Image, ImageOps, ImageStat

ROOT = Path(__file__).resolve().parent.parent
MAX_SIDE = 1200
QUALITY = 82


def norm(s):
    s = unicodedata.normalize('NFD', s).encode('ascii', 'ignore').decode()
    return re.sub(r'[^a-z0-9]+', '', s.lower())


def exercises():
    src = (ROOT / 'js/seed/exercises.js').read_text(encoding='utf8') + (ROOT / 'js/seed/stretches.js').read_text(encoding='utf8')
    # Chaque fiche : un id puis, quelques lignes plus loin, son name.
    pairs = []
    for m in re.finditer(r"^\s*id: '([^']+)',", src, re.M):
        n = re.compile(r"^\s*name: '((?:[^'\\]|\\.)+)',", re.M).search(src, m.end())
        if n:
            pairs.append((m.group(1), n.group(1).replace("\\'", "'")))
    out = {}
    for ex_id, name in pairs:
        out[norm(ex_id)] = ex_id
        out[norm(name)] = ex_id
    return out


def column_profile(img, axis):
    """Écart-type de luminosité de chaque colonne (axis=0) ou ligne (axis=1)."""
    g = img.convert('L')
    w, h = g.size
    small = g.resize((min(w, 600), min(h, 400))) if axis == 0 else g.resize((min(w, 400), min(h, 600)))
    sw, sh = small.size
    px = small.load()
    prof = []
    n = sw if axis == 0 else sh
    for i in range(n):
        vals = [px[i, j] for j in range(sh)] if axis == 0 else [px[j, i] for j in range(sw)]
        m = sum(vals) / len(vals)
        prof.append((sum((v - m) ** 2 for v in vals) / len(vals)) ** 0.5)
    scale = (w / sw) if axis == 0 else (h / sh)
    return prof, scale


def find_split(img, axis):
    """Cherche une bande uniforme (séparation) proche du centre ; sinon coupe au milieu."""
    prof, scale = column_profile(img, axis)
    n = len(prof)
    lo, hi = int(n * 0.40), int(n * 0.60)
    runs = []
    i = lo
    while i < hi:
        if prof[i] < 4:
            j = i
            while j < n and prof[j] < 4:
                j += 1
            k = i
            while k > 0 and prof[k - 1] < 4:
                k -= 1
            runs.append((k, j))
            i = j
        else:
            i += 1
    runs = [r for r in runs if r[1] - r[0] >= 2]
    if runs:
        best = min(runs, key=lambda r: abs((r[0] + r[1]) / 2 - n / 2))
        return int(best[0] * scale), int(best[1] * scale), True
    mid = int((n / 2) * scale)
    return mid, mid, False


def trim(img, edge):
    """Retire la bordure uniforme laissée par la séparation, du côté indiqué."""
    from PIL import ImageChops

    w, h = img.size
    ref = {'right': (w - 1, h // 2), 'left': (0, h // 2), 'bottom': (w // 2, h - 1), 'top': (w // 2, 0)}[edge]
    bg = Image.new(img.mode, img.size, img.getpixel(ref))
    box = ImageChops.difference(img, bg).convert('L').point(lambda v: 255 if v > 24 else 0).getbbox()
    if not box:
        return img
    x0, y0, x1, y1 = 0, 0, w, h
    if edge == 'right':
        x1 = box[2]
    elif edge == 'left':
        x0 = box[0]
    elif edge == 'bottom':
        y1 = box[3]
    else:
        y0 = box[1]
    if (x1 - x0) < w * 0.9 or (y1 - y0) < h * 0.9:
        return img  # la « bordure » serait en fait de la photo : on ne coupe rien
    return img.crop((x0, y0, x1, y1))


def save(img, path):
    img = img.convert('RGB')
    img.thumbnail((MAX_SIDE, MAX_SIDE))
    path.parent.mkdir(parents=True, exist_ok=True)
    img.save(path, 'JPEG', quality=QUALITY, optimize=True, progressive=True)


def split_one(path, ex_id):
    img = ImageOps.exif_transpose(Image.open(path)).convert('RGB')
    w, h = img.size
    axis = 1 if h > w * 1.15 else 0
    a, b, gutter = find_split(img, axis)
    if axis == 0:
        first, second = img.crop((0, 0, a, h)), img.crop((b, 0, w, h))
    else:
        first, second = img.crop((0, 0, w, a)), img.crop((0, b, w, h))
    # Retire une éventuelle fine ligne de séparation restée au bord (trim ne coupe jamais plus de 10 %).
    first, second = (trim(first, 'right'), trim(second, 'left')) if axis == 0 else (trim(first, 'bottom'), trim(second, 'top'))
    out = ROOT / 'photos' / ex_id
    save(first, out / 'start.jpg')
    save(second, out / 'end.jpg')
    return {'axis': 'vertical' if axis == 0 else 'horizontal', 'gutter': gutter, 'size': (w, h)}


def regenerate():
    base = ROOT / 'photos'
    data = {}
    files = []
    if base.exists():
        for d in sorted(p for p in base.iterdir() if p.is_dir()):
            slots = [s for s in ('start', 'end') if (d / f'{s}.jpg').exists()]
            if slots:
                data[d.name] = slots
                files += [f'./photos/{d.name}/{s}.jpg' for s in slots]
    (ROOT / 'js/seed/photos.js').write_text(
        "// Photos intégrées au site : exercice → emplacements disponibles dans photos/<exercice>/.\n"
        "// Fichier généré par scripts/split_photos.py : ne pas modifier à la main.\n\n"
        f"export const BUNDLED_PHOTOS = {json.dumps(data, indent=2, ensure_ascii=False)};\n",
        encoding='utf8',
    )
    (ROOT / 'sw-photos.js').write_text(
        "// Photos mises en cache pour le hors connexion. Fichier généré par scripts/split_photos.py.\n"
        f"self.PHOTO_ASSETS = {json.dumps(files, indent=2)};\n",
        encoding='utf8',
    )
    return data


def contact_sheet(ids, out):
    tiles = []
    for ex_id in ids:
        pair = [Image.open(ROOT / 'photos' / ex_id / f'{s}.jpg') for s in ('start', 'end')]
        for p in pair:
            p.thumbnail((360, 270))
        row = Image.new('RGB', (740, 300), 'white')
        row.paste(pair[0], (0, 24))
        row.paste(pair[1], (380, 24))
        from PIL import ImageDraw

        ImageDraw.Draw(row).text((4, 4), ex_id, fill='black')
        tiles.append(row)
    if not tiles:
        return
    cols = 2
    rows = (len(tiles) + cols - 1) // cols
    sheet = Image.new('RGB', (740 * cols, 300 * rows), 'white')
    for i, t in enumerate(tiles):
        sheet.paste(t, ((i % cols) * 740, (i // cols) * 300))
    sheet.save(out, quality=80)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('folder')
    ap.add_argument('--sheet')
    args = ap.parse_args()
    names = exercises()
    done, unknown = [], []
    for path in sorted(Path(args.folder).iterdir()):
        if path.suffix.lower() not in ('.jpg', '.jpeg', '.png', '.webp', '.heic'):
            continue
        ex_id = names.get(norm(path.stem))
        if not ex_id:
            unknown.append(path.name)
            continue
        info = split_one(path, ex_id)
        done.append(ex_id)
        print(f'{path.name} -> {ex_id} ({info["axis"]}, séparation {"détectée" if info["gutter"] else "au milieu"})')
    data = regenerate()
    if args.sheet:
        contact_sheet(done, args.sheet)
    missing = [i for i in sorted(set(names.values())) if i not in data]
    print(f'\n{len(done)} image(s) traitée(s).')
    if unknown:
        print('Non reconnues :', ', '.join(unknown))
    print('Exercices encore sans photo :', ', '.join(missing) if missing else 'aucun')
    return 0


if __name__ == '__main__':
    sys.exit(main())
