"""SkyKit 演示片配乐 + 音效合成器（确定性，无外部采样）。

风格约束来自 docs 里的 L42《暗色科技发布》：
- 音色家族统一（木质打击 + 弦垫 + 低频脉冲），干净、干燥、克制；
- 事件声跟着画面里每一次“落位”走；两大家族（噪声/滑音）只用于“混乱/飘出”；
- 结尾收在同一个和弦上，留白收尾。

输出：sound.wav（48kHz / 立体声 / 与 film.js 的 72s 时间轴对齐）
用法：python audio.py
"""

from __future__ import annotations

import math
import wave
from pathlib import Path

import numpy as np

SR = 48_000
DUR = 72.0
N = int(SR * DUR)
rng = np.random.default_rng(20251208)


# ---------------------------------------------------------------- 基础工具
def t_axis():
    return np.arange(N) / SR


def env_adsr(n: int, a: float, d: float, s: float, r: float, sr: int = SR) -> np.ndarray:
    a_n = max(1, int(a * sr))
    d_n = max(1, int(d * sr))
    r_n = max(1, int(r * sr))
    s_n = max(0, n - a_n - d_n - r_n)
    out = np.concatenate(
        [
            np.linspace(0, 1, a_n, endpoint=False),
            np.linspace(1, s, d_n, endpoint=False),
            np.full(s_n, s),
            np.linspace(s, 0, r_n, endpoint=False),
        ]
    )
    if len(out) < n:
        out = np.concatenate([out, np.zeros(n - len(out))])
    return out[:n]


def exp_env(n: int, tau: float, sr: int = SR) -> np.ndarray:
    return np.exp(-np.arange(n) / (tau * sr))


def one_pole_lp(x: np.ndarray, cutoff: float, sr: int = SR) -> np.ndarray:
    """一阶低通：y[n] = a*y[n-1] + (1-a)x[n]，用截断指数核做卷积（a<1 时核很窄）。"""
    a = math.exp(-2 * math.pi * cutoff / sr)
    taps = int(math.ceil(math.log(1e-5) / math.log(a))) + 1
    taps = max(2, min(len(x), taps))
    k = np.power(a, np.arange(taps)) * (1 - a)
    y = np.convolve(x, k, mode="full")[: len(x)]
    return y


def one_pole_lp_fast(x: np.ndarray, cutoff: float, sr: int = SR) -> np.ndarray:
    return one_pole_lp(x, cutoff, sr)


def place(buf: np.ndarray, start: float, sig: np.ndarray, gain: float = 1.0, pan: float = 0.0) -> None:
    """把单声道片段按 pan(-1..1) 混进立体声缓冲。"""
    i0 = int(start * SR)
    if i0 >= N or i0 + len(sig) <= 0:
        return
    if i0 < 0:
        sig = sig[-i0:]
        i0 = 0
    seg = sig[: N - i0]
    gl = gain * math.cos((pan + 1) * math.pi / 4)
    gr = gain * math.sin((pan + 1) * math.pi / 4)
    buf[i0 : i0 + len(seg), 0] += seg * gl
    buf[i0 : i0 + len(seg), 1] += seg * gr


# ---------------------------------------------------------------- 音色
def felt_piano(freq: float, dur: float = 2.4, vel: float = 0.7) -> np.ndarray:
    n = int(dur * SR)
    t = np.arange(n) / SR
    sig = np.zeros(n)
    for h, w, tau in ((1, 1.0, 0.95), (2, 0.32, 0.55), (3, 0.16, 0.35), (4, 0.07, 0.22)):
        sig += w * np.sin(2 * math.pi * freq * h * t + rng.uniform(0, 6.28)) * np.exp(-t / tau)
    body = one_pole_lp_fast(sig, 2600)
    click = rng.normal(0, 1, n) * exp_env(n, 0.004) * 0.05
    return (body + click) * env_adsr(n, 0.004, 0.02, 1.0, 0.05) * vel


def marimba(freq: float, dur: float = 0.9, vel: float = 0.6) -> np.ndarray:
    n = int(dur * SR)
    t = np.arange(n) / SR
    sig = (
        np.sin(2 * math.pi * freq * t) * np.exp(-t / 0.38)
        + 0.34 * np.sin(2 * math.pi * freq * 4 * t) * np.exp(-t / 0.09)
        + 0.12 * np.sin(2 * math.pi * freq * 9.2 * t) * np.exp(-t / 0.04)
    )
    return sig * vel


