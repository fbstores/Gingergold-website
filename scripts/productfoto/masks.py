from PIL import Image, ImageDraw, ImageFilter
import numpy as np, sys

def rowspan(m, min_cov=0.0):
    out = np.zeros_like(m)
    for y in range(m.shape[0]):
        xs = np.nonzero(m[y])[0]
        if len(xs) > 3:
            out[y, xs[0]:xs[-1]+1] = 1
    return out

def cap_mask(path):
    a = np.asarray(Image.open(path).convert('HSV')).astype(int)
    m = ((a[...,1] > 28) & (a[...,2] > 60)).astype(np.uint8)
    # remove specks: keep rows with enough coverage
    cov = m.sum(1)
    m[cov < m.shape[1]*0.3] = 0
    return rowspan(m)

def bottle_mask(path, thr=250):
    g = Image.open(path).convert('L')
    b = g.point(lambda v: 255 if v >= thr else 0)
    w, h = b.size
    for c in [(0,0),(w-1,0),(0,h-1),(w-1,h-1)]:
        ImageDraw.floodfill(b, c, 128)
    a = np.asarray(b)
    m = (a != 128).astype(np.uint8)
    return rowspan(m)

if __name__ == '__main__':
    for n in ['cap300','capshot']:
        Image.fromarray(cap_mask(n+'.png')*255).save(n+'_m2.png')
    Image.fromarray(bottle_mask('/mnt/user-data/uploads/828dd25f-18213639.jpg')*255).save('b300_m.png')
    Image.fromarray(bottle_mask('/mnt/user-data/uploads/32cef05e-18215559.jpg')*255).save('bshot_m.png')
