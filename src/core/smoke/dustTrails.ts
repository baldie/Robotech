/**
 * Dust trails (#3238, Experimental): the tail a fast Cyclone drags over Earth's
 * dry ground, and the Invid's own, on the soft smoke system (#402).
 *
 * David: "the oldest dust should start small and then grow as it dissipates,
 * the result should be a large cone of dust behind the cyclone". So a puff is
 * born small at the back wheel, widens at one pace all its life (`even`) and
 * fades as it does; the tail is as long as its speed and wide at the far end.
 *
 * - **Where:** sand and bare concrete only (`dustGround`): none on grass, on a
 *   paved street, in the mesa's tunnel, or off the ground.
 * - **How much:** by speed (`dustDrive`): nothing at a walk, more and taller up to flat out.
 * - **A wave far off:** one or two big puffs an Invid, so their trails can be
 *   counted before they can be seen themselves, up from the moment they set out;
 *   the nearest few get a real trail.
 * - **What it hides:** nothing. `dustClear` thins whatever lies between the eye
 *   and an Invid near by, and no Invid's eyes ever ask about dust.
 *
 * View only: render/city/dustView reads the run and draws this; nothing here
 * changes it. Engine-free, on a seeded stream and the caller's clock.
 *
 * Taste call (pacing): every number a guess, not yet seen by David.
 */
import type { CityLayout } from '../city/layout';
import { landTop, RINGS, outwards } from '../earth/land';
import { tunnelAt } from '../earth/passage';
import type { Vec3 } from '../math';
import {
	addEmitter,
	createSmokeSystem,
	spawn,
	stepSmoke,
	type Emitter,
	type SmokeSpec,
	type SmokeSystem,
	type Sprite
} from './system';

/** `slide`: thrown off the side of a Cyclone sliding round (#3587); `land`: kicked up at Cyclone armour's feet on touchdown (#3695). */
export type DustKind = 'cyclone' | 'slide' | 'land' | 'near' | 'far';

export const DUST_TRAILS = {
	/** Live puffs at most, by what raised them: two triangles each, all in one pool and one draw. */
	puffs: {
		desktop: { cyclone: 84, near: 24, far: 24 },
		lowPower: { cyclone: 28, near: 8, far: 18 }
	},
	/** Speeds (m/s): nothing up to the first, the most from the second. */
	speed: { cyclone: [8, 50], invid: [5.5, 13] },
	/** How many Invid have a trail of their own, the nearest, and none further off than this (m). */
	trails: { desktop: 3, lowPower: 1, within: 130 },
	/** Big puffs a second from each of the others: one or two in the air at once, so the biggest wave (16, #3417) has room for all. */
	farRate: 0.3,
	/** An Invid first met far off has walked a while already: puffs this old (s) hang behind it. */
	walked: { desktop: [2], lowPower: [2] },
	/** Further over the ground than this (m), nothing is raised. */
	low: 0.6,
	/** An Invid nearer the eye than this (m) is seen through the dust, which keeps this share of itself in the way. */
	clear: { within: 110, keep: 0.1, feather: 2 },
	/** Small puff kicked up at Cyclone armour's feet on jump landing (#3695): count [min, max] by impact strength and ring radius (m). */
	land: { desktop: [4, 6] as const, lowPower: [3, 4] as const, radius: 0.32 }
} as const;

/** Steps of speed a tail has its own size for. */
const BANDS = 5;

const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const ramp = (v: number, a: number, b: number) => Math.min(1, Math.max(0, (v - a) / (b - a)));

