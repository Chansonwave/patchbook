#!/usr/bin/env python3
"""Erzeugt ein vertikales Walkthrough-Video (1080x1920) für Patchbook."""
from PIL import Image, ImageDraw, ImageFont, ImageFilter
RESAMPLE = getattr(Image, "Resampling", Image).LANCZOS
import math, os, subprocess

W, H, FPS = 1080, 1920, 25
BG = (11, 11, 13)
INK = (241, 239, 234)
MUTED = (132, 132, 143)
ACCENT = (255, 139, 61)
ACCENT_D = (210, 106, 40)

FB = "/System/Library/Fonts/Supplemental/Arial Bold.ttf"
FR = "/System/Library/Fonts/Supplemental/Arial.ttf"
FM = "/System/Library/Fonts/Supplemental/Courier New Bold.ttf"

def f(path, size):
    try:
        return ImageFont.truetype(path, size)
    except Exception:
        return ImageFont.load_default()

def bg():
    im = Image.new("RGB", (W, H), BG)
    d = ImageDraw.Draw(im)
    # weiche Farbschleier wie in der App
    glow = Image.new("RGB", (W, H), BG)
    g = ImageDraw.Draw(glow)
    g.ellipse([-300, -500, W + 300, 700], fill=(30, 20, 14))
    g.ellipse([-200, H - 600, W + 200, H + 300], fill=(16, 18, 28))
    im = Image.blend(im, glow, 0.55).filter(ImageFilter.GaussianBlur(90))
    d = ImageDraw.Draw(im)
    # Raster
    for y in range(0, H, 4):
        d.line([(0, y), (W, y)], fill=(13, 13, 16))
    return im

BASE = bg()

def rr(d, box, r, fill=None, outline=None, width=2):
    d.rounded_rectangle(box, radius=r, fill=fill, outline=outline, width=width)

def center(d, y, text, font, fill=INK, tracking=0):
    if tracking:
        widths = [d.textlength(c, font=font) for c in text]
        total = sum(widths) + tracking * (len(text) - 1)
        x = (W - total) / 2
        for c, w_ in zip(text, widths):
            d.text((x, y), c, font=font, fill=fill)
            x += w_ + tracking
        return
    w_ = d.textlength(text, font=font)
    d.text(((W - w_) / 2, y), text, font=font, fill=fill)

def ease(t):
    return t * t * (3 - 2 * t)

def tap_ripple(d, cx, cy, t, color=ACCENT):
    """t: 0..1"""
    if t <= 0 or t >= 1:
        return
    r = 26 + 90 * ease(t)
    a = int(200 * (1 - t))
    d.ellipse([cx - r, cy - r, cx + r, cy + r], outline=(color[0], color[1], color[2]), width=6)

def share_icon(d, cx, cy, s=52, color=INK):
    d.line([(cx, cy - s * 0.55), (cx, cy + s * 0.55)], fill=color, width=9)
    d.polygon([(cx - 16, cy - s * 0.55 + 18), (cx, cy - s * 0.55), (cx + 16, cy - s * 0.55 + 18)], fill=color)
    d.line([(cx - 34, cy - s * 0.30), (cx - 34, cy + s * 0.62)], fill=color, width=9)
    d.line([(cx + 34, cy - s * 0.30), (cx + 34, cy + s * 0.62)], fill=color, width=9)
    d.line([(cx - 34, cy + s * 0.62), (cx + 34, cy + s * 0.62)], fill=color, width=9)

def safari_bottom(d, highlight=0.0):
    """untere Safari-Leiste: Adressfeld oben, Teilen-Symbol darunter"""
    y0 = H - 330
    rr(d, [40, y0, W - 40, y0 + 290], 44, fill=(28, 28, 34), outline=(58, 58, 68), width=2)
    # Adressfeld
    rr(d, [80, y0 + 26, W - 80, y0 + 104], 26, fill=(18, 18, 22), outline=(48, 48, 58), width=2)
    d.text((110, y0 + 44), "patchbook.surge.sh", font=f(FM, 38), fill=(150, 150, 162))
    # Teilen-Symbol mittig in der unteren Hälfte
    cx, cy = W // 2, y0 + 205
    if highlight > 0:
        r = 66 + 10 * math.sin(highlight * math.pi * 2)
        d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=(40, 31, 24), outline=ACCENT, width=4)
    share_icon(d, cx, cy - 6, 44, ACCENT if highlight > 0 else (200, 200, 208))

def d_len(label):
    # grobe Textbreite für die Badge-Breite
    return len(label) * 24

def step_badge(d, n, total, label):
    wnum = 118 if n < 10 else 140
    rr(d, [70, 108, 70 + wnum + 34 + int(d_len(label)), 202], 26,
       fill=(30, 30, 38), outline=(64, 64, 76), width=2)
    d.text((94, 130), f"{n}/{total}", font=f(FM, 40), fill=ACCENT)
    d.text((70 + wnum + 14, 130), label, font=f(FB, 40), fill=INK)

def caption(d, text, sub=None):
    center(d, H - 420, text, f(FB, 52))
    if sub:
        center(d, H - 350, sub, f(FR, 38), fill=MUTED)

