#!/usr/bin/env python3
"""
Yarrow explainer film: procedural soundtrack (music + SFX).

Everything is synthesised with numpy (no samples, no scipy). The script is
deterministic: all randomness comes from seeded generators keyed by name.

Reads  ../timeline.json (relative to this file)
Writes score.wav, music.wav, sfx.wav (48 kHz, stereo, 16-bit PCM, exact length)
       and score.png (waveform + spectrogram + cue lane) unless --no-verify.

Signal flow
  instruments -> dry buses (pad, bass, keys/plucks, drums, music-fx)
  dry buses   -> sends: hall reverb (Freeverb comb/allpass network, rendered
                 exactly in the frequency domain to an IR, then FFT-convolved),
                 plate reverb (same network, smaller room), ping-pong delay
                 (dotted 8th, tempo synced) on plucks
  pad/bass    -> kick sidechain ducking
  music       -> ducked ~3.5 dB under important SFX
  music, sfx  -> 30 Hz low cut -> loudness normalise (BS.1770-style) ->
                 look-ahead peak limiter (gain shared by both stems, so the
                 stems sum to the score) -> 16-bit
"""
import json
import os
import sys
import time
import wave
import zlib

import numpy as np

T_START = time.time()
HERE = os.path.dirname(os.path.abspath(__file__))
with open(os.path.join(HERE, "..", "timeline.json")) as fh:
    TL = json.load(fh)

SR = 48000
DUR = float(TL["duration"])
N = int(round(DUR * SR))
BPM = float(TL["bpm"])
BEAT = 60.0 / BPM          # 0.6 s
BAR = 4 * BEAT             # 2.4 s
STEP = BEAT / 4            # 16th = 0.15 s
TAIL = 6 * SR
NB = N + TAIL
TARGET_LUFS = -15.0
CEIL_DB = -1.6             # limiter sample ceiling (true peak is checked after)
TP_MAX = -1.0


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
SEC_NAMES = ["intro", "curious", "groove", "tension", "build", "resolve", "outro"]


def section_of(t):
    for name, s in zip(SEC_NAMES, SECTIONS):
        if s["from"] <= t < s["to"]:
            return name
    return "outro"


CHORDS = {
    "D":    dict(pad=[54, 57, 61, 64, 69], bass=38, pcs={2, 6, 9, 1, 4}),
    "Bm":   dict(pad=[50, 54, 57, 61, 66], bass=35, pcs={11, 2, 6, 9, 1}),
    "G":    dict(pad=[54, 57, 59, 62, 66], bass=31, pcs={7, 11, 2, 6, 9}),
    "A":    dict(pad=[52, 57, 62, 64, 66], bass=33, pcs={9, 2, 4, 6}),
    "Dout": dict(pad=[50, 54, 57, 61, 64, 69, 76], bass=38, pcs={2, 6, 9, 1, 4}),
}
for c in CHORDS.values():
    c["tones"] = [m for m in range(64, 92) if m % 12 in c["pcs"]][:7]

#           intro          curious           groove (8 bars)
CH_SEQ = (["D", "D", "G"] + ["Bm", "G", "A"] + ["D", "Bm", "G", "A"] * 2
          # tension               build                  resolve          outro
          + ["Bm", "Bm", "G", "A"] + ["Bm", "G", "A", "A"] + ["D", "Bm", "G"] + ["Dout"] * 4)
NBARS = len(CH_SEQ)  # 29 (last one is half a bar)
assert abs(NBARS * BAR - DUR) < BAR

DROP0, DROP1 = 52.2, 52.8

pad_bus = Bus("pad")
bass_bus = Bus("bass")
pluck_bus = Bus("pluck")
keys_bus = Bus("keys")
drum_bus = Bus("drums")
mfx_bus = Bus("music_fx")
hall_send = Bus("hall_send")
plate_send = Bus("plate_send")
delay_send = Bus("delay_send")
kicks = []  # (time, vel) for sidechain


# ------------------------------ pad --------------------------------------
def pad_note(m, dur, a, r, seed):
    f = mtof(m)
    tab = make_table(("pad", m), f, lambda k, fk: (1.0 / k) / (1 + (fk / 2400.0) ** 2))
    env = adsr(dur, a, 1.0, 0.82, r)
    n = env.size
    t = tvec(n)
    g = rng("pad", seed)
    out = np.zeros((2, n))
    for cents, pan, gv in ((-7, -0.6, 0.75), (0, 0.0, 1.0), (7, 0.6, 0.75)):
        drift = 1 + 0.0009 * np.sin(2 * np.pi * g.uniform(0.07, 0.17) * t + g.uniform(0, 6.3))
        fr = f * 2 ** (cents / 1200) * drift
        v = osc(tab, fr, n, g.uniform()) * gv
        th = (pan + 1) * np.pi / 4
        out[0] += v * np.cos(th) * np.sqrt(2)
        out[1] += v * np.sin(th) * np.sqrt(2)
    return out * env / 3.0


def render_pad():
    # pitch runs: a pitch held across consecutive bars is one long note;
    # runs are forced to split at the resolve (bar 22) and outro (bar 25)
    splits = {22, 25}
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
        if b0 == 0:
            a, r = 3.2, 1.6
        elif t0 < 7.2:
            a, r = 1.4, 1.6
        elif b0 >= 25:
            a, r = 2.6, 3.0
        else:
            a, r = 0.45, 1.3
        dur = t1 - t0
        if t0 < DROP0 < t1:
            dur = DROP0 - t0
            r = 0.25
        sig = pad_note(m, dur, a, r, i)
        pad_bus.add(sig, t0, gain=0.11)


def pad_cutoff(t):
    t = np.asarray(t, dtype=np.float64)
    fc = np.full_like(t, 2800.0)
    fc = np.where(t < 7.2, 650 * (1800 / 650) ** np.clip(t / 7.2, 0, 1), fc)
    fc = np.where((t >= 7.2) & (t < 14.4), 2000.0, fc)
    fc = np.where((t >= 33.6) & (t < 43.2), 1050.0, fc)
    fc = np.where((t >= 43.2) & (t < 52.8), 1050 * (5200 / 1050) ** np.clip((t - 43.2) / 9.0, 0, 1), fc)
    fc = np.where((t >= 52.8) & (t < 60.0), 2800.0, fc)
    fc = np.where(t >= 60.0, 3000 * (1300 / 3000) ** np.clip((t - 61.0) / 7.0, 0, 1), fc)
    return fc


