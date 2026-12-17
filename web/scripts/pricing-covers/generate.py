"""Animated atmosphere covers, one per pricing category (800x352).

Run from web/: python3 -I scripts/pricing-covers/generate.py public/pricing-covers

Every id, class and keyframe name is written with the placeholder `Q_`, which
build() replaces with the cover's key so several covers can share one page.
"""
import math
import random
import sys
from pathlib import Path

W, H = 800, 352

COMMON_DEFS = (
    '<filter id="Q_b8" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="8"/></filter>'
    '<filter id="Q_b24" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="24"/></filter>'
    '<filter id="Q_b6" x="-20%" y="-50%" width="140%" height="200%"><feGaussianBlur stdDeviation="6"/></filter>'
)
COMMON_CSS = (
    '.Q_tw{animation:Q_tw 3.6s ease-in-out infinite}'
    '@keyframes Q_tw{0%,100%{opacity:.25}50%{opacity:1}}'
    '.Q_pulse{animation:Q_pulse 6s ease-in-out infinite}'
    '@keyframes Q_pulse{0%,100%{opacity:.35;transform:scale(1)}50%{opacity:.6;transform:scale(1.1)}}'
)
REDUCED = '@media (prefers-reduced-motion:reduce){*{animation:none!important}}'


def lin(id_, stops, x2=0, y2=1):
    s = ''.join(f'<stop offset="{o}" stop-color="{c}"/>' for o, c in stops)
    return f'<linearGradient id="Q_{id_}" x1="0" y1="0" x2="{x2}" y2="{y2}">{s}</linearGradient>'


def rad(id_, stops):
    s = ''.join(f'<stop offset="{o}" stop-color="{c}" stop-opacity="{a}"/>' for o, c, a in stops)
    return f'<radialGradient id="Q_{id_}" cx=".5" cy=".5" r=".5">{s}</radialGradient>'


def origin(x, y):
    return f'transform-origin:{x}px {y}px'


def stars(seed, n, ymax, color='#fff', rmax=1.6):
    rnd = random.Random(seed)
    return ''.join(
        f'<circle class="Q_tw" cx="{rnd.uniform(0, W):.0f}" cy="{rnd.uniform(0, ymax):.0f}" r="{rnd.uniform(.4, rmax):.1f}" '
        f'fill="{color}" style="animation-delay:-{rnd.uniform(0, 4):.1f}s;animation-duration:{rnd.uniform(2.5, 5):.1f}s"/>'
        for _ in range(n)
    )


def tiled_ridge(seed, base, amp, step, jag):
    """Ridge that repeats every W px, drawn 2W wide so sliding by W loops."""
    rnd = random.Random(seed)
    n = round(W / step)
    ys = [base - amp * (.5 + .5 * math.sin(2 * math.pi * 2 * i / n + seed)) - rnd.uniform(0, amp * jag) for i in range(n)]
    pts = ' '.join(f'L{i * W / n:.1f} {ys[i % n]:.1f}' for i in range(2 * n + 1))
    return f'<path d="M0 {H} {pts} L{2 * W} {H} Z"/>'


def ribbon(y, amp, period=240, extra=480):
    d = f'M{-extra} {y}'
    x, i = -extra, 0
    while x < W + extra:
        d += f' Q{x + period / 4} {y + (amp if i % 2 == 0 else -amp)} {x + period / 2} {y}'
        x += period // 2
        i += 1
    return d


def periodic_wave(y, amp, period, extra=None):
    """Smooth wave repeating every `period` px, wide enough to slide by one period."""
    extra = extra or period
    pts = ' '.join(
        f'L{x} {y + amp * math.sin(2 * math.pi * x / period):.1f}' for x in range(-extra, W + extra + 1, 8)
    )
    return 'M' + pts[1:]


def svg(defs, body, css):
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" preserveAspectRatio="xMidYMid slice">'
        f'<style>{COMMON_CSS}{css}{REDUCED}</style><defs>{COMMON_DEFS}{defs}</defs>{body}</svg>'
    )


C = {}

# 1 Seedance 2.0 — parallax ridges, flowing ribbons, breathing sun, embers.
rnd = random.Random(7)
embers = ''.join(
    f'<circle class="Q_ember" cx="{rnd.uniform(20, W - 20):.0f}" cy="{rnd.uniform(220, 330):.0f}" r="{rnd.uniform(1.2, 2.8):.1f}" '
    f'style="animation-delay:-{rnd.uniform(0, 9):.1f}s;animation-duration:{rnd.uniform(7, 12):.1f}s"/>'
    for _ in range(26)
)
C['seedance-2-0'] = svg(
    lin('sky', [(0, '#3b0a0a'), (.45, '#9a1b12'), (.8, '#f0743a'), (1, '#ffc58a')])
    + rad('sun', [(0, '#ff6a48', 1), (.6, '#e2261b', 1), (1, '#e2261b', 0)]),
    f'<rect width="{W}" height="{H}" fill="url(#Q_sky)"/>'
    f'<circle class="Q_pulse" style="{origin(540, 120)}" cx="540" cy="120" r="150" fill="#ff6b3d" filter="url(#Q_b24)"/>'
    f'<circle class="Q_sun" style="{origin(540, 120)}" cx="540" cy="120" r="84" fill="url(#Q_sun)"/>'
    f'<g class="Q_far" fill="#5b1a14" opacity=".75">{tiled_ridge(1, 230, 90, 34, .6)}</g>'
    f'<g class="Q_mist"><rect x="-100" y="196" width="1000" height="34" fill="#ffd3b0" opacity=".22" filter="url(#Q_b6)"/></g>'
    f'<g class="Q_mid" fill="#2a0d0b" opacity=".9">{tiled_ridge(2, 270, 80, 30, .7)}</g>'
    '<g class="Q_sway">'
    f'<g class="Q_ra"><path d="{ribbon(170, 26)}" fill="none" stroke="#ffd1a8" stroke-width="3" stroke-linecap="round" opacity=".85"/></g>'
    f'<g class="Q_rb"><path d="{ribbon(186, 18)}" fill="none" stroke="#ff9d6b" stroke-width="1.6" stroke-linecap="round" opacity=".65"/></g>'
    '</g>'
    f'<g class="Q_near" fill="#120606">{tiled_ridge(3, 320, 50, 26, .5)}</g>{embers}',
    '.Q_sun{animation:Q_breathe 6s ease-in-out infinite}'
    '@keyframes Q_breathe{0%,100%{transform:scale(1)}50%{transform:scale(1.04)}}'
    '.Q_far{animation:Q_slide 90s linear infinite}.Q_mid{animation:Q_slide 60s linear infinite}.Q_near{animation:Q_slide 38s linear infinite}'
    '@keyframes Q_slide{to{transform:translateX(-800px)}}'
    '.Q_ra{animation:Q_flow 9s linear infinite}.Q_rb{animation:Q_flow 6s linear infinite reverse}'
    '@keyframes Q_flow{to{transform:translateX(-240px)}}'
    '.Q_sway{animation:Q_sway 7s ease-in-out infinite}@keyframes Q_sway{50%{transform:translateY(-10px)}}'
    '.Q_mist{animation:Q_drift 22s ease-in-out infinite alternate}@keyframes Q_drift{from{transform:translateX(-60px)}to{transform:translateX(60px)}}'
    '.Q_ember{fill:#ffcf9e;opacity:0;animation-name:Q_rise;animation-timing-function:linear;animation-iteration-count:infinite}'
    '@keyframes Q_rise{0%{opacity:0;transform:translate(0,0)}15%{opacity:.9}80%{opacity:.5}100%{opacity:0;transform:translate(24px,-190px)}}',
)

