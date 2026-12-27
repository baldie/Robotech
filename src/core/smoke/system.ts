/**
 * Soft smoke and fire (#402): a fixed pool of puffs, the emitters that feed it,
 * and the sprites render/smokeView draws from it, sorted far to near. Engine-free.
 *
 * Every puff's motion is a function of its birth and its age, never stepped,
 * so a frame is the same whatever the frame rate and a column can be laid down
 * already full (`prewarm`). A puff is born small at its source, grows, rises
 * (or rides a column's path), drifts with the wind, turns slowly and fades out.
 *
 * The pool is allocated once: a free list of slots, taken at birth and given
 * back at death, so nothing is allocated per frame. Each emitter has its own
 * cap on live puffs, and the pool's capacity is a hard cap over them all.
 *
 * Time is in seconds on the caller's clock (it need only be monotonic).
 */

export interface SmokeSpec {
	/** Seconds a puff lives, least and most. A puff on a path lives the path's time instead. */
	readonly life: readonly [number, number];
	/** Radius (m) at birth and at death; a path's own radii replace these. */
	readonly size: readonly [number, number];
	/** Each puff's size is scaled by a random factor in this range. */
	readonly sizeJitter: readonly [number, number];
	/** Metres a second it rises at birth, slowing as `drag` takes it. */
	readonly rise: number;
	/** Metres a second of random push in any direction at birth. */
	readonly scatter: number;
	/** Seconds for the birth speed to fall to 1/e. */
	readonly drag: number;
	/** Metres from the source a puff may be born. */
	readonly spread: number;
	/** The wind, metres a second, x and z: every puff drifts with it all its life. */
	readonly wind: readonly [number, number];
	/** The most it turns, radians a second, either way. */
	readonly spin: number;
	/** Opacity at its densest (0-1). For a flame, its brightness. */
	readonly alpha: number;
	/** Share of its life spent fading in, and the share at which it starts fading out. */
	readonly fadeIn: number;
	readonly fadeOut: number;
	/** How dark (0 its look's lit colour, 1 its darkest) at birth and at death. */
	readonly tone: readonly [number, number];
	/** A flame: drawn added on (it glows), not laid over. */
	readonly flame: boolean;
	/** It widens at one pace all its life (#3238), so a trail of them is a cone. Absent: fast, then slowly. */
	readonly even?: true;
}

/** A point on a column's path: where, how wide, how dark, and when a puff gets there. */
export interface Knot {
	readonly x: number;
	readonly y: number;
	readonly z: number;
	readonly r: number;
	readonly tone: number;
	/** Seconds after birth. */
	readonly t: number;
}

/** Where a column's puffs spread at its head: wide, flat, `ry` tall. */
export interface SheetSpot {
	readonly x: number;
	readonly y: number;
	readonly z: number;
	readonly rx: number;
	readonly ry: number;
	readonly tone: number;
}

/**
 * A column's path: its puffs climb the knots (the stem), then each spreads out
 * to one of the sheet's spots over `spreadTime` and fades there.
 */
export interface SmokePath {
	readonly knots: readonly Knot[];
	readonly sheet: readonly SheetSpot[];
	readonly spreadTime: number;
	/** How far (share of its radius) a puff strays either side of the path. */
	readonly stray: number;
}

export interface Emitter {
	readonly id: number;
	readonly spec: SmokeSpec;
	/** Where it is: a steady source stays put, a trail is moved by `trail`. */
	x: number;
	y: number;
	z: number;
	/** Puffs a second, for a steady source; 0 for a trail. */
	readonly rate: number;
	/** A trail lays a puff each time its source is this far (m) from the last; 0 for a steady source. */
	readonly spacing: number;
	/** Its live puffs: never more than this. */
	readonly cap: number;
	live: number;
	/** Whether it is emitting. Off, its puffs still finish their lives. */
	on: boolean;
	readonly path: SmokePath | null;
	/** Fractional puffs owed (steady). */
	carry: number;
	/** Where its last puff was laid (trail). */
	last: { x: number; y: number; z: number } | null;
}

/** Fields per puff in the pool. */
const F = 15;
const X = 0,
	Y = 1,
	Z = 2,
	VX = 3,
	VY = 4,
	VZ = 5,
	BORN = 6,
	LIFE = 7,
	SEED = 8,
	EMITTER = 9,
	BRANCH = 10,
	SCALE = 11,
	OX = 12,
	OZ = 13,
	SPIN = 14;