/** A puff raised by `kind`, `k` (0 to 1) of the way to flat out. */
export function dustSpec(kind: DustKind, k: number): SmokeSpec {
	const far = kind === 'far';
	const land = kind === 'land';
	const life = { cyclone: 3.2, slide: 2, land: mix(0.45, 0.72, k), near: 2.4, far: 4.6 }[kind];
	const end = {
		cyclone: mix(2.6, 10, k),
		slide: mix(3, 6.5, k),
		land: mix(0.58, 0.98, k),
		near: mix(1.2, 2.8, k),
		far: mix(4, 5.4, k)
	}[kind];
	return {
		life: [life * 0.88, life],
		size: [{ cyclone: 0.4, slide: 1, land: 0.18, near: 0.4, far: 2 }[kind], end],
		sizeJitter: [0.8, 1.15],
		// Its middle climbs slower than it widens, so it stays on the ground; a far
		// one stands up tall, over the Invid under it.
		rise: land ? mix(0.32, 0.55, k) : ((far ? 1.1 : 0.35) * end) / life,
		scatter: land ? mix(0.45, 0.75, k) : far ? 0.3 : (0.45 * end) / life,
		drag: land ? 0.45 : 6,
		spread: land ? 0.08 : far ? 0.8 : 0.12,
		wind: [0.35, 0.14],
		spin: 0.35,
		alpha: { cyclone: 0.2, slide: 0.3, land: mix(0.24, 0.32, k), near: 0.2, far: 0.4 }[kind],
		fadeIn: land ? 0.04 : 0.05,
		fadeOut: far ? 0.45 : land ? 0.35 : 0.2,
		tone: [0.15, 0],
		flame: false,
		even: true
	};
}

/** Puffs the one pool holds on this tier. */
export function dustTrailPuffs(lowPower: boolean): number {
	const { cyclone, near, far } = DUST_TRAILS.puffs[lowPower ? 'lowPower' : 'desktop'];
	return cyclone + near + far;
}

/** 0 to 1: how hard something of `kind` going `speed` (m/s) raises dust. */
export function dustDrive(kind: DustKind, speed: number): number {
	const [from, full] =
		DUST_TRAILS.speed[kind === 'cyclone' || kind === 'slide' ? 'cyclone' : 'invid'];
	return ramp(Math.abs(speed), from, full);
}

/** Whether `at` is on a street's paving, on plan. */
export function onStreet(layout: Pick<CityLayout, 'streets'>, { x, z }: Vec3): boolean {
	return layout.streets.some((s) => {
		const [along, across] = s.axis === 'x' ? [x, z] : [z, x];
		return Math.abs(across - s.at) < s.width / 2 && along > s.from && along < s.to;
	});
}

/**
 * 0 to 1: how dusty the ground under `at` is. The land's rings wander as they
 * are drawn (render/city/land), so it starts where the last of the green has
 * given out and is all there by the sand. The storm needs no word here: its air
 * hides what is in it as it hides everything (render/sky/stormAir).
 */
export function dustGround(layout: Pick<CityLayout, 'land' | 'streets'>, at: Vec3): number {
	const { x, z } = at;
	if (!layout.land) return 0;
	const bare = ramp(outwards(x, z), RINGS.green[1], RINGS.sand[0]);
	if (bare <= 0 || tunnelAt(x, z)) return 0;
	if (onStreet(layout, at)) return 0;
	if (at.y - landTop(layout, x, z) > DUST_TRAILS.low) return 0;
	return bare;
}

/** Something that may raise dust this frame. */
export interface DustSource {
	/** Its own, for as long as it is about. */
	readonly id: string | number;
	/** Where it touches the ground: the back wheel, or under an Invid. */
	readonly at: Vec3;
	/** m/s. */
	readonly speed: number;
	readonly cyclone?: true;
	/** Raised all along its side (#3587), this far either way of `at` (m). Absent: at one spot. */
	readonly side?: { readonly x: number; readonly z: number };
}

export interface DustTrails {
	readonly system: SmokeSystem;
	readonly capacity: number;
	/** `dt` seconds on, to `now`, seen from `eye`. */
	step(now: number, dt: number, sources: readonly DustSource[], eye: Vec3): void;
	/** Small puff kicked up at Cyclone armour's feet on touchdown (#3695), `strength` 0..1. */
	burst(now: number, at: Vec3, strength: number): void;
	/** One small puff where a rider's knee drags (#4085). */
	scuff(now: number, at: Vec3): void;
	/** Whether any is in the air. */
	readonly busy: boolean;
	/** A new run: all of it gone. */
	reset(): void;
}