# 2 Seedance 2.5 — twinkling dawn, rising sun glow, twin ribbons weaving.
C['seedance-2-5'] = svg(
    lin('sky', [(0, '#1d0b3a'), (.4, '#5b1f6e'), (.75, '#d0527a'), (1, '#ffb59a')])
    + rad('sun', [(0, '#fff1e0', 1), (.5, '#ffc2a6', 1), (1, '#ff9a8a', 0)]),
    f'<rect width="{W}" height="{H}" fill="url(#Q_sky)"/>{stars(5, 46, 130, "#ffe9f2", 1.3)}'
    f'<circle class="Q_pulse" style="{origin(250, 150)}" cx="250" cy="150" r="130" fill="#ff8fa3" filter="url(#Q_b24)"/>'
    f'<g class="Q_rise"><circle cx="250" cy="150" r="62" fill="url(#Q_sun)"/></g>'
    f'<g class="Q_far" fill="#6c2a6e" opacity=".7">{tiled_ridge(11, 240, 100, 40, .5)}</g>'
    f'<g class="Q_mid" fill="#3a1447" opacity=".9">{tiled_ridge(12, 285, 70, 32, .6)}</g>'
    f'<g class="Q_s1"><g class="Q_ra"><path d="{ribbon(130, 30)}" fill="none" stroke="#ffd6e6" stroke-width="3" stroke-linecap="round" opacity=".85"/></g></g>'
    f'<g class="Q_s2"><g class="Q_rb"><path d="{ribbon(150, 24)}" fill="none" stroke="#c9a7ff" stroke-width="2.5" stroke-linecap="round" opacity=".8"/></g></g>'
    f'<g class="Q_near" fill="#1a0824">{tiled_ridge(13, 330, 40, 28, .5)}</g>',
    '.Q_rise{animation:Q_rise 10s ease-in-out infinite}@keyframes Q_rise{50%{transform:translateY(-12px)}}'
    '.Q_far{animation:Q_slide 100s linear infinite}.Q_mid{animation:Q_slide 64s linear infinite}.Q_near{animation:Q_slide 40s linear infinite}'
    '@keyframes Q_slide{to{transform:translateX(-800px)}}'
    '.Q_ra{animation:Q_flow 8s linear infinite}.Q_rb{animation:Q_flow 11s linear infinite reverse}@keyframes Q_flow{to{transform:translateX(-240px)}}'
    '.Q_s1{animation:Q_sw 6s ease-in-out infinite}.Q_s2{animation:Q_sw 6s ease-in-out infinite reverse}'
    '@keyframes Q_sw{0%,100%{transform:translateY(-8px)}50%{transform:translateY(8px)}}',
)

# 3 Seedance 2.5 Flash — streaks racing along light trails, flickering bolt.
trail_specs = [('#22d3ee', 3, .9), ('#67e8f9', 1.5, .7), ('#a5f3fc', 4, .5), ('#38bdf8', 2, .85),
               ('#e0f2fe', 1.2, .9), ('#0ea5e9', 5, .35), ('#67e8f9', 1, .8)]
trail_d = [f'M{-100 + i * 40} {300 - i * 14} C 250 {260 - i * 20}, 500 {180 - i * 8}, 900 {80 + i * 10}' for i in range(7)]
trails = ''.join(f'<path d="{d}" fill="none" stroke="{c}" stroke-width="{w}" opacity="{o * .45:.2f}" stroke-linecap="round"/>'
                 for d, (c, w, o) in zip(trail_d, trail_specs))