def pad_level(t):
    t = np.asarray(t, dtype=np.float64)
    g = np.ones_like(t)
    g = np.where((t >= 7.2) & (t < 14.4), 0.8, g)
    g = np.where((t >= 14.4) & (t < 33.6), 0.78, g)
    g = np.where((t >= 33.6) & (t < 43.2), 0.85, g)
    g = np.where((t >= 43.2) & (t < 52.8), 0.8 + 0.25 * np.clip((t - 43.2) / 9, 0, 1), g)
    g = np.where((t >= 52.8) & (t < 60.0), 0.8, g)
    g = np.where(t >= 60.0, 1.15, g)
    # smooth the steps (60 ms)
    k = S(0.06)
    ker = np.hanning(k)
    ker /= ker.sum()
    return np.convolve(g, ker, mode="same")


# ------------------------------ sub / air (intro, outro) -----------------
def render_sub_air():
    # intro sub swell (D1 + D2 sines) 0 -> 7.2, release into the curious section
    n = S(9.0)
    t = tvec(n)
    env = np.clip(t / 6.8, 0, 1) ** 1.8
    env *= np.where(t > 7.2, np.clip(1 - (t - 7.2) / 1.6, 0, 1) ** 2, 1.0)
    sub = (np.sin(2 * np.pi * mtof(26) * t) * 0.35 + np.sin(2 * np.pi * mtof(38) * t) * 0.7) * env
    mfx_bus.add(edge_fade(sub, 0.05, 0.05), 0.0, gain=0.16)
    # outro sub swell under the final chord
    n = S(8.4)
    t = tvec(n)
    env = np.clip(t / 1.2, 0, 1) ** 1.5 * np.exp(-np.maximum(t - 1.2, 0) / 2.6)
    sub = (np.sin(2 * np.pi * mtof(26) * t) * 0.3 + np.sin(2 * np.pi * mtof(38) * t) * 0.7) * env
    mfx_bus.add(edge_fade(sub, 0.02, 0.05), 60.0, gain=0.15)
    # breathy air layer: intro and outro
    for t0, dur, gain, seed in ((0.0, 8.0, 0.018, 1), (59.6, 8.8, 0.016, 2)):
        L = shaped_noise(dur, lambda tt: np.full_like(tt, 5200.0), lambda tt: 0.9, ("air", seed, 0), 2048)
        R = shaped_noise(dur, lambda tt: np.full_like(tt, 5200.0), lambda tt: 0.9, ("air", seed, 1), 2048)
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


ARP_PAT = [0, 2, 4, 2, 5, 4, 2, 4, 1, 3, 5, 3, 6, 5, 3, 1]
MOTIF = [(0, 4, 1.0), (2, 2, 0.7), (3, 5, 0.85), (5, 4, 0.7), (6, 1, 0.6)]


