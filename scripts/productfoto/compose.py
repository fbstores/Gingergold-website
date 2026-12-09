import sys; sys.path.insert(0, '/tmp/mock')
from masks import bottle_mask, cap_mask
from PIL import Image, ImageFilter, ImageDraw
import numpy as np

def smooth_cap(m, cut=None):
    if cut: m = m.copy(); m[cut:] = 0
    rows = [y for y in range(m.shape[0]) if m[y].any()]
    top, bot = rows[0], rows[-1]
    L = np.array([np.nonzero(m[y])[0][0] for y in rows]); R = np.array([np.nonzero(m[y])[0][-1] for y in rows])
    k = int(len(rows) * 0.18)
    l0, r0 = int(np.percentile(L[k:], 30)) + 2, int(np.percentile(R[k:], 70)) - 2
    out = np.zeros_like(m)
    for i, y in enumerate(rows):
        l, r = (L[i], R[i]) if i < k else (l0, r0)
        out[y, max(l, l0):min(r, r0) + 1] = 1
    return out[top:bot + 1], top, bot


def cap_cutout(path, cap_w, warm=(1.0, 0.95, 0.80), squash=None):
    im = Image.open(path).convert('RGB')
    a = np.asarray(im.convert('HSV')).astype(int)
    sat = (a[..., 1] > 28) & (a[..., 2] > 60)
    H, W = sat.shape
    cols = [x for x in range(W) if sat[:, x].sum() > H * 0.25]
    xl, xr = cols[0] + 3, cols[-1] - 3
    xs = np.arange(xl, xr + 1)
    tops = np.array([np.nonzero(sat[:, x])[0].min() for x in xs], float)
    bots = np.array([np.nonzero(sat[:, x])[0].max() for x in xs], float)
    # gladde ellips-achtige curves (2e-graads fit) voor boven- en onderrand
    u = (xs - (xl + xr) / 2) / ((xr - xl) / 2)
    tops = (tops + tops[::-1]) / 2; bots = (bots + bots[::-1]) / 2
    e = np.abs(u) > 0.9
    Tc, Te = tops.min(), max(tops[e].mean(), tops.min() + (xr - xl) * 0.05)
    Bc, Be = bots.max(), bots[e].mean()
    Be = min(Be, Bc - (xr - xl) * 0.045)
    cu = np.sqrt(np.clip(1 - u ** 2, 0, 1))
    T = Tc + (Te - Tc) * (1 - cu); B = Be + (Bc - Be) * cu - 2
    m = np.zeros((H, W), float)
    Y = np.arange(H)[:, None]
    m[:, xl:xr + 1] = np.clip(Y - T[None, :] + 0.5, 0, 1) * np.clip(B[None, :] - Y + 0.5, 0, 1)
    im = im.crop((xl, 0, xr + 1, int(B.max()) + 2)); m = m[:int(B.max()) + 2, xl:xr + 1]
    top = int(T.min()); im = im.crop((0, top, im.width, im.height)); m = m[top:]
    if squash:  # bovenvlak minder van bovenaf gezien (zelfde ooghoogte als de fles)
        k, f = squash; k -= top
        A = np.asarray(im).astype(float)
        n = int(k * f)
        src_rows = np.concatenate([k - (n - np.arange(n)) / f, np.arange(k, A.shape[0])])
        idx = np.clip(np.round(src_rows).astype(int), 0, A.shape[0] - 1)
        im = Image.fromarray(A[idx].astype(np.uint8)); m = m[idx]
    ch = int(im.height * cap_w / im.width)
    im = im.resize((cap_w, ch), Image.LANCZOS)
    ca = np.asarray(im).astype(float) * warm
    ca = 128 + (ca - 128) * 1.12
    # randen iets donkerder (ronde dop)
    t = np.linspace(-1, 1, cap_w)[None, :, None]
    ca = ca * (0.80 + 0.20 * np.sqrt(np.clip(1 - t ** 2, 0, 1)))
    im = Image.fromarray(ca.clip(0, 255).astype(np.uint8))
    mi = Image.fromarray((m * 255).astype(np.uint8)).resize((cap_w, ch), Image.LANCZOS)
    return im, mi