streaks = ''.join(
    f'<path class="Q_streak" d="{d}" pathLength="1000" fill="none" stroke="{c}" stroke-width="{w + 1}" stroke-linecap="round" '
    f'style="animation-delay:-{i * .37:.2f}s;animation-duration:{1.6 + (i % 3) * .5:.1f}s"/>'
    for i, (d, (c, w, o)) in enumerate(zip(trail_d, trail_specs))
)
bolt = 'M560 40 L520 140 L556 140 L510 250 L610 118 L570 118 L612 40 Z'
C['seedance-2-5-flash'] = svg(
    lin('sky', [(0, '#020617'), (.6, '#0c2a4a'), (1, '#0e7490')]),
    f'<rect width="{W}" height="{H}" fill="url(#Q_sky)"/>{stars(8, 50, 200, "#cffafe", 1.1)}'
    f'<g filter="url(#Q_b8)" opacity=".8">{trails}</g>{trails}'
    f'<g filter="url(#Q_b6)">{streaks}</g>{streaks}'
    f'<g class="Q_bolt"><path d="{bolt}" fill="#67e8f9" opacity=".6" filter="url(#Q_b8)"/><path d="{bolt}" fill="#ecfeff" opacity=".9"/></g>',
    '.Q_streak{stroke-dasharray:140 860;animation:Q_run 2s linear infinite}@keyframes Q_run{from{stroke-dashoffset:1000}to{stroke-dashoffset:0}}'
    '.Q_bolt{animation:Q_flick 4s steps(1) infinite}'
    '@keyframes Q_flick{0%,100%{opacity:1}6%{opacity:.35}8%{opacity:1}11%{opacity:.5}13%{opacity:1}}',
)

# 4 Muse Video — waves sliding at different speeds, equaliser bars bouncing.
wave_specs = [('#a5b4fc', 2.5, .9, 34, 200, 7), ('#f0abfc', 1.5, .8, 26, 160, 5), ('#67e8f9', 1.2, .7, 20, 120, 4), ('#c4b5fd', 3.5, .35, 44, 260, 9)]
waves = ''.join(
    f'<g class="Q_w" style="animation-duration:{s}s;--p:-{p}px"><path d="{periodic_wave(176 + k * 3, a, p)}" fill="none" stroke="{c}" stroke-width="{w}" opacity="{o}"/></g>'
    for k, (c, w, o, a, p, s) in enumerate(wave_specs)
)
bars = ''.join(
    f'<rect class="Q_bar" x="{60 + i * 26}" y="{300 - h}" width="10" height="{h}" rx="5" fill="#c7d2fe" opacity=".4" '
    f'style="transform-origin:{65 + i * 26}px 300px;animation-delay:-{(i * .23) % 1.4:.2f}s"/>'
    for i, h in enumerate([20, 36, 54, 30, 70, 44, 24, 58, 40, 18, 48, 66, 34, 22, 52, 38, 28, 60, 42, 26, 46, 32, 56, 20, 40, 30, 50])
)
C['muse-video'] = svg(
    lin('sky', [(0, '#0b0820'), (.55, '#2e1065'), (1, '#4338ca')]) + rad('glow', [(0, '#a78bfa', .9), (1, '#a78bfa', 0)]),
    f'<rect width="{W}" height="{H}" fill="url(#Q_sky)"/>{stars(31, 70, H, "#e0e7ff", 1.3)}'
    f'<ellipse class="Q_pulse" style="{origin(400, 176)}" cx="400" cy="176" rx="320" ry="110" fill="url(#Q_glow)"/>'
    f'<g class="Q_amp" style="{origin(400, 176)}"><g filter="url(#Q_b8)">{waves}</g>{waves}</g>{bars}',
    '.Q_w{animation:Q_wave linear infinite}@keyframes Q_wave{to{transform:translateX(var(--p))}}'
    '.Q_amp{animation:Q_amp 3.2s ease-in-out infinite}@keyframes Q_amp{0%,100%{transform:scaleY(.7)}50%{transform:scaleY(1.15)}}'
    '.Q_bar{animation:Q_eq 1.4s ease-in-out infinite}@keyframes Q_eq{0%,100%{transform:scaleY(.35)}50%{transform:scaleY(1)}}',
)

# 5 PixVerse — blinking pixels, bobbing pixel planet, grid rushing toward you.
rnd = random.Random(41)
pix = ''
for y in range(0, 200, 16):
    for x in range(0, W, 16):
        if rnd.random() < .05:
            pix += (f'<rect class="Q_px" x="{x}" y="{y}" width="14" height="14" fill="{rnd.choice(["#f0abfc", "#67e8f9", "#c4b5fd", "#fde68a"])}" '
                    f'style="animation-delay:-{rnd.uniform(0, 3):.1f}s"/>')
planet = ''
for y in range(-64, 65, 16):
    for x in range(-64, 65, 16):
        if x * x + y * y <= 64 * 64:
            t = (x + y + 128) / 256
            col = '#f472b6' if t < .45 else ('#c084fc' if t < .7 else '#818cf8')
            planet += f'<rect x="{560 + x}" y="{110 + y}" width="15" height="15" fill="{col}"/>'
heights = [5, 6, 8, 9, 7, 6, 8, 10, 11, 9, 7, 6, 5, 7, 9, 8, 6, 5, 4, 6, 8, 7, 5, 4, 6]
steps_m = ''.join(
    f'<rect x="{i * 32}" y="{H - (j + 1) * 16}" width="32" height="16" fill="{"#1e1b4b" if j < hg - 1 else "#312e81"}"/>'
    for i, hg in enumerate(heights) for j in range(hg)
)
vlines = ''.join(f'<line x1="{x}" y1="230" x2="{400 + (x - 400) * 3}" y2="{H}"/>' for x in range(0, W + 1, 50))
hlines = ''.join(
    f'<line class="Q_hl" x1="-400" y1="230" x2="1200" y2="230" style="animation-delay:-{k * .6:.1f}s"/>' for k in range(4)
)
C['pixverse'] = svg(
    lin('sky', [(0, '#0f0326'), (.6, '#3b0764'), (1, '#be185d')]),
    f'<rect width="{W}" height="{H}" fill="url(#Q_sky)"/>{pix}'
    f'<circle class="Q_pulse" style="{origin(568, 118)}" cx="568" cy="118" r="100" fill="#f472b6" filter="url(#Q_b24)"/>'
    f'<g class="Q_bob">{planet}</g>'
    f'<g stroke="#f0abfc" stroke-width="1" opacity=".35">{vlines}{hlines}</g>{steps_m}',
    '.Q_px{animation:Q_blink 3s steps(1) infinite}@keyframes Q_blink{0%{opacity:.8}50%{opacity:.15}}'
    '.Q_bob{animation:Q_bob 5s steps(5) infinite}@keyframes Q_bob{0%,100%{transform:translateY(0)}50%{transform:translateY(-16px)}}'
    '.Q_hl{animation:Q_hl 2.4s cubic-bezier(.5,0,1,1) infinite}'
    '@keyframes Q_hl{from{transform:translateY(0);opacity:0}20%{opacity:1}to{transform:translateY(122px);opacity:1}}',
)