export function createDustTrails(
	layout: Pick<CityLayout, 'land' | 'streets'>,
	{ lowPower, rnd }: { lowPower: boolean; rnd: () => number }
): DustTrails {
	const tier = lowPower ? 'lowPower' : 'desktop';
	const shares = DUST_TRAILS.puffs[tier];
	const caps: Record<DustKind, number> = { ...shares, slide: shares.cyclone, land: shares.cyclone };
	const capacity = dustTrailPuffs(lowPower);
	const system = createSmokeSystem(capacity, rnd);
	const none = { x: 0, y: 0, z: 0 };
	const bands = (kind: DustKind) =>
		Array.from({ length: BANDS }, (_, i) =>
			addEmitter(system, dustSpec(kind, i / (BANDS - 1)), { at: none, cap: caps[kind], on: false })
		);
	const emitters: Record<DustKind, Emitter[]> = {
		cyclone: bands('cyclone'),
		slide: bands('slide'),
		land: bands('land'),
		near: bands('near'),
		far: bands('far')
	};
	/** What each source owes, where it was, and whether it has raised any yet. */
	const owed = new Map<DustSource['id'], { carry: number; at: Vec3; met: boolean }>();
	const live = (kind: DustKind) => emitters[kind].reduce((n, e) => n + e.live, 0);
	const room = (kind: DustKind) =>
		(kind === 'cyclone' || kind === 'slide' || kind === 'land'
			? live('cyclone') + live('slide') + live('land')
			: live(kind)) < caps[kind] && system.freeCount > 0;

	const raise = (s: DustSource, kind: DustKind, now: number, dt: number) => {
		const was = owed.get(s.id);
		// No step since the last frame, on a screen faster than the clock: what it owes, and from where, stands.
		if (was && dt <= 0) return;
		const from = was?.at ?? s.at;
		const k = dustDrive(kind, s.speed);
		const strength = k > 0 ? k * dustGround(layout, s.at) : 0;
		if (strength <= 0 || dt <= 0) {
			owed.set(s.id, { carry: 0, at: s.at, met: !!was?.met });
			return;
		}
		// Turned round by the storm, or through the mesa: not dragged across from where it was.
		const gone = Math.hypot(s.at.x - from.x, s.at.z - from.z);
		const leapt = gone > 5 + 3 * Math.abs(s.speed) * dt;
		const { life } = dustSpec(kind, k);
		// Never more than its share of the pool keeps up with, so a tail has no gaps in it.
		const most =
			kind === 'far'
				? DUST_TRAILS.farRate
				: caps[kind] / life[1] / (kind === 'near' ? DUST_TRAILS.trails[tier] : 1);
		const rate = most * (kind === 'far' ? 1 : mix(0.35, 1, strength));
		const e = emitters[kind][Math.round(strength * (BANDS - 1))]!;
		if (kind === 'far' && !was?.met && !leapt && gone > 1e-6)
			for (const ago of DUST_TRAILS.walked[tier]) {
				if (!room(kind)) break;
				const back = (s.speed * ago) / gone;
				e.x = mix(s.at.x, from.x, back);
				e.y = s.at.y + e.spec.size[0] * 0.6;
				e.z = mix(s.at.z, from.z, back);
				spawn(system, e, now - ago);
			}
		let carry = (was?.carry ?? 0.5) + rate * dt;
		while (carry >= 1) {
			carry -= 1;
			if (!room(kind)) continue;
			// Where it was when this one was due, so a slow frame leaves no clumps.
			const back = leapt ? 0 : Math.min(1, carry / rate / dt);
			e.x = mix(s.at.x, from.x, back);
			e.y = mix(s.at.y, from.y, back) + e.spec.size[0] * 0.6;
			e.z = mix(s.at.z, from.z, back);
			if (s.side) {
				const along = rnd() * 2 - 1;
				e.x += s.side.x * along;
				e.z += s.side.z * along;
			}
			spawn(system, e, now - carry / rate);
		}
		owed.set(s.id, { carry, at: s.at, met: !!was?.met || gone > 0 });
	};

	return {
		system,
		capacity,
		step(now, dt, sources, eye) {
			// The emitters' rates are 0: this only lets the dead go.
			stepSmoke(system, now, dt);
			const off = (s: DustSource) => Math.hypot(s.at.x - eye.x, s.at.z - eye.z);
			const invid = sources.filter((s) => !s.cyclone).sort((a, b) => off(a) - off(b));
			for (const s of sources) if (s.cyclone) raise(s, s.side ? 'slide' : 'cyclone', now, dt);
			const { within } = DUST_TRAILS.trails;
			invid.forEach((s, i) =>
				raise(s, i < DUST_TRAILS.trails[tier] && off(s) < within ? 'near' : 'far', now, dt)
			);
			for (const id of owed.keys()) if (!sources.some((s) => s.id === id)) owed.delete(id);
		},
		burst(now, at, strength) {
			const k = Math.min(1, Math.max(0, strength));
			const [lo, hi] = DUST_TRAILS.land[tier];
			const count = Math.round(mix(lo, hi, k));
			const e = emitters.land[Math.round(k * (BANDS - 1))]!;
			const r = DUST_TRAILS.land.radius * (0.85 + 0.4 * k);
			const phase = rnd() * Math.PI * 2;
			for (let i = 0; i < count; i++) {
				if (!room('land')) break;
				const a = phase + (i / count) * Math.PI * 2;
				e.x = at.x + Math.cos(a) * r;
				e.y = at.y + e.spec.size[0] * 0.7;
				e.z = at.z + Math.sin(a) * r;
				spawn(system, e, now);
			}
		},
		scuff(now, at) {
			if (!room('land')) return;
			const e = emitters.land[0]!;
			e.x = at.x;
			e.y = at.y + e.spec.size[0] * 0.5;
			e.z = at.z;
			spawn(system, e, now);
		},
		get busy() {
			return system.liveCount > 0;
		},
		reset() {
			owed.clear();
			// Every puff let go: a sweep far past any life.
			stepSmoke(system, Number.MAX_SAFE_INTEGER / 2, 0);
		}
	};
}

