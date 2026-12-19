#!/usr/bin/env python3
"""
Yarrow explainer film v2: procedural soundtrack (music + SFX).

72.0 s, 120 BPM (beat 0.5 s, bar 2.0 s), A major / F# minor.
Everything is synthesised with numpy (no samples, no scipy).  The script is
deterministic: all randomness comes from seeded generators keyed by name.

Reads  ../timeline.json        (contract: bpm, duration, cue_types, music sections, cues)
       ../cues/*.json          (scene cue lists, each a JSON array of {t, type, ...});
                               read at run time, merged with timeline cues, sorted by t.
       --extra-cues FILE       (optional, testing only: one more cue array)
Writes score.wav, music.wav, sfx.wav (48 kHz, stereo, 16-bit PCM, exactly 72.0 s;
       score == music + sfx) and score.png (waveform, spectrogram, cue lane)
       unless --no-verify.

Arrangement (bars of 2.0 s; chords Amaj9 / F#m11 / Dmaj9 / E6sus):
  intro     0-6   A A D        pad swell, sub bloom under the logo, filtered pluck
                               statement of the hook from 2.0
  problem   6-14  F#m F#m D E  uneasy: dark pad, ticking 16th hats, muted bass pulse,
                               muted 3-3-2 pluck figure, no kick
  groove   14-30  (A F#m D E)x2 kick + clap on 2/4 + warm sub bass + syncopated pluck
                               arp; the glass hook enters at 14 (2nd pass doubled)
  tension  30-40  F#m F#m D | A E   half-time, filtered bass, clock ticks; release on
                               the Cancel (~36.0): ticks stop, filters open, keys sing
                               the hook's first phrase
  resolve  40-48  A F#m D E    full groove back, bright 16th arp, hook
  showcase 48-58  A F#m D E E  four-on-the-floor, driving 16th plucks with octave
                               jumps, wide double pad, hook + octave; riser into 58
  calm     58-64  A D E        kick + hat only, warm keys chords, long bass notes
  outro    64-72  Amaj9        drums stop, rolled keys + pad + sub swell, hook echo,
                               rings out to digital silence at 71.8

Signal flow
  instruments -> dry buses (pad, bass, plucks, hook, keys, drums, music-fx)
  dry buses   -> sends: hall reverb (Freeverb network rendered exactly to an IR,
                 FFT-convolved), plate reverb, ping-pong delay (dotted 8th)
  pad/bass/plucks/hook/hall -> kick sidechain
  music       -> ducked 2-4 dB under important SFX
  music, sfx  -> 30 Hz low cut -> end fade -> loudness normalise (BS.1770) ->
                 look-ahead peak limiter (one gain for both stems, so the stems
                 sum to the score) -> 16-bit
"""
import glob
import json
import os
import sys
import time
import wave
import zlib

import numpy as np

T_START = time.time()
HERE = os.path.dirname(os.path.abspath(__file__))
MOTION = os.path.normpath(os.path.join(HERE, ".."))
with open(os.path.join(MOTION, "timeline.json")) as fh:
    TL = json.load(fh)

SR = 48000
DUR = float(TL["duration"])
N = int(round(DUR * SR))
BPM = float(TL["bpm"])
BEAT = 60.0 / BPM          # 0.5 s
BAR = 4 * BEAT             # 2.0 s
STEP = BEAT / 4            # 16th = 0.125 s
E8 = BEAT / 2              # 8th = 0.25 s
TAIL = 6 * SR
NB = N + TAIL
TARGET_LUFS = -14.0
CEIL_DB = -1.4             # limiter sample ceiling (true peak is checked after)
TP_MAX = -1.0
SILENCE_AT = 71.8          # everything is exactly zero from here on


def S(t):
    return int(round(t * SR))


def mtof(m):
    return 440.0 * 2.0 ** ((m - 69) / 12.0)


def dbg(x):
    return 10.0 ** (x / 20.0)


def rng(*key):
    return np.random.default_rng(zlib.crc32(repr(key).encode()))


def tvec(n):
    return np.arange(n) / SR


def log(*a):
    print(f"[{time.time() - T_START:6.1f}s]", *a, flush=True)


# --------------------------------------------------------------------------
# buses
# --------------------------------------------------------------------------
class Bus:
    def __init__(self, name):
        self.name = name
        self.x = np.zeros((2, NB), dtype=np.float32)

    def add(self, sig, t, pan=0.0, gain=1.0, off=0):
        """Place sig so that sample index `off` of sig lands at time t."""
        sig = np.asarray(sig, dtype=np.float64)
        if sig.ndim == 1:
            th = (np.clip(pan, -1, 1) + 1) * np.pi / 4
            sig = np.vstack([sig * np.cos(th), sig * np.sin(th)]) * np.sqrt(2)
        elif pan:
            sig = sig * np.array([[min(1, 1 - pan)], [min(1, 1 + pan)]])
        start = S(t) - off
        if start < 0:
            sig = sig[:, -start:]
            start = 0
        end = min(start + sig.shape[1], NB)
        if end <= start:
            return
        self.x[:, start:end] += (sig[:, : end - start] * gain).astype(np.float32)


# --------------------------------------------------------------------------
# envelopes
# --------------------------------------------------------------------------
def rc_ramp(n):
    """raised-cosine 0->1 over n samples"""
    if n <= 0:
        return np.ones(0)
    return 0.5 - 0.5 * np.cos(np.pi * np.arange(n) / n)


def edge_fade(x, a=0.0015, r=0.006):
    x = np.array(x, dtype=np.float64, copy=True)
    na, nr = min(S(a), x.shape[-1]), min(S(r), x.shape[-1])
    if na > 0:
        x[..., :na] *= rc_ramp(na)
    if nr > 0:
        x[..., -nr:] *= rc_ramp(nr)[::-1]
    return x


def exp_env(n, tau, att=0.0008):
    e = np.exp(-tvec(n) / tau)
    return edge_fade(e, att, 0.004)


def adsr(note_len, a, d, s, r):
    n = S(note_len + r)
    t = tvec(n)
    pre = np.where(t < a, 0.5 - 0.5 * np.cos(np.pi * np.minimum(t / a, 1.0)),
                   s + (1 - s) * np.exp(-5.0 * (t - a) / max(d, 1e-3)))
    nl = min(S(note_len), n - 1)
    v_end = pre[nl]
    rel = t >= note_len
    pre[rel] = v_end * (0.5 + 0.5 * np.cos(np.pi * np.clip((t[rel] - note_len) / r, 0, 1)))
    pre[-1] = 0.0
    return pre


# --------------------------------------------------------------------------
# filters (FFT based, zero phase) and STFT tools
# --------------------------------------------------------------------------
def nextpow2(n):
    return 1 << int(np.ceil(np.log2(max(n, 2))))


def fft_filter(x, lo=None, hi=None, order=2, pad=True):
    x = np.asarray(x, dtype=np.float64)
    n = x.shape[-1]
    nfft = nextpow2(n + (4096 if pad else 0))
    X = np.fft.rfft(x, nfft, axis=-1)
    f = np.fft.rfftfreq(nfft, 1 / SR)
    f[0] = 1e-3
    H = np.ones_like(f)
    if lo:
        H /= np.sqrt(1 + (lo / f) ** (2 * order))
    if hi:
        H /= np.sqrt(1 + (f / hi) ** (2 * order))
    return np.fft.irfft(X * H, nfft, axis=-1)[..., :n]


def white(n, seed):
    return rng("white", seed).standard_normal(n)


def band_noise(n, lo, hi, seed, order=2):
    pad = 4096
    x = white(n + 2 * pad, seed)
    return fft_filter(x, lo, hi, order)[pad:pad + n]


def stft(x, nfft, hop):
    w = np.hanning(nfft + 1)[:-1]
    xp = np.concatenate([np.zeros(nfft), x, np.zeros(nfft + hop)])
    F = (len(xp) - nfft) // hop + 1
    fr = np.lib.stride_tricks.as_strided(xp, (F, nfft), (xp.strides[0] * hop, xp.strides[0]))
    X = np.fft.rfft(fr * w, axis=1)
    tf = (np.arange(F) * hop + nfft / 2 - nfft) / SR
    return X, tf


def istft(X, nfft, hop, n):
    w = np.hanning(nfft + 1)[:-1]
    fr = np.fft.irfft(X, nfft, axis=1) * w
    F = fr.shape[0]
    out = np.zeros((F + 8) * hop + nfft)
    k = nfft // hop
    for g in range(k):
        sub = fr[g::k]
        st = g * hop
        out[st:st + sub.size] += sub.reshape(-1)
    norm = np.sum(w ** 2) / hop
    return out[nfft:nfft + n] / norm


def tv_lowpass(x, fc_fn, nfft=2048, order=2):
    """time-varying low pass; fc_fn maps time array (s) -> cutoff Hz"""
    hop = nfft // 4
    out = np.zeros_like(x, dtype=np.float64)
    for c in range(x.shape[0]):
        X, tf = stft(x[c].astype(np.float64), nfft, hop)
        f = np.fft.rfftfreq(nfft, 1 / SR)
        fc = np.maximum(fc_fn(tf), 20.0)
        X *= 1 / np.sqrt(1 + (f[None, :] / fc[:, None]) ** (2 * order))
        out[c] = istft(X, nfft, hop, x.shape[1])
    return out


def shaped_noise(dur, fc_fn, bw_fn, seed, nfft=1024):
    """white noise through a time-varying log-gaussian band pass"""
    n = S(dur)
    hop = nfft // 4
    X, tf = stft(white(n, seed), nfft, hop)
    f = np.fft.rfftfreq(nfft, 1 / SR)
    f[0] = 1.0
    tcl = np.clip(tf, 0, dur)
    fc = fc_fn(tcl)
    bw = np.broadcast_to(bw_fn(tcl), fc.shape)
    lr = np.log2(f[None, :] / fc[:, None])
    X *= np.exp(-0.5 * (lr / bw[:, None]) ** 2)
    y = istft(X, nfft, hop, n)
    return y / (np.sqrt(np.mean(y ** 2)) + 1e-12)


def glide(f0, f1, t, T):
    """exponential glide f0->f1 over T seconds"""
    return f0 * (f1 / f0) ** np.clip(t / T, 0, 1)


def sine_phase(freq):
    return 2 * np.pi * np.concatenate([[0.0], np.cumsum(freq[:-1])]) / SR


# --------------------------------------------------------------------------
# band-limited wavetable oscillators
# --------------------------------------------------------------------------
TABN = 4096
_TAB = {}


