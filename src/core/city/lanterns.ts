/**
 * Paper lanterns that swing (#1056, Lark's idea, David's A): the shotengai's
 * red paper lanterns hang under its shops' awnings, and every shake that
 * reaches the street sets them swinging: a hit on the SDF-1's hull outside
 * (#743), a machine's foot coming down near them (the player's Battloid or
 * Guardian, a pod, the Destroid), and a hit on the building they hang from,
 * or on the street beside it. One shared "shake at a point" (`kick`), so any
 * shake that comes later swings them too.
 *
 * Each lantern is a damped pendulum from its hook, in two directions: a kick
 * pushes it away from the shake, and it settles at its own pace (a seeded
 * period and half-life each, so a row that starts together drifts out of
 * step). Nothing reads it but the drawing: it is view-only, and moves only on
 * the game's own clock (the fixed step), never on frame time or Math.random.
 *
 * Standard, as David asked (#1056); `?lanterns=off` is the kill switch (view:
 * the lanterns still hang, they only stop swinging). No swing under reduced
 * motion (#270). Engine-free; render/city/lanternView draws it.
 *
 * Taste call (pacing): every number is a guess, not yet seen by David (Taste.md).
 */
import { seeded } from '../breach/random';
import type { Vec3 } from '../math';
import type { Placement } from './dressing';
import { itemSize, type ItemRef } from './kits';
import type { Awning, CityLayout } from './layout';
import { ownersOf } from './ruin';
import { characterAt } from './streets';

/** The Japanese Street pack's paper lantern (#1045), baked to about 200 triangles. */
export const LANTERN_ITEM = 'jsprops/lantern' as const satisfies ItemRef;

/** What swings them: the shake's causes, the street's own (core/city/breakables) and the hull's. */
export type LanternCause =
	| 'slam'
	| 'scrape'
	| 'burner'
	| 'stomp'
	| 'landing'
	| 'round'
	| 'missile'
	| 'dumbfire'
	| 'step'
	| 'giant';

export const LANTERNS = {
	/** Radians a lantern swings out at most (14 degrees, the idea's). */
	maxSwing: (14 * Math.PI) / 180,
	/** Seconds a swing takes, there and back: a seeded spread, so a row drifts out of step. */
	periodS: [1.6, 2.2] as const,
	/** Seconds for a swing to halve: seeded about the idea's 2.5 s, so each settles at its own pace. */
	halfLifeS: [2, 3] as const,
	/** Below this (radians, and radians a second over the period) a lantern is at rest. */
	rest: 0.002,
	/** Where they hang under an awning: in from its front edge (m), and how far out to each side. */
	hang: { inFromFront: 0.35, spread: 0.28, twoFrom: 4 },
	/**
	 * A hit on the hull (#743): every lantern in the city, all together, at
	 * `near` of the most within `nearM` of where it struck, `far` past `farM`.
	 */
	shipHit: { near: 1, far: 0.6, nearM: 560, farM: 1500 },
	/**
	 * A shake at a point, by cause: `strength` of the most swing right beside
	 * it, falling off with the square of what is left of `range` (m). A
	 * footfall's own weight (a Regult's step 1) scales its strength.
	 */
	kicks: {
		round: { strength: 0.3, range: 25 },
		missile: { strength: 0.9, range: 50 },
		dumbfire: { strength: 1, range: 90 },
		slam: { strength: 0.7, range: 40 },
		stomp: { strength: 0.5, range: 45 },
		landing: { strength: 0.8, range: 60 },
		step: { strength: 0.35, range: 45 },
		giant: { strength: 0.8, range: 220 },
		scrape: { strength: 0, range: 0 },
		burner: { strength: 0, range: 0 }
	} satisfies Record<LanternCause, { strength: number; range: number }>,
	/** A swing no bigger than this share of the most is not worth a kick. */
	least: 0.02
} as const;

/** Where a lantern hangs from: its hook, and its height below it. */
export function hookOf(p: Placement): Vec3 {
	return { x: p.x, y: p.y + lanternHeight() * p.scale, z: p.z };
}

/** The baked lantern's height, hook to foot (m). */
export const lanternHeight = (): number => itemSize(LANTERN_ITEM)[1];

/**
 * The lanterns of a city: one or two under each shotengai awning (#1045's
 * shop streets), near its front edge, each hung from the awning's underside
 * there. On their own stream, so nothing else the city places moves.
 */