# 6 HappyWan — turning sun rays, floating bubbles, falling confetti.
rnd = random.Random(61)
confetti = ''.join(
    f'<g class="Q_fall" style="animation-delay:-{rnd.uniform(0, 8):.1f}s;animation-duration:{rnd.uniform(6, 10):.1f}s">'
    f'<rect class="Q_spin" x="{(x := rnd.uniform(0, W)):.0f}" y="{(y := rnd.uniform(0, H)):.0f}" width="{rnd.uniform(6, 14):.0f}" height="{rnd.uniform(3, 6):.0f}" rx="1.5" '
    f'fill="{rnd.choice(["#ffffff", "#f43f5e", "#22d3ee", "#a855f7", "#16a34a"])}" '
    f'style="transform-origin:{x:.0f}px {y:.0f}px;animation-delay:-{rnd.uniform(0, 2):.1f}s"/></g>'
    for _ in range(60)
)
bubbles = ''.join(
    f'<g class="Q_float" style="animation-delay:-{i * 1.1:.1f}s;animation-duration:{5 + i % 3}s">'
    f'<circle cx="{cx}" cy="{cy}" r="{r}" fill="{c}" opacity=".9"/>'
    f'<circle cx="{cx - r * .35:.0f}" cy="{cy - r * .35:.0f}" r="{r * .22:.0f}" fill="#fff" opacity=".55"/></g>'
    for i, (cx, cy, r, c) in enumerate([(120, 120, 46, '#fb7185'), (220, 80, 30, '#38bdf8'), (640, 100, 54, '#a78bfa'),
                                        (720, 200, 30, '#34d399'), (520, 60, 22, '#f472b6'), (330, 190, 26, '#fbbf24')])
)
rays = ''.join(
    f'<path d="M420 140 L{420 + 700 * math.cos(a):.0f} {140 + 700 * math.sin(a):.0f} L{420 + 700 * math.cos(a + .12):.0f} {140 + 700 * math.sin(a + .12):.0f} Z"/>'
    for a in [i * math.pi / 8 for i in range(16)]
)
C['happywan'] = svg(
    lin('sky', [(0, '#ffedd5'), (.5, '#fdba74'), (1, '#f97316')], 1, 1) + rad('sun', [(0, '#fff7ed', 1), (1, '#fde68a', 0)]),
    f'<rect width="{W}" height="{H}" fill="url(#Q_sky)"/>'
    f'<circle cx="420" cy="140" r="200" fill="url(#Q_sun)"/>'
    f'<g class="Q_rays" style="{origin(420, 140)}" fill="#fff" opacity=".18">{rays}</g>'
    f'<path d="M0 {H} L0 300 Q100 240 220 290 Q330 250 450 300 Q560 240 680 290 Q740 270 800 290 L800 {H} Z" fill="#ea580c" opacity=".55"/>'
    f'{bubbles}{confetti}',
    '.Q_rays{animation:Q_turn 40s linear infinite}@keyframes Q_turn{to{transform:rotate(360deg)}}'
    '.Q_float{animation:Q_float ease-in-out infinite}@keyframes Q_float{0%,100%{transform:translate(0,0)}50%{transform:translate(6px,-14px)}}'
    '.Q_fall{animation:Q_fall linear infinite}@keyframes Q_fall{from{transform:translateY(-380px)}to{transform:translateY(380px)}}'
    '.Q_spin{animation:Q_spin 1.8s linear infinite}@keyframes Q_spin{to{transform:rotate(360deg)}}',
)

# 7 Kling 4.5 — aurora curtains swaying and shimmering over snowy peaks.
aur = [(150, '#34d399', 40, .45, 9), (130, '#5eead4', 18, .55, 7), (175, '#a3e635', 26, .3, 11), (110, '#818cf8', 30, .3, 13)]
aurora = ''.join(
    f'<g class="Q_au" style="animation-duration:{s}s;animation-delay:-{i * 2}s"><path d="M-150 {y} C 150 {y - 80}, 350 {y + 40}, 500 {y - 40} S 760 {y - 90}, 1000 {y - 20}" fill="none" '
    f'stroke="{c}" stroke-width="{w}" opacity="{o}"/></g>'
    for i, (y, c, w, o, s) in enumerate(aur)
)
C['kling'] = svg(
    lin('sky', [(0, '#021a1a'), (.6, '#064e3b'), (1, '#0f766e')]),
    f'<rect width="{W}" height="{H}" fill="url(#Q_sky)"/>{stars(71, 80, 200, "#ecfdf5", 1.2)}'
    f'<g class="Q_glow"><g filter="url(#Q_b24)">{aurora}</g><g filter="url(#Q_b8)" opacity=".7">{aurora}</g></g>'
    f'<path d="M0 {H} L0 270 L140 170 L210 220 L330 120 L440 230 L520 180 L640 110 L760 210 L800 190 L800 {H} Z" fill="#e2f4f1"/>'
    f'<path d="M0 {H} L0 290 L140 190 L190 230 L330 140 L400 220 L300 {H} Z" fill="#b6dcd6"/>'
    f'<path d="M520 {H} L520 200 L640 130 L700 190 L800 210 L800 {H} Z" fill="#9cccc4"/>',
    '.Q_au{animation:Q_au ease-in-out infinite alternate}'
    '@keyframes Q_au{from{transform:translate(-50px,6px) skewX(-6deg)}to{transform:translate(50px,-8px) skewX(6deg)}}'
    '.Q_glow{animation:Q_shim 5s ease-in-out infinite}@keyframes Q_shim{0%,100%{opacity:.75}50%{opacity:1}}',
)