export interface SmokeSystem {
	/** The hard cap over every emitter. */
	readonly capacity: number;
	readonly data: Float64Array;
	/** Free slots, a stack: `free[0..freeCount)`. */
	readonly free: Int32Array;
	freeCount: number;
	/** Live slots, packed: `live[0..liveCount)`. */
	readonly live: Int32Array;
	liveCount: number;
	readonly emitters: Emitter[];
	readonly rnd: () => number;
	/** Births, ever: what the pool has reused its slots for. */
	births: number;
	/** Scratch for the sort and the budget. */
	readonly keys: Float64Array;
	readonly keep: Float32Array;
}

/** Floats per sprite: the instance layout render/smokeView reads (its world0..world3). */
export const SPRITE_STRIDE = 16;

/**
 * One puff as drawn: centre, radius, opacity, tone, turn, seed, squash (its
 * height over its width), flame (0 or 1), and its age (0-1).
 */
export interface Sprite {
	x: number;
	y: number;
	z: number;
	radius: number;
	alpha: number;
	tone: number;
	rotation: number;
	seed: number;
	squash: number;
	flame: number;
	age: number;
}

export const newSprite = (): Sprite => ({
	x: 0,
	y: 0,
	z: 0,
	radius: 0,
	alpha: 0,
	tone: 0,
	rotation: 0,
	seed: 0,
	squash: 1,
	flame: 0,
	age: 0
});

export function createSmokeSystem(capacity: number, rnd: () => number): SmokeSystem {
	// The sort packs a puff's index into 10 bits.
	if (capacity > 1024) throw new Error(`smoke pool of ${capacity}: at most 1024`);
	const free = new Int32Array(capacity);
	// Lowest slot on top, so slots are taken in order.
	for (let i = 0; i < capacity; i++) free[i] = capacity - 1 - i;
	return {
		capacity,
		data: new Float64Array(capacity * F),
		free,
		freeCount: capacity,
		live: new Int32Array(capacity),
		liveCount: 0,
		emitters: [],
		rnd,
		births: 0,
		keys: new Float64Array(capacity),
		keep: new Float32Array(capacity)
	};
}

export interface EmitterOptions {
	readonly at: { readonly x: number; readonly y: number; readonly z: number };
	/** Puffs a second (steady). */
	readonly rate?: number;
	/** Metres between puffs (trail). */
	readonly spacing?: number;
	readonly cap: number;
	readonly path?: SmokePath;
	readonly on?: boolean;
}

export function addEmitter(sys: SmokeSystem, spec: SmokeSpec, o: EmitterOptions): Emitter {
	const e: Emitter = {
		id: sys.emitters.length,
		spec,
		x: o.at.x,
		y: o.at.y,
		z: o.at.z,
		rate: o.rate ?? 0,
		spacing: o.spacing ?? 0,
		cap: o.cap,
		live: 0,
		on: o.on ?? true,
		path: o.path ?? null,
		carry: 0,
		last: null
	};
	sys.emitters.push(e);
	return e;
}

/** How long a puff from this emitter lives. */
export function lifeOf(e: Emitter, rnd: () => number): number {
	if (e.path) return pathTime(e.path);
	const [a, b] = e.spec.life;
	return a + (b - a) * rnd();
}

/** A column's whole time: up the stem and out into the sheet. */
export const pathTime = (p: SmokePath): number => p.knots[p.knots.length - 1]!.t + p.spreadTime;

/** The steady rate that keeps about `share` of the cap alive. */
export const steadyRate = (cap: number, life: number, share = 0.95): number => (cap * share) / life;

/**
 * A puff from `e`, born at `born` (seconds). Returns its slot, or -1 when the
 * emitter or the pool is full: the caps are hard.
 */