export function hungLanterns(layout: CityLayout): Placement[] {
	const rnd = seeded(layout.seed * 53 + 1056);
	const out: Placement[] = [];
	const h = lanternHeight();
	const { inFromFront, spread, twoFrom } = LANTERNS.hang;
	for (const a of layout.awnings) {
		const c = Math.cos(a.yaw),
			s = Math.sin(a.yaw);
		// The awning's frame: +x along the wall, +z out from it (render/city/build `awning`).
		const at = (lx: number, lz: number) => ({ x: a.x + lx * c + lz * s, z: a.z - lx * s + lz * c });
		const lz = Math.max(0.3, a.depth - inFromFront);
		const front = at(0, a.depth);
		if (characterAt(layout, front.x, front.z) !== 'shotengai') continue;
		const xs = a.width >= twoFrom ? [-spread * a.width, spread * a.width] : [0];
		for (const lx of xs) {
			const { x, z } = at(lx, lz);
			// The underside slopes from the wall (y) down to the front edge (y - drop).
			const under = a.y - a.drop * ((lz - 0.05) / Math.max(0.1, a.depth - 0.05));
			out.push({
				item: LANTERN_ITEM,
				x,
				y: under - h,
				z,
				// Each turned its own way: a paper lantern has no front.
				yaw: rnd() * Math.PI * 2,
				scale: 1,
				prop: -1
			});
		}
	}
	return out;
}

/** Whether a placement is a hung lantern. */
export const isLantern = (p: Placement): boolean => p.item === LANTERN_ITEM;

/**
 * The building each lantern hangs from (its awning's: render/city/build gives
 * an awning to the nearest building against it), or -1: it goes with it.
 */
export function lanternOwners(layout: CityLayout, lanterns: readonly Placement[]): number[] {
	const owners = ownersOf(layout);
	return lanterns.map((p) => {
		const hook = hookOf(p);
		const ids = owners.against({ x0: p.x, x1: p.x, z0: p.z, z1: p.z }, hook.y, 4);
		let best = -1,
			bestD = Infinity;
		for (const id of ids) {
			const l = layout.buildings[id]!.lot;
			const d = Math.hypot(
				Math.max(l.x0 - p.x, 0, p.x - l.x1),
				Math.max(l.z0 - p.z, 0, p.z - l.z1)
			);
			if (d < bestD) {
				best = id;
				bestD = d;
			}
		}
		return best;
	});
}

/** One kick waiting for its round to land. */
interface Due {
	readonly s: number;
	readonly at: Vec3 | null;
	readonly x: number;
	readonly z: number;
	readonly strength: number;
	readonly range: number;
}

/**
 * Every lantern's swing: a tilt (radians, as the foot's push on the ground
 * plane, x and z) and how fast it changes. Stepped on the game's fixed step.
 */
export class LanternSwing {
	/** Tilt x, tilt z, and their rates: four per lantern. */
	readonly state: Float64Array;
	private readonly omega: Float64Array;
	private readonly gamma: Float64Array;
	private readonly hooks: readonly Vec3[];
	private readonly moving = new Set<number>();
	private due: Due[] = [];
	private clockS = 0;

	constructor(
		lanterns: readonly Placement[],
		seed: number,
		/** Off (the kill switch, reduced motion): every kick does nothing. */
		private readonly on = true
	) {
		const rnd = seeded(seed * 59 + 1056);
		const n = lanterns.length;
		this.state = new Float64Array(n * 4);
		this.omega = new Float64Array(n);
		this.gamma = new Float64Array(n);
		this.hooks = lanterns.map(hookOf);
		const [p0, p1] = LANTERNS.periodS;
		const [h0, h1] = LANTERNS.halfLifeS;
		for (let i = 0; i < n; i++) {
			this.omega[i] = (2 * Math.PI) / (p0 + (p1 - p0) * rnd());
			this.gamma[i] = Math.LN2 / (h0 + (h1 - h0) * rnd());
		}
	}

	get count(): number {
		return this.hooks.length;
	}

	/** The lanterns swinging now: the only ones the drawing has to write. */
	swinging(): ReadonlySet<number> {
		return this.moving;
	}

	/** Lantern `i`'s tilt: radians, as the push of its foot on the ground plane. */
	tilt(i: number): [number, number] {
		return [this.state[i * 4]!, this.state[i * 4 + 1]!];
	}

	/**
	 * A shake at `at` by `cause` (a hit on the street or a building, a foot
	 * coming down), `delayMs` on (a round still in the air). `weight` scales it:
	 * a footfall's, a Regult's step 1.
	 */
	kick(cause: LanternCause, at: Vec3, weight = 1, delayMs = 0): void {
		const k = LANTERNS.kicks[cause];
		if (!this.on || !(k.strength * weight > 0) || k.range <= 0) return;
		this.push({
			s: this.clockS + Math.max(0, delayMs) / 1000,
			at,
			x: at.x,
			z: at.z,
			strength: k.strength * weight,
			range: k.range
		});
	}