# 8 MAGI-2 — counter-rotating magic circle, glowing core, orbiting runes.
def ring_layer(r, w, dash):
    return f'<circle cx="400" cy="176" r="{r}" fill="none" stroke="#fcd34d" stroke-width="{w}" stroke-dasharray="{dash}" opacity=".85"/>'


tris = ''
for k in range(2):
    pts = ' '.join(
        f'{400 + 92 * math.cos(math.pi / 2 + k * math.pi / 3 + i * 2 * math.pi / 3):.1f},{176 - 92 * math.sin(math.pi / 2 + k * math.pi / 3 + i * 2 * math.pi / 3):.1f}'
        for i in range(3)
    )
    tris += f'<polygon points="{pts}" fill="none" stroke="#fde68a" stroke-width="1.5" opacity=".8"/>'
runes = ''.join(
    f'<rect x="{400 + 120 * math.cos(a) - 3:.1f}" y="{176 + 120 * math.sin(a) - 3:.1f}" width="6" height="6" fill="#fef3c7" '
    f'transform="rotate(45 {400 + 120 * math.cos(a):.1f} {176 + 120 * math.sin(a):.1f})"/>'
    for a in [i * math.pi / 6 for i in range(12)]
)
o = origin(400, 176)
circle = (
    f'<g class="Q_cw" style="{o}">{ring_layer(130, 1.5, "")}{runes}</g>'
    f'<g class="Q_ccw" style="{o}">{ring_layer(110, 3, "2 10")}</g>'
    f'<g class="Q_cw2" style="{o}">{ring_layer(92, 1, "")}{tris}</g>'
    f'<g class="Q_ccw2" style="{o}">{ring_layer(64, 2, "18 6")}</g>'
)
C['magi-2'] = svg(
    lin('sky', [(0, '#12021f'), (.6, '#3b0764'), (1, '#6b21a8')]) + rad('core', [(0, '#fde68a', .95), (.4, '#f59e0b', .5), (1, '#7c3aed', 0)]),
    f'<rect width="{W}" height="{H}" fill="url(#Q_sky)"/>{stars(81, 90, H, "#fef3c7", 1.4)}'
    f'<circle class="Q_pulse" style="{o}" cx="400" cy="176" r="170" fill="url(#Q_core)"/>'
    f'<g filter="url(#Q_b8)" opacity=".8">{circle}</g>{circle}'
    f'<circle class="Q_core" style="{o}" cx="400" cy="176" r="10" fill="#fffbeb"/>',
    '.Q_cw{animation:Q_rot 40s linear infinite}.Q_ccw{animation:Q_rot 26s linear infinite reverse}'
    '.Q_cw2{animation:Q_rot 18s linear infinite}.Q_ccw2{animation:Q_rot 12s linear infinite reverse}'
    '@keyframes Q_rot{to{transform:rotate(360deg)}}'
    '.Q_core{animation:Q_core 2.4s ease-in-out infinite}@keyframes Q_core{50%{transform:scale(1.6);opacity:.7}}',
)

# 9 Wan 3.0 — drifting mist bands, rippling river, a pair of birds gliding.
ripples = ''.join(f'<path d="M{80 + i * 70} {300 + (i % 2) * 8} q30 -6 60 0"/>' for i in range(-2, 14))
bird = '<path d="M0 0 q6 -6 12 0 q6 -6 12 0" fill="none" stroke="#1f3b36" stroke-width="1.6" stroke-linecap="round"/>'
C['wan-3'] = svg(
    lin('sky', [(0, '#f5f1e6'), (.6, '#e6efe6'), (1, '#cfe3dc')])
    + lin('m1', [(0, '#1f7a6b'), (1, '#c8dcd0')]) + lin('m2', [(0, '#0f5f73'), (1, '#9fc5c4')]) + lin('m3', [(0, '#14532d'), (1, '#6aa38a')]),
    f'<rect width="{W}" height="{H}" fill="url(#Q_sky)"/>'
    f'<circle class="Q_pulse" style="{origin(660, 80)}" cx="660" cy="80" r="50" fill="#f4a08f" filter="url(#Q_b8)"/>'
    f'<circle cx="660" cy="80" r="34" fill="#d9493b" opacity=".85"/>'
    f'<path d="M0 {H} L0 200 Q60 120 120 160 Q170 60 240 140 Q290 100 330 180 L360 {H} Z" fill="url(#Q_m2)" opacity=".75"/>'
    f'<path d="M420 {H} L430 210 Q500 70 560 150 Q620 40 700 130 Q760 110 800 170 L800 {H} Z" fill="url(#Q_m1)" opacity=".85"/>'
    f'<g class="Q_mist1"><rect x="-200" y="186" width="1200" height="44" fill="#fff" opacity=".6" filter="url(#Q_b8)"/></g>'
    f'<g class="Q_mist2"><rect x="-200" y="120" width="700" height="26" fill="#fff" opacity=".45" filter="url(#Q_b8)"/></g>'
    f'<path d="M0 290 Q200 250 400 285 T800 270 L800 {H} L0 {H} Z" fill="#7fb4b0" opacity=".6"/>'
    f'<path d="M180 {H} Q240 250 330 280 Q380 230 470 290 L500 {H} Z" fill="url(#Q_m3)"/>'
    f'<g class="Q_rip" stroke="#fff" stroke-width="1.5" fill="none" opacity=".7">{ripples}</g>'
    f'<g class="Q_birds"><g transform="translate(300 90)">{bird}</g><g transform="translate(332 104) scale(.8)">{bird}</g></g>',
    '.Q_mist1{animation:Q_m 26s ease-in-out infinite alternate}.Q_mist2{animation:Q_m 34s ease-in-out infinite alternate-reverse}'
    '@keyframes Q_m{from{transform:translateX(-120px)}to{transform:translateX(120px)}}'
    '.Q_rip{animation:Q_rip 6s linear infinite}@keyframes Q_rip{to{transform:translateX(140px)}}'
    '.Q_birds{animation:Q_fly 24s linear infinite}'
    '@keyframes Q_fly{from{transform:translate(-420px,20px)}50%{transform:translate(80px,-6px)}to{transform:translate(560px,10px)}}',
)