def make(bottle_path, cap_crop, squash, label_path, fill_y, cap_w, cap_bottom, label_top, label_h, pad_top, out):
    src = Image.open(bottle_path).convert('RGB')
    W, H = src.size
    m = bottle_mask(bottle_path).astype(float)
    Lum = np.asarray(src.convert('L')).astype(float) / 255
    rows = np.nonzero(m.any(1))[0]
    body = m[(rows[0] + rows[-1]) // 2]
    bx = np.nonzero(body)[0]; cx = (bx[0] + bx[-1]) / 2; r = (bx[-1] - bx[0]) / 2
    X = np.arange(W)[None, :].repeat(H, 0); Y = np.arange(H)[:, None].repeat(W, 1)
    t = np.clip((X - cx) / r, -1, 1)
    cyl = np.sqrt(np.clip(1 - t ** 2, 0, 1))
    rgba = np.zeros((H, W, 4))
    # leeg glas: lichte reflecties, verder doorzichtig
    edge = np.clip((1 - Lum) * 3.2, 0, 1)
    rgba[..., :3] = 235
    rgba[..., 3] = (0.10 + 0.75 * edge) * m
    # sap: troebel goudgeel, donkerder aan de randen (cilinder) en details uit de foto
    juice = (Y >= fill_y) & (m > 0)
    base = np.array([224, 172, 52], float); dark = np.array([112, 74, 16], float)
    shade = (0.35 + 0.65 * cyl ** 0.7)[..., None]
    col = dark + (base - dark) * shade
    col = col * (0.42 + 0.58 * Lum[..., None] ** 3)
    # binnenrand van het glas: lichte rand net binnen de buitenkant (breking)
    rim = np.exp(-((np.abs(t) - 0.9) / 0.035) ** 2) * 0.35
    col = col + (255 - col) * rim[..., None]
    # troebel: lichte ruis, iets donkerder bezinksel onderin, iets lichter vlak onder het oppervlak
    rng = np.random.default_rng(7)
    noise = Image.fromarray((rng.random((H, W)) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(2.2))
    nz = (np.asarray(noise).astype(float) / 255 - 0.5) * 0.10
    vert = np.clip((Y - fill_y) / max(1, (rows[-1] - fill_y)), 0, 1)
    col = col * (1 + nz[..., None]) * (1.10 - 0.30 * vert[..., None] ** 1.5)
    # zachte lichtstrook links en rechts (studiolicht)
    hl = np.exp(-((t + 0.55) / 0.10) ** 2) * 0.45 + np.exp(-((t - 0.72) / 0.05) ** 2) * 0.18
    col = col + (255 - col) * hl[..., None]
    rgba[juice, :3] = col[juice]
    rgba[juice, 3] = 0.97
    # meniscus
    men = (np.abs(Y - fill_y) <= 2) & (m > 0)
    rgba[men, :3] = rgba[men, :3] * 0.5 + np.array([240, 200, 110]) * 0.5
    # etiket rond de fles (cilinder-vervorming)
    lab = Image.open(label_path).convert('RGB')
    lw = int(np.pi * r)
    lab = np.asarray(lab.resize((lw, label_h), Image.LANCZOS)).astype(float)
    for x in range(int(cx - r), int(cx + r) + 1):
        tt = np.clip((x - cx) / r, -0.999, 0.999)
        u = int(r * np.arcsin(tt) + lw / 2)
        u = min(max(u, 0), lw - 1)
        c = np.sqrt(1 - tt ** 2)
        s = 0.45 + 0.55 * c ** 0.8
        spec = np.exp(-((tt + 0.55) / 0.07) ** 2) * 0.30 + np.exp(-((tt + 0.42) / 0.03) ** 2) * 0.25 + np.exp(-((tt - 0.75) / 0.04) ** 2) * 0.10
        colm = lab[:, u, :] * s
        colm = colm + (255 - colm) * spec
        off = int(round(10 * c))  # rand loopt mee met de ronding
        ys = slice(label_top + off, label_top + off + label_h)
        colm[:2] = colm[:2] * 0.55; colm[-2:] = colm[-2:] * 0.55
        mm = m[ys, x] > 0
        seg = rgba[ys, x]
        seg[mm, :3] = colm[mm]; seg[mm, 3] = 1
        rgba[ys, x] = seg
    win = (np.exp(-((t + 0.62) / 0.06) ** 2) * 0.55 + np.exp(-((t + 0.48) / 0.02) ** 2) * 0.35) * (m > 0) * (Y > rows[0] + 40)
    win = win * (0.6 + 0.4 * np.clip((Y - rows[0]) / (rows[-1] - rows[0]), 0, 1))
    rgba[..., :3] = rgba[..., :3] + (255 - rgba[..., :3]) * win[..., None]
    rgba[..., 3] = np.maximum(rgba[..., 3], win * 0.9)
    img = Image.fromarray(rgba.clip(0, 255).astype(np.uint8) if False else np.dstack([rgba[..., :3].clip(0, 255), (rgba[..., 3] * 255).clip(0, 255)]).astype(np.uint8), 'RGBA')
    # dop uit de echte foto: silhouet per kolom (bovenkant + ronde onderrand), zachte randen
    from drawcap import draw_cap
    capr = draw_cap(cap_w, int(cap_w * squash[0]), **squash[1]); capimg = capr
    ch = capimg.height
    canvas = Image.new('RGBA', (W + 120, H + pad_top + 60), (0, 0, 0, 0))
    sh = Image.new('L', canvas.size, 0)
    ImageDraw.Draw(sh).ellipse((60 + cx - r * 1.05, pad_top + rows[-1] - 14, 60 + cx + r * 1.05, pad_top + rows[-1] + 22), fill=150)
    sh = sh.filter(ImageFilter.GaussianBlur(14))
    shadow = Image.new('RGBA', canvas.size, (0, 0, 0, 255)); shadow.putalpha(sh)
    canvas.alpha_composite(shadow)
    canvas.alpha_composite(img, (60, pad_top))
    x0 = 60 + int(cx - cap_w / 2); y0 = pad_top + cap_bottom - ch
    # schaduw van de dop op het glas eronder
    sh2 = Image.new('L', canvas.size, 0)
    ImageDraw.Draw(sh2).ellipse((x0 + cap_w * 0.06, y0 + ch - cap_w * 0.10, x0 + cap_w * 0.94, y0 + ch + cap_w * 0.07), fill=110)
    sh2 = sh2.filter(ImageFilter.GaussianBlur(cap_w * 0.03))
    sa = np.asarray(sh2).astype(float) / 255 * (np.asarray(canvas)[..., 3] / 255)
    shadow2 = Image.new('RGBA', canvas.size, (40, 25, 0, 255)); shadow2.putalpha(Image.fromarray((sa * 255).astype(np.uint8)))
    canvas.alpha_composite(shadow2)
    canvas.alpha_composite(capr, (x0, y0))
    bb = canvas.getbbox(); canvas = canvas.crop(bb)
    canvas.save(out)
    print(out, canvas.size)


make('/mnt/user-data/uploads/828dd25f-18213639.jpg', None, (0.63, dict(e_frac=0.07, rib_end=0.26, grooves=(0.40, 0.50), ring=0.86)), 'label300.png', fill_y=200, cap_w=205, cap_bottom=163, label_top=500, label_h=330, pad_top=40, out='v4-fles-300ml.png')
make('/mnt/user-data/uploads/32cef05e-18215559.jpg', None, (0.84, dict(e_frac=0.16, rib_end=0.36, grooves=(0.52, 0.62), ring=0.88)), 'labelshot.png', fill_y=372, cap_w=420, cap_bottom=366, label_top=520, label_h=330, pad_top=60, out='v4-shot-30ml.png')