def render_plucks():
    for b in range(NBARS):
        t_bar = b * BAR
        sec = section_of(t_bar + 0.01)
        ch = CHORDS[CH_SEQ[b]]
        tones = ch["tones"]
        if sec == "curious":
            # muted pluck motif (8ths), an octave down, short and dark
            for e8, idx, v in MOTIF:
                t = t_bar + e8 * BEAT / 2
                y = pluck(tones[idx] - 12, v, tau_b=0.02, tau_d=0.13, bright=0.35, length=0.6)
                pan = -0.25 if e8 % 2 == 0 else 0.25
                pluck_bus.add(y, t, pan, 0.20)
                delay_send.add(y, t, pan, 0.20 * 0.35)
                hall_send.add(y, t, pan, 0.20 * 0.25)
            continue
        if sec in ("intro", "outro"):
            continue
        for s in range(16):
            t = t_bar + s * STEP
            if DROP0 - 0.01 <= t < DROP1:
                continue
            accent = 1.0 if s % 4 == 0 else (0.78 if s % 2 == 0 else 0.62)
            m = tones[ARP_PAT[s]]
            if sec == "groove":
                v, tb, td, br = accent, 0.05, 0.28, 0.85
            elif sec == "tension":
                if s % 2 == 1 or (s // 2) % 3 == 2:
                    continue
                v, tb, td, br = accent * 0.9, 0.035, 0.22, 0.6
                m = ch["tones"][ARP_PAT[s]] - (12 if s % 8 == 4 else 0)
            elif sec == "build":
                prog = np.clip((t - 43.2) / 9.0, 0, 1)
                v = accent * (0.75 + 0.35 * prog)
                tb, td, br = 0.05 + 0.03 * prog, 0.26, 0.7 + 0.5 * prog
                if prog > 0.5 and s % 4 == 2:
                    m += 12
            else:  # resolve: gentler 8ths
                if s % 2 == 1:
                    continue
                v, tb, td, br = accent * 0.8, 0.05, 0.36, 0.75
            pan = 0.3 * np.sin(s * np.pi / 4 + b)
            y = pluck(m, v, tb, td, br)
            pluck_bus.add(y, t, pan, 0.155)
            delay_send.add(y, t, pan, 0.155 * 0.36)
            hall_send.add(y, t, pan, 0.155 * 0.25)


def arp_cutoff(t):
    t = np.asarray(t, dtype=np.float64)
    fc = np.full_like(t, 4200.0)
    fc = np.where(t < 14.4, 1900.0, fc)
    fc = np.where((t >= 33.6) & (t < 43.2), 2400.0, fc)
    fc = np.where((t >= 43.2) & (t < 52.8), 1800 * (11000 / 1800) ** np.clip((t - 43.2) / 9.0, 0, 1), fc)
    fc = np.where(t >= 52.8, 3300.0, fc)
    return fc


# ------------------------------ keys (outro bloom, resolve colour) -------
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


def render_keys():
    # final Dmaj9 bloom at 60.0 (gently rolled), rings to the end
    voicing = [50, 57, 61, 64, 66, 69, 73, 76]
    for i, m in enumerate(voicing):
        t = 60.0 + i * 0.045
        y = ep_note(m, 8.4 - i * 0.045, 0.9 - 0.04 * i)
        pan = -0.35 + 0.7 * i / (len(voicing) - 1)
        keys_bus.add(y, t, pan, 0.055)
        hall_send.add(y, t, pan, 0.055 * 0.5)
    # resolve: soft chord on each bar downbeat
    for b in (22, 23, 24):
        ch = CHORDS[CH_SEQ[b]]
        for i, m in enumerate(ch["pad"][1:]):
            y = ep_note(m + 12, 2.6, 0.6)
            keys_bus.add(y, b * BAR + 0.03 * i, 0.2 * (i - 2), 0.03)
            hall_send.add(y, b * BAR + 0.03 * i, 0.2 * (i - 2), 0.03 * 0.5)


# ------------------------------ bass -------------------------------------
def bass_note(m, dur, vel=1.0):
    f = mtof(m)
    tab = make_table(("bass", m), f, lambda k, fk: (1.0 / k ** 1.5) * (k <= 14))
    env = adsr(dur, 0.006, 0.3, 0.72, 0.07)
    n = env.size
    t = tvec(n)
    y = osc(tab, f, n) * 0.7 + np.sin(2 * np.pi * f * t) * 0.6
    return y * env * vel


BASS_PAT = {
    # (eighth position, semitone offset, length in eighths, velocity)
    "groove": [(0, 0, 2.6, 1.0), (3, 0, 0.9, 0.75), (4, 0, 1.8, 0.9), (6, 12, 0.7, 0.6), (7, 0, 0.8, 0.7)],
    "tension": [(i, 0, 0.75, 0.9 if i % 2 == 0 else 0.7) for i in range(8)],
    "build": [(i, 0 if i % 4 else 0, 0.8, 0.95 if i % 2 == 0 else 0.75) for i in range(8)],
    "resolve": [(0, 0, 3.6, 0.9), (4, 0, 2.6, 0.75), (7, 7, 0.8, 0.55)],
    "curious": [(0, 0, 7.5, 0.55)],
}


def render_bass():
    for b in range(NBARS):
        t_bar = b * BAR
        sec = section_of(t_bar + 0.01)
        if sec not in BASS_PAT:
            continue
        root = CHORDS[CH_SEQ[b]]["bass"]
        for e8, semi, ln, v in BASS_PAT[sec]:
            t = t_bar + e8 * BEAT / 2
            if DROP0 - 0.01 <= t < DROP1:
                continue
            dur = ln * BEAT / 2
            if t < DROP0 < t + dur:
                dur = DROP0 - t - 0.02
            bass_bus.add(bass_note(root + semi, dur, v), t, 0.0, 0.19)


def bass_cutoff(t):
    t = np.asarray(t, dtype=np.float64)
    fc = np.full_like(t, 950.0)
    fc = np.where(t < 14.4, 320.0, fc)
    lfo = 0.5 - 0.5 * np.cos(2 * np.pi * (t - 33.6) / (2 * BAR))
    fc = np.where((t >= 33.6) & (t < 43.2), 170 * (520 / 170) ** lfo, fc)
    fc = np.where((t >= 43.2) & (t < 52.8), 260 * (1600 / 260) ** np.clip((t - 43.2) / 9.0, 0, 1), fc)
    fc = np.where(t >= 52.8, 700.0, fc)
    return fc


# ------------------------------ drums ------------------------------------
_HAT_NOISE = band_noise(SR * 2, 6500, 15000, "hatsrc", 3)
_RIM_NOISE = band_noise(SR, 1400, 5200, "rimsrc", 2)


def kick(vel=1.0):
    n = S(0.65)
    t = tvec(n)
    f = 47 + 75 * np.exp(-t / 0.032)
    ph = sine_phase(f)
    body = np.sin(ph) * np.exp(-t / 0.30) + 0.12 * np.sin(2 * ph) * np.exp(-t / 0.06)
    click = band_noise(n, 1500, 6000, "kclick") * np.exp(-t / 0.003) * 0.07
    return edge_fade((body + click) * vel, 0.0008, 0.02)


def hat(vel, tau, seed):
    n = S(min(tau * 6, 0.9))
    t = tvec(n)
    o = int(rng("hat", seed).integers(0, _HAT_NOISE.size - n))
    return edge_fade(_HAT_NOISE[o:o + n] * np.exp(-t / tau) * vel, 0.0004, 0.004)


def rim(vel):
    n = S(0.2)
    t = tvec(n)
    y = (np.sin(2 * np.pi * 1650 * t) * 0.5 + np.sin(2 * np.pi * 820 * t) * 0.35) * np.exp(-t / 0.016)
    y += _RIM_NOISE[:n] * np.exp(-t / 0.009) * 0.5
    return edge_fade(y * vel, 0.0004, 0.01)


def add_kick(t, v):
    if DROP0 - 0.01 <= t < DROP1:
        return
    kicks.append((t, v))
    y = kick(v)
    drum_bus.add(y, t, 0.0, 0.36)
    plate_send.add(y, t, 0.0, 0.42 * 0.04)


_SMALL_CUES = [c["t"] for c in TL["cues"] if c["type"] in ("tick", "clock", "coin", "lock", "blip")]


def add_hat(t, v, tau, seed, pan=0.22):
    if DROP0 - 0.01 <= t < DROP1:
        return
    if any(abs(t - tc) < 0.03 for tc in _SMALL_CUES):
        v *= 0.3  # make room for small UI cues that land on the grid
    y = hat(v, tau, seed)
    drum_bus.add(y, t, pan, 0.12)
    plate_send.add(y, t, pan, 0.10 * 0.12)


def add_rim(t, v, pan=-0.12):
    if DROP0 - 0.01 <= t < DROP1:
        return
    y = rim(v)
    drum_bus.add(y, t, pan, 0.16)
    plate_send.add(y, t, pan, 0.16 * 0.35)


def render_drums():
    hid = 0
    for b in range(NBARS):
        tb = b * BAR
        sec = section_of(tb + 0.01)
        g = rng("groove", b)
        hum = lambda: 1 + g.uniform(-0.08, 0.08)  # noqa: E731
        if sec == "curious":
            for bt in (0, 2):
                add_kick(tb + bt * BEAT, 0.62)
            for e in range(8):
                hid += 1
                add_hat(tb + e * BEAT / 2, (0.30 if e % 2 == 0 else 0.42) * hum(), 0.022, hid)
        elif sec == "groove":
            for bt in (0, 2):
                add_kick(tb + bt * BEAT, 0.9)
            if b % 2 == 1:
                add_kick(tb + 1.75 * BEAT, 0.45)
            for s in range(16):
                hid += 1
                if s % 2 == 0:
                    add_hat(tb + s * STEP, (0.48 if s % 4 == 0 else 0.62) * hum(), 0.026, hid)
                elif s % 4 == 3:
                    add_hat(tb + s * STEP, 0.22 * hum(), 0.016, hid)
            for bt in (1, 3):
                add_rim(tb + bt * BEAT, 0.8 * hum())
            if b % 4 == 1:
                add_hat(tb + 3.5 * BEAT, 0.5, 0.16, hid + 1000, 0.3)
        elif sec == "tension":
            add_kick(tb, 0.85)
            add_kick(tb + 2 * BEAT, 0.6)
            for s in range(16):
                hid += 1
                add_hat(tb + s * STEP, (0.42 if s % 4 == 0 else 0.26) * hum(), 0.010, hid, 0.3)
            add_rim(tb + 3 * BEAT, 0.6)
        elif sec == "build":
            four = b >= 20
            for bt in ((0, 1, 2, 3) if four else (0, 2)):
                add_kick(tb + bt * BEAT, 0.85 if bt % 2 == 0 else 0.7)
            prog = (b - 18) / 4.0
            for s in range(16):
                hid += 1
                tau = 0.012 + 0.03 * (prog + s / 64)
                add_hat(tb + s * STEP, (0.32 + 0.3 * prog) * (1.0 if s % 2 else 0.8) * hum(), tau, hid)
            for bt in (1, 3):
                add_rim(tb + bt * BEAT, 0.75)
            if b == 21:  # rim roll crescendo into the drop-out
                n = 12
                for i in range(n * 2):
                    t = tb + i * STEP / 2
                    if t >= DROP0 - 0.01:
                        break
                    add_rim(t, 0.25 + 0.6 * (i / (2 * n)) ** 1.5, 0.15 * np.sin(i))
        elif sec == "resolve":
            for bt in (0, 2):
                add_kick(tb + bt * BEAT, 0.72)
            for e in range(8):
                hid += 1
                add_hat(tb + e * BEAT / 2, (0.28 if e % 2 == 0 else 0.4) * hum(), 0.022, hid)
            add_rim(tb + 3 * BEAT, 0.5)


# ------------------------------ build risers (music) ---------------------
def render_build_fx():
    # long noise riser 43.2 -> 52.2
    d = DROP0 - 43.2
    for ch, pan in ((0, -0.5), (1, 0.5)):
        y = shaped_noise(d, lambda t: 350 * (7000 / 350) ** (t / d), lambda t: 1.3 - 0.7 * t / d, ("bR", ch), 2048)
        t = tvec(y.size)
        env = (t / d) ** 2.6
        y = edge_fade(y * env, 0.01, 0.012)
        mfx_bus.add(y, 43.2, pan, 0.07)
        hall_send.add(y, 43.2, pan, 0.05)
    # rising tone layer 47.4 -> 52.2 (D3 -> D5, gentle)
    d2 = DROP0 - 47.4
    n = S(d2)
    t = tvec(n)
    f = glide(mtof(50), mtof(74), t, d2) * (1 + 0.004 * np.sin(2 * np.pi * (3 + 4 * t / d2) * t))
    tab = make_table(("riseTone",), 147.0, lambda k, fk: (1.0 / k ** 1.3) / (1 + (fk / 3000) ** 2))
    y = osc(tab, f, n) * (t / d2) ** 2.0
    y = edge_fade(y, 0.02, 0.01)
    mfx_bus.add(y, 47.4, 0.0, 0.05)
    hall_send.add(y, 47.4, 0.0, 0.04)
    # reverse-cymbal swell 51.0 -> 52.2
    d3 = DROP0 - 51.0
    y = band_noise(S(d3), 4000, 14000, "revcym", 2) * (tvec(S(d3)) / d3) ** 3
    mfx_bus.add(edge_fade(y, 0.01, 0.006), 51.0, 0.0, 0.05)
    # soft air-cymbal bloom on the resolve downbeat
    n = S(2.5)
    y = band_noise(n, 5000, 15000, "aircym", 2) * np.exp(-tvec(n) / 0.7)
    y = edge_fade(y, 0.003, 0.05)
    mfx_bus.add(y, DROP1, 0.1, 0.03)
    hall_send.add(y, DROP1, 0.1, 0.025)


# ==========================================================================
#                                 SFX
# ==========================================================================
sfx_bus = Bus("sfx")
sfx_hall = Bus("sfx_hall")


def st(L, R):
    return np.vstack([L, R])


def sfx_tick(c, i):
    n = S(0.03)
    t = tvec(n)
    y = np.sin(2 * np.pi * 3900 * t) * np.exp(-t / 0.0025)
    y += band_noise(n, 5000, 12000, ("tick", i)) * np.exp(-t / 0.0012) * 0.5
    return edge_fade(y, 0.0003, 0.003), 0, 0.15, -13, 0.12


def sfx_pop(c, i):
    f = mtof(74 + c.get("pitch", 0))
    n = S(0.35)
    t = tvec(n)
    fr = f * (0.55 + 0.45 * (1 - np.exp(-t / 0.006))) * (1 + 0.025 * (1 - np.exp(-t / 0.05)))
    ph = sine_phase(fr)
    y = np.sin(ph) * np.exp(-t / 0.075) + 0.15 * np.sin(2 * ph) * np.exp(-t / 0.03)
    y += band_noise(n, 2000, 8000, ("pop", i)) * np.exp(-t / 0.0015) * 0.08
    pan = np.clip((c.get("pitch", 0) - 9) / 25, -0.45, 0.45)
    return edge_fade(y, 0.0007, 0.01), 0, pan, -13, 0.3


def sfx_blip(c, i):
    f = 880.0 * 2 ** (c.get("pitch", 0) / 12)
    n = S(0.2)
    t = tvec(n)
    fr = f * (1 + 0.5 * np.exp(-t / 0.004))
    ph = sine_phase(fr)
    y = np.sin(ph) + 0.22 * np.sin(2 * ph) + 0.06 * np.sin(3 * ph)
    env = np.where(t < 0.04, 1.0, np.exp(-(t - 0.04) / 0.045))
    return edge_fade(y * env, 0.0008, 0.01), 0, 0.12 * (c.get("pitch", 0) - 5) / 5, -18, 0.3


def sfx_rise(c, i):
    d = c.get("len", 1.0)
    tail = 0.18
    tot = d + tail
    L = shaped_noise(tot, lambda t: 500 * (5000 / 500) ** np.clip(t / d, 0, 1), lambda t: 0.8, ("rise", i, 0))
    R = shaped_noise(tot, lambda t: 500 * (5000 / 500) ** np.clip(t / d, 0, 1), lambda t: 0.8, ("rise", i, 1))
    t = tvec(L.size)
    env = np.where(t < d, (t / d) ** 2.2, np.clip(1 - (t - d) / tail, 0, 1) ** 2)
    f = glide(mtof(62), mtof(74), t, d)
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
    notes = [86, 90, 93, 98]  # D6 F#6 A6 D7
    out = np.zeros((2, n))
    for j, m in enumerate(notes):
        f = mtof(m)
        partials = [(f, 1.0, 2.6), (2.0 * f, 0.28, 1.1), (3.01 * f, 0.10, 0.55), (4.17 * f, 0.05, 0.3), (5.43 * f, 0.025, 0.18)]
        y = bell(partials, n, (i, j), beat=0.5 + 0.3 * j)
        y = edge_fade(y, 0.0008, 0.2) * (1.0 - 0.15 * j)
        off = S(j * 0.035)
        th = (-0.4 + 0.8 * j / 3 + 1) * np.pi / 4
        out[0, off:] += y[: n - off] * np.cos(th)
        out[1, off:] += y[: n - off] * np.sin(th)
    return out * np.sqrt(2), 0, 0.0, -17, 0.5


def sfx_chime_low(c, i):
    n = S(4.5)
    f = mtof(62)
    partials = [(0.5 * f, 0.35, 3.8), (f, 1.0, 3.0), (1.25 * f, 0.25, 1.8), (1.5 * f, 0.3, 1.5),
                (2.0 * f, 0.45, 1.3), (2.51 * f, 0.15, 0.8), (3.0 * f, 0.12, 0.6), (4.22 * f, 0.07, 0.3)]
    y = bell(partials, n, ("cl", i), beat=0.8)
    y += band_noise(n, 2000, 8000, ("clk", i)) * np.exp(-tvec(n) / 0.002) * 0.15
    return edge_fade(y, 0.001, 0.3), 0, 0.0, -12.5, 0.45


def sfx_soft_hit(c, i):
    n = S(1.2)
    t = tvec(n)
    f = 52 + 40 * np.exp(-t / 0.06)
    y = np.sin(sine_phase(f)) * np.exp(-t / 0.32)
    air = shaped_noise(1.2, lambda tt: 900 * (300 / 900) ** np.clip(tt / 0.6, 0, 1), lambda tt: 1.2, ("sh", i))
    y += air * np.exp(-t / 0.14) * 0.22 * np.clip(t / 0.004, 0, 1)
    return edge_fade(y, 0.002, 0.05), 0, 0.0, -11, 0.25


def sfx_impact(c, i):
    n = S(1.6)
    t = tvec(n)
    f = 42 + 120 * np.exp(-t / 0.04)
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
    f = glide(mtof(50), mtof(86), t, d) * (1 + 0.006 * (t / d) * np.sin(2 * np.pi * 6 * t))
    tab = make_table(("riserTone",), 147.0, lambda k, fk: (1.0 / k ** 1.2) / (1 + (fk / 4000) ** 2))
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
        tt = tvec(ln)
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
    for j, (f, o) in enumerate(((880.0, 0.0), (659.26, 0.19))):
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


def sfx_shimmer(c, i):
    d = c.get("len", 1.4)
    tot = d + 0.6
    n = S(tot)
    g = rng("shim", i)
    out = np.zeros((2, n))
    pent = [86, 88, 90, 93, 95, 98, 100, 102, 105]
    times = [0.0]
    tcur = 0.0
    while True:
        dens = 18 + 30 * np.sin(np.pi * min(tcur / d, 1.0))
        tcur += g.exponential(1.0 / dens)
        if tcur >= d:
            break
        times.append(tcur)
    for k, t0 in enumerate(times):
        m = pent[g.integers(0, len(pent))]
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
    cnt = 16
    for k in range(cnt):
        t0 = k * d / cnt + (g.uniform(0, 0.012) if k else 0.0)
        ln = S(g.uniform(0.025, 0.045))
        tt = tvec(ln)
        f0, f1 = g.uniform(1200, 4000), g.uniform(1200, 4000)
        ph = sine_phase(glide(f0, f1, tt, ln / SR))
        y = (np.sin(ph) + 0.12 * np.sin(3 * ph)) * np.exp(-tt / 0.015)
        y = edge_fade(y, 0.0005, 0.004) * (1.0 if k == 0 else g.uniform(0.5, 0.9))
        th = ((0.35 if k % 2 else -0.35) + 1) * np.pi / 4
        s = S(t0)
        out[0, s:s + ln] += y * np.cos(th)
        out[1, s:s + ln] += y * np.sin(th)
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
    glass = (np.sin(2 * np.pi * mtof(98) * t) + 0.6 * np.sin(2 * np.pi * (mtof(105) + 1.3) * t)
             + 0.3 * np.sin(2 * np.pi * mtof(110) * t))
    glass *= (1 - np.exp(-t / 0.03)) * np.exp(-t / 0.9) * 0.22
    y = crack + crackle + glass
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
    calm = (np.sin(2 * np.pi * mtof(50) * t) + 0.6 * np.sin(2 * np.pi * mtof(57) * t)) * 0.06
    calm *= np.clip((t - 0.05) / 0.35, 0, 1) * np.exp(-np.maximum(t - 0.4, 0) / 0.45)
    return edge_fade(y + calm, 0.0004, 0.1), 0, 0.0, -12, 0.3


def sfx_thud(c, i):
    n = S(0.7)
    t = tvec(n)
    f = 48 + 22 * np.exp(-t / 0.03)
    y = np.sin(sine_phase(f)) * np.exp(-t / 0.2)
    y += band_noise(n, 60, 500, ("th", i)) * np.exp(-t / 0.03) * 0.4
    return edge_fade(y, 0.0008, 0.04), 0, 0.0, -12, 0.2


SFX = {
    "tick": sfx_tick, "pop": sfx_pop, "rise": sfx_rise, "whoosh": sfx_whoosh,
    "whoosh_small": sfx_whoosh_small, "chime": sfx_chime, "chime_low": sfx_chime_low,
    "soft_hit": sfx_soft_hit, "impact": sfx_impact, "blip": sfx_blip, "coin": sfx_coin,
    "lock": sfx_lock, "riser": sfx_riser, "glitch": sfx_glitch, "stamp": sfx_stamp,
    "clock": sfx_clock, "alert": sfx_alert, "cancel": sfx_cancel, "shimmer": sfx_shimmer,
    "digital": sfx_digital, "freeze": sfx_freeze, "sweep": sfx_sweep, "settle": sfx_settle,
    "thud": sfx_thud,
}
# music ducks under these (dB): transient cues get a short dip, long cues a held dip
DUCK = {"impact": 4.0, "chime": 3.5, "chime_low": 3.5, "soft_hit": 3.0, "stamp": 3.0,
        "alert": 3.5, "cancel": 3.0, "freeze": 3.5, "glitch": 3.0, "settle": 3.0,
        "thud": 3.0, "lock": 2.5, "riser": 3.0, "sweep": 3.0, "shimmer": 2.5}

SFX_TRIM_DB = 3.0  # global SFX level relative to the per-cue table
CUE_RENDERS = []  # (cue, first sample index, off, mono dry signal) for verification


def render_sfx():
    for i, c in enumerate(TL["cues"]):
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
    for c in TL["cues"]:
        depth = DUCK.get(c["type"])
        if not depth:
            continue
        tc = c["t"]
        if c["type"] == "riser":
            t_a, t_h, t_r = tc + c["len"] - 0.8, tc + c["len"] + 0.25, 0.7
        elif c["type"] in ("sweep", "shimmer"):
            t_a, t_h, t_r = tc, tc + c["len"], 0.6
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


def gate_curve():
    g = np.ones(NB)
    f = S(0.015)
    s0, s1 = S(DROP0), S(DROP1)
    g[s0:s1] = 0.0
    g[s0 - f:s0] = rc_ramp(f)[::-1]
    g[s1:s1 + f] = rc_ramp(f)
    return g


def master_fade():
    t = tvec(NB)
    g = np.ones(NB)
    t0, t1 = 63.4, DUR - 0.05
    m = t >= t0
    g[m] = np.clip((t1 - t[m]) / (t1 - t0), 0, 1) ** 1.6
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
    log("pad");        render_pad()
    log("sub/air");    render_sub_air()
    log("plucks");     render_plucks()
    log("keys");       render_keys()
    log("bass");       render_bass()
    log("drums");      render_drums()
    log("build fx");   render_build_fx()
    log("sfx");        render_sfx()

    t = tvec(NB)
    log("filters / dynamics")
    pad = tv_lowpass(pad_bus.x, pad_cutoff, 2048, 2) * pad_level(t)
    bass = tv_lowpass(bass_bus.x, bass_cutoff, 4096, 2)
    plk = tv_lowpass(pluck_bus.x, arp_cutoff, 1024, 2)
    gate = gate_curve()
    pad *= sidechain_curve(0.32) * gate
    bass *= sidechain_curve(0.45, 0.13) * gate
    plk *= gate
    keys = keys_bus.x.astype(np.float64)
    drums = drum_bus.x.astype(np.float64) * gate
    mfx = mfx_bus.x.astype(np.float64)

    hall_send.x += (pad * 0.32).astype(np.float32)
    log("reverbs / delay")
    ir_hall = freeverb_ir(0.86, 0.45, 4.5)
    ir_plate = freeverb_ir(0.62, 0.3, 2.0, predelay=0.008, lo=250, hi=9000)
    dly = convolve_full(fft_filter(delay_send.x, 300, 4500, 1), pingpong_ir(0.45, 0.42))
    hall_send.x += (dly * 0.25).astype(np.float32)
    hall_ret = convolve_stereo_ir(hall_send.x, ir_hall)
    plate_ret = convolve_stereo_ir(plate_send.x, ir_plate)
    sfx_ret = convolve_stereo_ir(sfx_hall.x, ir_hall)

    stems = dict(pad=pad, bass=bass, pluck=plk, keys=keys, drums=drums, mfx=mfx,
                 delay=dly * 1.2, hall=hall_ret * 0.95, plate=plate_ret * 1.6)
    music = sum(stems.values())
    music *= duck_curve()
    sfx = sfx_bus.x.astype(np.float64) + sfx_ret * 0.6
    fade = master_fade()
    music *= fade
    sfx *= fade
    music = fft_filter(music, 30, None, 3)[:, :N]
    sfx = fft_filter(sfx, 30, None, 3)[:, :N]
    # guarantee exact silence at the very end (filter tails)
    zf = S(0.05)
    music[:, -zf:] *= rc_ramp(zf)[::-1]
    sfx[:, -zf:] *= rc_ramp(zf)[::-1]

    log("master")
    mix = music + sfx
    L0 = lufs(mix)
    g = dbg(TARGET_LUFS - L0)
    music *= g
    sfx *= g
    mix = music + sfx
    ceil = CEIL_DB
    for _ in range(4):
        lg = limiter_gain(mix, ceil)
        out = mix * lg
        tp = true_peak_db(out)
        if tp <= TP_MAX - 0.1:
            break
        ceil -= (tp - (TP_MAX - 0.2))
    music *= lg
    sfx *= lg
    score = music + sfx
    info = dict(pre_lufs=L0, limiter_min_gain_db=20 * np.log10(lg.min()), ceil=ceil,
                stem_rms={k: 20 * np.log10(np.sqrt(np.mean(v[:, :N] ** 2)) * g + 1e-12) for k, v in stems.items()})
    return score, music, sfx, info


# ==========================================================================
#                               verification
# ==========================================================================
def onset_near(x, t, win=0.03):
    """time of the steepest level rise (1 ms) within +-win of t"""
    hop = 24  # 0.5 ms
    s0 = max(0, S(t - win) - 200)
    s1 = min(x.size, S(t + win) + 200)
    seg = np.abs(x[s0:s1])
    nb = seg.size // hop
    lev = 20 * np.log10(seg[: nb * hop].reshape(nb, hop).max(1) + 1e-9)
    rise = np.full(nb, -np.inf)
    rise[2:] = lev[2:] - lev[:-2]
    tb = (s0 + np.arange(nb) * hop) / SR
    m = (tb >= t - win) & (tb <= t + win)
    k = np.argmax(np.where(m, rise, -np.inf))
    # refine: first sample in that block region exceeding half the local peak
    a = s0 + max(0, (k - 2)) * hop
    b = s0 + (k + 1) * hop
    loc = np.abs(x[a:b + hop * 4])
    thr = 0.1 * loc.max()
    j = np.argmax(loc > thr)
    return (a + j) / SR


def verify(score, music, sfx, info):
    print("\n================ VERIFICATION ================")
    dur = score.shape[1] / SR
    print(f"duration: {dur:.6f} s ({score.shape[1]} samples @ {SR} Hz, stereo)")
    ok = np.isfinite(score).all()
    print(f"NaN/Inf: {'none' if ok else 'PRESENT'}")
    print(f"DC offset: L {score[0].mean():+.2e}  R {score[1].mean():+.2e}")
    pk = np.max(np.abs(score))
    print(f"sample peak: {20 * np.log10(pk):.2f} dBFS   clipped samples (|x|>=1): {int(np.sum(np.abs(score) >= 1.0))}")
    tp = true_peak_db(score)
    print(f"true peak (4x oversampled): {tp:.2f} dBTP")
    print(f"integrated loudness (BS.1770 K-weighted, gated): {lufs(score):.2f} LUFS")
    print(f"music stem: {lufs(music):.2f} LUFS   sfx stem: {lufs(sfx):.2f} LUFS")
    print(f"limiter max gain reduction: {-info['limiter_min_gain_db']:.2f} dB (ceiling {info['ceil']:.2f} dBFS)")
    print(f"end: last 50 ms peak {20 * np.log10(np.max(np.abs(score[:, -S(0.05):])) + 1e-12):.1f} dBFS, "
          f"final sample {score[:, -1]}")
    print("stem RMS (pre-limiter, dBFS):", {k: round(v, 1) for k, v in info["stem_rms"].items()})
    print("\nper-section RMS / peak (dBFS):")
    for name, s in zip(SEC_NAMES, SECTIONS):
        seg = score[:, S(s["from"]):S(s["to"])]
        r = 20 * np.log10(np.sqrt(np.mean(seg ** 2)) + 1e-12)
        p = 20 * np.log10(np.max(np.abs(seg)) + 1e-12)
        print(f"  {name:8s} {s['from']:5.1f}-{s['to']:5.1f}  RMS {r:6.1f}  peak {p:6.1f}")

    print("\ncue alignment.  iso = attack onset of the isolated dry cue render (first sample >10% of its peak,")
    print("from the designed transient on);  xc = normalised cross-correlation lag (pre-emphasised) of the first 40 ms")
    print("of the dry cue(s) at that time against the final sfx stem (after reverb, low cut, limiter), search +-30 ms:")
    sm = sfx.mean(0)
    mm = score.mean(0)
    W = S(0.03)
    rows = []
    for c, s0, off, y, _st, _pan in CUE_RENDERS:
        a = np.abs(y)
        k0 = off if c["type"] == "cancel" else max(0, off - S(0.005))
        on = k0 + int(np.argmax(a[k0:] > 0.1 * a[k0:].max()))
        iso = ((s0 + on) / SR - c["t"]) * 1000
        # template: every dry cue that shares this cue time, summed (e.g. impact + chime at 27.0)
        c0 = s0 + on
        tl = S(0.04)
        tmpl = np.zeros(tl)
        for c2, s2, o2, y2, _s2, _p2 in CUE_RENDERS:
            if abs(c2["t"] - c["t"]) < 0.001:
                a2 = c0 - s2
                part = y2[max(a2, 0):a2 + tl]
                tmpl[max(-a2, 0):max(-a2, 0) + part.size] += part[:tl - max(-a2, 0)]
        tmpl = np.diff(tmpl)
        seg = np.diff(sm[c0 - W:c0 + W + tmpl.size + 1])
        cc = np.correlate(seg, tmpl, mode="valid")
        # normalise by local energy so louder neighbours do not bias the peak
        e = np.sqrt(np.convolve(seg ** 2, np.ones(tmpl.size), mode="valid") + 1e-20)
        lag = (np.argmax(cc / e) - W) / SR * 1000 + iso
        # how far the cue stands above the music in the 60 ms after its onset
        a_, b_ = c0, c0 + S(0.06)
        pad_ = S(0.05)
        hs = fft_filter(sfx[:, a_ - pad_:b_ + pad_], 1000, None, 2)[:, pad_:-pad_]
        hm = fft_filter(music[:, a_ - pad_:b_ + pad_], 1000, None, 2)[:, pad_:-pad_]
        snr = 10 * np.log10(np.mean(hs ** 2) / (np.mean(hm ** 2) + 1e-20))
        rows.append((c, iso, lag, snr))
    for c, iso, l1, snr in rows:
        if "len" in c and c["type"] in ("rise", "riser", "whoosh", "sweep"):
            continue
        bad = max(abs(iso), abs(l1)) > 10
        print(f"  {c['t']:6.2f} {c['type']:12s} iso {iso:+6.2f} ms   xc sfx {l1:+6.2f} ms   sfx/music >1kHz, first 60 ms {snr:+5.1f} dB{'  <-- !' if bad else ''}")
    tr = [r for r in rows if not ("len" in r[0] and r[0]["type"] in ("rise", "riser", "whoosh", "sweep"))]
    allv = np.array([[r[1], r[2], r[3]] for r in tr])
    print(f"  => {len(tr)} transient cues: max |iso| {np.abs(allv[:, 0]).max():.2f} ms, max |xc sfx| {np.abs(allv[:, 1]).max():.2f} ms; "
          f"all within 10 ms: {bool(np.all(np.abs(allv[:, :2]) <= 10))}")
    print(f"  score == music + sfx (stems share the master gain/limiter): max |diff| {np.max(np.abs(score - music - sfx)):.1e}"
          " -> cue timing in the score is identical to the sfx stem")

    print("\nshaped cues (isolated dry render, 5 ms RMS envelope):")
    for c, s0, off, y, _st, _pan in CUE_RENDERS:
        if c["type"] not in ("rise", "riser", "whoosh", "sweep", "whoosh_small"):
            continue
        hop = 240
        nb = y.size // hop
        env = 20 * np.log10(np.sqrt((y[: nb * hop].reshape(nb, hop) ** 2).mean(1)) + 1e-9)
        t_start = (s0 + np.argmax(np.abs(y) > 1e-4 * np.abs(y).max())) / SR
        t_pk = s0 / SR + (np.argmax(env) + 0.5) * hop / SR
        nz = np.nonzero(np.abs(y) > 1e-4 * np.abs(y).max())[0]
        t_end = (s0 + nz[-1]) / SR
        L = c.get("len", 0.35)
        if c["type"] == "riser":
            tgt = f"end target {c['t'] + L:.3f}s -> end {t_end:.3f}s, peak {t_pk:.3f}s"
        elif c["type"] == "sweep":
            pan_note = "pan L->R across len"
            tgt = f"peak {t_pk:.3f}s (mid {c['t'] + 0.55 * L:.3f}s), {pan_note}"
        elif c["type"] == "whoosh_small":
            tgt = f"peak {t_pk:.3f}s (attack 20 ms)"
        else:
            tgt = f"peak target {c['t'] + L:.3f}s -> peak {t_pk:.3f}s"
        print(f"  {c['t']:6.2f} {c['type']:12s} start {t_start:.3f}s  {tgt}")
    # sweep pan check
    for c, s0, off, y, _st, _pan in CUE_RENDERS:
        if c["type"] == "sweep":
            L = S(c["len"])
            q = [_st[:, k * L // 4:(k + 1) * L // 4] for k in range(4)]
            bal = [10 * np.log10(np.mean(z[1] ** 2) / np.mean(z[0] ** 2)) for z in q]
            print(f"  sweep (dry) R/L balance by quarter of len (dB): {', '.join(f'{v:+.1f}' for v in bal)}")


def render_png(score, path):
    from PIL import Image, ImageDraw
    W, H = 1800, 1040
    img = Image.new("RGB", (W, H), (11, 11, 13))
    d = ImageDraw.Draw(img)
    x0, x1 = 60, W - 20
    pw = x1 - x0
    d.text((x0, 8), f"Yarrow score  |  {DUR}s  {BPM:.0f} BPM  |  waveform, log spectrogram 30 Hz-16 kHz, cue lane", fill=(201, 185, 154))
    # waveform
    wy0, wy1 = 30, 210
    mono = score.mean(0)
    cols = np.array_split(np.arange(mono.size), pw)
    mid = (wy0 + wy1) / 2
    for i, idx in enumerate(cols):
        seg = score[:, idx[0]:idx[-1] + 1]
        hi, lo = seg.max(), seg.min()
        r = np.sqrt(np.mean(seg ** 2))
        d.line([(x0 + i, mid - hi * (wy1 - wy0) / 2), (x0 + i, mid - lo * (wy1 - wy0) / 2)], fill=(110, 100, 85))
        d.line([(x0 + i, mid - r * (wy1 - wy0) / 2), (x0 + i, mid + r * (wy1 - wy0) / 2)], fill=(201, 185, 154))
    # spectrogram
    sy0, sy1 = 230, 880
    X, tf = stft(mono, 2048, 512)
    mag = 20 * np.log10(np.abs(X) + 1e-9)
    f = np.fft.rfftfreq(2048, 1 / SR)
    rows = sy1 - sy0
    fq = 30 * (16000 / 30) ** (1 - (np.arange(rows) + 0.5) / rows)
    fi = np.clip(np.searchsorted(f, fq), 1, f.size - 1)
    tcols = np.clip(((np.arange(pw) + 0.5) / pw * DUR * SR / 512 + 4).astype(int), 0, mag.shape[0] - 1)
    S2 = mag[tcols][:, fi].T
    vmax = np.percentile(S2, 99.7)
    v = np.clip((S2 - (vmax - 80)) / 80, 0, 1)
    stops = np.array([[0, 0, 0], [40, 15, 80], [140, 40, 110], [230, 110, 60], [250, 220, 150], [255, 255, 240]], float)
    pos = np.linspace(0, 1, len(stops))
    rgb = np.stack([np.interp(v, pos, stops[:, k]) for k in range(3)], -1).astype(np.uint8)
    img.paste(Image.fromarray(rgb), (x0, sy0))
    for hz in (50, 100, 200, 500, 1000, 2000, 5000, 10000):
        y = sy0 + rows * (1 - np.log(hz / 30) / np.log(16000 / 30))
        d.text((4, y - 6), f"{hz if hz < 1000 else str(hz // 1000) + 'k'}", fill=(150, 150, 150))
        d.line([(x0 - 6, y), (x0, y)], fill=(150, 150, 150))

    def X_(t):
        return x0 + t / DUR * pw
    # section lines
    for name, s in zip(SEC_NAMES, SECTIONS):
        x = X_(s["from"])
        d.line([(x, wy0), (x, sy1 + 120)], fill=(70, 70, 80))
        d.text((x + 3, sy1 + 100), name, fill=(200, 200, 200))
    for k in range(int(DUR) + 1):
        if k % 5 == 0:
            d.text((X_(k) - 6, sy1 + 135), f"{k}s", fill=(130, 130, 130))
    # cue lane
    cy = sy1 + 10
    palette = {}
    for c in TL["cues"]:
        col = palette.setdefault(c["type"], tuple(int(v) for v in (rng("col", c["type"]).integers(90, 255, 3))))
        x = X_(c["t"])
        d.line([(x, cy), (x, cy + 40)], fill=col)
        if "len" in c:
            d.line([(x, cy + 20), (X_(c["t"] + c["len"]), cy + 20)], fill=col, width=3)
    d.text((x0, cy + 45), "cues (lines; bars show len)", fill=(130, 130, 130))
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
        render_png(score, os.path.join(HERE, "score.png"))
        log("score.png written")


if __name__ == "__main__":
    main()