export function spawn(sys: SmokeSystem, e: Emitter, born: number): number {
	if (e.live >= e.cap || sys.freeCount === 0) return -1;
	const slot = sys.free[--sys.freeCount]!;
	sys.live[sys.liveCount++] = slot;
	e.live++;
	sys.births++;
	const { rnd } = sys;
	const s = e.spec;
	const d = sys.data;
	const o = slot * F;
	// A random point in a disc, and a random push.
	const a = rnd() * Math.PI * 2,
		r = Math.sqrt(rnd()) * s.spread;
	d[o + X] = e.x + Math.cos(a) * r;
	d[o + Y] = e.y;
	d[o + Z] = e.z + Math.sin(a) * r;
	const b = rnd() * Math.PI * 2,
		push = rnd() * s.scatter;
	d[o + VX] = Math.cos(b) * push;
	d[o + VY] = s.rise + (rnd() - 0.5) * s.scatter;
	d[o + VZ] = Math.sin(b) * push;
	d[o + BORN] = born;
	d[o + LIFE] = lifeOf(e, rnd);
	d[o + SEED] = rnd() * Math.PI * 2;
	d[o + EMITTER] = e.id;
	d[o + BRANCH] = e.path ? Math.floor(rnd() * e.path.sheet.length) : 0;
	d[o + SCALE] = s.sizeJitter[0] + (s.sizeJitter[1] - s.sizeJitter[0]) * rnd();
	// Off the path: a random direction across it.
	const c = rnd() * Math.PI * 2,
		k = Math.sqrt(rnd());
	d[o + OX] = Math.cos(c) * k;
	d[o + OZ] = Math.sin(c) * k;
	d[o + SPIN] = (rnd() * 2 - 1) * s.spin;
	return slot;
}

/** Lets the dead go: their slots go back on the free list. */
export function sweep(sys: SmokeSystem, now: number): void {
	const d = sys.data;
	for (let i = sys.liveCount - 1; i >= 0; i--) {
		const slot = sys.live[i]!;
		const o = slot * F;
		if (now - d[o + BORN]! < d[o + LIFE]!) continue;
		sys.emitters[d[o + EMITTER]!]!.live--;
		sys.live[i] = sys.live[--sys.liveCount]!;
		sys.free[sys.freeCount++] = slot;
	}
}

/** A step of `dt` seconds ending at `now`: the dead let go, each steady source's puffs born on time. */
export function stepSmoke(sys: SmokeSystem, now: number, dt: number): void {
	sweep(sys, now);
	for (const e of sys.emitters) {
		if (!e.on || e.rate <= 0) continue;
		e.carry += e.rate * dt;
		// Each owed puff born when it was due, so a long frame lays them out along the column.
		while (e.carry >= 1) {
			e.carry -= 1;
			const born = now - e.carry / e.rate;
			if (spawn(sys, e, born) < 0) {
				e.carry = Math.min(e.carry, 1);
				break;
			}
		}
	}
}

/** Fills a steady source as if it had been burning a whole life already. */
export function prewarm(sys: SmokeSystem, e: Emitter, now: number): void {
	if (e.rate <= 0) return;
	const life = e.path ? pathTime(e.path) : e.spec.life[1];
	for (let t = life - 1 / e.rate; t > 0; t -= 1 / e.rate) {
		if (spawn(sys, e, now - t) < 0) break;
	}
	sweep(sys, now);
}

/**
 * A moving source's trail (#390's wounded intruder): a puff each time `at` is
 * `spacing` from the last. Call it every frame while the source smokes; stop
 * and the puffs already laid finish their lives.
 */
export function trail(
	sys: SmokeSystem,
	e: Emitter,
	at: { readonly x: number; readonly y: number; readonly z: number },
	now: number
): boolean {
	e.x = at.x;
	e.y = at.y;
	e.z = at.z;
	const l = e.last;
	if (l && Math.hypot(at.x - l.x, at.y - l.y, at.z - l.z) < e.spacing) return false;
	if (spawn(sys, e, now) < 0) return false;
	e.last = { x: at.x, y: at.y, z: at.z };
	return true;
}

const smoothstep = (a: number, b: number, x: number) => {
	const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
	return t * t * (3 - 2 * t);
};

/** Opacity at age `a` (0-1): in over `fadeIn`, held, out from `fadeOut`. */
export function fadeAt(s: SmokeSpec, a: number): number {
	return smoothstep(0, s.fadeIn, a) * (1 - smoothstep(s.fadeOut, 1, a));
}

/** Radius share at age `a` (0-1): it billows fast, then slowly. */
export const growAt = (a: number): number => 1 - (1 - a) * (1 - a);