# ---------------- Szenen ----------------
APP_ICON = Image.open(os.path.join(os.path.dirname(__file__), "..", "icons", "icon-512.png")).convert("RGB")

def paste_icon(im, size, xy, radius=None, glow=False):
    """Icon mit abgerundeten Ecken (und optionalem Schein) einsetzen."""
    r = radius if radius is not None else int(size * 0.225)
    ic = APP_ICON.resize((size, size), RESAMPLE).convert("RGBA")
    mask = Image.new("L", (size, size), 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, size - 1, size - 1], radius=r, fill=255)
    if glow:
        halo = Image.new("RGBA", im.size, (0, 0, 0, 0))
        ImageDraw.Draw(halo).rounded_rectangle(
            [xy[0] - 40, xy[1] - 40, xy[0] + size + 40, xy[1] + size + 40],
            radius=r + 40, fill=(255, 139, 61, 70))
        im.alpha_composite(halo.filter(ImageFilter.GaussianBlur(38))) if im.mode == "RGBA" else im.paste(
            Image.new("RGB", im.size, (24, 16, 12)), (0, 0), halo.split()[3])
    im.paste(ic, xy, mask)
    return im

def scene_intro(p):
    im = BASE.copy()
    size = 340
    y = 520
    paste_icon(im, size, ((W - size) // 2, y))
    d = ImageDraw.Draw(im)
    center(d, y + size + 70, "PATCHBOOK", f(FB, 98), tracking=8)
    center(d, y + size + 200, "So kommt sie auf den Home-Bildschirm", f(FR, 44), fill=MUTED)
    center(d, y + size + 320, "4 Schritte · 30 Sekunden", f(FM, 34), fill=(104, 104, 116))
    return im

def scene_step1(p):
    im = BASE.copy()
    d = ImageDraw.Draw(im)
    step_badge(d, 1, 4, "Safari")
    center(d, 300, "In Safari öffnen", f(FB, 62))
    center(d, 380, "patchbook.surge.sh", f(FM, 44), fill=ACCENT)
    # Link antippen
    rr(d, [160, 620, W - 160, 760], 40, fill=(24, 24, 30), outline=(70, 70, 84), width=2)
    d.text((200, 662), "patchbook.surge.sh", font=f(FM, 40), fill=(180, 180, 195))
    if p > 0.4:
        tap_ripple(d, W // 2, 690, (p - 0.4) / 0.6)
    caption(d, "Nicht Chrome — Safari", "nur dort gibt es „Zum Home-Bildschirm“")
    return im

def scene_step2(p):
    im = BASE.copy()
    d = ImageDraw.Draw(im)
    step_badge(d, 2, 4, "Teilen")
    center(d, 300, "Teilen-Symbol antippen", f(FB, 62))
    center(d, 380, "unten in der Mitte", f(FR, 40), fill=MUTED)
    safari_bottom(d, highlight=p if p > 0.2 else 0)
    if p > 0.55:
        tap_ripple(d, W // 2, H - 330 + 205, (p - 0.55) / 0.45)
    caption(d, "Das Viereck mit dem Pfeil nach oben")
    return im

def scene_step3(p):
    im = BASE.copy()
    d = ImageDraw.Draw(im)
    step_badge(d, 3, 4, "Menü")
    center(d, 268, "„Zum Home-Bildschirm“", f(FB, 56))
    y0 = 560
    rr(d, [70, y0, W - 70, y0 + 700], 44, fill=(26, 26, 32), outline=(60, 60, 72), width=2)
    rows = ["Kopieren", "Zu Favoriten", "In Dateien sichern", "Zum Home-Bildschirm", "Drucken", "Abbrechen"]
    for i, r_ in enumerate(rows):
        yy = y0 + 40 + i * 108
        on = (r_ == "Zum Home-Bildschirm")
        if on:
            glow_a = 0.55 + 0.45 * math.sin(p * math.pi * 2)
            rr(d, [96, yy - 10, W - 96, yy + 78], 22,
               fill=(int(52 * glow_a), int(34 * glow_a), int(24 * glow_a)),
               outline=ACCENT if glow_a > 0.75 else (120, 80, 50), width=3)
        d.text((130, yy + 6), r_, font=f(FB if on else FR, 42), fill=ACCENT if on else (200, 200, 210))
    if p > 0.6:
        tap_ripple(d, W // 2, y0 + 40 + 3 * 108 + 34, (p - 0.6) / 0.4)
    caption(d, "Im Teilen-Menü nach unten scrollen")
    return im

def scene_step4(p):
    im = BASE.copy()
    d = ImageDraw.Draw(im)
    step_badge(d, 4, 4, "Hinzufügen")
    center(d, 300, "„Hinzufügen“ tippen", f(FB, 62))
    # Dialog
    y0 = 700
    rr(d, [90, y0, W - 90, y0 + 420], 44, fill=(28, 28, 34), outline=(64, 64, 76), width=2)
    paste_icon(im, 120, (W // 2 - 60, y0 + 46))
    d = ImageDraw.Draw(im)
    center(d, y0 + 190, "Patchbook", f(FB, 46))
    rr(d, [130, y0 + 262, W - 130, y0 + 350], 26, fill=(18, 18, 22), outline=(56, 56, 68), width=2)
    d.text((160, y0 + 282), "Patchbook", font=f(FR, 38), fill=(170, 170, 185))
    on = 0.6 + 0.4 * math.sin(p * math.pi * 2)
    rr(d, [130, y0 + 360, W - 130, y0 + 448], 26,
       fill=(int(120 * on * 0.4), int(70 * on * 0.4), int(34 * on * 0.4)),
       outline=ACCENT, width=3)
    center(d, y0 + 382, "Hinzufügen", f(FB, 42), fill=ACCENT)
    if p > 0.55:
        tap_ripple(d, W // 2, y0 + 404, (p - 0.55) / 0.45)
    caption(d, "Name kannst du vorher noch ändern")
    return im

def scene_done(p):
    im = BASE.copy()
    d = ImageDraw.Draw(im)
    center(d, 250, "Fertig!", f(FB, 96), fill=ACCENT)
    center(d, 380, "Patchbook liegt jetzt auf dem Home-Screen", f(FR, 40), fill=MUTED)
    # Homescreen-Raster
    cols, rows = 4, 3
    size, gap = 190, 46
    x0 = (W - (cols * size + (cols - 1) * gap)) // 2
    y0 = 620
    centre = (1, 1)
    for r_ in range(rows):
        for c in range(cols):
            x = x0 + c * (size + gap)
            y = y0 + r_ * (size + gap + 56)
            if (c, r_) == centre:
                continue
            rr(d, [x, y, x + size, y + size], 44, fill=(26, 26, 32), outline=(44, 44, 54), width=2)
    # unser Icon mit Puls
    x = x0 + centre[0] * (size + gap)
    y = y0 + centre[1] * (size + gap + 56)
    pulse = 1 + 0.06 * math.sin(p * math.pi * 4)
    gl = int(60 + 40 * math.sin(p * math.pi * 4))
    d.ellipse([x - 30 * pulse, y - 30 * pulse, x + size + 30 * pulse, y + size + 30 * pulse],
              outline=(ACCENT[0], ACCENT[1], ACCENT[2]), width=5)
    paste_icon(im, size, (x, y), glow=True)
    d = ImageDraw.Draw(im)
    center(d, y + size + 18, "Patchbook", f(FR, 32), fill=INK)
    caption(d, "Ab jetzt ohne Safari-Leiste", "deine Patches bleiben lokal gespeichert")
    return im

def scene_outro(p):
    im = BASE.copy()
    d = ImageDraw.Draw(im)
    paste_icon(im, 220, ((W - 220) // 2, 640))
    d = ImageDraw.Draw(im)
    center(d, 920, "patchbook.surge.sh", f(FM, 46), fill=ACCENT)
    center(d, 1010, "viel Spaß beim Sammeln", f(FR, 40), fill=MUTED)
    center(d, 1600, "MADE BY CHANSON", f(FM, 28), fill=(78, 78, 90), tracking=6)
    return im

SCENES = [
    (scene_intro, 3.0),
    (scene_step1, 7.0),
    (scene_step2, 7.0),
    (scene_step3, 8.0),
    (scene_step4, 7.0),
    (scene_done, 6.0),
    (scene_outro, 3.5),
]

def render(out="walkthrough.mp4"):
    fade = 0.5
    frames = []
    tmp = "/tmp/pbframes"
    os.makedirs(tmp, exist_ok=True)
    for name in os.listdir(tmp):
        os.remove(os.path.join(tmp, name))
    idx = 0
    total = sum(d for _, d in SCENES)
    for si, (fn, dur) in enumerate(SCENES):
        n = int(dur * FPS)
        for i in range(n):
            p = i / max(1, n - 1)
            im = fn(p)
            # Crossfade zum nächsten
            if si + 1 < len(SCENES) and i > n - int(fade * FPS):
                q = (i - (n - int(fade * FPS))) / (fade * FPS)
                nxt = SCENES[si + 1][0](0.0)
                im = Image.blend(im, nxt, ease(min(1, q)))
            if si > 0 and i < int(fade * FPS):
                prev = SCENES[si - 1][0](1.0)
                im = Image.blend(prev, im, ease(i / (fade * FPS)))
            # Fortschrittsbalken
            d = ImageDraw.Draw(im)
            d.rectangle([0, H - 8, W, H], fill=(24, 24, 30))
            prog = (sum(x[1] for x in SCENES[:si]) + p * dur) / total
            d.rectangle([0, H - 8, int(W * prog), H], fill=ACCENT)
            im.save(f"{tmp}/f{idx:05d}.png")
            idx += 1
    cmd = ["/Users/mircohildebrandt/.hermes/tools/ffmpeg-9.0.1-darwin-arm64/ffmpeg",
           "-y", "-v", "error", "-framerate", str(FPS), "-i", f"{tmp}/f%05d.png",
           "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "20",
           "-movflags", "+faststart", out]
    subprocess.run(cmd, check=True)
    print("fertig:", out, idx, "frames")

if __name__ == "__main__":
    render()