def pad(freqs: list[float], dur: float, vel: float = 0.35, cutoff: float = 1800) -> np.ndarray:
    n = int(dur * SR)
    t = np.arange(n) / SR
    sig = np.zeros(n)
    for f in freqs:
        for detune in (-0.6, 0.0, 0.6):
            sig += np.sin(2 * math.pi * (f + detune) * t + rng.uniform(0, 6.28)) / len(freqs * 3)
    sig = one_pole_lp_fast(sig, cutoff)
    return sig * env_adsr(n, dur * 0.35, dur * 0.2, 0.85, dur * 0.45) * vel


def sub_bass(freq: float, dur: float = 0.9, vel: float = 0.5) -> np.ndarray:
    n = int(dur * SR)
    t = np.arange(n) / SR
    sig = np.sin(2 * math.pi * freq * t) + 0.3 * np.sin(2 * math.pi * freq * 2 * t)
    return one_pole_lp_fast(sig, 320) * exp_env(n, 0.42) * vel


def shaker(dur: float = 0.09, vel: float = 0.28) -> np.ndarray:
    n = int(dur * SR)
    noise = rng.normal(0, 1, n)
    hp = noise - one_pole_lp_fast(noise, 5200)
    return hp * exp_env(n, 0.035) * vel


def kick(vel: float = 0.55) -> np.ndarray:
    n = int(0.55 * SR)
    t = np.arange(n) / SR
    f = 92 * np.exp(-t / 0.055) + 44
    sig = np.sin(2 * math.pi * np.cumsum(f) / SR)
    return sig * exp_env(n, 0.16) * vel


def whoosh(dur: float = 0.55, vel: float = 0.2, up: bool = True) -> np.ndarray:
    n = int(dur * SR)
    noise = rng.normal(0, 1, n)
    hp = noise - one_pole_lp_fast(noise, 900)
    up_env = np.linspace(0, 1, n) ** 1.5
    shape = np.sin(np.linspace(0, math.pi, n)) ** 1.6 * (up_env if up else up_env[::-1])
    return hp * shape * vel


def glass_tick(freq: float = 2400, vel: float = 0.22) -> np.ndarray:
    n = int(0.18 * SR)
    t = np.arange(n) / SR
    sig = np.sin(2 * math.pi * freq * t) * np.exp(-t / 0.05)
    sig += 0.4 * np.sin(2 * math.pi * freq * 1.5 * t) * np.exp(-t / 0.03)
    return sig * vel


def plop(freq: float = 320, vel: float = 0.3) -> np.ndarray:
    n = int(0.24 * SR)
    t = np.arange(n) / SR
    f = freq * (1 + 0.5 * np.exp(-t / 0.03))
    sig = np.sin(2 * math.pi * np.cumsum(f) / SR) * exp_env(n, 0.07)
    return sig * vel


def shimmer(dur: float = 1.4, vel: float = 0.16) -> np.ndarray:
    n = int(dur * SR)
    t = np.arange(n) / SR
    sig = np.zeros(n)
    for f, w in ((1760, 0.5), (2340, 0.35), (2960, 0.25), (3520, 0.18)):
        sig += w * np.sin(2 * math.pi * f * t) * np.exp(-t / (0.45 - 0.05 * (f / 3520)))
    return sig * env_adsr(n, 0.01, 0.1, 0.6, 0.5) * vel


# ---------------------------------------------------------------- 混响（FFT 卷积，合成 IR）
def make_ir(seconds: float = 1.6, decay: float = 0.85) -> np.ndarray:
    n = int(seconds * SR)
    t = np.arange(n) / SR
    ir = rng.normal(0, 1, n) * np.exp(-t / (seconds * decay * 0.4))
    ir[: int(0.012 * SR)] *= np.linspace(0, 1, int(0.012 * SR))  # 预延迟斜坡
    ir = one_pole_lp_fast(ir, 5200)
    ir[0] = 0.0
    return ir / np.sqrt(np.sum(ir**2) + 1e-9)


def convolve_fft(x: np.ndarray, h: np.ndarray) -> np.ndarray:
    n = len(x) + len(h) - 1
    nfft = 1 << (n - 1).bit_length()
    y = np.fft.irfft(np.fft.rfft(x, nfft) * np.fft.rfft(h, nfft), nfft)[: len(x)]
    return y


