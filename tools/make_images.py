#!/usr/bin/env python3
"""연말정산 미리계산소 아이콘·OG 이미지 생성 (PIL, 외부 폰트 파일 사용)."""
import pathlib
from PIL import Image, ImageDraw, ImageFont

ROOT = pathlib.Path(__file__).resolve().parent.parent
IMG = ROOT / "assets" / "img"
IMG.mkdir(parents=True, exist_ok=True)

SANS = "/usr/share/fonts/pickle-hwp/NotoSansCJKkr-Regular.otf"
SERIF = "/usr/share/fonts/pickle-hwp/NotoSerifCJKkr-Regular.otf"

INK = (30, 36, 52)
INK2 = (77, 86, 108)
RED = (168, 63, 44)
RED_DEEP = (138, 48, 33)
GOLD = (193, 145, 58)
CREAM = (246, 231, 200)
PAPER = (255, 253, 248)
LINE = (30, 36, 52, 30)


def font(path, size):
    return ImageFont.truetype(path, size)


def seal(draw, box, scale=1.0):
    """단청 도장 모티프: 붉은 사각 인장 + 크림 테두리 + 금 점."""
    x0, y0, x1, y1 = box
    w = x1 - x0
    r = int(w * 0.2)
    draw.rounded_rectangle(box, radius=r, fill=RED)
    pad = int(w * 0.09)
    draw.rounded_rectangle((x0 + pad, y0 + pad, x1 - pad, y1 - pad), radius=int(r * 0.45),
                           outline=CREAM, width=max(2, int(w * 0.028)))
    # 창살 패턴
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    lw = max(2, int(w * 0.045))
    dx = w * 0.26
    dy = w * 0.22
    draw.line((cx - dx, cy - dy, cx + dx, cy - dy), fill=CREAM, width=lw)
    draw.line((cx, cy - dy, cx, cy + dy * 1.05), fill=CREAM, width=lw)
    draw.line((cx - dx * 0.62, cy - dy * 0.1, cx + dx * 0.62, cy - dy * 0.1), fill=CREAM, width=lw)
    draw.line((cx - dx * 0.75, cy + dy * 0.55, cx + dx * 0.75, cy + dy * 0.55), fill=CREAM, width=lw)
    # 금 점
    rr = w * 0.055
    draw.ellipse((x1 - pad - rr * 2.6, y0 + pad + rr * 0.6, x1 - pad - rr * 0.6, y0 + pad + rr * 2.6), fill=GOLD)


def make_icon(size, path):
    ss = 4
    im = Image.new("RGBA", (size * ss, size * ss), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    seal(d, (0, 0, size * ss - 1, size * ss - 1))
    im = im.resize((size, size), Image.LANCZOS)
    im.save(path)


def hanji_canvas(w, h):
    im = Image.new("RGB", (w, h), (247, 241, 227))
    d = ImageDraw.Draw(im)
    for y in range(h):
        t = y / max(1, h - 1)
        r = int(249 - 12 * t)
        g = int(244 - 12 * t)
        b = int(232 - 13 * t)
        d.line((0, y, w, y), fill=(r, g, b))
    # 은은한 원형 색 번짐
    glow = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    gd.ellipse((-w * 0.15, -h * 0.35, w * 0.55, h * 0.55), fill=(193, 145, 58, 26))
    gd.ellipse((w * 0.6, -h * 0.2, w * 1.15, h * 0.5), fill=(42, 88, 92, 24))
    im = Image.alpha_composite(im.convert("RGBA"), glow).convert("RGB")
    return im


def make_og():
    w, h = 1200, 630
    im = hanji_canvas(w, h)
    d = ImageDraw.Draw(im)

    # 오른쪽 도장
    seal(d, (930, 92, 1120, 282))

    # 상단 eyebrow
    d.rectangle((64, 74, 74, 84), fill=GOLD)
    d.text((88, 64), "YEAR-END TAX LAB · 2026년 귀속", font=font(SANS, 22), fill=GOLD)

    # 제목
    f_big = font(SERIF, 68)
    d.text((64, 118), "연말정산,", font=f_big, fill=INK)
    d.text((64, 200), "12월에 미리 셈해 보세요", font=f_big, fill=INK)
    # '12월에'만 붉게 덧그리기
    d.text((64, 200), "12월에", font=f_big, fill=RED)

    # 부제
    f_sub = font(SANS, 26)
    d.text((66, 306), "예상 환급액과 공제 한도 달성률, 남은 12월에 채울 절세 팁까지", font=f_sub, fill=INK2)
    d.text((66, 344), "급여와 지출은 브라우저 안에서만 계산합니다.", font=f_sub, fill=INK2)

    # 칩
    chips = ["예상 환급·추가납부", "카드 25% 문턱", "연금·월세·의료비 한도", "12월 절세 팁"]
    f_chip = font(SANS, 20)
    x = 66
    for c in chips:
        tw = d.textlength(c, font=f_chip)
        box = (x, 408, x + tw + 34, 452)
        d.rounded_rectangle(box, radius=22, fill=PAPER, outline=(30, 36, 52, 34), width=1)
        d.text((x + 17, 417), c, font=f_chip, fill=INK2)
        x = box[2] + 10

    # 하단 구분선 + 주소
    d.line((64, 520, w - 64, 520), fill=(30, 36, 52, 40), width=2)
    d.text((64, 542), "ydnhayla.github.io/year-end-tax-lab", font=font(SANS, 20), fill=(111, 119, 137))
    d.text((w - 64 - d.textlength("무료 · 회원가입 없음", font=font(SANS, 20)), 542),
           "무료 · 회원가입 없음", font=font(SANS, 20), fill=(111, 119, 137))

    im.save(IMG / "og.png", quality=95)


def make_favicon_svg():
    svg = """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" role="img" aria-label="연말정산 미리계산소">
  <rect width="64" height="64" rx="14" fill="#a83f2c"/>
  <rect x="7" y="7" width="50" height="50" rx="8" fill="none" stroke="#f6e7c8" stroke-width="3"/>
  <path d="M18 22h28M32 22v22M21 31h22M19 41h26" stroke="#f6e7c8" stroke-width="4.2" stroke-linecap="round"/>
  <circle cx="49" cy="16" r="4.6" fill="#c1913a"/>
</svg>
"""
    (IMG / "favicon.svg").write_text(svg, encoding="utf-8")


if __name__ == "__main__":
    make_favicon_svg()
    make_icon(180, IMG / "apple-touch-icon.png")
    make_icon(192, IMG / "icon-192.png")
    make_icon(512, IMG / "icon-512.png")
    make_og()
    print("done", sorted(p.name for p in IMG.iterdir()))