# 10 Gemini Omni — twin sparkles pulsing in turn, drifting nebulas, a moving link.
def sparkle(cx, cy, r, c, op=1, extra=''):
    k = r * .12
    return (f'<path {extra} d="M{cx} {cy - r} C{cx + k} {cy - k} {cx + k} {cy - k} {cx + r} {cy} C{cx + k} {cy + k} {cx + k} {cy + k} {cx} {cy + r} '
            f'C{cx - k} {cy + k} {cx - k} {cy + k} {cx - r} {cy} C{cx - k} {cy - k} {cx - k} {cy - k} {cx} {cy - r} Z" fill="{c}" opacity="{op}"/>')


def twin(cx, cy, r, glow, core, cls):
    blur = 'filter="url(#Q_b8)"'
    halo = sparkle(cx, cy, r * 1.3, glow, .5, blur)
    return f'<g class="{cls}" style="{origin(cx, cy)}">{halo}{sparkle(cx, cy, r, core)}</g>'


C['gemini-omni'] = svg(
    lin('sky', [(0, '#0b1240'), (.5, '#1e3a8a'), (1, '#6d28d9')], 1, 1),
    f'<rect width="{W}" height="{H}" fill="url(#Q_sky)"/>'
    f'<g class="Q_n1"><ellipse cx="300" cy="170" rx="260" ry="90" fill="#60a5fa" opacity=".45" filter="url(#Q_b24)"/></g>'
    f'<g class="Q_n2"><ellipse cx="560" cy="150" rx="220" ry="80" fill="#c084fc" opacity=".45" filter="url(#Q_b24)"/></g>'
    f'{stars(101, 110, H, "#dbeafe", 1.3)}'
    f'<path class="Q_link" d="M330 170 Q430 110 520 150" stroke="#e0e7ff" stroke-width="1.2" fill="none" stroke-dasharray="3 5" opacity=".8"/>'
    + twin(330, 170, 54, '#93c5fd', '#eff6ff', 'Q_sa') + twin(520, 150, 40, '#d8b4fe', '#faf5ff', 'Q_sb')
    + f'<g class="Q_tw" style="animation-duration:2.4s">{sparkle(150, 80, 14, "#bfdbfe")}</g>'
    f'<g class="Q_tw" style="animation-duration:3.1s;animation-delay:-1s">{sparkle(680, 260, 18, "#e9d5ff")}</g>'
    f'<g class="Q_tw" style="animation-duration:2.7s;animation-delay:-2s">{sparkle(700, 70, 10, "#fff")}</g>',
    '.Q_sa{animation:Q_star 4s ease-in-out infinite}.Q_sb{animation:Q_star 4s ease-in-out -2s infinite}'
    '@keyframes Q_star{0%,100%{transform:scale(.88) rotate(0deg)}50%{transform:scale(1.12) rotate(15deg)}}'
    '.Q_n1{animation:Q_n 18s ease-in-out infinite alternate}.Q_n2{animation:Q_n 22s ease-in-out infinite alternate-reverse}'
    '@keyframes Q_n{from{transform:translate(-30px,6px)}to{transform:translate(30px,-6px)}}'
    '.Q_link{animation:Q_dash 1.6s linear infinite}@keyframes Q_dash{to{stroke-dashoffset:-16}}',
)

# 11 Nano Banana — bananas bobbing and tilting, shimmering nano dots.
rnd = random.Random(111)
dots = ''.join(
    f'<circle cx="{x}" cy="{y}" r="{rnd.uniform(1.2, 3):.1f}" fill="#a16207" opacity="{rnd.uniform(.15, .4):.2f}"/>'
    for x in range(10, W, 22) for y in range(10, H, 22) if rnd.random() < .55
)
banana = '<path d="M0 0 C 60 70, 200 80, 270 10 C 220 110, 40 110, 0 0 Z" fill="{c}"/>'
bspec = [(420, 70, 18, 1.1, '#facc15', 6), (80, 200, -12, .6, '#fde047', 5), (650, 230, -30, .5, '#eab308', 7)]
bananas = ''.join(
    f'<g transform="translate({x} {y}) rotate({r}) scale({s})"><g class="Q_bob" style="transform-origin:135px 50px;animation-duration:{d}s;animation-delay:-{i * 1.7:.1f}s">'
    f'<path d="M0 0 C 60 70, 200 80, 270 10 C 220 110, 40 110, 0 0 Z" fill="#92400e" opacity=".22" transform="translate(8 16)" filter="url(#Q_b8)"/>'
    + banana.format(c=c)
    + '<path d="M0 0 C 60 70, 200 80, 270 10" fill="none" stroke="#713f12" stroke-width="3" opacity=".25"/></g></g>'
    for i, (x, y, r, s, c, d) in enumerate(bspec)
)
C['nano-banana'] = svg(
    lin('sky', [(0, '#fef9c3'), (.6, '#fde68a'), (1, '#fbbf24')], 1, 1),
    f'<rect width="{W}" height="{H}" fill="url(#Q_sky)"/>'
    f'<g class="Q_dots">{dots}</g>'
    f'<circle class="Q_pulse" style="{origin(560, 140)}" cx="560" cy="140" r="160" fill="#fff" filter="url(#Q_b24)"/>{bananas}',
    '.Q_bob{animation:Q_bob ease-in-out infinite}'
    '@keyframes Q_bob{0%,100%{transform:translateY(0) rotate(-4deg)}50%{transform:translateY(-14px) rotate(4deg)}}'
    '.Q_dots{animation:Q_dots 8s linear infinite}@keyframes Q_dots{to{transform:translate(22px,22px)}}',
)