def reverb(x: np.ndarray, wet: float = 0.20, seconds: float = 1.6) -> np.ndarray:
    ir = make_ir(seconds)
    return x * (1 - wet) + convolve_fft(x, ir) * wet * 1.9


# ---------------------------------------------------------------- 编曲
NOTE = {
    "A2": 110.00, "B2": 123.47, "C3": 130.81, "D3": 146.83, "E3": 164.81, "F3": 174.61, "G3": 196.00,
    "A3": 220.00, "B3": 246.94, "C4": 261.63, "D4": 293.66, "E4": 329.63, "F4": 349.23, "G4": 392.00,
    "A4": 440.00, "B4": 493.88, "C5": 523.25, "D5": 587.33, "E5": 659.26, "F5": 698.46, "G5": 783.99,
    "A5": 880.00, "C6": 1046.50, "E6": 1318.51, "G6": 1567.98,
}

CHORDS = {
    "Fmaj7": ["F3", "A3", "C4", "E4"],
    "Am": ["A2", "C4", "E4", "A4"],
    "F": ["F3", "A3", "C4", "F4"],
    "C": ["C3", "E4", "G4", "C5"],
    "G": ["G3", "B3", "D4", "G4"],
    "Am9": ["A2", "C4", "E4", "B4"],
}