/** Where a puff on `path` is `t` seconds after birth, and how wide, flat and dark. */
function onPath(path: SmokePath, t: number, branch: number, out: Sprite): void {
	const k = path.knots;
	const head = k[k.length - 1]!;
	if (t < head.t) {
		let i = 0;
		while (i < k.length - 2 && k[i + 1]!.t <= t) i++;
		const a = k[i]!,
			b = k[i + 1]!;
		const u = (t - a.t) / Math.max(1e-6, b.t - a.t);
		out.x = a.x + (b.x - a.x) * u;
		out.y = a.y + (b.y - a.y) * u;
		out.z = a.z + (b.z - a.z) * u;
		out.radius = a.r + (b.r - a.r) * u;
		out.tone = a.tone + (b.tone - a.tone) * u;
		out.squash = 1;
		return;
	}
	const s = path.sheet[branch] ?? path.sheet[0];
	if (!s) {
		out.x = head.x;
		out.y = head.y;
		out.z = head.z;
		out.radius = head.r;
		out.tone = head.tone;
		out.squash = 1;
		return;
	}
	const u = smoothstep(0, 1, Math.min(1, (t - head.t) / path.spreadTime));
	out.x = head.x + (s.x - head.x) * u;
	out.y = head.y + (s.y - head.y) * u;
	out.z = head.z + (s.z - head.z) * u;
	out.radius = head.r + (s.rx - head.r) * u;
	out.tone = head.tone + (s.tone - head.tone) * u;
	out.squash = 1 + (s.ry / s.rx - 1) * u;
}

/** Puff `slot` as drawn at `now`. */
export function sample(sys: SmokeSystem, slot: number, now: number, out: Sprite): Sprite {
	const d = sys.data;
	const o = slot * F;
	const e = sys.emitters[d[o + EMITTER]!]!;
	const s = e.spec;
	const t = Math.max(0, now - d[o + BORN]!);
	const life = d[o + LIFE]!;
	const a = Math.min(1, t / life);
	const seed = d[o + SEED]!;
	const scale = d[o + SCALE]!;
	if (e.path) {
		onPath(e.path, t, d[o + BRANCH]!, out);
		const r = out.radius;
		// Off the path a little, and churning round it.
		const stray = e.path.stray * r * (1 - 0.6 * (out.squash < 1 ? 1 - out.squash : 0));
		out.x += d[o + OX]! * stray + Math.sin(t * 0.9 + seed) * 0.12 * r;
		out.z += d[o + OZ]! * stray + Math.cos(t * 0.7 + seed * 1.7) * 0.12 * r;
		out.y += Math.sin(t * 0.6 + seed * 2.3) * 0.06 * r;
		out.radius = r * scale;
	} else {
		// The birth push dies away over `drag`; the rise goes on at a fifth of it.
		const k = s.drag * (1 - Math.exp(-t / s.drag));
		out.x = d[o + X]! + d[o + VX]! * k;
		out.y = d[o + Y]! + d[o + VY]! * k + s.rise * 0.2 * t;
		out.z = d[o + Z]! + d[o + VZ]! * k;
		out.radius = (s.size[0] + (s.size[1] - s.size[0]) * (s.even ? a : growAt(a))) * scale;
		out.tone = s.tone[0] + (s.tone[1] - s.tone[0]) * a;
		out.squash = 1;
	}
	out.x += s.wind[0] * t;
	out.z += s.wind[1] * t;
	out.alpha = s.alpha * fadeAt(s, a);
	out.rotation = seed + d[o + SPIN]! * t;
	out.seed = seed;
	out.flame = s.flame ? 1 : 0;
	out.age = a;
	return out;
}

const scratch = newSprite();

/** Screens of smoke overdraw allowed a frame (`writeSprites`' budget): on a phone, fewer. */
export const OVERDRAW_BUDGET = { desktop: 4, lowPower: 2.5 } as const;

type V3 = { readonly x: number; readonly y: number; readonly z: number };

/** How the eye sees: where it looks (a unit vector), its vertical field of view (radians) and aspect. */
export interface SmokeEye {
	readonly at: V3;
	readonly look: V3;
	readonly fov: number;
	readonly aspect: number;
}

/**
 * The near fade render/smokeView's shader applies: a puff fades out as the eye
 * comes within NEAR_FADE[1] of its radius, gone at NEAR_FADE[0]. It keeps a
 * column the eye flies into from piling up layer on layer of overdraw.
 */
export const NEAR_FADE = [1.2, 3] as const;
export function nearFade(distance: number, radius: number): number {
	return smoothstep(NEAR_FADE[0] * radius, NEAR_FADE[1] * radius, distance);
}

/**
 * The share of the screen a puff covers from `eye` (1 = the whole screen):
 * 0 behind the eye, off to the side, or faded out near it.
 */