# 12 Seedream 5.5 — dandelion seeds drifting up and across, clouds sliding.
def seedling(s):
    rays = ''.join(
        f'<line x1="0" y1="-30" x2="{18 * math.cos(a):.1f}" y2="{-30 + 18 * math.sin(a):.1f}" stroke="#fff" stroke-width="1"/>'
        for a in [math.pi + i * math.pi / 8 for i in range(9)]
    )
    return (f'<g transform="scale({s})"><line x1="0" y1="0" x2="0" y2="-30" stroke="#fff" stroke-width="1.2"/>{rays}'
            f'<ellipse cx="0" cy="4" rx="2" ry="5" fill="#fef3c7"/></g>')


seed_spec = [(300, 120, 1.6, -15), (460, 80, 1.2, 10), (560, 170, 1.4, 25), (200, 200, 1, -30), (660, 90, .9, 5), (380, 210, .8, 40),
             (120, 110, .9, 15), (720, 180, 1.1, -10)]
seeds = ''.join(
    f'<g transform="translate({x} {y})"><g class="Q_seed" style="animation-delay:-{i * 2.3:.1f}s;animation-duration:{14 + i % 4 * 3}s">'
    f'<g class="Q_rock" style="animation-delay:-{i:.0f}s"><g transform="rotate({r})">{seedling(s)}</g></g></g></g>'
    for i, (x, y, s, r) in enumerate(seed_spec)
)
clouds = ''.join(
    f'<g class="Q_cl" style="animation-duration:{d}s;animation-delay:-{i * 4}s"><ellipse cx="{cx}" cy="{cy}" rx="{rx}" ry="{ry}" fill="{c}" opacity="{op}" filter="url(#Q_b8)"/></g>'
    for i, (cx, cy, rx, ry, c, op, d) in enumerate([
        (120, 260, 200, 60, '#fff', .8, 30), (420, 290, 260, 70, '#fdf2f8', .9, 36), (700, 250, 180, 60, '#fff', .8, 28),
        (260, 120, 140, 34, '#fff', .55, 24), (620, 110, 120, 30, '#ede9fe', .7, 26),
    ])
)
C['seedream'] = svg(
    lin('sky', [(0, '#c7d2fe'), (.5, '#fbcfe8'), (1, '#fde68a')], 1, 1),
    f'<rect width="{W}" height="{H}" fill="url(#Q_sky)"/>'
    f'<circle class="Q_pulse" style="{origin(400, 150)}" cx="400" cy="150" r="130" fill="#fff" filter="url(#Q_b24)"/>{clouds}{seeds}',
    '.Q_cl{animation:Q_cl ease-in-out infinite alternate}@keyframes Q_cl{from{transform:translateX(-40px)}to{transform:translateX(40px)}}'
    '.Q_seed{animation:Q_seed linear infinite}'
    '@keyframes Q_seed{0%{transform:translate(-60px,60px);opacity:0}15%{opacity:1}85%{opacity:1}100%{transform:translate(140px,-120px);opacity:0}}'
    '.Q_rock{animation:Q_rock 3s ease-in-out infinite}@keyframes Q_rock{0%,100%{transform:rotate(-10deg)}50%{transform:rotate(10deg)}}',
)

# 13 gpt-image — brush strokes painting themselves on, frames floating.
strokes = [
    ('M60 220 C 180 120, 320 260, 460 150 S 700 120, 760 60', 'br1', 34, 0),
    ('M90 120 C 200 70, 300 140, 400 90', 'br2', 16, 1.2),
    ('M300 300 C 420 250, 560 320, 720 250', 'br3', 22, 2.4),
]
C['gpt-image'] = svg(
    lin('sky', [(0, '#0a0f0d'), (1, '#10261f')], 1, 1)
    + lin('br1', [(0, '#10b981'), (1, '#a7f3d0')], 1, 0) + lin('br2', [(0, '#f97316'), (1, '#fde68a')], 1, 0)
    + lin('br3', [(0, '#6366f1'), (1, '#f0abfc')], 1, 0),
    f'<rect width="{W}" height="{H}" fill="url(#Q_sky)"/>'
    + f'<g stroke="#34d399" stroke-width=".5" opacity=".12">'
    + ''.join(f'<line x1="{x}" y1="0" x2="{x}" y2="{H}"/>' for x in range(0, W, 32))
    + ''.join(f'<line x1="0" y1="{y}" x2="{W}" y2="{y}"/>' for y in range(0, H, 32)) + '</g>'
    f'<g class="Q_f1"><rect x="470" y="50" width="220" height="150" rx="10" fill="none" stroke="#d1fae5" stroke-width="1.5" opacity=".5"/></g>'
    f'<g class="Q_f2"><rect x="510" y="80" width="220" height="150" rx="10" fill="#ffffff" fill-opacity=".06" stroke="#d1fae5" stroke-width="1.5"/></g>'
    + ''.join(
        f'<path class="Q_paint" d="{d}" pathLength="1000" stroke="url(#Q_{g})" stroke-width="{w}" fill="none" stroke-linecap="round" style="animation-delay:{dl}s"/>'
        for d, g, w, dl in strokes
    )
    + f'<circle class="Q_pulse" style="{origin(640, 170)}" cx="640" cy="170" r="70" fill="#34d399" filter="url(#Q_b24)"/>',
    '.Q_paint{stroke-dasharray:1000;stroke-dashoffset:1000;opacity:.9;animation:Q_paint 9s ease-in-out infinite}'
    '@keyframes Q_paint{0%{stroke-dashoffset:1000;opacity:.9}30%{stroke-dashoffset:0}80%{stroke-dashoffset:0;opacity:.9}100%{stroke-dashoffset:0;opacity:0}}'
    '.Q_f1{animation:Q_f 7s ease-in-out infinite}.Q_f2{animation:Q_f 7s ease-in-out -3.5s infinite}'
    '@keyframes Q_f{50%{transform:translate(6px,-8px)}}'
    '@media (prefers-reduced-motion:reduce){.Q_paint{stroke-dashoffset:0}}',
)