	/** A hit on the hull outside (#743), over (x, z): every lantern, together. */
	shipHit(x: number, z: number): void {
		if (!this.on) return;
		this.push({ s: this.clockS, at: null, x, z, strength: 1, range: Infinity });
	}

	private push(d: Due) {
		if (d.s <= this.clockS) this.apply(d);
		else this.due.push(d);
	}

	private apply(d: Due) {
		const { maxSwing, least, shipHit } = LANTERNS;
		for (let i = 0; i < this.hooks.length; i++) {
			const h = this.hooks[i]!;
			let dx = h.x - d.x,
				dz = h.z - d.z;
			const plan = Math.hypot(dx, dz);
			let share: number;
			if (d.at) {
				const dist = Math.hypot(plan, h.y - d.at.y);
				if (dist >= d.range) continue;
				const left = 1 - dist / d.range;
				share = d.strength * left * left;
			} else {
				const k = Math.min(1, Math.max(0, (plan - shipHit.nearM) / (shipHit.farM - shipHit.nearM)));
				share = shipHit.near + (shipHit.far - shipHit.near) * k;
			}
			share = Math.min(1, share);
			if (share < least) continue;
			if (plan < 1e-6) {
				dx = 1;
				dz = 0;
			} else {
				dx /= plan;
				dz /= plan;
			}
			// From rest, a push of A·ω on the rate swings it out to A.
			const w = this.omega[i]!;
			const j = i * 4;
			const s = this.state;
			s[j + 2] = s[j + 2]! + dx * share * maxSwing * w;
			s[j + 3] = s[j + 3]! + dz * share * maxSwing * w;
			// Never past the most: its swing (tilt and rate over ω) held to maxSwing.
			const amp = Math.hypot(s[j]!, s[j + 1]!, s[j + 2]! / w, s[j + 3]! / w);
			if (amp > maxSwing) {
				const f = maxSwing / amp;
				for (let q = 0; q < 4; q++) s[j + q] = s[j + q]! * f;
			}
			this.moving.add(i);
		}
	}

	/** `dtS` seconds of the game on (0 while paused): the kicks due land, and every swing moves on. */
	step(dtS: number): void {
		if (!(dtS > 0)) return;
		this.clockS += dtS;
		if (this.due.length) {
			const now = this.due.filter((d) => d.s <= this.clockS);
			if (now.length) {
				this.due = this.due.filter((d) => d.s > this.clockS);
				for (const d of now) this.apply(d);
			}
		}
		if (!this.moving.size) return;
		// Substeps of at most 1/120 s: a 1.6 s pendulum is stable and smooth at that.
		const n = Math.max(1, Math.ceil(dtS * 120));
		const h = dtS / n;
		const s = this.state;
		const rest = LANTERNS.rest;
		for (const i of this.moving) {
			const w = this.omega[i]!,
				w2 = w * w,
				g2 = 2 * this.gamma[i]!;
			const j = i * 4;
			let x = s[j]!,
				z = s[j + 1]!,
				vx = s[j + 2]!,
				vz = s[j + 3]!;
			for (let k = 0; k < n; k++) {
				// Semi-implicit Euler: the rate first, then the tilt by the new rate.
				vx += (-w2 * x - g2 * vx) * h;
				vz += (-w2 * z - g2 * vz) * h;
				x += vx * h;
				z += vz * h;
			}
			if (Math.hypot(x, z) < rest && Math.hypot(vx, vz) / w < rest) {
				x = z = vx = vz = 0;
				this.moving.delete(i);
			}
			s[j] = x;
			s[j + 1] = z;
			s[j + 2] = vx;
			s[j + 3] = vz;
		}
	}

	/** A new run: every lantern still. */
	reset(): void {
		this.state.fill(0);
		this.moving.clear();
		this.due = [];
		this.clockS = 0;
	}
}

/** The swing's kill switch (view): `?lanterns=off`; and none under reduced motion (#270). */
export function pickLanterns(search: string, reducedMotion = false): boolean {
	const raw = new URLSearchParams(search).get('lanterns')?.trim().toLowerCase();
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	if (raw === 'off' || raw === '0' || raw === 'false') return false;
	return !reducedMotion;
}

/** The awnings a city's lanterns hang under: for the tests. */
export function lanternAwnings(layout: CityLayout): Awning[] {
	return layout.awnings.filter((a) => {
		const x = a.x + a.depth * Math.sin(a.yaw),
			z = a.z + a.depth * Math.cos(a.yaw);
		return characterAt(layout, x, z) === 'shotengai';
	});
}