/**
 * The share of puff `p` to keep, so that from `eye` none of `foes` (their
 * middles) is lost behind it: thinned where it lies on the way to one that is
 * near enough to matter, its edge feathered.
 */
export function dustClear(
	p: Pick<Sprite, 'x' | 'y' | 'z' | 'radius'>,
	eye: Vec3,
	foes: readonly Vec3[]
): number {
	const { within, keep, feather } = DUST_TRAILS.clear;
	let share = 1;
	for (const f of foes) {
		const [fx, fy, fz] = [f.x - eye.x, f.y - eye.y, f.z - eye.z];
		const far = Math.hypot(fx, fy, fz);
		if (far > within || far < 1e-6) continue;
		const [px, py, pz] = [p.x - eye.x, p.y - eye.y, p.z - eye.z];
		const along = (px * fx + py * fy + pz * fz) / far;
		// Behind the eye, or all of it past the foe.
		if (along < -p.radius || along - p.radius > far) continue;
		const aside = Math.sqrt(Math.max(0, px * px + py * py + pz * pz - along * along));
		// Its body is a couple of metres either way of its middle.
		const way = ramp(aside - p.radius, 1.6, 1.6 + feather);
		// Back to whole over the last of the way to the edge of what is near.
		const near = ramp(far, within * 0.8, within);
		share = Math.min(share, Math.max(mix(keep, 1, way), mix(keep, 1, near)));
	}
	return share;
}

/** Dust trails, always on (kept, #3238, #3394); `?dusttrails=off` is only a debug kill switch (render/city/dustView): `view`. */
export function pickDustTrails(search: string): boolean {
	return new URLSearchParams(search).get('dusttrails')?.trim().toLowerCase() !== 'off';
}