# 14 Other Image — paper swatches floating, palette slowly turning.
rnd = random.Random(141)
papers = ''
for i, c in enumerate(['#fca5a5', '#fdba74', '#fde68a', '#86efac', '#67e8f9', '#a5b4fc', '#f0abfc', '#fecdd3', '#bbf7d0', '#bae6fd', '#ddd6fe', '#fef08a']):
    x, y = rnd.uniform(-40, W - 80), rnd.uniform(-30, H - 60)
    w, h, r = rnd.uniform(90, 200), rnd.uniform(60, 140), rnd.uniform(-18, 18)
    papers += (
        f'<g class="Q_pp" style="animation-delay:-{i * .9:.1f}s;animation-duration:{6 + i % 4}s;transform-origin:{x + w / 2:.0f}px {y + h / 2:.0f}px">'
        f'<g transform="rotate({r:.0f} 400 176)">'
        f'<rect x="{x + 5:.0f}" y="{y + 9:.0f}" width="{w:.0f}" height="{h:.0f}" rx="6" fill="#0f172a" opacity=".07"/>'
        f'<rect x="{x:.0f}" y="{y:.0f}" width="{w:.0f}" height="{h:.0f}" rx="6" fill="{c}" opacity=".92"/></g></g>'
    )
palette = ''.join(
    f'<circle cx="{400 + 26 * math.cos(a):.0f}" cy="{176 + 26 * math.sin(a):.0f}" r="9" fill="{c}"/>'
    for a, c in zip([i * math.pi / 3 for i in range(6)], ['#ef4444', '#f59e0b', '#22c55e', '#06b6d4', '#6366f1', '#d946ef'])
)
C['other-image'] = svg(
    lin('sky', [(0, '#f8fafc'), (1, '#e2e8f0')], 1, 1),
    f'<rect width="{W}" height="{H}" fill="url(#Q_sky)"/>{papers}'
    f'<circle cx="400" cy="176" r="46" fill="#fff" opacity=".9"/>'
    f'<g class="Q_pal" style="{origin(400, 176)}">{palette}</g>',
    '.Q_pp{animation:Q_pp ease-in-out infinite}@keyframes Q_pp{0%,100%{transform:translate(0,0) rotate(0)}50%{transform:translate(4px,-10px) rotate(3deg)}}'
    '.Q_pal{animation:Q_turn 14s linear infinite}@keyframes Q_turn{to{transform:rotate(360deg)}}',
)

# 15 Chat models — messages popping in one by one, typing dots bouncing.
def bubble(x, y, w, h, c, tail_left=True, op=1):
    tx = x + 24 if tail_left else x + w - 24
    tail = f'<path d="M{tx - 8} {y + h - 2} L{tx + (-10 if tail_left else 10)} {y + h + 16} L{tx + 10} {y + h - 2} Z" fill="{c}"/>'
    return f'<g opacity="{op}"><rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{h / 2:.0f}" fill="{c}"/>{tail}</g>'


def popped(inner, ox, oy, delay):
    return f'<g class="Q_pop" style="transform-origin:{ox}px {oy}px;animation-delay:{delay}s">{inner}</g>'


C['chat'] = svg(
    lin('sky', [(0, '#dbeafe'), (.6, '#bfdbfe'), (1, '#93c5fd')], 1, 1),
    f'<rect width="{W}" height="{H}" fill="url(#Q_sky)"/>'
    f'<circle class="Q_pulse" style="{origin(200, 100)}" cx="200" cy="100" r="160" fill="#fff" filter="url(#Q_b24)"/>'
    + popped(bubble(90, 60, 240, 64, '#ffffff', True)
             + ''.join(f'<rect x="{120 + i * 40}" y="84" width="{[30, 60, 44, 20][i]}" height="10" rx="5" fill="#93c5fd"/>' for i in range(4)), 114, 140, 0)
    + popped(bubble(420, 130, 260, 70, '#2563eb', False)
             + ''.join(f'<circle class="Q_dot" cx="{510 + i * 34}" cy="165" r="8" fill="#fff" style="animation-delay:{i * .18:.2f}s"/>' for i in range(3)), 656, 216, .8)
    + popped(bubble(160, 200, 180, 54, '#ffffff', True, .85)
             + ''.join(f'<rect x="{186 + i * 44}" y="221" width="{[34, 50, 24][i]}" height="10" rx="5" fill="#bfdbfe"/>' for i in range(3)), 184, 270, 1.6)
    + popped(bubble(600, 40, 120, 44, '#c7d2fe', False, .8), 696, 100, 2.4),
    '.Q_pop{animation:Q_pop 8s cubic-bezier(.2,.9,.3,1.3) infinite}'
    '@keyframes Q_pop{0%{transform:scale(0);opacity:0}6%{transform:scale(1);opacity:1}85%{transform:scale(1);opacity:1}95%,100%{transform:scale(.9);opacity:0}}'
    '.Q_dot{animation:Q_dot 1.1s ease-in-out infinite}@keyframes Q_dot{0%,60%,100%{transform:translateY(0)}30%{transform:translateY(-8px)}}'
    '@media (prefers-reduced-motion:reduce){.Q_pop{opacity:1}}',
)


def build(key, prefix=None):
    return C[key].replace('Q_', f'{prefix or key}-')


if __name__ == '__main__':
    out = Path(sys.argv[1])
    out.mkdir(parents=True, exist_ok=True)
    for key in C:
        (out / f'{key}.svg').write_text(build(key))
        print(key, len(build(key)))
