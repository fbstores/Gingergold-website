import sys; sys.path.insert(0, '/tmp/mock')
from masks import bottle_mask, cap_mask
from PIL import Image, ImageFilter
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

def make(bottle_path, cap_crop, cap_cut, label_path, fill_y, cap_w, cap_bottom, label_top, label_h, pad_top, out):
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
    rgba[men, :3] = [250, 214, 120]; rgba[men, 3] = 1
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
    # dop uit de echte foto
    capimg = Image.open(cap_crop).convert('RGB')
    cm, top, bot = smooth_cap(cap_mask(cap_crop), cap_cut)
    capimg = capimg.crop((0, top, capimg.width, bot + 1))
    xs = np.nonzero(cm.any(0))[0]
    capimg = capimg.crop((xs[0], 0, xs[-1] + 1, capimg.height)); cm = cm[:, xs[0]:xs[-1] + 1]
    ch = int(capimg.height * cap_w / capimg.width)
    capimg = capimg.resize((cap_w, ch), Image.LANCZOS)
    # warmer goud
    ca = np.asarray(capimg).astype(float); ca = ca * [1.0, 0.92, 0.68]; ca = 128 + (ca - 128) * 1.25
    capimg = Image.fromarray(ca.clip(0, 255).astype(np.uint8))
    cmi = Image.fromarray((cm * 255).astype(np.uint8)).resize((cap_w, ch), Image.LANCZOS).filter(ImageFilter.GaussianBlur(0.8))
    canvas = Image.new('RGBA', (W + 120, H + pad_top + 60), (0, 0, 0, 0))
    sh = Image.new('L', canvas.size, 0)
    from PIL import ImageDraw
    ImageDraw.Draw(sh).ellipse((60 + cx - r * 1.05, pad_top + rows[-1] - 14, 60 + cx + r * 1.05, pad_top + rows[-1] + 22), fill=150)
    sh = sh.filter(ImageFilter.GaussianBlur(14))
    shadow = Image.new('RGBA', canvas.size, (0, 0, 0, 255)); shadow.putalpha(sh)
    canvas.alpha_composite(shadow)
    canvas.alpha_composite(img, (60, pad_top))
    capr = capimg.convert('RGBA'); capr.putalpha(cmi)
    # dop: iets meer contrast en een glanslijn
    canvas.alpha_composite(capr, (60 + int(cx - cap_w / 2), pad_top + cap_bottom - ch))
    bb = canvas.getbbox(); canvas = canvas.crop(bb)
    canvas.save(out)
    print(out, canvas.size)

make('/mnt/user-data/uploads/828dd25f-18213639.jpg', 'cap300.png', 296, 'label300.png', fill_y=250, cap_w=206, cap_bottom=182, label_top=500, label_h=330, pad_top=40, out='fles-300ml.png')
make('/mnt/user-data/uploads/32cef05e-18215559.jpg', 'capshot.png', 318, 'labelshot.png', fill_y=395, cap_w=404, cap_bottom=345, label_top=520, label_h=330, pad_top=60, out='shot-30ml.png')
