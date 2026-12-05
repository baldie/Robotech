import math, os, random, struct, wave

SR = 44100
OUT = "assets/audio/placeholder"
random.seed(7)

def env(n, attack, decay, hold=0.0):
    a = max(1, int(attack * SR)); h = int(hold * SR); d = max(1, int(decay * SR))
    e = []
    for i in range(n):
        if i < a: e.append(i / a)
        elif i < a + h: e.append(1.0)
        else:
            t = (i - a - h) / d
            e.append(math.exp(-3.5 * t) if t < 1.6 else 0.0)
    return e

def lowpass(buf, cutoff):
    dt = 1.0 / SR
    rc = 1.0 / (2 * math.pi * cutoff)
    alpha = dt / (rc + dt)
    y = 0.0; out = []
    for x in buf:
        y = y + alpha * (x - y)
        out.append(y)
    return out

def normalise(buf, peak=0.82):
    m = max(1e-9, max(abs(v) for v in buf))
    return [v / m * peak for v in buf]

def write(name, buf):
    buf = normalise(buf)
    # 4 ms fades so nothing clicks
    f = int(0.004 * SR)
    for i in range(min(f, len(buf))):
        buf[i] *= i / f
        buf[-1 - i] *= i / f
    path = os.path.join(OUT, name + ".wav")
    w = wave.open(path, "w")
    w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
    w.writeframes(b"".join(struct.pack("<h", int(max(-1, min(1, v)) * 32767)) for v in buf))
    w.close()
    print("  " + name + ".wav  %.1f s" % (len(buf) / SR))

# --- engine loop: seamless, so every partial completes whole cycles in 2.0 s
dur = 2.0; n = int(dur * SR)
buf = []
for i in range(n):
    t = i / SR
    v = 0.0
    for freq, amp in ((45.0, 0.55), (67.5, 0.3), (90.0, 0.22), (135.0, 0.12), (181.0, 0.07)):
        v += amp * math.sin(2 * math.pi * freq * t)
    v *= 1.0 + 0.06 * math.sin(2 * math.pi * 1.5 * t)
    buf.append(v)
noise = lowpass([random.uniform(-1, 1) for _ in range(n)], 700)
buf = [buf[i] * 0.8 + noise[i] * 0.5 for i in range(n)]
write("engine-loop", buf)

# --- boost: pitch sweep plus opening noise
dur = 1.3; n = int(dur * SR); e = env(n, 0.05, 0.9, 0.15)
tone = []
for i in range(n):
    t = i / SR
    f = 110 + 260 * (t / dur) ** 0.6
    tone.append(math.sin(2 * math.pi * f * t) * 0.6 + math.sin(2 * math.pi * f * 1.5 * t) * 0.25)
nz = [random.uniform(-1, 1) for _ in range(n)]
sweep = []
y = 0.0
for i, x in enumerate(nz):
    cut = 400 + 5200 * (i / n)
    alpha = (1.0 / SR) / (1.0 / (2 * math.pi * cut) + 1.0 / SR)
    y = y + alpha * (x - y)
    sweep.append(y)
write("boost", [(tone[i] + sweep[i] * 1.1) * e[i] for i in range(n)])

# --- radar ping: blip with a tail
dur = 0.9; n = int(dur * SR)
buf = [0.0] * n
for k, (delay, amp) in enumerate(((0.0, 1.0), (0.22, 0.34), (0.44, 0.12))):
    start = int(delay * SR); ln = int(0.3 * SR)
    e = env(ln, 0.002, 0.14)
    for i in range(ln):
        if start + i >= n: break
        t = i / SR
        f = 1180 - 90 * (i / ln)
        buf[start + i] += amp * e[i] * math.sin(2 * math.pi * f * t)
write("radar-ping", buf)

# --- target lock: two rising beeps
dur = 0.34; n = int(dur * SR)
buf = [0.0] * n
for start_s, freq in ((0.0, 880.0), (0.14, 1320.0)):
    start = int(start_s * SR); ln = int(0.1 * SR); e = env(ln, 0.003, 0.05)
    for i in range(ln):
        if start + i >= n: break
        buf[start + i] += e[i] * (math.sin(2 * math.pi * freq * i / SR) * 0.8
                                  + math.sin(4 * math.pi * freq * i / SR) * 0.2)
write("target-lock", buf)

# --- catapult: steam release into a heavy shove
dur = 1.5; n = int(dur * SR)
thump = []
for i in range(n):
    t = i / SR
    f = 130 * math.exp(-4.0 * t) + 32
    thump.append(math.sin(2 * math.pi * f * t))
te = env(n, 0.004, 0.55)
hiss = lowpass([random.uniform(-1, 1) for _ in range(n)], 2600)
he = env(n, 0.02, 1.1, 0.12)
write("catapult", [thump[i] * te[i] * 1.0 + hiss[i] * he[i] * 0.55 for i in range(n)])

# --- door slam: impact plus metal ring
dur = 1.8; n = int(dur * SR)
imp = [math.sin(2 * math.pi * (85 * math.exp(-6 * (i / SR)) + 28) * (i / SR)) for i in range(n)]
ie = env(n, 0.002, 0.3)
ring = [0.0] * n
for freq, amp, dec in ((317.0, 0.5, 1.2), (523.0, 0.32, 0.9), (941.0, 0.18, 0.6)):
    for i in range(n):
        t = i / SR
        ring[i] += amp * math.sin(2 * math.pi * freq * t) * math.exp(-t / dec)
re_ = env(n, 0.004, 1.6)
write("door-slam", [imp[i] * ie[i] * 1.2 + ring[i] * re_[i] * 0.45 for i in range(n)])

# --- hull graze: scraped metal
dur = 0.7; n = int(dur * SR)
nz = lowpass([random.uniform(-1, 1) for _ in range(n)], 3400)
e = env(n, 0.006, 0.4)
tone = [math.sin(2 * math.pi * (240 + 120 * math.sin(2 * math.pi * 7 * i / SR)) * i / SR)
        for i in range(n)]
write("hull-graze", [nz[i] * e[i] * 0.9 + tone[i] * e[i] * 0.25 for i in range(n)])
