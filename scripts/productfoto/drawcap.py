import numpy as np
from PIL import Image, ImageFilter

def draw_cap(w, h, ribs=96, ss=3, e_frac=0.10, rib_end=0.34, grooves=(0.52, 0.62), ring=0.86):
    W, H = w * ss, h * ss
    e = e_frac * W                      # hoogte van de ellips bovenop (ooghoogte iets boven de dop)
    X = (np.arange(W) + 0.5)[None, :] ; Y = (np.arange(H) + 0.5)[:, None]
    u = (X - W / 2) / (W / 2)
    cu = np.sqrt(np.clip(1 - u ** 2, 0, 1))
    ang = np.arcsin(np.clip(u, -1, 1))
    gold_dark = np.array([128, 108, 62.]); gold_mid = np.array([212, 190, 132.]); gold_hi = np.array([246, 236, 204.])
    def metal(nx, extra=0):
        env = 0.42 + 0.55 * np.exp(-((nx + 0.45) / 0.28) ** 2) + 0.25 * np.exp(-((nx - 0.60) / 0.15) ** 2) + 0.20 * np.exp(-((nx - 0.05) / 0.45) ** 2)
        env = env * (0.55 + 0.45 * np.sqrt(np.clip(1 - nx ** 2, 0, 1))) + extra
        env = np.clip(env, 0, 1.4)
        a = np.clip(env, 0, 1)[..., None]
        col = gold_dark + (gold_mid - gold_dark) * np.clip(a * 1.6, 0, 1)
        col = col + (gold_hi - col) * np.clip((env[..., None] - 0.75) / 0.6, 0, 1)
        return col
    # verticale positie langs de zijkant, gemeten vanaf de bovenrand (volgt de ronding)
    side_top = e / 2 + (e / 2) * cu          # bovenrand van de zijkant op deze kolom
    t = (Y - side_top) / (H - e - (e / 2) * 0 - 1)   # 0..1 over de zijkant
    yb = H - e / 2 - (e / 2) * (cu - 1) - e / 2      # onderrand
    yb = (H - e) + e * cu * 0.5 + 0 * u
    # profielfuncties
    nx = u.repeat(H, 0)
    extra = np.zeros((H, W))
    col_side = None
    # ribbelband bovenin
    rib = (t > 0.03) & (t < rib_end)
    rib_mod = np.cos(ang * ribs) * np.ones((H, 1))
    nx_rib = np.clip(nx + 0.22 * rib_mod * cu ** 1.5, -1, 1)
    nx_side = np.where(rib, nx_rib, nx)
    # rand bovenaan (afgerond): lichter
    extra += 0.35 * np.exp(-((t - 0.015) / 0.015) ** 2)
    # schaduw onder de ribbels, horizontale rollijnen
    for c, d, hl in [(rib_end + 0.01, 0.012, 0.0)] + [(g, 0.018, 0.25) for g in grooves] + [(ring, 0.010, 0.0)]:
        extra += -0.55 * np.exp(-((t - c) / d) ** 2) + hl * np.exp(-((t - c - 2.2 * d) / d) ** 2)
    # onderste ring (verzegeling) met kleine brugjes
    ring = t > 0.86
    bridges = (np.cos(ang * 40) > 0.6) & (t > ring) & (t < ring + 0.03)
    extra -= 0.18 * bridges
    col = metal(nx_side, extra)
    # verticale gradiënt: bovenkant iets lichter
    col = col * (1.04 - 0.10 * np.clip(t, 0, 1))[..., None]
    alpha = ((Y >= side_top) & (Y <= yb)).astype(float)
    # deksel (ellips bovenop)
    cy = e / 2
    lid = ((u ** 2) + ((Y - cy) / (e / 2)) ** 2) <= 1
    r = np.sqrt(u ** 2 + ((Y - cy) / (e / 2)) ** 2)
    lidcol = gold_mid * 0.92 + (gold_hi - gold_mid * 0.92) * (0.35 * np.exp(-((u + 0.25) / 0.45) ** 2) * (1 - r))[..., None]
    lidcol = lidcol * (0.92 + 0.10 * (1 - r))[..., None]
    lidcol = lidcol * np.where(r > 0.9, 0.85 + 0.6 * (r - 0.9), 1)[..., None]
    col = np.where(lid[..., None], lidcol, col)
    alpha = np.maximum(alpha, lid.astype(float))
    # lichte ruis (geborsteld metaal)
    rng = np.random.default_rng(3)
    col = col * (1 + (rng.random((1, W)) - 0.5) * 0.04)[..., None] if False else col
    img = Image.fromarray(np.dstack([col.clip(0, 255), alpha * 255]).astype(np.uint8), 'RGBA')
    return img.resize((w, h), Image.LANCZOS)

if __name__ == '__main__':
    c = draw_cap(400, 270)
    bg = Image.new('RGBA', (480, 330), (14, 48, 36, 255)); bg.alpha_composite(c, (40, 30)); bg.convert('RGB').save('captest.png')