def make_table(key, f0, amp_fn, fmax=18000.0):
    if key in _TAB:
        return _TAB[key]
    K = int(min(fmax, 0.45 * SR) / (f0 * 1.01))
    K = max(1, min(K, TABN // 2 - 1))
    k = np.arange(1, K + 1)
    spec = np.zeros(TABN // 2 + 1, dtype=complex)
    spec[1:K + 1] = -1j * amp_fn(k, k * f0) * TABN / 2
    tab = np.fft.irfft(spec, TABN)
    _TAB[key] = tab
    return tab


def osc(tab, freq, n, phase0=0.0):
    if np.isscalar(freq):
        ph = phase0 + np.arange(n) * (freq / SR)
    else:
        ph = phase0 + np.concatenate([[0.0], np.cumsum(freq[:-1])]) / SR
    ph = (ph % 1.0) * TABN
    i0 = ph.astype(np.int64)
    fr = ph - i0
    i0 &= TABN - 1
    i1 = (i0 + 1) & (TABN - 1)
    return tab[i0] + (tab[i1] - tab[i0]) * fr


# --------------------------------------------------------------------------
# reverb (Freeverb network rendered exactly via its transfer function) + delay
# --------------------------------------------------------------------------
FV_COMBS = [1116, 1188, 1277, 1356, 1422, 1491, 1557, 1617]
FV_APS = [556, 441, 341, 225]


def freeverb_ir(room, damp, secs, spread=23, predelay=0.018, lo=180, hi=7500):
    """Impulse response of a Freeverb (8 lowpass-feedback combs || -> 4 series
    allpasses per channel).  Computed from the exact z-domain transfer
    function on a long FFT grid (no time aliasing at this decay)."""
    fb = room * 0.28 + 0.7
    d1 = damp * 0.4
    d2 = 1 - d1
    M = 1 << 20
    w = 2 * np.pi * np.arange(M // 2 + 1) / M
    z1 = np.exp(-1j * w)
    hlp = d2 / (1 - d1 * z1)
    L = S(secs)
    out = np.zeros((2, L))
    for ch, sp in enumerate((0, spread)):
        H = np.zeros_like(z1)
        for c in FV_COMBS:
            D = int(round((c + sp) * SR / 44100))
            zD = np.exp(-1j * w * D)
            H += zD / (1 - fb * hlp * zD)
        for a in FV_APS:
            D = int(round((a + sp) * SR / 44100))
            zD = np.exp(-1j * w * D)
            H *= -1 + zD / (1 - 0.5 * zD)
        h = np.fft.irfft(H, M)[:L]
        out[ch] = h
    pd = S(predelay)
    out = np.concatenate([np.zeros((2, pd)), out[:, :L - pd]], axis=1)
    out = fft_filter(out, lo, hi, 1)
    nf = S(min(0.6, secs / 4))
    out[:, -nf:] *= rc_ramp(nf)[::-1]
    out /= np.sqrt(np.sum(out ** 2) / 2)
    return out


def convolve_stereo_ir(send, ir):
    mono = send.astype(np.float64).sum(0) * 0.5
    nf = nextpow2(NB + ir.shape[1])
    Xm = np.fft.rfft(mono, nf)
    out = np.zeros((2, NB))
    for c in range(2):
        out[c] = np.fft.irfft(Xm * np.fft.rfft(ir[c], nf), nf)[:NB]
    return out


def pingpong_ir(delay, fb, taps=9):
    L = S(delay * (taps + 1))
    ir = np.zeros((2, L))
    for k in range(1, taps + 1):
        ir[(k - 1) % 2, S(delay * k)] = 0.55 * fb ** (k - 1)
    return ir


def convolve_full(send, ir):
    nf = nextpow2(NB + ir.shape[1])
    out = np.zeros((2, NB))
    for c in range(2):
        out[c] = np.fft.irfft(np.fft.rfft(send[c].astype(np.float64), nf) * np.fft.rfft(ir[c], nf), nf)[:NB]
    return out



# ==========================================================================
#                                MUSIC
# ==========================================================================
SECTIONS = TL["music"]["sections"]
SEC_NAMES = [s["mood"].split(":")[0].strip().lower() for s in SECTIONS]
SEC = {n: s for n, s in zip(SEC_NAMES, SECTIONS)}


def section_of(t):
    for name, s in zip(SEC_NAMES, SECTIONS):
        if s["from"] <= t < s["to"]:
            return name
    return SEC_NAMES[-1]


def T0(name):
    return float(SEC[name]["from"])


def T1(name):
    return float(SEC[name]["to"])


CHORDS = {
    "A":    dict(pad=[57, 61, 64, 68, 71], bass=33, pcs={9, 1, 4, 8, 11}),        # Amaj9
    "F#m":  dict(pad=[54, 57, 61, 64, 71], bass=30, pcs={6, 9, 1, 4, 11}),        # F#m11
    "D":    dict(pad=[54, 57, 61, 64, 69], bass=38, pcs={2, 6, 9, 1, 4}),         # Dmaj9
    "E":    dict(pad=[57, 59, 61, 64, 69], bass=40, pcs={4, 9, 11, 1}),           # E6sus
    "Aout": dict(pad=[45, 52, 57, 61, 64, 68, 71, 76], bass=33, pcs={9, 1, 4, 8, 11}),
}
for c in CHORDS.values():
    c["tones"] = [m for m in range(64, 92) if m % 12 in c["pcs"]][:7]

PLAN = {
    "intro": ["A", "A", "D"],
    "problem": ["F#m", "F#m", "D", "E"],
    "groove": ["A", "F#m", "D", "E"] * 2,
    "tension": ["F#m", "F#m", "D", "A", "E"],
    "resolve": ["A", "F#m", "D", "E"],
    "showcase": ["A", "F#m", "D", "E", "E"],
    "calm": ["A", "D", "E"],
    "outro": ["Aout"] * 4,
}
CH_SEQ = []
SEC_BAR = {}
for _n, _s in zip(SEC_NAMES, SECTIONS):
    assert abs(_s["from"] - len(CH_SEQ) * BAR) < 1e-6, ("section not on a bar line", _n)
    _nb = int(round((_s["to"] - _s["from"]) / BAR))
    assert len(PLAN[_n]) == _nb, (_n, _nb)
    SEC_BAR[_n] = (len(CH_SEQ), len(CH_SEQ) + _nb)
    CH_SEQ += PLAN[_n]
NBARS = len(CH_SEQ)
assert abs(NBARS * BAR - DUR) < 1e-6

# the hook: 3-3-2 rhythm (8th positions), glassy, C#5..A5
#           (8th pos, midi, length in 8ths, velocity)
HOOK = {
    "A":      [(0, 73, 2.5, 1.0), (3, 76, 2.5, 0.85), (6, 80, 2.0, 0.9)],
    "F#m":    [(0, 81, 2.5, 1.0), (3, 78, 2.5, 0.8), (6, 76, 1.5, 0.8), (7, 73, 1.0, 0.6)],
    "D":      [(0, 73, 2.5, 0.95), (3, 76, 2.5, 0.85), (6, 78, 2.0, 0.9)],
    "E":      [(0, 76, 3.0, 0.95), (3, 71, 1.5, 0.75), (5, 73, 3.0, 0.85)],
    "E_lift": [(0, 76, 3.0, 0.95), (3, 78, 2.0, 0.8), (5, 81, 3.0, 0.95)],
}

pad_bus = Bus("pad")
bass_bus = Bus("bass")
pluck_bus = Bus("pluck")
hook_bus = Bus("hook")
keys_bus = Bus("keys")
drum_bus = Bus("drums")
mfx_bus = Bus("music_fx")
hall_send = Bus("hall_send")
plate_send = Bus("plate_send")
delay_send = Bus("delay_send")
kicks = []  # (time, vel) for sidechain

RELEASE = 36.0  # set from the Cancel cue in render() if one exists near 36


def smooth_steps(t, points, ms=120):
    """piecewise-constant curve from [(t_from, value), ...], smoothed."""
    g = np.full_like(t, points[0][1], dtype=np.float64)
    for tf, v in points:
        g = np.where(t >= tf, v, g)
    k = S(ms / 1000)
    ker = np.hanning(k)
    ker /= ker.sum()
    return np.convolve(np.concatenate([np.full(k, g[0]), g, np.full(k, g[-1])]), ker, mode="same")[k:-k]


def lerp_log(t, t0, t1, v0, v1):
    return v0 * (v1 / v0) ** np.clip((t - t0) / (t1 - t0), 0, 1)


# ------------------------------ pad --------------------------------------
def pad_note(m, dur, a, r, seed, width=0.6):
    f = mtof(m)
    tab = make_table(("pad", m), f, lambda k, fk: (1.0 / k) / (1 + (fk / 2400.0) ** 2))
    env = adsr(dur, a, 1.0, 0.82, r)
    n = env.size
    t = tvec(n)
    g = rng("pad", seed)
    out = np.zeros((2, n))
    for cents, pan, gv in ((-8, -width, 0.75), (0, 0.0, 1.0), (8, width, 0.75)):
        drift = 1 + 0.0009 * np.sin(2 * np.pi * g.uniform(0.07, 0.17) * t + g.uniform(0, 6.3))
        fr = f * 2 ** (cents / 1200) * drift
        v = osc(tab, fr, n, g.uniform()) * gv
        th = (pan + 1) * np.pi / 4
        out[0] += v * np.cos(th) * np.sqrt(2)
        out[1] += v * np.sin(th) * np.sqrt(2)
    return out * env / 3.0


def render_pad():
    splits = {SEC_BAR[n][0] for n in ("problem", "groove", "tension", "resolve", "showcase", "calm", "outro")}
    splits.add(SEC_BAR["tension"][0] + 3)  # release chord
    sets = [set(CHORDS[c]["pad"]) for c in CH_SEQ]
    notes = []
    for m in sorted(set().union(*sets)):
        b = 0
        while b < NBARS:
            if m in sets[b]:
                e = b + 1
                while e < NBARS and m in sets[e] and e not in splits:
                    e += 1
                notes.append((m, b, e))
                b = e
            else:
                b += 1
    for i, (m, b0, b1) in enumerate(notes):
        t0 = b0 * BAR
        t1 = min(b1 * BAR, DUR)
        sec = section_of(t0 + 0.01)
        if sec == "intro":
            a, r = 2.6, 1.2
        elif sec == "problem":
            a, r = 0.9, 0.9
        elif sec == "outro":
            a, r = 1.1, 2.5
            t1 = SILENCE_AT - 1.0
        elif sec == "tension":
            a, r = 0.5, 0.9
        else:
            a, r = 0.3, 0.8
        sig = pad_note(m, t1 - t0, a, r, i)
        pad_bus.add(sig, t0, gain=0.11)
        hall_send.add(sig, t0, gain=0.11 * 0.3)
        if sec == "showcase":  # wide airy octave layer
            sig = pad_note(m + 12, t1 - t0, 0.6, 0.8, ("oct", i), width=0.95)
            pad_bus.add(sig, t0, gain=0.045)
            hall_send.add(sig, t0, gain=0.045 * 0.5)


def pad_cutoff(t):
    t = np.asarray(t, dtype=np.float64)
    fc = np.full_like(t, 3200.0)
    fc = np.where(t < 6, lerp_log(t, 0.0, 5.0, 450, 2300), fc)
    fc = np.where((t >= 6) & (t < 14), 1300 * (1 + 0.15 * np.sin(2 * np.pi * (t - 6) / 4)), fc)
    fc = np.where((t >= 14) & (t < 30), 3200.0, fc)
    fc = np.where((t >= 30) & (t < 40), 950.0, fc)
    fc = np.where((t >= RELEASE) & (t < 40), lerp_log(t, RELEASE, RELEASE + 1.5, 950, 3600), fc)
    fc = np.where((t >= 40) & (t < 48), 3800.0, fc)
    fc = np.where((t >= 48) & (t < 58), lerp_log(t, 48, 58, 4200, 6500), fc)
    fc = np.where((t >= 58) & (t < 64), 3000.0, fc)
    fc = np.where(t >= 64, lerp_log(t, 65.0, 71.0, 4200, 1400), fc)
    return fc


def pad_level(t):
    return smooth_steps(t, [(0, 1.0), (6, 0.85), (14, 0.7), (30, 0.95), (RELEASE, 0.85), (40, 0.72),
                            (48, 0.82), (58, 0.9), (64, 1.15)], 150)


# ------------------------------ sub / air (intro, outro) -----------------
def render_sub_air():
    # intro sub bloom (A1 + A2) peaking under the logo reveal (~2.5 s)
    n = S(7.2)
    t = tvec(n)
    env = np.where(t < 2.5, (0.5 - 0.5 * np.cos(np.pi * np.clip(t / 2.5, 0, 1))) ** 1.3,
                   np.exp(-(t - 2.5) / 2.2))
    env *= np.clip((7.0 - t) / 1.2, 0, 1) ** 2
    sub = np.sin(2 * np.pi * mtof(33) * t) * 0.8 + np.sin(2 * np.pi * mtof(45) * t) * 0.35
    mfx_bus.add(edge_fade(sub * env, 0.05, 0.05), 0.0, gain=0.2)
    # outro sub swell under the final chord
    n = S(7.6)
    t = tvec(n)
    env = np.clip(t / 0.9, 0, 1) ** 1.5 * np.exp(-np.maximum(t - 0.9, 0) / 2.6)
    sub = np.sin(2 * np.pi * mtof(33) * t) * 0.8 + np.sin(2 * np.pi * mtof(45) * t) * 0.3
    mfx_bus.add(edge_fade(sub * env, 0.02, 0.2), T0("outro"), gain=0.17)
    # breathy air layer: intro and outro
    for t0, dur, gain, seed in ((0.0, 7.5, 0.016, 1), (63.5, 8.2, 0.014, 2)):
        L = shaped_noise(dur, lambda tt: np.full_like(tt, 6000.0), lambda tt: 0.9, ("air", seed, 0), 2048)
        R = shaped_noise(dur, lambda tt: np.full_like(tt, 6000.0), lambda tt: 0.9, ("air", seed, 1), 2048)
        tt = tvec(L.size)
        env = np.sin(np.pi * np.clip(tt / dur, 0, 1)) ** 2
        mfx_bus.add(np.vstack([L, R]) * env, t0, gain=gain)
        hall_send.add(np.vstack([L, R]) * env, t0, gain=gain * 0.8)


# ------------------------------ plucks -----------------------------------
def pluck(m, vel=1.0, tau_b=0.06, tau_d=0.32, bright=1.0, length=None):
    f = mtof(m)
    tb = make_table(("plb", m), f, lambda k, fk: (1.0 / k) / (1 + (fk / 5500.0) ** 2))
    td = make_table(("pld", m), f, lambda k, fk: (1.0 / k ** 1.7) / (1 + (fk / 1300.0) ** 2))
    n = S(length if length else min(1.4, tau_d * 5))
    t = tvec(n)
    ph = (zlib.crc32(bytes([m])) % 1000) / 1000.0
    y = osc(tb, f, n, ph) * np.exp(-t / tau_b) * bright + osc(td, f, n, ph) * np.exp(-t / tau_d)
    y += band_noise(n, 1800, 7000, ("pick", m)) * np.exp(-t / 0.003) * 0.06 * bright
    return edge_fade(y * vel, 0.0012, 0.03)


def add_pluck(y, t, pan, gain, dly=0.36, hall=0.25):
    pluck_bus.add(y, t, pan, gain)
    delay_send.add(y, t, pan, gain * dly)
    hall_send.add(y, t, pan, gain * hall)


ARP_PAT = [0, 2, 4, 2, 5, 4, 2, 4, 1, 3, 5, 3, 6, 5, 3, 1]
PROB_FIG = {"F#m": [66, 69, 73, 69], "D": [66, 69, 73, 69], "E": [64, 69, 71, 69]}


def render_plucks():
    last_show = SEC_BAR["showcase"][1] - 1
    for b in range(NBARS):
        t_bar = b * BAR
        sec = section_of(t_bar + 0.01)
        chn = CH_SEQ[b]
        tones = CHORDS[chn]["tones"]
        if sec == "intro":
            if b == 0:
                continue  # motif enters at 2.0
            motif = HOOK["A"] if chn == "A" else HOOK["D"]
            for k, (e8, m, ln, v) in enumerate(motif):
                y = pluck(m, v * 0.95, 0.04, 0.38, 0.6, length=1.6)
                add_pluck(y, t_bar + e8 * E8, (-0.25, 0.0, 0.25)[k % 3], 0.2, dly=0.55, hall=0.45)
            continue
        if sec == "problem":
            fig = PROB_FIG[chn]
            for k, e8 in enumerate((0, 3, 6, 7)):
                v = (0.9, 0.7, 0.8, 0.45)[k]
                y = pluck(fig[k] - 12, v, tau_b=0.02, tau_d=0.14, bright=0.35, length=0.6)
                add_pluck(y, t_bar + e8 * E8, -0.3 if k % 2 == 0 else 0.3, 0.26, dly=0.45, hall=0.3)
            continue
        if sec not in ("groove", "tension", "resolve", "showcase"):
            continue
        for s in range(16):
            t = t_bar + s * STEP
            accent = 1.0 if s % 4 == 0 else (0.78 if s % 2 == 0 else 0.62)
            m = tones[ARP_PAT[s]]
            if sec == "groove":
                if s not in (0, 2, 3, 6, 8, 10, 11, 14):
                    continue
                v, tb, td, br, gn = accent, 0.045, 0.25, 0.75, 0.13
            elif sec == "tension":
                if t < RELEASE:
                    if s not in (0, 3, 6, 10):
                        continue
                    v, tb, td, br, gn = accent * 0.9, 0.03, 0.2, 0.5, 0.13
                    if s == 0:
                        m -= 12
                else:
                    if s % 2:
                        continue
                    prog = np.clip((t - RELEASE) / (40 - RELEASE), 0, 1)
                    v, tb, td, br, gn = accent * (0.8 + 0.2 * prog), 0.045, 0.26, 0.7 + 0.2 * prog, 0.12
            elif sec == "resolve":
                v, tb, td, br, gn = accent, 0.05, 0.27, 0.9, 0.115
            else:  # showcase
                if b == last_show and s >= 12:
                    continue
                if s % 4 == 2:
                    m += 12
                v, tb, td, br, gn = accent, 0.055, 0.26, 1.05, 0.115
            pan = 0.35 * np.sin(s * np.pi / 4 + b)
            add_pluck(pluck(m, v, tb, td, br), t, pan, gn)


def arp_cutoff(t):
    t = np.asarray(t, dtype=np.float64)
    fc = np.full_like(t, 3200.0)
    fc = np.where(t < 6, lerp_log(t, 2.0, 6.0, 1100, 2600), fc)
    fc = np.where((t >= 6) & (t < 14), 1500.0, fc)
    fc = np.where((t >= 14) & (t < 30), 3200.0, fc)
    fc = np.where((t >= 30) & (t < 40), 1300.0, fc)
    fc = np.where((t >= RELEASE) & (t < 40), lerp_log(t, RELEASE, 39.5, 1300, 4000), fc)
    fc = np.where((t >= 40) & (t < 48), 4300.0, fc)
    fc = np.where((t >= 48) & (t < 58), lerp_log(t, 48, 57.5, 4500, 8500), fc)
    fc = np.where(t >= 58, 3000.0, fc)
    return fc


# ------------------------------ glass lead (the hook) --------------------
def glass_voice(f, n, dur, seed):
    t = tvec(n)
    idx = 0.5 + 1.3 * np.exp(-t / 0.05)
    y = np.sin(2 * np.pi * f * t + idx * np.sin(2 * np.pi * 2 * f * t))
    if 4 * f < 17000:
        y += 0.14 * np.sin(2 * np.pi * 4 * f * t) * np.exp(-t / 0.2)
    if 7.02 * f < 17000:
        y += 0.07 * np.sin(2 * np.pi * 7.02 * f * t + seed) * np.exp(-t / 0.012)
    return y


def glass(m, dur, vel=1.0):
    """stereo glassy FM lead: two voices detuned +-4 cents (L/R)."""
    f = mtof(m)
    rel = 0.35
    n = S(dur + rel + 0.6)
    t = tvec(n)
    env = np.exp(-t / 0.75) * 0.8 + 0.2 * np.exp(-t / 3.0)
    env *= np.where(t < dur, 1.0, 0.5 + 0.5 * np.cos(np.pi * np.clip((t - dur) / rel, 0, 1)))
    env *= np.clip(t / 0.003, 0, 1)
    env[S(dur + rel):] = 0.0
    L = glass_voice(f * 2 ** (-4 / 1200), n, dur, 0.3)
    R = glass_voice(f * 2 ** (4 / 1200), n, dur, 1.7)
    return np.vstack([L, R]) * env * vel


G_HOOK = 0.12


def add_glass(m, t, dur, vel, gain=G_HOOK, dly=0.3, hall=0.32):
    y = glass(m, dur, vel)
    hook_bus.add(y, t, 0.0, gain)
    delay_send.add(y, t, 0.0, gain * dly)
    hall_send.add(y, t, 0.0, gain * hall)


def render_hook():
    lift_bars = {SEC_BAR["groove"][1] - 1, SEC_BAR["resolve"][1] - 1, SEC_BAR["showcase"][1] - 2}
    for b in range(NBARS):
        t_bar = b * BAR
        sec = section_of(t_bar + 0.01)
        if sec not in ("groove", "resolve", "showcase"):
            continue
        if sec == "showcase" and b == SEC_BAR["showcase"][1] - 1:
            continue  # riser bar
        key = "E_lift" if b in lift_bars else CH_SEQ[b]
        first_pass = sec == "groove" and b < SEC_BAR["groove"][0] + 4
        lvl = 0.85 if first_pass else 1.0
        for e8, m, ln, v in HOOK[key]:
            t = t_bar + e8 * E8
            dur = ln * E8
            add_glass(m, t, dur, v * lvl)
            if sec == "groove" and not first_pass:
                add_glass(m - 12, t, dur, v * 0.42, dly=0.15, hall=0.25)
            if sec == "showcase":
                add_glass(m + 12, t, dur, v * 0.3, dly=0.35, hall=0.4)
    # outro echo of the hook over the ringing Amaj9
    t0 = T0("outro")
    for k, (dt, m, dur, v) in enumerate(((1.0, 73, 1.2, 0.75), (1.75, 76, 1.2, 0.65),
                                          (2.5, 80, 1.6, 0.7), (3.5, 81, 2.4, 0.6))):
        add_glass(m, t0 + dt, dur, v, gain=G_HOOK * 0.8, dly=0.45, hall=0.55)


# ------------------------------ keys -------------------------------------
def ep_note(m, dur, vel=1.0):
    f = mtof(m)
    n = S(dur)
    t = tvec(n)
    y = np.sin(2 * np.pi * f * t)
    y += 0.28 * np.sin(2 * np.pi * 2 * f * t) * np.exp(-t / 0.45)
    if 7 * f < 16000:
        y += 0.05 * np.sin(2 * np.pi * 7 * f * t) * np.exp(-t / 0.04)
    y *= np.exp(-t / 2.8) * (1 + 0.06 * np.sin(2 * np.pi * 4.2 * t))
    return edge_fade(y * vel, 0.003, 0.4)


def add_key(m, t, dur, vel, pan, gain):
    y = ep_note(m, dur, vel)
    keys_bus.add(y, t, pan, gain)
    hall_send.add(y, t, pan, gain * 0.5)


def render_keys():
    # release (Cancel): Amaj9 + the hook's first phrase, sung softly by the keys
    for i, m in enumerate([57, 61, 64, 68, 71]):
        add_key(m + 12, RELEASE + 0.03 * i, 3.6, 0.6, 0.2 * (i - 2), 0.04)
    for dt, m in ((0.0, 73), (0.75, 76), (1.5, 80), (2.0, 81)):
        add_key(m + 12, RELEASE + dt, 2.0, 0.55, 0.15, 0.035)
    # calm: warm chords on the downbeat, soft restrike on the "and" of 3
    for b in range(*SEC_BAR["calm"]):
        ch = CHORDS[CH_SEQ[b]]["pad"]
        for i, m in enumerate(ch):
            add_key(m, b * BAR + 0.025 * i, 2.4, 0.75, 0.18 * (i - 2), 0.05)
            add_key(m + 12, b * BAR + 5 * E8 + 0.02 * i, 1.6, 0.35, -0.18 * (i - 2), 0.03)
    # outro: rolled Amaj9 bloom that rings to the end
    voicing = CHORDS["Aout"]["pad"] + [80, 83]
    t0 = T0("outro")
    for i, m in enumerate(voicing):
        t = t0 + i * 0.05
        add_key(m, t, SILENCE_AT - t, 0.95 - 0.04 * i, -0.4 + 0.8 * i / (len(voicing) - 1), 0.05)


# ------------------------------ bass -------------------------------------
def bass_note(m, dur, vel=1.0):
    f = mtof(m)
    tab = make_table(("bass", m), f, lambda k, fk: (1.0 / k ** 1.6) * (k <= 10))
    env = adsr(dur, 0.006, 0.3, 0.75, 0.06)
    n = env.size
    t = tvec(n)
    y = osc(tab, f, n) * 0.45 + np.sin(2 * np.pi * f * t) * 0.8
    return y * env * vel


BASS_PAT = {
    # (eighth position, semitone offset, length in eighths, velocity)
    "problem": [(i, 0, 0.55, 0.62 if i % 2 == 0 else 0.45) for i in range(8)],
    "groove": [(0, 0, 2.6, 1.0), (3, 0, 0.9, 0.75), (4, 0, 1.8, 0.9), (6, 0, 0.8, 0.7), (7, 12, 0.7, 0.55)],
    "tension": [(0, 0, 5.5, 0.95), (6, 0, 1.6, 0.7)],
    "resolve": [(0, 0, 2.6, 1.0), (3, 0, 0.9, 0.75), (4, 0, 1.8, 0.9), (6, 0, 0.8, 0.7), (7, 12, 0.7, 0.55)],
    "showcase": [(i, 12 if i == 7 else 0, 0.8, 1.0 if i % 2 == 1 else 0.8) for i in range(8)],
    "calm": [(0, 0, 7.6, 0.85)],
}


def render_bass():
    last_show = SEC_BAR["showcase"][1] - 1
    for b in range(NBARS):
        t_bar = b * BAR
        sec = section_of(t_bar + 0.01)
        if sec not in BASS_PAT:
            continue
        root = CHORDS[CH_SEQ[b]]["bass"]
        for e8, semi, ln, v in BASS_PAT[sec]:
            if b == last_show and e8 >= 6:
                continue
            bass_bus.add(bass_note(root + semi, ln * E8, v), t_bar + e8 * E8, 0.0, 0.16)


def bass_cutoff(t):
    t = np.asarray(t, dtype=np.float64)
    fc = np.full_like(t, 900.0)
    fc = np.where(t < 14, 260.0, fc)
    lfo = 0.5 - 0.5 * np.cos(2 * np.pi * (t - 30) / (2 * BAR))
    fc = np.where((t >= 30) & (t < 40), 170 * (430 / 170) ** lfo, fc)
    fc = np.where((t >= RELEASE) & (t < 40), lerp_log(t, RELEASE, RELEASE + 1.5, 300, 900), fc)
    fc = np.where((t >= 40) & (t < 48), 1000.0, fc)
    fc = np.where((t >= 48) & (t < 58), 1300.0, fc)
    fc = np.where(t >= 58, 600.0, fc)
    return fc


# ------------------------------ drums ------------------------------------
_HAT_NOISE = band_noise(SR * 2, 6500, 15000, "hatsrc", 3)
_SHK_NOISE = band_noise(SR, 4500, 11000, "shksrc", 2)
_CLAP_NOISE = band_noise(SR, 900, 5200, "clapsrc", 2)
_RIM_NOISE = band_noise(SR, 1400, 5200, "rimsrc", 2)
_KCLICK = band_noise(S(0.05), 1500, 6000, "kclick")


def kick(vel=1.0):
    n = S(0.55)
    t = tvec(n)
    f = 49 + 85 * np.exp(-t / 0.026)
    ph = sine_phase(f)
    body = np.sin(ph) * np.exp(-t / 0.22) + 0.1 * np.sin(2 * ph) * np.exp(-t / 0.05)
    click = np.zeros(n)
    click[:_KCLICK.size] = _KCLICK * np.exp(-t[:_KCLICK.size] / 0.0025) * 0.06
    return edge_fade((body + click) * vel, 0.0008, 0.02)


def hat(vel, tau, seed):
    n = S(min(tau * 6, 0.9))
    t = tvec(n)
    o = int(rng("hat", seed).integers(0, _HAT_NOISE.size - n))
    return edge_fade(_HAT_NOISE[o:o + n] * np.exp(-t / tau) * vel, 0.0004, 0.004)


def shaker(vel, seed):
    n = S(0.12)
    t = tvec(n)
    o = int(rng("shk", seed).integers(0, _SHK_NOISE.size - n))
    env = np.clip(t / 0.007, 0, 1) ** 1.5 * np.exp(-np.maximum(t - 0.007, 0) / 0.03)
    return edge_fade(_SHK_NOISE[o:o + n] * env * vel, 0.0005, 0.01)


def clap(vel):
    n = S(0.4)
    t = tvec(n)
    env = np.zeros(n)
    for k, (o, a) in enumerate(((0.0, 0.55), (0.008, 0.7), (0.017, 0.8), (0.026, 1.0))):
        tt = t - o
        env += np.where(tt >= 0, a * np.exp(-np.maximum(tt, 0) / (0.0035 if k < 3 else 0.075)), 0.0)
    return edge_fade(_CLAP_NOISE[:n] * env * vel, 0.0004, 0.02)


def wood(vel, hi):
    n = S(0.09)
    t = tvec(n)
    f = mtof(88) if hi else mtof(83)   # E6 / B5: tick-tock in key
    y = np.sin(2 * np.pi * f * t) * np.exp(-t / 0.011) + 0.35 * np.sin(2 * np.pi * 2.71 * f * t) * np.exp(-t / 0.004)
    y += _RIM_NOISE[:n] * np.exp(-t / 0.0015) * 0.3
    return edge_fade(y * vel, 0.0004, 0.01)


def drum_ok(t):
    s = SEC["showcase"]
    return not (s["to"] - BEAT - 0.01 <= t < s["to"])  # breath before 58


def add_kick(t, v):
    if not drum_ok(t):
        return
    kicks.append((t, v))
    y = kick(v)
    drum_bus.add(y, t, 0.0, 0.34)
    plate_send.add(y, t, 0.0, 0.4 * 0.03)


SMALL_CUE_T = []


def add_hat(t, v, tau, seed, pan=0.22):
    if not drum_ok(t):
        return
    if any(abs(t - tc) < 0.03 for tc in SMALL_CUE_T):
        v *= 0.35  # make room for small UI cues that land on the grid
    y = hat(v, tau, seed)
    drum_bus.add(y, t, pan, 0.14)
    plate_send.add(y, t, pan, 0.14 * 0.1)


def add_shaker(t, v, seed, pan=-0.3):
    if not drum_ok(t):
        return
    drum_bus.add(shaker(v, seed), t, pan, 0.08)


def add_clap(t, v, pan=-0.05, verb=0.3):
    if not drum_ok(t):
        return
    y = clap(v)
    drum_bus.add(y, t, pan, 0.13)
    plate_send.add(y, t, pan, 0.13 * verb)


def add_wood(t, v, hi):
    drum_bus.add(wood(v, hi), t, 0.25 if hi else -0.25, 0.07)
    plate_send.add(wood(v, hi), t, 0.0, 0.07 * 0.25)


def render_drums():
    hid = 0
    for b in range(NBARS):
        tb = b * BAR
        sec = section_of(tb + 0.01)
        g = rng("groove", b)

        def hum():
            return 1 + g.uniform(-0.08, 0.08)
        if sec == "problem":
            for s in range(16):
                hid += 1
                add_hat(tb + s * STEP, (0.7 if s % 4 == 0 else (0.5 if s % 2 == 0 else 0.32)) * hum(),
                        0.014, hid, 0.28 if s % 2 else -0.18)
        elif sec in ("groove", "resolve"):
            second = sec == "resolve" or b >= SEC_BAR["groove"][0] + 4
            add_kick(tb, 0.95)
            add_kick(tb + 2 * BEAT, 0.9)
            if b % 2 == 1:
                add_kick(tb + 1.75 * BEAT, 0.42)
            else:
                add_kick(tb + 3.5 * BEAT, 0.35)
            for bt in (1, 3):
                add_clap(tb + bt * BEAT, 0.85 * hum())
            for e in range(8):
                hid += 1
                if e % 2 == 1:
                    add_hat(tb + e * E8, 0.5 * hum(), 0.045, hid, 0.25)
                elif second:
                    add_hat(tb + e * E8, 0.25 * hum(), 0.014, hid, -0.15)
            if second:
                for s in range(16):
                    if s % 2 == 1:
                        hid += 1
                        add_shaker(tb + s * STEP, (0.5 if s % 4 == 3 else 0.35) * hum(), hid)
        elif sec == "tension":
            add_kick(tb, 0.9)
            if b % 2 == 1:
                add_kick(tb + 2.75 * BEAT, 0.45)
            add_clap(tb + 2 * BEAT, 0.7, verb=0.6)
            for e in range(8):
                t = tb + e * E8
                hid += 1
                if t < RELEASE:
                    add_hat(t, (0.3 if e % 2 == 0 else 0.2) * hum(), 0.006, hid, 0.3 if e % 2 else -0.3)
                    if e % 2 == 0:
                        add_wood(t, 0.55 if e % 4 == 0 else 0.4, e % 4 == 0)
                else:
                    prog = np.clip((t - RELEASE) / (40 - RELEASE), 0, 1)
                    add_hat(t, (0.25 + 0.25 * (e % 2)) * hum(), 0.02 + 0.02 * (e % 2), hid, 0.2)
                    hid += 1
                    add_shaker(t + STEP, (0.2 + 0.3 * prog) * hum(), hid)
        elif sec == "showcase":
            for bt in range(4):
                add_kick(tb + bt * BEAT, 0.92 if bt % 2 == 0 else 0.82)
            for bt in (1, 3):
                add_clap(tb + bt * BEAT, 0.9 * hum())
            for s in range(16):
                hid += 1
                t = tb + s * STEP
                if s % 4 == 2:
                    add_hat(t, 0.55 * hum(), 0.06, hid, 0.25)
                else:
                    add_hat(t, (0.32 if s % 2 == 0 else 0.22) * hum(), 0.013, hid, -0.15 if s % 2 else 0.1)
                if s % 2 == 1:
                    hid += 1
                    add_shaker(t, 0.4 * hum(), hid)
        elif sec == "calm":
            add_kick(tb, 0.78)
            add_kick(tb + 2 * BEAT, 0.7)
            for e in range(8):
                hid += 1
                if e % 2 == 1:
                    add_hat(tb + e * E8, 0.38 * hum(), 0.03, hid, 0.22)


# ------------------------------ music fx (swells, riser) -----------------
def rev_cymbal(t_end, d, gain, seed):
    n = S(d)
    y = band_noise(n, 4500, 14000, ("revcym", seed), 2) * (tvec(n) / d) ** 3
    y = edge_fade(y, 0.01, 0.02)
    mfx_bus.add(y, t_end - d, 0.0, gain)
    hall_send.add(y, t_end - d, 0.0, gain * 0.5)


def air_cymbal(t, gain, seed):
    n = S(2.5)
    y = band_noise(n, 5000, 15000, ("aircym", seed), 2) * np.exp(-tvec(n) / 0.6)
    y = edge_fade(y, 0.003, 0.05)
    mfx_bus.add(y, t, 0.1, gain)
    hall_send.add(y, t, 0.1, gain * 0.8)


def render_music_fx():
    for te, d, g in ((T0("groove"), 1.5, 0.035), (T0("resolve"), 1.5, 0.04), (RELEASE, 1.0, 0.025)):
        rev_cymbal(te, d, g, te)
    for t, g in ((T0("groove"), 0.028), (T0("resolve"), 0.03), (RELEASE, 0.02), (T0("calm"), 0.03)):
        air_cymbal(t, g, t)
    # riser into the calm section (56 -> 58)
    te = T0("calm")
    d = 2.0
    for ch, pan in ((0, -0.5), (1, 0.5)):
        y = shaped_noise(d, lambda t: 350 * (8000 / 350) ** (t / d), lambda t: 1.3 - 0.7 * t / d, ("riser", ch), 2048)
        t = tvec(y.size)
        y = edge_fade(y * (t / d) ** 2.4, 0.01, 0.03)
        mfx_bus.add(y, te - d, pan, 0.07)
        hall_send.add(y, te - d, pan, 0.05)
    n = S(d)
    t = tvec(n)
    f = glide(mtof(57), mtof(81), t, d)
    tab = make_table(("riseTone",), 220.0, lambda k, fk: (1.0 / k ** 1.3) / (1 + (fk / 3000) ** 2))
    y = edge_fade(osc(tab, f, n) * (t / d) ** 2.2, 0.02, 0.03)
    mfx_bus.add(y, te - d, 0.0, 0.035)
    hall_send.add(y, te - d, 0.0, 0.035)
    rev_cymbal(te, 1.0, 0.045, "riser")


# ==========================================================================
#                                 SFX
# Every function returns (signal, onset offset in samples, pan, peak dBFS
# before SFX_TRIM_DB, hall send).  Tonal SFX are tuned to A major.
# ==========================================================================
sfx_bus = Bus("sfx")
sfx_hall = Bus("sfx_hall")


def st(L, R):
    return np.vstack([L, R])


def sfx_tick(c, i):
    n = S(0.03)
    t = tvec(n)
    y = np.sin(2 * np.pi * mtof(105) * t) * np.exp(-t / 0.0025)   # A7
    y += band_noise(n, 5000, 12000, ("tick", i)) * np.exp(-t / 0.0012) * 0.5
    return edge_fade(y, 0.0003, 0.003), 0, 0.15, -13, 0.12


def sfx_pop(c, i):
    f = mtof(74 + c.get("pitch", 0))   # D5 + pitch (per the cue contract)
    n = S(0.35)
    t = tvec(n)
    fr = f * (0.55 + 0.45 * (1 - np.exp(-t / 0.006))) * (1 + 0.025 * (1 - np.exp(-t / 0.05)))
    ph = sine_phase(fr)
    y = np.sin(ph) * np.exp(-t / 0.075) + 0.15 * np.sin(2 * ph) * np.exp(-t / 0.03)
    y += band_noise(n, 2000, 8000, ("pop", i)) * np.exp(-t / 0.0015) * 0.08
    pan = np.clip((c.get("pitch", 0) - 7) / 25, -0.45, 0.45)
    return edge_fade(y, 0.0007, 0.01), 0, pan, -13, 0.3


def sfx_blip(c, i):
    f = mtof(81 + c.get("pitch", 0))   # A5 + pitch
    n = S(0.2)
    t = tvec(n)
    fr = f * (1 + 0.5 * np.exp(-t / 0.004))
    ph = sine_phase(fr)
    y = np.sin(ph) + 0.22 * np.sin(2 * ph) + 0.06 * np.sin(3 * ph)
    env = np.where(t < 0.04, 1.0, np.exp(-(t - 0.04) / 0.045))
    return edge_fade(y * env, 0.0008, 0.01), 0, float(np.clip(0.12 * (c.get("pitch", 0) - 5) / 5, -0.4, 0.4)), -18, 0.3


def sfx_rise(c, i):
    d = c.get("len", 1.0)
    tail = 0.18
    tot = d + tail
    L = shaped_noise(tot, lambda t: 500 * (5000 / 500) ** np.clip(t / d, 0, 1), lambda t: 0.8, ("rise", i, 0))
    R = shaped_noise(tot, lambda t: 500 * (5000 / 500) ** np.clip(t / d, 0, 1), lambda t: 0.8, ("rise", i, 1))
    t = tvec(L.size)
    env = np.where(t < d, (t / d) ** 2.2, np.clip(1 - (t - d) / tail, 0, 1) ** 2)
    f = glide(mtof(57), mtof(69), t, d)   # A3 -> A4
    tone = np.sin(sine_phase(f)) * 0.25
    y = st(L + tone, R + tone) * env
    return edge_fade(y, 0.005, 0.01), 0, 0.0, -20, 0.35


def whoosh_core(d, f0, f1, f2, seed, tail=0.22, power=2.0, pan0=-0.3, pan1=0.3, bw=1.1):
    tot = d + tail

    def fc(t):
        return np.where(t < d, f0 * (f1 / f0) ** np.clip(t / d, 0, 1),
                        f1 * (f2 / f1) ** np.clip((t - d) / tail, 0, 1))
    L = shaped_noise(tot, fc, lambda t: bw, (seed, 0))
    R = shaped_noise(tot, fc, lambda t: bw, (seed, 1))
    t = tvec(L.size)
    env = np.where(t < d, (t / d) ** power, np.clip(1 - (t - d) / tail, 0, 1) ** 2)
    p = np.clip(pan0 + (pan1 - pan0) * t / tot, -1, 1)
    th = (p + 1) * np.pi / 4
    return edge_fade(st(L * np.cos(th), R * np.sin(th)) * np.sqrt(2) * env, 0.004, 0.01)


def sfx_whoosh(c, i):
    d = c.get("len", 0.7)
    return whoosh_core(d, 280, 2600, 900, ("wh", i)), 0, 0.0, -16, 0.25


def sfx_whoosh_small(c, i):
    d = 0.35
    n = S(d)
    L = shaped_noise(d, lambda t: 1400 * (4200 / 1400) ** (t / d), lambda t: 0.9, ("ws", i, 0))
    R = shaped_noise(d, lambda t: 1400 * (4200 / 1400) ** (t / d), lambda t: 0.9, ("ws", i, 1))
    t = tvec(n)
    env = np.clip(t / 0.02, 0, 1) ** 1.2 * np.exp(-np.maximum(t - 0.02, 0) / 0.1)
    return edge_fade(st(L, R) * env, 0.001, 0.01), 0, 0.0, -18, 0.2


def sfx_swish(c, i):
    d = 0.25
    tot = d + 0.05
    fc = lambda t: 1600 * (6000 / 1600) ** np.clip(t / d, 0, 1)  # noqa: E731
    L = shaped_noise(tot, fc, lambda t: 0.75, ("swish", i, 0), 512)
    R = shaped_noise(tot, fc, lambda t: 0.75, ("swish", i, 1), 512)
    t = tvec(L.size)
    env = np.clip(t / 0.02, 0, 1) ** 1.3 * np.exp(-np.maximum(t - 0.02, 0) / 0.07)
    p = np.clip(-0.35 + 0.7 * t / tot, -1, 1)
    th = (p + 1) * np.pi / 4
    y = st(L * np.cos(th), R * np.sin(th)) * np.sqrt(2) * env
    return edge_fade(y, 0.001, 0.02), 0, 0.0, -20, 0.2


def bell(freqs_amps_decays, n, seed, beat=0.6):
    t = tvec(n)
    g = rng("bell", seed)
    y = np.zeros(n)
    for f, a, d in freqs_amps_decays:
        if f > 18000:
            continue
        ph = g.uniform(0, 6.28)
        y += a * np.sin(2 * np.pi * f * t + ph) * np.exp(-t / d)
        y += a * 0.35 * np.sin(2 * np.pi * (f + beat) * t + ph) * np.exp(-t / d)
    return y


def sfx_chime(c, i):
    n = S(4.0)
    notes = [81, 85, 88, 93]  # A5 C#6 E6 A6: tonic triad shimmer
    out = np.zeros((2, n))
    for j, m in enumerate(notes):
        f = mtof(m)
        partials = [(f, 1.0, 2.6), (2.0 * f, 0.28, 1.1), (3.01 * f, 0.10, 0.55), (4.17 * f, 0.05, 0.3), (5.43 * f, 0.025, 0.18)]
        off = S(j * 0.035)
        y = bell(partials, n - off, (i, j), beat=0.5 + 0.3 * j)
        y = edge_fade(y, 0.0008, 0.2) * (1.0 - 0.15 * j)
        th = (-0.4 + 0.8 * j / 3 + 1) * np.pi / 4
        out[0, off:] += y[: n - off] * np.cos(th)
        out[1, off:] += y[: n - off] * np.sin(th)
    return out * np.sqrt(2), 0, 0.0, -17, 0.5


def sfx_chime_low(c, i):
    n = S(4.5)
    f = mtof(57)  # A3 (the key's tonic)
    partials = [(0.5 * f, 0.35, 3.8), (f, 1.0, 3.0), (1.25 * f, 0.25, 1.8), (1.5 * f, 0.3, 1.5),
                (2.0 * f, 0.45, 1.3), (2.51 * f, 0.15, 0.8), (3.0 * f, 0.12, 0.6), (4.22 * f, 0.07, 0.3)]
    y = bell(partials, n, ("cl", i), beat=0.8)
    y += band_noise(n, 2000, 8000, ("clk", i)) * np.exp(-tvec(n) / 0.002) * 0.15
    return edge_fade(y, 0.001, 0.3), 0, 0.0, -12.5, 0.45


def sfx_soft_hit(c, i):
    n = S(1.2)
    t = tvec(n)
    f = 55 + 40 * np.exp(-t / 0.06)   # settles on A1
    y = np.sin(sine_phase(f)) * np.exp(-t / 0.32)
    air = shaped_noise(1.2, lambda tt: 900 * (300 / 900) ** np.clip(tt / 0.6, 0, 1), lambda tt: 1.2, ("sh", i))
    y += air * np.exp(-t / 0.14) * 0.22 * np.clip(t / 0.004, 0, 1)
    return edge_fade(y, 0.002, 0.05), 0, 0.0, -11, 0.25


def sfx_impact(c, i):
    n = S(1.6)
    t = tvec(n)
    f = 44 + 120 * np.exp(-t / 0.04)
    sub = np.sin(sine_phase(f)) * np.exp(-t / 0.5)
    click = band_noise(n, 2000, 10000, ("imc", i)) * np.exp(-t / 0.003) * 0.35
    body = band_noise(n, 100, 800, ("imb", i)) * np.exp(-t / 0.08) * 0.35
    y = sub + click + body
    y = np.tanh(1.6 * y) / np.tanh(1.6)
    return edge_fade(y, 0.0006, 0.08), 0, 0.0, -8, 0.25


def sfx_coin(c, i):
    n = S(0.55)
    t = tvec(n)
    g = rng("coin", i)
    base = [2350, 3720, 5180, 6900, 8800]
    amps = [1.0, 0.7, 0.5, 0.35, 0.2]
    decs = [0.25, 0.18, 0.12, 0.08, 0.05]
    y = np.zeros(n)
    for k, (f, a, d) in enumerate(zip(base, amps, decs)):
        f *= g.uniform(0.98, 1.02)
        y += a * np.sin(2 * np.pi * f * t + g.uniform(0, 6)) * np.exp(-t / d)
        o = S(0.045)
        y[o:] += 0.4 * a * np.sin(2 * np.pi * f * 1.06 * t[: n - o]) * np.exp(-t[: n - o] / (d * 0.7))
    y += band_noise(n, 3000, 12000, ("coinclk", i)) * np.exp(-t / 0.0015) * 0.5
    y *= np.clip(t / 0.0004, 0, 1)
    return edge_fade(y, 0.0003, 0.02), 0, g.uniform(-0.3, 0.3), -16, 0.25


def click(n, seed, res=(1300, 3100), body=180, amp=1.0):
    t = tvec(n)
    y = band_noise(n, 2000, 8000, seed) * np.exp(-t / 0.002)
    y += 0.4 * np.sin(2 * np.pi * res[0] * t) * np.exp(-t / 0.012)
    y += 0.25 * np.sin(2 * np.pi * res[1] * t) * np.exp(-t / 0.008)
    y += 0.3 * np.sin(2 * np.pi * body * t) * np.exp(-t / 0.02)
    return edge_fade(y * amp, 0.0003, 0.005)


def sfx_lock(c, i):
    n = S(0.3)
    y = np.zeros(n)
    y += click(n, ("lk", i, 0), (1400, 3300), 200, 0.8)
    o = S(0.075)
    y[o:] += click(n - o, ("lk", i, 1), (1150, 2700), 160, 1.0)
    return y, 0, 0.05, -12, 0.2


def sfx_riser(c, i):
    d = c.get("len", 2.4)
    n = S(d)
    t = tvec(n)
    L = shaped_noise(d, lambda tt: 300 * (8000 / 300) ** (tt / d), lambda tt: 1.5 - 1.0 * tt / d, ("rs", i, 0))
    R = shaped_noise(d, lambda tt: 300 * (8000 / 300) ** (tt / d), lambda tt: 1.5 - 1.0 * tt / d, ("rs", i, 1))
    amp = dbg(-30 * (1 - t / d)) * (t / d) ** 0.5
    f = glide(mtof(45), mtof(81), t, d) * (1 + 0.006 * (t / d) * np.sin(2 * np.pi * 6 * t))  # A2 -> A5
    tab = make_table(("riserTone",), 110.0, lambda k, fk: (1.0 / k ** 1.2) / (1 + (fk / 4000) ** 2))
    tone = osc(tab, f, n) * 0.35
    y = st(L + tone, R + tone) * amp
    return edge_fade(y, 0.01, 0.006), 0, 0.0, -15, 0.3


def sfx_glitch(c, i):
    g = rng("glitch", i)
    n = S(0.3)
    y = np.zeros(n)
    pos = 0
    first = True
    while pos < n:
        ln = S(g.uniform(0.012, 0.04))
        ln = min(ln, n - pos)
        kind = 0 if first else g.integers(0, 4)
        if kind == 0:
            seg = band_noise(ln, 800, 12000, ("gl", i, pos)) * 1.0
        elif kind == 1:
            hold = int(g.integers(20, 120))
            src = g.standard_normal(ln // hold + 2)
            seg = np.repeat(src, hold)[:ln] * 0.6
        elif kind == 2:
            f = g.uniform(300, 1800)
            tab = make_table(("sq", int(f)), f, lambda k, fk: (k % 2 == 1) / k)
            seg = osc(tab, f, ln) * 0.5
        else:
            seg = np.zeros(ln)
        seg = np.round(seg * 6) / 6
        y[pos:pos + ln] = edge_fade(seg, 0.0003, 0.001) * (1 - pos / n) ** 0.7
        pos += ln
        first = False
    y = fft_filter(y, 120, 9000, 1)
    y *= np.clip(tvec(n) / 0.0004, 0, 1)
    return edge_fade(y, 0.0003, 0.01), 0, 0.0, -18, 0.2


def sfx_stamp(c, i):
    n = S(0.6)
    t = tvec(n)
    f = 55 + 35 * np.exp(-t / 0.02)
    y = np.sin(sine_phase(f)) * np.exp(-t / 0.12)
    y += band_noise(n, 200, 900, ("stb", i)) * np.exp(-t / 0.05) * 0.5
    y += band_noise(n, 2500, 9000, ("stc", i)) * np.exp(-t / 0.002) * 0.3
    return edge_fade(y, 0.0005, 0.03), 0, 0.0, -9.5, 0.2


def sfx_clock(c, i):
    n = S(0.08)
    t = tvec(n)
    k = 1.0 if i % 2 == 0 else 0.84
    y = band_noise(n, 1500, 5000, ("clk", i)) * np.exp(-t / 0.0015)
    y += 0.6 * np.sin(2 * np.pi * 2400 * k * t) * np.exp(-t / 0.006)
    y += 0.4 * np.sin(2 * np.pi * 1100 * k * t) * np.exp(-t / 0.01)
    return edge_fade(y, 0.0003, 0.005), 0, 0.15 if i % 2 else -0.15, -15, 0.12


def sfx_alert(c, i):
    n = S(0.65)
    y = np.zeros(n)
    for j, (m, o) in enumerate(((81, 0.0), (76, 0.19))):   # A5 -> E5
        f = mtof(m)
        ln = S(0.2)
        tt = tvec(ln)
        tone = np.sin(2 * np.pi * f * tt) + 0.2 * np.sin(4 * np.pi * f * tt) + 0.06 * np.sin(6 * np.pi * f * tt)
        env = np.exp(-tt / 0.18)
        s = S(o)
        y[s:s + ln] += edge_fade(tone * env, 0.003, 0.06)
    return y, 0, 0.0, -17, 0.3


def sfx_cancel(c, i):
    pre = 0.35
    n = S(pre + 0.7)
    y = np.zeros(n)
    sw = shaped_noise(pre, lambda t: 700 * (3200 / 700) ** (t / pre), lambda t: 0.9, ("cs", i))
    tt = tvec(sw.size)
    y[:sw.size] += edge_fade(sw * (tt / pre) ** 3 * 0.25, 0.005, 0.004)
    o = S(pre)
    t = tvec(n - o)
    f = 45 + 30 * np.exp(-t / 0.03)
    thud = np.sin(sine_phase(f)) * np.exp(-t / 0.18)
    thud += band_noise(n - o, 80, 400, ("ct", i)) * np.exp(-t / 0.05) * 0.4
    thud += band_noise(n - o, 400, 2500, ("ctk", i)) * np.exp(-t / 0.003) * 0.25
    y[o:] += edge_fade(thud, 0.0008, 0.03)
    return y, o, 0.0, -10, 0.2


PENT = [81, 83, 85, 88, 90, 93, 95, 97, 100]   # A major pentatonic, A5..E7


def sfx_shimmer(c, i):
    d = c.get("len", 1.4)
    tot = d + 0.6
    n = S(tot)
    g = rng("shim", i)
    out = np.zeros((2, n))
    times = [0.0]
    tcur = 0.0
    while True:
        dens = 18 + 30 * np.sin(np.pi * min(tcur / d, 1.0))
        tcur += g.exponential(1.0 / dens)
        if tcur >= d:
            break
        times.append(tcur)
    for k, t0 in enumerate(times):
        m = PENT[g.integers(0, len(PENT))]
        ln = S(g.uniform(0.06, 0.25))
        tt = tvec(ln)
        y = np.sin(2 * np.pi * mtof(m) * tt) * np.exp(-tt / (ln / SR / 3))
        y = edge_fade(y, 0.001, 0.01)
        a = (1.0 if k == 0 else g.uniform(0.25, 0.8)) * (1 - 0.6 * t0 / d)
        th = (g.uniform(-0.8, 0.8) + 1) * np.pi / 4
        s = S(t0)
        e = min(s + ln, n)
        out[0, s:e] += y[: e - s] * a * np.cos(th)
        out[1, s:e] += y[: e - s] * a * np.sin(th)
    air = shaped_noise(tot, lambda t: np.full_like(t, 9000.0), lambda t: 0.6, ("shair", i))
    tt = tvec(n)
    out += air * 0.05 * np.sin(np.pi * np.clip(tt / tot, 0, 1))
    return edge_fade(out * np.sqrt(2), 0.0008, 0.05), 0, 0.0, -18, 0.5


def sfx_digital(c, i):
    d = c.get("len", 1.0)
    n = S(d + 0.1)
    g = rng("dig", i)
    out = np.zeros((2, n))
    cnt = max(4, int(round(16 * d)))
    scale = [mtof(m) for m in (93, 95, 97, 100, 102, 105)]   # A6..A7 pentatonic
    for k in range(cnt):
        t0 = k * d / cnt + (g.uniform(0, 0.012) if k else 0.0)
        ln = S(g.uniform(0.025, 0.045))
        tt = tvec(ln)
        f0, f1 = scale[g.integers(0, 6)], scale[g.integers(0, 6)]
        ph = sine_phase(glide(f0, f1, tt, ln / SR))
        y = (np.sin(ph) + 0.12 * np.sin(3 * ph)) * np.exp(-tt / 0.015)
        y = edge_fade(y, 0.0005, 0.004) * (1.0 if k == 0 else g.uniform(0.5, 0.9))
        th = ((0.35 if k % 2 else -0.35) + 1) * np.pi / 4
        s = S(t0)
        e = min(s + ln, n)
        out[0, s:e] += y[: e - s] * np.cos(th)
        out[1, s:e] += y[: e - s] * np.sin(th)
    return out * np.sqrt(2), 0, 0.0, -16, 0.25


def sfx_freeze(c, i):
    n = S(2.2)
    t = tvec(n)
    g = rng("frz", i)
    crack = band_noise(n, 3000, 12000, ("fzc", i)) * np.exp(-t / 0.006) * 0.9
    crackle = np.zeros(n)
    tcur = 0.0
    while tcur < 1.0:
        tcur += g.exponential(0.012 + 0.08 * tcur)
        s = S(tcur)
        if s >= n - 200:
            break
        ln = 120
        crackle[s:s + ln] += band_noise(ln, 3000, 11000, ("fzk", i, s)) * np.exp(-tvec(ln) / 0.0006) * g.uniform(0.1, 0.5) * (1 - tcur)
    glass_ = (np.sin(2 * np.pi * mtof(93) * t) + 0.6 * np.sin(2 * np.pi * (mtof(100) + 1.3) * t)
              + 0.3 * np.sin(2 * np.pi * mtof(107) * t))   # A6 E7 B7
    glass_ *= (1 - np.exp(-t / 0.03)) * np.exp(-t / 0.9) * 0.22
    y = crack + crackle + glass_
    L = y
    R = np.roll(y, S(0.004)) * 0.95
    return edge_fade(st(L, R), 0.0004, 0.1), 0, 0.0, -13, 0.45


def sfx_sweep(c, i):
    d = c.get("len", 1.8)
    tail = 0.25
    tot = d + tail

    def fc(t):
        x = np.clip(t / tot, 0, 1)
        return 400 * (2600 / 400) ** np.sin(np.pi * x * 0.9)
    L = shaped_noise(tot, fc, lambda t: 1.0, ("sw", i, 0))
    R = shaped_noise(tot, fc, lambda t: 1.0, ("sw", i, 1))
    t = tvec(L.size)
    env = np.where(t < d * 0.55, np.sin(np.pi / 2 * t / (d * 0.55)) ** 2,
                   np.clip(1 - (t - d * 0.55) / (tot - d * 0.55), 0, 1) ** 1.6)
    p = np.clip(-1 + 2 * t / d, -1, 1) * 0.95
    th = (p + 1) * np.pi / 4
    y = st(L * np.cos(th), R * np.sin(th)) * np.sqrt(2) * env
    return edge_fade(y, 0.004, 0.01), 0, 0.0, -16, 0.3


def sfx_settle(c, i):
    n = S(1.6)
    t = tvec(n)
    y = 0.6 * np.sin(2 * np.pi * 420 * t) * np.exp(-t / 0.05)
    y += 0.35 * np.sin(2 * np.pi * 1150 * t) * np.exp(-t / 0.02)
    y += 0.12 * np.sin(2 * np.pi * 2330 * t) * np.exp(-t / 0.01)
    y += band_noise(n, 1500, 6000, ("set", i)) * np.exp(-t / 0.0015) * 0.4
    calm = (np.sin(2 * np.pi * mtof(45) * t) + 0.6 * np.sin(2 * np.pi * mtof(52) * t)) * 0.07   # A2 + E3
    calm *= np.clip((t - 0.05) / 0.35, 0, 1) * np.exp(-np.maximum(t - 0.4, 0) / 0.45)
    return edge_fade(y + calm, 0.0004, 0.1), 0, 0.0, -12, 0.3


def sfx_thud(c, i):
    n = S(0.7)
    t = tvec(n)
    f = 48 + 22 * np.exp(-t / 0.03)
    y = np.sin(sine_phase(f)) * np.exp(-t / 0.2)
    y += band_noise(n, 60, 500, ("th", i)) * np.exp(-t / 0.03) * 0.4
    return edge_fade(y, 0.0008, 0.04), 0, 0.0, -12, 0.2


# ---- new for v2 ----------------------------------------------------------
def key_click(seed, pitch=0.0, vel=1.0, up=True):
    """mechanical keycap: sharp switch click, plastic 'thock' body, soft upstroke"""
    k = 2 ** (pitch / 12)
    n = S(0.16)
    t = tvec(n)
    y = band_noise(n, 2500, 9500, (seed, "kc")) * np.exp(-t / 0.0011) * 0.9
    y += 0.5 * np.sin(2 * np.pi * 1850 * k * t) * np.exp(-t / 0.005)
    y += 0.5 * np.sin(2 * np.pi * 640 * k * t) * np.exp(-t / 0.013)
    y += 0.32 * np.sin(2 * np.pi * 255 * k * t) * np.exp(-t / 0.018)
    y += band_noise(n, 300, 1500, (seed, "kb")) * np.exp(-t / 0.007) * 0.35
    if up:
        o = S(0.058)
        tt = tvec(n - o)
        u = band_noise(n - o, 3000, 10000, (seed, "ku")) * np.exp(-tt / 0.0008) * 0.3
        u += 0.18 * np.sin(2 * np.pi * 2300 * k * tt) * np.exp(-tt / 0.004)
        y[o:] += edge_fade(u, 0.0005, 0.005)
    return edge_fade(y * vel, 0.0004, 0.01)


def sfx_key(c, i):
    y = key_click(("key", i), c.get("pitch", 0), 1.0, True)
    return y, 0, 0.08, -11, 0.12


def sfx_type(c, i):
    d = c.get("len", 1.0)
    g = rng("type", i)
    n = S(d + 0.2)
    out = np.zeros((2, n))
    cnt = max(1, int(round(d * 14)))
    for k in range(cnt):
        t0 = 0.0 if k == 0 else min(d - 0.02, k / 14 + g.uniform(-0.018, 0.018))
        v = 0.85 if k == 0 else g.uniform(0.45, 0.85)
        y = key_click(("type", i, k), g.uniform(-1.5, 1.5), v, up=g.uniform() < 0.6)
        th = (g.uniform(-0.25, 0.25) + 1) * np.pi / 4
        s = S(t0)
        e = min(s + y.size, n)
        out[0, s:e] += y[: e - s] * np.cos(th)
        out[1, s:e] += y[: e - s] * np.sin(th)
    return out * np.sqrt(2), 0, 0.05, -15, 0.1


def sfx_bloom(c, i):
    """warm Amaj9 swell, filter opening, bright top; peaks at ~0.85 len"""
    d = c.get("len", 1.2)
    pk = 0.85 * d
    tail = 1.3
    tot = d + tail
    n = S(tot)
    t = tvec(n)
    g = rng("bloom", i)
    bright = np.clip(t / pk, 0, 1) ** 1.5
    env = np.where(t < pk, (0.5 - 0.5 * np.cos(np.pi * np.clip(t / pk, 0, 1))) ** 1.4,
                   np.exp(-(t - pk) / 0.55))
    out = np.zeros((2, n))
    for j, m in enumerate([45, 57, 64, 68, 71, 76]):
        f = mtof(m)
        dark = make_table(("bloomD", m), f, lambda k, fk: (1.0 / k ** 1.5) / (1 + (fk / 700.0) ** 4))
        brt = make_table(("bloomB", m), f, lambda k, fk: (1.0 / k) / (1 + (fk / 5000.0) ** 2))
        for side, cents in ((0, -6), (1, 6)):
            ph0 = g.uniform()
            fr = f * 2 ** (cents / 1200)
            v = osc(dark, fr, n, ph0) * (1 - 0.6 * bright) + osc(brt, fr, n, ph0) * 0.55 * bright
            out[side] += v * (1.2 if j == 0 else 1.0)
    top = np.zeros(n)
    for m, a in ((88, 0.5), (93, 0.4), (97, 0.22)):
        top += a * np.sin(2 * np.pi * mtof(m) * t + g.uniform(0, 6))
    top *= np.clip((t - 0.45 * pk) / (0.55 * pk), 0, 1) ** 2
    out += top * 0.9
    air = shaped_noise(tot, lambda tt: 1500 * (9000 / 1500) ** np.clip(tt / pk, 0, 1), lambda tt: 0.8, ("bloomair", i))
    out += air * 0.12 * bright
    return edge_fade(out * env, 0.003, 0.05), 0, 0.0, -14, 0.5


def mallet(m, n, tau=0.35, bright=1.0):
    t = tvec(n)
    f = mtof(m)
    y = np.sin(2 * np.pi * f * t) + 0.25 * np.sin(2 * np.pi * f / 2 * t) * np.exp(-t / 0.2)
    if 4 * f < 17000:
        y += 0.22 * bright * np.sin(2 * np.pi * 4 * f * t) * np.exp(-t / 0.04)
    if 2.76 * f < 17000:
        y += 0.08 * bright * np.sin(2 * np.pi * 2.76 * f * t) * np.exp(-t / 0.02)
    return y * np.exp(-t / tau) * np.clip(t / 0.0008, 0, 1)


def sfx_notify(c, i):
    n = S(1.2)
    y = np.zeros(n)
    for m, o, a in ((88, 0.0, 0.9), (93, 0.11, 1.0)):   # E6 -> A6
        s = S(o)
        y[s:] += mallet(m, n - s, 0.32) * a
    return edge_fade(y, 0.0005, 0.1), 0, 0.1, -15, 0.35


def sfx_success(c, i):
    n = S(2.4)
    out = np.zeros(n)
    for m, o, a, tau in ((81, 0.0, 0.85, 0.7), (88, 0.14, 1.0, 1.0), (85, 0.15, 0.35, 0.9)):   # A5 -> E6 (+C#6)
        f = mtof(m)
        s = S(o)
        partials = [(f, 1.0, tau), (2.0 * f, 0.25, tau * 0.4), (3.0 * f, 0.08, tau * 0.2)]
        y = bell(partials, n - s, ("succ", i, m), beat=0.4)
        out[s:] += edge_fade(y, 0.0008, 0.2) * a
    return out, 0, 0.0, -15, 0.45


def sfx_deny(c, i):
    n = S(0.3)
    y = np.zeros(n)
    for f, o, a in ((110.0, 0.0, 1.0), (103.8, 0.12, 0.85)):   # A2 then G#2: "nuh-uh"
        ln = S(0.095)
        tt = tvec(ln)
        tab = make_table(("deny", int(f * 10)), f, lambda k, fk: ((k % 2 == 1) / k) / (1 + (fk / 650.0) ** 2))
        tone = osc(tab, f * (1 - 0.03 * tt / 0.095), ln) + 0.6 * np.sin(2 * np.pi * f * tt)
        env = np.clip(tt / 0.004, 0, 1) * np.exp(-tt / 0.08)
        s = S(o)
        y[s:s + ln] += edge_fade(tone * env, 0.002, 0.015) * a
    return edge_fade(y, 0.0005, 0.02), 0, 0.0, -13, 0.15


SFX = {
    "tick": sfx_tick, "pop": sfx_pop, "rise": sfx_rise, "whoosh": sfx_whoosh,
    "whoosh_small": sfx_whoosh_small, "chime": sfx_chime, "chime_low": sfx_chime_low,
    "soft_hit": sfx_soft_hit, "impact": sfx_impact, "blip": sfx_blip, "coin": sfx_coin,
    "lock": sfx_lock, "riser": sfx_riser, "glitch": sfx_glitch, "stamp": sfx_stamp,
    "clock": sfx_clock, "alert": sfx_alert, "cancel": sfx_cancel, "shimmer": sfx_shimmer,
    "digital": sfx_digital, "freeze": sfx_freeze, "sweep": sfx_sweep, "settle": sfx_settle,
    "thud": sfx_thud, "key": sfx_key, "type": sfx_type, "swish": sfx_swish, "bloom": sfx_bloom,
    "notify": sfx_notify, "success": sfx_success, "deny": sfx_deny,
}
_missing = set(TL["cue_types"]) - set(SFX)
if _missing:
    print("WARNING: cue types in timeline.json without a synth (they will be skipped):", sorted(_missing))

# music ducks under these (dB): transient cues get a short dip, long cues a held dip
DUCK = {"impact": 4.0, "chime": 3.5, "chime_low": 3.5, "soft_hit": 3.0, "stamp": 3.0,
        "alert": 3.5, "cancel": 3.0, "freeze": 3.5, "glitch": 3.0, "settle": 3.0,
        "thud": 3.0, "lock": 2.5, "riser": 3.0, "sweep": 3.0, "shimmer": 2.5,
        "bloom": 3.0, "notify": 3.0, "success": 3.0, "deny": 2.5}
HELD = ("sweep", "shimmer", "bloom", "type", "digital")
SHAPED = ("rise", "riser", "whoosh", "sweep", "bloom")   # slow attack: no transient alignment check

SFX_TRIM_DB = 3.0  # global SFX level relative to the per-cue table
CUE_RENDERS = []


def load_cues():
    srcs = [("timeline.json", TL.get("cues", []))]
    for p in sorted(glob.glob(os.path.join(MOTION, "cues", "*.json"))):
        try:
            with open(p) as fh:
                srcs.append((os.path.basename(p), json.load(fh)))
        except Exception as e:  # half-written file from a parallel writer etc.
            print(f"WARNING: could not read {p}: {e}")
    if "--extra-cues" in sys.argv:
        p = sys.argv[sys.argv.index("--extra-cues") + 1]
        with open(p) as fh:
            srcs.append((os.path.basename(p), json.load(fh)))
    out = []
    for name, data in srcs:
        if isinstance(data, dict) and isinstance(data.get("cues"), list):
            data = data["cues"]
        if not isinstance(data, list):
            print(f"WARNING: {name}: not a JSON array, ignored")
            continue
        for c in data:
            try:
                c = dict(c)
                c["t"] = float(c["t"])
                typ = c.get("type")
                if typ not in SFX:
                    print(f"WARNING: {name}: unknown cue type {typ!r} at t={c['t']}, ignored")
                    continue
                if not (0.0 <= c["t"] < DUR):
                    print(f"WARNING: {name}: cue {typ} at t={c['t']} outside the film, ignored")
                    continue
                if "len" in c:
                    c["len"] = float(np.clip(float(c["len"]), 0.05, 8.0))
                if "pitch" in c:
                    c["pitch"] = float(np.clip(float(c["pitch"]), -24, 24))
                c["_src"] = name
                out.append(c)
            except Exception as e:
                print(f"WARNING: {name}: bad cue {c!r}: {e}")
    out.sort(key=lambda c: (c["t"], c["type"]))
    return out


CUES = []
STEMS = {}


def render_sfx():
    for i, c in enumerate(CUES):
        fn = SFX[c["type"]]
        sig, off, pan, gdb, rev = fn(c, i)
        sig = np.asarray(sig, dtype=np.float64)
        pk = np.max(np.abs(sig)) + 1e-12
        g = dbg(gdb + SFX_TRIM_DB) / pk
        CUE_RENDERS.append((c, S(c["t"]) - off, off, (sig if sig.ndim == 1 else sig.mean(0)) * g, sig * g, pan))
        sfx_bus.add(sig, c["t"], pan, g, off)
        sfx_hall.add(sig, c["t"], pan, g * rev, off)


def duck_curve():
    t = tvec(NB)
    dbc = np.zeros(NB)
    for c in CUES:
        depth = DUCK.get(c["type"])
        if not depth:
            continue
        tc = c["t"]
        if c["type"] == "riser":
            t_a, t_h, t_r = tc + c.get("len", 2.4) - 0.8, tc + c.get("len", 2.4) + 0.25, 0.7
        elif c["type"] in HELD:
            t_a, t_h, t_r = tc, tc + c.get("len", 1.0), 0.6
        else:
            t_a, t_h, t_r = tc, tc + 0.25, 0.7
        a0 = t_a - 0.06
        s, e = max(0, S(a0)), min(NB, S(t_h + t_r))
        tt = t[s:e]
        shape = np.where(tt < t_a, 0.5 - 0.5 * np.cos(np.pi * np.clip((tt - a0) / (t_a - a0), 0, 1)),
                         np.where(tt < t_h, 1.0, 0.5 + 0.5 * np.cos(np.pi * np.clip((tt - t_h) / t_r, 0, 1))))
        dbc[s:e] = np.maximum(dbc[s:e], depth * shape)
    return dbg(-dbc)


def sidechain_curve(depth, tau=0.16):
    g = np.zeros(NB)
    for tk, v in kicks:
        s = max(0, S(tk - 0.004))
        e = min(NB, S(tk + 0.9))
        tt = tvec(e - s) + (s / SR - tk)
        sh = np.where(tt < 0, np.clip((tt + 0.004) / 0.004, 0, 1), np.exp(-tt / tau)) * v
        g[s:e] = np.maximum(g[s:e], sh)
    return 1 - depth * g


def high_shelf(x, fc, gain_db):
    """gentle zero-phase first-order-like high shelf (air)"""
    n = x.shape[-1]
    nfft = nextpow2(n + 4096)
    X = np.fft.rfft(x, nfft, axis=-1)
    f = np.fft.rfftfreq(nfft, 1 / SR)
    w = (f / fc) ** 2 / (1 + (f / fc) ** 2)
    H = 10 ** (gain_db * w / 20)
    return np.fft.irfft(X * H, nfft, axis=-1)[..., :n]


def end_fade(n, t0, t1=SILENCE_AT, power=1.5):
    t = tvec(n)
    g = np.ones(n)
    m = t >= t0
    x = np.clip((t[m] - t0) / (t1 - t0), 0, 1)
    g[m] = (0.5 + 0.5 * np.cos(np.pi * x)) ** power
    g[t >= t1] = 0.0
    return g


# ==========================================================================
#                           loudness / limiter
# ==========================================================================
def k_weight_mag(nfft):
    f = np.fft.rfftfreq(nfft, 1 / SR)
    z = np.exp(-1j * 2 * np.pi * f / SR)
    b1 = [1.53512485958697, -2.69169618940638, 1.19839281085285]
    a1 = [1.0, -1.69065929318241, 0.73248077421585]
    b2 = [1.0, -2.0, 1.0]
    a2 = [1.0, -1.99004745483398, 0.99007225036621]
    h1 = (b1[0] + b1[1] * z + b1[2] * z ** 2) / (a1[0] + a1[1] * z + a1[2] * z ** 2)
    h2 = (b2[0] + b2[1] * z + b2[2] * z ** 2) / (a2[0] + a2[1] * z + a2[2] * z ** 2)
    return np.abs(h1 * h2)


def lufs(x):
    n = x.shape[1]
    nfft = nextpow2(n)
    H = k_weight_mag(nfft)
    y = np.fft.irfft(np.fft.rfft(x, nfft, axis=1) * H, nfft, axis=1)[:, :n]
    blk, hop = S(0.4), S(0.1)
    p = np.cumsum(np.concatenate([[0.0], (y ** 2).sum(0)]))
    starts = np.arange(0, n - blk, hop)
    z = (p[starts + blk] - p[starts]) / blk
    lk = -0.691 + 10 * np.log10(z + 1e-20)
    z1 = z[lk > -70]
    rel = -0.691 + 10 * np.log10(z1.mean()) - 10
    z2 = z1[(-0.691 + 10 * np.log10(z1 + 1e-20)) > rel]
    return -0.691 + 10 * np.log10(z2.mean())


def true_peak_db(x, os_=4):
    pk = 0.0
    n = x.shape[1]
    nfft = nextpow2(n)
    for c in range(x.shape[0]):
        X = np.fft.rfft(x[c], nfft)
        Y = np.zeros(nfft * os_ // 2 + 1, dtype=complex)
        Y[: X.size] = X
        y = np.fft.irfft(Y, nfft * os_) * os_
        pk = max(pk, np.max(np.abs(y[: n * os_])))
    return 20 * np.log10(pk + 1e-20)


def limiter_gain(x, ceil_db, release=0.12, blk=48):
    ceil = dbg(ceil_db)
    n = x.shape[1]
    nb = int(np.ceil(n / blk))
    a = np.abs(x).max(0)
    a = np.concatenate([a, np.zeros(nb * blk - n)])
    pk = a.reshape(nb, blk).max(1)
    req = np.minimum(1.0, ceil / np.maximum(pk, 1e-12))
    W = 4
    padded = np.concatenate([np.ones(W), req, np.ones(W)])
    G = np.min(np.lib.stride_tricks.sliding_window_view(padded, 2 * W + 1), axis=1)
    coef = 1 - np.exp(-blk / (release * SR))
    s = np.empty_like(G)
    cur = 1.0
    for k in range(nb):
        cur = min(G[k], cur + (1 - cur) * coef)
        s[k] = cur
    ker = np.ones(5) / 5
    s = np.convolve(np.concatenate([np.ones(2) * s[0], s, np.ones(2) * s[-1]]), ker, mode="valid")
    centres = (np.arange(nb) + 0.5) * blk
    return np.interp(np.arange(n), centres, s)


def write_wav(path, x):
    y = np.clip(np.round(x.T * 32767.0), -32768, 32767).astype("<i2")
    with wave.open(path, "wb") as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(y.tobytes())



# ==========================================================================
#                                  render
# ==========================================================================
def render():
    global RELEASE, CUES, SMALL_CUE_T
    CUES = load_cues()
    by_src = {}
    for c in CUES:
        by_src[c["_src"]] = by_src.get(c["_src"], 0) + 1
    log(f"cues: {len(CUES)} total  {by_src}")
    canc = [c["t"] for c in CUES if c["type"] == "cancel" and 34.0 <= c["t"] <= 38.5]
    if canc:
        # the cancel cue lands on the 'thud' after a 0.35 s pre-swish; follow it, snapped to the 8th grid
        RELEASE = float(np.clip(round(canc[0] / E8) * E8, 34.0, 38.0))
    log(f"tension release at {RELEASE:.2f}s")
    SMALL_CUE_T = [c["t"] for c in CUES if c["type"] in ("tick", "clock", "coin", "lock", "blip", "key", "type")]

    log("pad");        render_pad()
    log("sub/air");    render_sub_air()
    log("plucks");     render_plucks()
    log("hook");       render_hook()
    log("keys");       render_keys()
    log("bass");       render_bass()
    log("drums");      render_drums()
    log("music fx");   render_music_fx()
    log("sfx");        render_sfx()

    t = tvec(NB)
    log("filters / dynamics")
    pad = tv_lowpass(pad_bus.x, pad_cutoff, 2048, 2) * pad_level(t)
    bass = tv_lowpass(bass_bus.x, bass_cutoff, 4096, 2)
    plk = tv_lowpass(pluck_bus.x, arp_cutoff, 1024, 2)
    hook = hook_bus.x.astype(np.float64)
    pad *= sidechain_curve(0.3)
    bass *= sidechain_curve(0.5, 0.12)
    plk *= sidechain_curve(0.15, 0.12)
    hook *= sidechain_curve(0.12, 0.12)
    keys = keys_bus.x.astype(np.float64)
    drums = drum_bus.x.astype(np.float64)
    mfx = mfx_bus.x.astype(np.float64)

    log("reverbs / delay")
    ir_hall = freeverb_ir(0.86, 0.45, 4.5)
    ir_plate = freeverb_ir(0.62, 0.3, 2.0, predelay=0.008, lo=250, hi=9000)
    dly = convolve_full(fft_filter(delay_send.x, 300, 5000, 1), pingpong_ir(0.375, 0.42))
    hall_send.x += (dly * 0.25).astype(np.float32)
    hall_ret = convolve_stereo_ir(hall_send.x, ir_hall) * sidechain_curve(0.2, 0.2)
    plate_ret = convolve_stereo_ir(plate_send.x, ir_plate)
    sfx_ret = convolve_stereo_ir(sfx_hall.x, ir_hall)

    stems = dict(pad=pad, bass=bass, pluck=plk, hook=hook, keys=keys, drums=drums, mfx=mfx,
                 delay=dly * 1.1, hall=hall_ret * 0.9, plate=plate_ret * 1.5)
    STEMS.update(stems)
    music = sum(stems.values())
    music *= duck_curve()
    sfx = sfx_bus.x.astype(np.float64) + sfx_ret * 0.6
    music = fft_filter(music, 30, None, 3)[:, :N]
    music = high_shelf(music, 4500.0, 2.5)
    sfx = fft_filter(sfx, 30, None, 3)[:, :N]
    # outro: the music rings, then both stems reach exact digital silence at SILENCE_AT
    music *= end_fade(N, 65.6, SILENCE_AT, 1.4)
    sfx *= end_fade(N, 68.0, SILENCE_AT, 1.4)

    log("master")
    G = dbg(TARGET_LUFS - lufs(music + sfx))
    L0 = lufs((music + sfx) * G)
    ceil = CEIL_DB
    for it in range(5):
        mix = (music + sfx) * G
        lg = limiter_gain(mix, ceil)
        out = mix * lg
        tp = true_peak_db(out)
        lo = lufs(out)
        log(f"  pass {it}: gain {20 * np.log10(G):+.2f} dB, ceiling {ceil:.2f}, out {lo:.2f} LUFS, TP {tp:.2f} dBTP")
        ok_tp = tp <= TP_MAX - 0.1
        ok_l = abs(lo - TARGET_LUFS) <= 0.1
        if ok_tp and ok_l:
            break
        if not ok_tp:
            ceil -= (tp - (TP_MAX - 0.2))
        if not ok_l:
            G *= dbg(TARGET_LUFS - lo)
    music = music * G * lg
    sfx = sfx * G * lg
    score = music + sfx
    grd = -20 * np.log10(lg)
    info = dict(gr_stats=(float(np.mean(grd > 0.5) * 100), float(np.mean(grd > 1.0) * 100), float(np.mean(grd > 2.0) * 100)),
                G=G, pre_lufs=L0, limiter_min_gain_db=20 * np.log10(lg.min()), ceil=ceil,
                stem_rms={k: 20 * np.log10(np.sqrt(np.mean(v[:, :N] ** 2)) * G + 1e-12) for k, v in stems.items()})
    return score, music, sfx, info


# ==========================================================================
#                               verification
# ==========================================================================
def rms_db(x):
    return 20 * np.log10(np.sqrt(np.mean(np.asarray(x) ** 2)) + 1e-12)


def verify(score, music, sfx, info):
    print("\n================ VERIFICATION ================")
    print(f"duration: {score.shape[1] / SR:.6f} s ({score.shape[1]} samples @ {SR} Hz, stereo)")
    print(f"NaN/Inf: {'none' if np.isfinite(score).all() else 'PRESENT'}")
    print(f"DC offset: L {score[0].mean():+.2e}  R {score[1].mean():+.2e}")
    pk = np.max(np.abs(score))
    print(f"sample peak: {20 * np.log10(pk):.2f} dBFS   clipped samples (|x|>=1): {int(np.sum(np.abs(score) >= 1.0))}")
    print(f"true peak (4x oversampled): {true_peak_db(score):.2f} dBTP")
    print(f"integrated loudness (BS.1770 K-weighted, gated): {lufs(score):.2f} LUFS")
    print(f"music stem: {lufs(music):.2f} LUFS   sfx stem: {lufs(sfx):.2f} LUFS")
    print(f"limiter max gain reduction: {-info['limiter_min_gain_db']:.2f} dB (ceiling {info['ceil']:.2f} dBFS); "
          f"time with GR > 0.5 / 1 / 2 dB: {info['gr_stats'][0]:.1f}% / {info['gr_stats'][1]:.1f}% / {info['gr_stats'][2]:.1f}%")
    z = np.nonzero(np.abs(score).max(0) > 0)[0]
    print(f"last non-zero sample at {z[-1] / SR:.4f} s (must be < {SILENCE_AT}); final 0.2 s peak "
          f"{np.max(np.abs(score[:, S(DUR - 0.2):])):.1e}")
    print("stem RMS (pre-limiter, dBFS):", {k: round(v, 1) for k, v in info["stem_rms"].items()})

    print("\nper-section RMS / peak (dBFS) of the score and of the music stem:")
    for name, s in zip(SEC_NAMES, SECTIONS):
        a, b = S(s["from"]), S(s["to"])
        print(f"  {name:9s} {s['from']:5.1f}-{s['to']:5.1f}  score RMS {rms_db(score[:, a:b]):6.1f}  peak "
              f"{20 * np.log10(np.max(np.abs(score[:, a:b])) + 1e-12):6.1f}   music RMS {rms_db(music[:, a:b]):6.1f}")
    print("\nper-section stem RMS (dBFS, pre-limiter, after master gain):")
    print("  " + " " * 9 + "".join(f"{k:>7s}" for k in STEMS))
    for name, s in zip(SEC_NAMES, SECTIONS):
        a, b = S(s["from"]), S(s["to"])
        print(f"  {name:9s}" + "".join(f"{rms_db(v[:, a:b]) + 20 * np.log10(info['G']):7.1f}" for v in STEMS.values()))
    mm_ = music.mean(0)
    X = np.abs(np.fft.rfft(mm_)) ** 2
    f = np.fft.rfftfreq(mm_.size, 1 / SR)
    tot = X.sum()
    print("music spectral balance:", "  ".join(f"{lo}-{hi} Hz {10 * np.log10(X[(f >= lo) & (f < hi)].sum() / tot):+.1f} dB"
                                            for lo, hi in ((20, 120), (120, 500), (500, 2000), (2000, 6000), (6000, 20000))))
    print("\nmusic stem RMS per bar (dBFS):")
    row = []
    for b in range(NBARS):
        row.append(f"{b * BAR:4.0f}:{rms_db(music[:, S(b * BAR):S((b + 1) * BAR)]):5.1f}")
        if len(row) == 9:
            print("  " + "  ".join(row))
            row = []
    if row:
        print("  " + "  ".join(row))

    # gaps: 50 ms windows of the music stem between 0.4 s and 70.5 s
    w = S(0.05)
    a0, a1 = S(0.4), S(70.5)
    seg = music[:, a0:a1].mean(0)
    nb = seg.size // w
    lev = 20 * np.log10(np.sqrt((seg[: nb * w].reshape(nb, w) ** 2).mean(1)) + 1e-12)
    worst = np.argsort(lev)[:3]
    print(f"\nmusic continuity: quietest 50 ms windows (0.4-70.5 s): "
          + ", ".join(f"{0.4 + k * 0.05:.2f}s {lev[k]:.1f} dBFS" for k in worst)
          + f";  windows below -45 dBFS: {int(np.sum(lev < -45))}")

    # clicks: second difference vs its own local (10 ms) RMS.  Band-limited noise, drums and
    # designed transients stay well below +20 dB; an isolated discontinuity reaches ~+27 dB.
    for nm, x in (("music", music), ("sfx", sfx), ("score", score)):
        m = x.mean(0)
        d2 = np.abs(np.diff(m, 2))
        loc = np.sqrt(np.convolve(d2 ** 2, np.ones(480) / 480, mode="same")) + 1e-7
        r = 20 * np.log10(d2 / loc + 1e-12)
        r[d2 < 1e-4] = -99  # ignore near-silence
        k = int(np.argmax(r))
        hits = np.nonzero(r > 20)[0]
        groups = sorted({round(h / SR, 2) for h in hits})
        print(f"click scan {nm:5s}: worst {r[k]:+.1f} dB at {k / SR:.4f} s; >+20 dB at {len(groups)} places"
              + (f": {groups[:12]}" if groups else ""))

    # section changes: spectral centroid + RMS 0.5 s either side of each boundary (music stem)
    print("\nsection boundaries (music stem, 0.5 s before -> after): RMS dB, centroid Hz")
    mm = music.mean(0)
    for s in SECTIONS[1:]:
        tb = s["from"]
        vals = []
        for a, b in ((tb - 0.5, tb), (tb, tb + 0.5)):
            x = mm[S(a):S(b)]
            X = np.abs(np.fft.rfft(x * np.hanning(x.size)))
            f = np.fft.rfftfreq(x.size, 1 / SR)
            vals.append((rms_db(x), float((X * f).sum() / (X.sum() + 1e-12))))
        print(f"  {tb:5.1f}s  {vals[0][0]:6.1f} -> {vals[1][0]:6.1f} dB   {vals[0][1]:6.0f} -> {vals[1][1]:6.0f} Hz")

    print("\ncue alignment (iso = attack onset of the isolated dry render; xc = cross-correlation lag against the final")
    print("sfx stem, +-30 ms; snr = sfx over music above 1 kHz in the first 60 ms):")
    sm = sfx.mean(0)
    W = S(0.03)
    rows = []
    for c, s0, off, y, _st, _pan in CUE_RENDERS:
        if c["type"] in SHAPED:
            continue
        a = np.abs(y)
        k0 = off if c["type"] == "cancel" else max(0, off - S(0.005))
        on = k0 + int(np.argmax(a[k0:] > 0.1 * a[k0:].max()))
        iso = ((s0 + on) / SR - c["t"]) * 1000
        c0 = s0 + on
        tl = S(0.04)
        tmpl = np.zeros(tl)
        for c2, s2, o2, y2, _s2, _p2 in CUE_RENDERS:
            if abs(c2["t"] - c["t"]) < 0.001:
                a2 = c0 - s2
                part = y2[max(a2, 0):a2 + tl]
                tmpl[max(-a2, 0):max(-a2, 0) + part.size] += part[:tl - max(-a2, 0)]
        tmpl = np.diff(tmpl)
        if c0 - W < 1 or c0 + W + tmpl.size + 1 > sm.size:
            continue
        segc = np.diff(sm[c0 - W:c0 + W + tmpl.size + 1])
        cc = np.correlate(segc, tmpl, mode="valid")
        e = np.sqrt(np.convolve(segc ** 2, np.ones(tmpl.size), mode="valid") + 1e-20)
        lag = (np.argmax(cc / e) - W) / SR * 1000 + iso
        a_, b_ = c0, c0 + S(0.06)
        p_ = S(0.05)
        if a_ - p_ < 0 or b_ + p_ > N:
            continue
        hs = fft_filter(sfx[:, a_ - p_:b_ + p_], 1000, None, 2)[:, p_:-p_]
        hm = fft_filter(music[:, a_ - p_:b_ + p_], 1000, None, 2)[:, p_:-p_]
        snr = 10 * np.log10((np.mean(hs ** 2) + 1e-20) / (np.mean(hm ** 2) + 1e-20))
        rows.append((c, iso, lag, snr))
    for c, iso, l1, snr in rows:
        bad = max(abs(iso), abs(l1)) > 10
        print(f"  {c['t']:6.2f} {c['type']:12s} {c.get('_src', ''):14s} iso {iso:+6.2f} ms  xc {l1:+6.2f} ms  "
              f"snr {snr:+5.1f} dB{'  <-- !' if bad else ''}")
    if rows:
        allv = np.array([[r[1], r[2], r[3]] for r in rows])
        print(f"  => {len(rows)} transient cues: max |iso| {np.abs(allv[:, 0]).max():.2f} ms, max |xc| "
              f"{np.abs(allv[:, 1]).max():.2f} ms; all within 10 ms: {bool(np.all(np.abs(allv[:, :2]) <= 10))}; "
              f"min snr {allv[:, 2].min():+.1f} dB")
    print(f"  score == music + sfx: max |diff| {np.max(np.abs(score - music - sfx)):.1e}")

    print("\nshaped cues (isolated dry render, 5 ms RMS envelope):")
    for c, s0, off, y, _st, _pan in CUE_RENDERS:
        if c["type"] not in SHAPED + ("whoosh_small", "swish"):
            continue
        hop = 240
        nb = y.size // hop
        env = 20 * np.log10(np.sqrt((y[: nb * hop].reshape(nb, hop) ** 2).mean(1)) + 1e-9)
        t_pk = s0 / SR + (np.argmax(env) + 0.5) * hop / SR
        nz = np.nonzero(np.abs(y) > 1e-4 * np.abs(y).max())[0]
        L = c.get("len", 0.35)
        print(f"  {c['t']:6.2f} {c['type']:12s} len {L:4.2f}  start {(s0 + nz[0]) / SR:.3f}s  peak {t_pk:.3f}s  "
              f"end {(s0 + nz[-1]) / SR:.3f}s")


def render_png(score, music, path):
    from PIL import Image, ImageDraw
    W, H = 1800, 1100
    img = Image.new("RGB", (W, H), (7, 7, 8))
    d = ImageDraw.Draw(img)
    x0, x1 = 60, W - 20
    pw = x1 - x0
    coral = (255, 99, 99)
    d.text((x0, 8), f"Yarrow score v2  |  {DUR}s  {BPM:.0f} BPM  A major  |  waveform (score), music-stem "
                    f"RMS lane, log spectrogram 30 Hz-16 kHz, cue lane  |  {len(CUES)} cues", fill=(230, 230, 230))

    def X_(t):
        return x0 + t / DUR * pw
    # waveform
    wy0, wy1 = 30, 200
    mid = (wy0 + wy1) / 2
    cols = np.array_split(np.arange(score.shape[1]), pw)
    for i, idx in enumerate(cols):
        seg = score[:, idx[0]:idx[-1] + 1]
        hi, lo = seg.max(), seg.min()
        r = np.sqrt(np.mean(seg ** 2))
        d.line([(x0 + i, mid - hi * (wy1 - wy0) / 2), (x0 + i, mid - lo * (wy1 - wy0) / 2)], fill=(120, 60, 60))
        d.line([(x0 + i, mid - r * (wy1 - wy0) / 2), (x0 + i, mid + r * (wy1 - wy0) / 2)], fill=coral)
    for db in (-1.0,):
        yv = (wy1 - wy0) / 2 * dbg(db)
        d.line([(x0, mid - yv), (x1, mid - yv)], fill=(60, 60, 70))
        d.line([(x0, mid + yv), (x1, mid + yv)], fill=(60, 60, 70))
    # music RMS lane (dB, 50 ms)
    ry0, ry1 = 210, 290
    mono = music.mean(0)
    w = S(0.05)
    nb = mono.size // w
    lev = 20 * np.log10(np.sqrt((mono[: nb * w].reshape(nb, w) ** 2).mean(1)) + 1e-9)
    pts = [(X_((k + 0.5) * 0.05), ry1 - (np.clip(lev[k], -60, 0) + 60) / 60 * (ry1 - ry0)) for k in range(nb)]
    d.rectangle([x0, ry0, x1, ry1], outline=(40, 40, 46))
    d.line(pts, fill=(140, 200, 255), width=1)
    d.text((4, ry0), "music", fill=(140, 200, 255))
    d.text((4, ry0 + 14), "RMS", fill=(140, 200, 255))
    d.text((4, ry1 - 12), "-60", fill=(120, 120, 120))
    # spectrogram
    sy0, sy1 = 300, 920
    smono = score.mean(0)
    X, tf = stft(smono, 2048, 512)
    mag = 20 * np.log10(np.abs(X) + 1e-9)
    f = np.fft.rfftfreq(2048, 1 / SR)
    rows = sy1 - sy0
    fq = 30 * (16000 / 30) ** (1 - (np.arange(rows) + 0.5) / rows)
    fi = np.clip(np.searchsorted(f, fq), 1, f.size - 1)
    tcols = np.clip(((np.arange(pw) + 0.5) / pw * DUR * SR / 512 + 4).astype(int), 0, mag.shape[0] - 1)
    S2 = mag[tcols][:, fi].T
    vmax = np.percentile(S2, 99.7)
    v = np.clip((S2 - (vmax - 80)) / 80, 0, 1)
    stops = np.array([[0, 0, 0], [30, 12, 40], [110, 30, 60], [230, 80, 80], [255, 170, 140], [255, 250, 240]], float)
    pos = np.linspace(0, 1, len(stops))
    rgb = np.stack([np.interp(v, pos, stops[:, k]) for k in range(3)], -1).astype(np.uint8)
    img.paste(Image.fromarray(rgb), (x0, sy0))
    for hz in (50, 100, 200, 500, 1000, 2000, 5000, 10000):
        y = sy0 + rows * (1 - np.log(hz / 30) / np.log(16000 / 30))
        d.text((4, y - 6), f"{hz if hz < 1000 else str(hz // 1000) + 'k'}", fill=(150, 150, 150))
        d.line([(x0 - 6, y), (x0, y)], fill=(150, 150, 150))
    # bar grid + section lines
    for b in range(NBARS + 1):
        x = X_(b * BAR)
        d.line([(x, sy1 + 2), (x, sy1 + 8)], fill=(80, 80, 90))
    for name, s in zip(SEC_NAMES, SECTIONS):
        x = X_(s["from"])
        d.line([(x, wy0), (x, sy1 + 150)], fill=(90, 90, 105))
        d.text((x + 3, sy1 + 130), name, fill=(220, 220, 220))
    for k in range(0, int(DUR) + 1, 2):
        d.text((X_(k) - 6, sy1 + 160), f"{k}", fill=(130, 130, 130))
    # cue lane
    cy = sy1 + 14
    palette = {}
    for j, c in enumerate(CUES):
        col = palette.setdefault(c["type"], tuple(int(v) for v in (rng("col", c["type"]).integers(90, 255, 3))))
        x = X_(c["t"])
        yy = cy + (j % 4) * 26
        d.line([(x, yy), (x, yy + 22)], fill=col, width=2)
        if "len" in c:
            d.line([(x, yy + 11), (X_(c["t"] + c["len"]), yy + 11)], fill=col, width=3)
        d.text((x + 3, yy + 1), c["type"][:7], fill=col)
    img.save(path)


def main():
    score, music, sfx, info = render()
    log("writing wavs")
    write_wav(os.path.join(HERE, "score.wav"), score)
    write_wav(os.path.join(HERE, "music.wav"), music)
    write_wav(os.path.join(HERE, "sfx.wav"), sfx)
    log("done rendering")
    if "--no-verify" not in sys.argv:
        verify(score, music, sfx, info)
        render_png(score, music, os.path.join(HERE, "score.png"))
        log("score.png written")


if __name__ == "__main__":
    main()
