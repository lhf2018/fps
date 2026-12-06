from PIL import Image, ImageDraw, ImageFont, ImageFilter
import os

ROOT = r"G:\\code\\3d-game-fps"
ART = os.path.join(ROOT, "artifacts", "smg")
DOC = os.path.join(ROOT, "docs")
os.makedirs(DOC, exist_ok=True)
FONT = "C:/Windows/Fonts/msyh.ttc"
MONO = "C:/Windows/Fonts/consola.ttf"

def font(size, mono=False):
    return ImageFont.truetype(MONO if mono else FONT, size)

def cover(img, size):
    w, h = img.size
    tw, th = size
    scale = max(tw / w, th / h)
    nw, nh = int(w * scale + .5), int(h * scale + .5)
    img = img.resize((nw, nh), Image.LANCZOS)
    left = (nw - tw) // 2
    top = (nh - th) // 2
    return img.crop((left, top, left + tw, top + th))

def label(draw, xy, text, size=26, color=(143, 215, 189), mono=False):
    draw.text(xy, text, font=font(size, mono), fill=color)

# --- hero ---
hero = Image.open(os.path.join(ART, "docs", "hero-clean.png")).convert("RGB")
hero_1600 = cover(hero, (1600, 1000))
hero_1600.save(os.path.join(DOC, "smg-model.png"), quality=94)

# --- before / after ---
baseline = os.path.join(ART, "baseline-side.png")
if os.path.exists(baseline):
    before = Image.open(baseline).convert("RGB").crop((280, 150, 1300, 915))
    before = cover(before, (900, 675))
    before_label = True
else:
    # The original baseline screenshot was cleaned up; reuse the left panel of
    # the previous comparison so the "before" remains the genuine old model.
    prev = Image.open(os.path.join(DOC, "smg-comparison.jpg")).convert("RGB")
    before = prev.crop((40, 140, 940, 825))
    before_label = False
after = cover(hero, (900, 675))
canvas = Image.new("RGB", (1920, 930), (9, 13, 15))
d = ImageDraw.Draw(canvas)
d.text((40, 28), "冲锋枪建模升级", font=font(44), fill=(232, 242, 238))
d.text((42, 86), "VX-9C  ·  PROCEDURAL SUBMACHINE GUN  /  BEFORE  vs  AFTER", font=font(20, True), fill=(126, 150, 160))
canvas.paste(before, (40, 140))
canvas.paste(after, (980, 140))
d.rectangle([40, 130, 940, 825], outline=(40, 55, 62), width=1)
d.rectangle([980, 130, 1880, 825], outline=(143, 215, 189), width=2)
if before_label:
    label(d, (58, 148), "旧版 · 盒状占位模型", 24, (220, 190, 150))
label(d, (998, 148), "新版 · 46k 三角面 · PBR 材质", 24, (143, 215, 189))
d.text((42, 860), "程序化枪身 / 曲面弹匣 / 红点镜 / 可伸缩枪托 / 枪机、扳机、弹匣动画", font=font(22), fill=(168, 185, 190))
canvas.save(os.path.join(DOC, "smg-comparison.jpg"), quality=93)

# --- details grid ---
tiles = [
    ("port-clean.png", "抛壳窗 / 枪机"),
    ("optic-clean.png", "微型红点镜 / 镜片镀膜"),
    ("grip-clean.png", "握把 / 扳机护圈"),
    ("stock-clean.png", "伸缩枪托 / 缓冲垫"),
]
tw, th = 900, 562
grid = Image.new("RGB", (1920, 1320), (9, 13, 15))
gd = ImageDraw.Draw(grid)
gd.text((40, 26), "VX-9C 细节", font=font(42), fill=(232, 242, 238))
gd.text((42, 82), "SURFACE  /  MECHANISM  /  MATERIAL DETAIL", font=font(19, True), fill=(126, 150, 160))
for i, (name, caption) in enumerate(tiles):
    img = cover(Image.open(os.path.join(ART, "docs", name)).convert("RGB"), (tw, th))
    x = 40 + (i % 2) * 920
    y = 126 + (i // 2) * 592
    grid.paste(img, (x, y))
    gd.rectangle([x, y, x + tw - 1, y + th - 1], outline=(41, 57, 64), width=1)
    label(gd, (x + 18, y + 16), caption, 24, (143, 215, 189))
grid.save(os.path.join(DOC, "smg-details.jpg"), quality=92)

# --- first person / night ---
for src, dst in [("day-hip.png", "smg-first-person.jpg"), ("night-hip.png", "smg-night.jpg")]:
    im = Image.open(os.path.join(ART, "final", src)).convert("RGB")
    im.save(os.path.join(DOC, dst), quality=93)

# --- ADS / optic transparency ---
ads = Image.open(os.path.join(ART, "final", "day-ads.png")).convert("RGB")
ads.save(os.path.join(DOC, "smg-ads.jpg"), quality=93)
optic_crop = ads.crop((840, 430, 1160, 680)).resize((1280, 1000), Image.LANCZOS)
optic_crop.save(os.path.join(DOC, "smg-optic.jpg"), quality=94)

# --- lighting comparison ---
day = cover(Image.open(os.path.join(ART, "final", "day-hip.png")).convert("RGB"), (900, 506))
night = cover(Image.open(os.path.join(ART, "final", "night-hip.png")).convert("RGB"), (900, 506))
light = Image.new("RGB", (1920, 720), (9, 13, 15))
ld = ImageDraw.Draw(light)
ld.text((40, 24), "武器光照 / 昼夜", font=font(40), fill=(232, 242, 238))
ld.text((42, 78), "WEAPON-ONLY THREE-POINT RIG + SOFTBOX AREA LIGHT", font=font(18, True), fill=(126, 150, 160))
light.paste(day, (40, 126))
light.paste(night, (980, 126))
ld.rectangle([40, 118, 940, 632], outline=(41, 57, 64), width=1)
ld.rectangle([980, 118, 1880, 632], outline=(41, 57, 64), width=1)
label(ld, (58, 574), "DAY / 环境 HDR + 正面柔光", 22)
label(ld, (998, 574), "NIGHT / 暖色路灯 + 枪身补光", 22)
light.save(os.path.join(DOC, "smg-lighting.jpg"), quality=93)
print("docs composed")