def build() -> np.ndarray:
    buf = np.zeros((N, 2))

    # ---- 段落和弦（每 2.4s 一小节，100 BPM）
    bars = [
        (0.0, "Fmaj7"), (2.4, "Am"), (4.8, "F"), (7.2, "C"),
        (9.6, "G"), (12.0, "Am"), (14.4, "F"), (16.8, "C"),
        (19.2, "G"), (21.6, "Am"), (24.0, "F"), (26.4, "C"),
        (28.8, "G"), (31.2, "Am"), (33.6, "F"), (36.0, "C"),
        (38.4, "G"), (40.8, "Am"), (43.2, "F"), (45.6, "C"),
        (48.0, "G"), (50.4, "F"), (52.8, "C"), (55.2, "G"),
        (57.6, "Am"), (60.0, "Fmaj7"), (62.4, "Am9"), (64.8, "F"), (67.2, "C"), (69.6, "Fmaj7"),
    ]
    for start, name in bars:
        freqs = [NOTE[n] for n in CHORDS[name]]
        vel = 0.30 if start < 12 else 0.34
        if start >= 60:
            vel = 0.26
        place(buf, start, pad(freqs, 2.9, vel=vel), 0.55, pan=-0.05)

    # ---- 木质打击（每小节根音 + 五度，随段落加密）
    for start, name in bars:
        root = NOTE[CHORDS[name][0]]
        if start < 4.2:
            continue
        place(buf, start + 0.02, marimba(root * 2, vel=0.30), 0.32, pan=-0.25)
        place(buf, start + 1.2, marimba(root * 2.5, vel=0.22), 0.28, pan=0.3)
        if 12 <= start < 60:
            place(buf, start + 1.8, marimba(root * 3, vel=0.18), 0.24, pan=0.15)

    # ---- 低音脉冲（12s 之后，每拍）
    for b in range(int(12 / 2.4), len(bars)):
        start = bars[b][0]
        if start >= 60:
            break
        root = NOTE[CHORDS[bars[b][1]][0]]
        for beat in range(4):
            place(buf, start + beat * 0.6, sub_bass(root / 2, vel=0.36 if beat % 2 == 0 else 0.24), 0.5)

    # ---- 沙锤（8 分音符，33s 后 16 分）
    tt = 12.0
    while tt < 59.6:
        step = 0.3 if tt < 33.0 else 0.15
        vel = 0.26 if tt < 33.0 else 0.22
        place(buf, tt, shaker(vel=vel), 0.5, pan=0.35 if int(tt * 10) % 2 else -0.35)
        tt += step

    # ---- 底鼓（24–59.6，每拍）
    tt = 24.0
    while tt < 59.6:
        place(buf, tt, kick(0.42 if tt < 47 else 0.5), 0.55)
        tt += 0.6

    # ---- 钢琴点缀（情绪点）
    for start, name, octave in [
        (4.9, "A4", 0), (7.3, "C5", 0), (9.7, "E5", 0), (12.1, "G4", 0),
        (16.9, "C5", 0), (21.7, "A4", 0), (26.5, "F5", 0), (31.3, "E5", 0),
        (36.1, "G5", 0), (40.9, "A4", 0), (45.7, "C5", 0), (50.5, "E5", 0),
        (55.3, "G5", 0), (60.2, "C5", 0), (62.6, "E5", 0), (64.9, "G4", 0),
    ]:
        place(buf, start, felt_piano(NOTE[name], vel=0.55), 0.5, pan=0.1)

    # ---------------------------------------------------------------- 音效
    # 开场：字标逐字落位（0.5 起每 0.105s 一声木质轻击）
    for i in range(6):
        place(buf, 0.5 + i * 0.105, glass_tick(1800 + i * 160, 0.14), 0.5, pan=-0.4 + i * 0.16)
    place(buf, 1.6, shimmer(1.6, 0.12), 0.5)
    # 窗口入场
    place(buf, 4.15, whoosh(0.7, 0.22), 0.6, pan=0.0)
    place(buf, 4.9, glass_tick(2600, 0.16), 0.45)
    # 章节切换的落位声
    for tt, f in ((12.0, 1500), (23.4, 1600), (33.2, 1700), (46.6, 1800)):
        place(buf, tt, glass_tick(f, 0.2), 0.5, pan=0.2)
        place(buf, tt + 0.02, whoosh(0.45, 0.10), 0.5)
    # 浮出卡片：拖拽 + 吸附
    place(buf, 36.6, whoosh(0.6, 0.16, up=True), 0.5, pan=-0.3)
    place(buf, 38.5, glass_tick(2200, 0.2), 0.5, pan=0.25)
    place(buf, 41.2, plop(280, 0.24), 0.55)
    # 生成按钮：按下 + 完成
    place(buf, 47.5, kick(0.3), 0.4)
    place(buf, 47.52, plop(420, 0.22), 0.5)
    place(buf, 48.6, shimmer(1.8, 0.14), 0.5)
    # 产物飞出：三声 plop
    for i, tt in enumerate((55.2, 55.44, 55.68)):
        place(buf, tt, plop(300 + i * 90, 0.26), 0.5, pan=-0.4 + i * 0.4)
    # 收束 + 片尾
    place(buf, 60.4, whoosh(0.9, 0.14, up=False), 0.5)
    place(buf, 60.7, shimmer(2.6, 0.2), 0.5)
    place(buf, 63.4, felt_piano(NOTE["F4"], 3.0, 0.5), 0.5)
    place(buf, 63.42, felt_piano(NOTE["C5"], 3.0, 0.4), 0.45, pan=0.2)
    # 全片留白：结尾淡出
    fade = np.linspace(1, 0, int(3.0 * SR)) ** 1.6
    buf[-len(fade) :] *= fade[:, None]
    # 开头淡入，避免爆音
    head = np.linspace(0, 1, int(0.05 * SR))
    buf[: len(head)] *= head[:, None]
    return buf


def main() -> None:
    dry = build()
    wet = np.stack([reverb(dry[:, 0], 0.20), reverb(dry[:, 1], 0.20)], axis=1)
    mix = wet * 0.92

    # 混音修正：切掉 45Hz 以下的隆隆声，抬一点 2.5kHz 以上的空气感（避免整片闷在 300–800Hz）
    for ch in range(2):
        mix[:, ch] -= one_pole_lp(mix[:, ch], 45)
        hi = mix[:, ch] - one_pole_lp(mix[:, ch], 2500)
        mix[:, ch] += 0.55 * hi

    # 软限幅 + 峰值归一
    mix = np.tanh(mix * 1.15) / 1.15
    peak = float(np.max(np.abs(mix))) or 1.0
    mix = mix / peak * 0.89

    out = Path(__file__).with_name("sound.wav")
    pcm = (mix * 32767).astype("<i2")
    with wave.open(str(out), "wb") as fh:
        fh.setnchannels(2)
        fh.setsampwidth(2)
        fh.setframerate(SR)
        fh.writeframes(pcm.tobytes())

    rms = float(np.sqrt(np.mean(mix**2)))
    print(f"wrote {out}  peak={peak:.3f}  rms={20*math.log10(rms):.1f} dBFS  dur={len(mix)/SR:.2f}s")


if __name__ == "__main__":
    main()