export function coverage(p: Sprite, eye: SmokeEye): number {
	const dx = p.x - eye.at.x,
		dy = p.y - eye.at.y,
		dz = p.z - eye.at.z;
	const d = Math.hypot(dx, dy, dz);
	const depth = dx * eye.look.x + dy * eye.look.y + dz * eye.look.z;
	if (depth <= p.radius * 0.2 || p.alpha <= 0.003 || nearFade(d, p.radius) <= 0.003) return 0;
	const half = Math.tan(eye.fov / 2);
	// Off the screen to the side: nothing.
	const side = Math.sqrt(Math.max(0, d * d - depth * depth)) / depth / half;
	const r = p.radius / depth / half;
	if (side - r > Math.max(1, eye.aspect) * 1.2) return 0;
	// In half-heights squared, over the screen's 4 x aspect of them; clipped to the screen.
	return Math.min((Math.PI * r * r * p.squash) / (4 * eye.aspect), 1);
}

/**
 * Every live puff at `now` into `out` (SPRITE_STRIDE floats each), farthest
 * from the eye first, so laid-over puffs blend in order. Returns how many.
 *
 * `budget` caps the overdraw, in screens: counting from the eye outward, the
 * puffs past it fade and then are left out. They are the ones behind several
 * layers already, so it shows least there, and the GPU never fills more than
 * about `budget + 2` screens of smoke, however deep the eye is in a column.
 */
export function writeSprites(
	sys: SmokeSystem,
	now: number,
	eye: SmokeEye | V3,
	out: Float32Array,
	budget = Infinity,
	/** How much of a puff's opacity to keep, 0 to 1 (#3238): what must be seen through it. Absent: all. */
	thin?: (p: Sprite) => number
): number {
	const at = 'at' in eye ? eye.at : eye;
	const view = 'at' in eye ? eye : null;
	const n = Math.min(sys.liveCount, Math.floor(out.length / SPRITE_STRIDE));
	const keys = sys.keys;
	// Key: the squared distance, whole metres, with the live index in the low bits.
	for (let i = 0; i < n; i++) {
		const p = sample(sys, sys.live[i]!, now, scratch);
		const d2 = (p.x - at.x) ** 2 + (p.y - at.y) ** 2 + (p.z - at.z) ** 2;
		keys[i] = Math.floor(Math.min(d2, 4e9)) * 1024 + i;
	}
	const sorted = keys.subarray(0, n).sort();
	// Near to far: how much each may show under the budget.
	const keep = sys.keep;
	let covered = 0;
	for (let j = 0; j < n; j++) {
		if (!view || budget === Infinity) {
			keep[j] = 1;
			continue;
		}
		const p = sample(sys, sys.live[sorted[j]! % 1024]!, now, scratch);
		const share = 1 - smoothstep(budget, budget + 1, covered);
		keep[j] = share;
		// A faded puff still costs its whole fill.
		if (share > 0.003) covered += coverage(p, view);
	}
	let w = 0;
	for (let j = n - 1; j >= 0; j--) {
		if (keep[j]! <= 0.003) continue;
		const i = sorted[j]! % 1024;
		const p = sample(sys, sys.live[i]!, now, scratch);
		const o = w++ * SPRITE_STRIDE;
		out[o] = p.x;
		out[o + 1] = p.y;
		out[o + 2] = p.z;
		out[o + 3] = p.radius;
		out[o + 4] = p.alpha * keep[j]! * (thin ? thin(p) : 1);
		out[o + 5] = p.tone;
		out[o + 6] = p.rotation;
		out[o + 7] = p.seed;
		out[o + 8] = p.squash;
		out[o + 9] = p.flame;
		out[o + 10] = p.age;
		out[o + 11] = 0;
		out[o + 12] = 0;
		out[o + 13] = 0;
		out[o + 14] = 0;
		out[o + 15] = 0;
	}
	return w;
}

/**
 * Overdraw: how many screens' worth of pixels the drawn puffs cover from `eye`
 * under `budget` (Infinity: no budget). The GPU's fill for the smoke is about
 * this many screens of a cheap, textureless fragment.
 */
export function overdraw(sys: SmokeSystem, now: number, eye: SmokeEye, budget = Infinity): number {
	const out = new Float32Array(sys.capacity * SPRITE_STRIDE);
	const n = writeSprites(sys, now, eye, out, budget);
	let covered = 0;
	const p = newSprite();
	for (let j = 0; j < n; j++) {
		const o = j * SPRITE_STRIDE;
		p.x = out[o]!;
		p.y = out[o + 1]!;
		p.z = out[o + 2]!;
		p.radius = out[o + 3]!;
		p.alpha = out[o + 4]!;
		p.squash = out[o + 8]!;
		covered += coverage(p, eye);
	}
	return covered;
}
