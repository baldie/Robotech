import { seeded } from '../breach/random';
import type { Vec3 } from '../math';
import type { Placement } from './dressing';
import { itemSize, type ItemRef } from './kits';

/**
 * Breakable street props (#224): Macross City's cars crumple underfoot and its
 * poles, signs and trees topple away from the hit, dented and leaning rather than
 * flattened (David, #387), then stay that way for the run. #10's model A: a prop is swapped for a broken pose under an effect (a
 * squash, a fall with a bounce); nothing is simulated. Engine-free: which props
 * a hit breaks, in what order, and the matrix each broken prop is drawn with.
 * render/city/breakablesView.ts hands those matrices to the prop instances
 * (kitView.ts) and nothing else about how a prop is drawn changes.
 *
 * The game's props are placements (dressing.ts) with no collision of their
 * own; the broken pose is the same instance with another matrix, so it costs
 * no triangles and no draw call. Broken stays broken: `reset` (a new run)
 * stands them all up again.
 */

/** What broke it: the glass's causes (glass.ts GlassCause), the same triggers. */
export type BreakCause =
	| 'slam'
	| 'scrape'
	| 'burner'
	| 'stomp'
	| 'landing'
	| 'round'
	| 'missile'
	/** The dumbfire's blast (#445). */
	| 'dumbfire';

/** How a prop breaks. */
export type BreakKind = 'car' | 'pole' | 'tree';

const POLES: ReadonlySet<string> = new Set([
	'lights/signal',
	'lights/crossing',
	'street/lamp',
	'street/aboard',
	'street/postbox',
	'street/bin',
	'street/basket',
	'street/cone',
	'street/barrel',
	'street/sawhorse',
	'vending/vending'
]);

/** How an item breaks, or null if it stands whatever hits it. */
export function breakKindOf(item: ItemRef): BreakKind | null {
	const kit = item.split('/')[0]!;
	if (kit === 'car1' || kit === 'car2' || kit === 'car3' || kit === 'car4' || kit === 'suv')
		return 'car';
	if (kit === 'trees') return 'tree';
	return POLES.has(item) ? 'pole' : null;
}

/** The tuning, one place. Taste call (materials, David's category): every number is a guess. */
export const BREAKABLES = {
	/** Metres from the hit (at least, at full strength) a cause reaches each kind; 0 = it does not. */
	reach: {
		car: {
			slam: [3, 7],
			scrape: [1.5, 2.5],
			burner: [0, 0],
			stomp: [3.5, 5],
			landing: [5, 10],
			round: [0, 0],
			missile: [6, 8],
			dumbfire: [22, 26]
		},
		pole: {
			slam: [5, 10],
			scrape: [2, 3],
			burner: [4, 5],
			stomp: [4, 6],
			landing: [8, 14],
			round: [0.9, 0.9],
			missile: [10, 12],
			dumbfire: [30, 36]
		},
		tree: {
			slam: [4, 8],
			scrape: [0, 0],
			burner: [0, 0],
			stomp: [3, 5],
			landing: [6, 10],
			round: [0, 0],
			missile: [8, 10],
			dumbfire: [26, 30]
		}
	} satisfies Record<BreakKind, Record<BreakCause, readonly [number, number]>>,
	/** The break runs outward from the hit at this speed, m/s. */
	rippleSpeed: 45,
	/** Up to this much (ms) on top of the ripple, per prop. */
	jitterMs: 90,
	/** Props one hit may break, nearest first; always at least the nearest. */
	perHit: { desktop: 24, lowPower: 10 },
	/** ...and one dumbfire's blast (#445): the street round it flattened. */
	blastPerHit: { desktop: 80, lowPower: 30 },
	car: {
		/** Its height left, as a share of its own: dented, about half (David, #387: not pancaked). */
		flat: [0.45, 0.55],
		/** How far it spreads sideways as it squashes. */
		spread: [1.03, 1.1],
		/** Roll and pitch it comes to rest at (rad, either sign). */
		tilt: [0.03, 0.12],
		/** The squash, ms. */
		durMs: [220, 320]
	},
	pole: {
		/** How far it comes down (rad): about 45 degrees, leaning on the kerb (David, #387). */
		angle: [0.7, 0.85],
		/** Which way it falls, off straight away from the hit (rad, either sign). */
		wander: 0.3,
		/** The fall, ms: 520 + 65 per metre, within these bounds. */
		durMs: [600, 1000]
	},
	tree: {
		angle: [0.65, 0.85],
		wander: 0.35,
		/** 110 ms per metre of tree, within these bounds. */
		durMs: [900, 1300]
	}
} as const;

/** Radians of a prop's fall, then its bounce, as shares of the whole. */
const FALL = 0.8;

/** One prop's broken state. Everything it needs is here: its pose is a function of the clock. */
export interface BrokenState {
	readonly kind: BreakKind;
	/** Clock time (ms) it starts, and how long it takes. */
	readonly at: number;
	readonly durMs: number;
	/** Pole and tree: the unit direction on the ground it falls toward, and how far it comes down. */
	readonly dirX: number;
	readonly dirZ: number;
	readonly angle: number;
	/** Car: the height it keeps, its spread, and its roll and pitch at rest. */
	readonly flat: number;
	readonly spread: number;
	readonly roll: number;
	readonly pitch: number;
}

interface Pending {
	readonly placement: Placement;
	readonly state: BrokenState;
}

export interface BreakablesOptions {
	readonly lowPower: boolean;
}

/** Grid cell for the prop lookup, metres. */
const CELL = 32;

/** A tree's trunk radius at scale 1, metres: what a mover runs into (#413). */
export const TRUNK = 0.35;

/** The space a mover sweeps (core/city/breakThrough Body). */
export interface ThroughBody {
	readonly reach: number;
	readonly below: number;
	readonly above: number;
}

const lerp = (range: readonly [number, number], k: number) => range[0] + (range[1] - range[0]) * k;
const clamp01 = (x: number) => Math.min(Math.max(x, 0), 1);

/** How far a cause reaches a kind at `strength` (0..1). */
export function reachOf(kind: BreakKind, cause: BreakCause, strength = 1): number {
	const [lo, hi] = BREAKABLES.reach[kind][cause];
	return lo + (hi - lo) * clamp01(strength);
}

/** The run's breakable props: what is broken, what is about to be, and how each is posed. */
export class Breakables {
	private readonly grid = new Map<number, Placement[]>();
	private readonly states = new Map<Placement, BrokenState>();
	private live: Pending[] = [];
	/** Props set going whose start the ear has not been told yet (#225). */
	private unheard: Pending[] = [];
	private readonly random = seeded(224);
	private readonly perHit: number;
	private readonly blastPerHit: number;
	/** Breakable placements the city holds, by kind. */
	readonly total: Readonly<Record<BreakKind, number>>;
	/** The lowest a car stands and the highest one reaches, metres: what a round must pass between to hit one (#479). */
	private readonly cars: { bottom: number; top: number } | null;

	constructor(placements: readonly Placement[], { lowPower }: BreakablesOptions) {
		this.perHit = lowPower ? BREAKABLES.perHit.lowPower : BREAKABLES.perHit.desktop;
		this.blastPerHit = lowPower ? BREAKABLES.blastPerHit.lowPower : BREAKABLES.blastPerHit.desktop;
		const total = { car: 0, pole: 0, tree: 0 };
		let bottom = Infinity,
			top = -Infinity;
		for (const p of placements) {
			const kind = breakKindOf(p.item);
			if (!kind) continue;
			total[kind]++;
			if (kind === 'car') {
				bottom = Math.min(bottom, p.y);
				top = Math.max(top, p.y + itemSize(p.item)[1] * p.scale);
			}
			const key = this.key(Math.floor(p.x / CELL), Math.floor(p.z / CELL));
			const list = this.grid.get(key);
			if (list) list.push(p);
			else this.grid.set(key, [p]);
		}
		this.total = total;
		this.cars = total.car ? { bottom, top } : null;
	}

	private key(cx: number, cz: number) {
		return (cx + 2048) * 4096 + (cz + 2048);
	}

	/** Props broken, or about to break. */
	get count(): number {
		return this.states.size;
	}

	isBroken(p: Placement): boolean {
		return this.states.has(p);
	}

	/** The state of a broken prop, or undefined if it still stands. */
	stateOf(p: Placement): BrokenState | undefined {
		return this.states.get(p);
	}

	/**
	 * Every whole prop a hit at `at` reaches, nearest first. A prop's distance
	 * is to the edge of its footprint, and its height counts: a slam into a
	 * tower's side does not reach the cars at its foot.
	 */
	near(cause: BreakCause, at: Vec3, strength = 1): { placement: Placement; distance: number }[] {
		const out: { placement: Placement; distance: number }[] = [];
		const widest = Math.max(
			reachOf('car', cause, strength),
			reachOf('pole', cause, strength),
			reachOf('tree', cause, strength)
		);
		if (widest <= 0) return out;
		const reach = widest + 4;
		for (let cx = Math.floor((at.x - reach) / CELL); cx <= Math.floor((at.x + reach) / CELL); cx++)
			for (
				let cz = Math.floor((at.z - reach) / CELL);
				cz <= Math.floor((at.z + reach) / CELL);
				cz++
			)
				for (const p of this.grid.get(this.key(cx, cz)) ?? []) {
					if (this.states.has(p)) continue;
					const kind = breakKindOf(p.item)!;
					const own = reachOf(kind, cause, strength);
					if (own <= 0) continue;
					const [w, h, d] = itemSize(p.item);
					const edge = Math.min(w, d) * 0.5 * p.scale;
					const flat = Math.max(Math.hypot(p.x - at.x, p.z - at.z) - edge, 0);
					const dy = Math.max(p.y - at.y, at.y - (p.y + h * p.scale), 0);
					const distance = Math.hypot(flat, dy);
					if (distance <= own) out.push({ placement: p, distance });
				}
		return out.sort(
			(a, b) =>
				a.distance - b.distance ||
				a.placement.x - b.placement.x ||
				a.placement.z - b.placement.z ||
				a.placement.y - b.placement.y
		);
	}

	/**
	 * Every whole prop a mover's `body` runs into going from `from` to `to`
	 * (#413), in the order it reaches them. A car by its footprint, turned to its
	 * heading; a pole by its post; a tree by its trunk: the canopy is brushed
	 * aside, never run into. Heights count: a fighter over the roofs of the cars
	 * touches none.
	 *
	 * With `dented` (#430), only the cars already broken, and only those the
	 * mover comes onto from off them: standing on one is not hitting it again.
	 */
	crossed(from: Vec3, to: Vec3, body: ThroughBody, dented = false): Placement[] {
		const len = Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z);
		const pad = body.reach + 4;
		const found = new Map<Placement, number>();
		const steps = Math.max(1, Math.ceil(len / 0.5));
		const x0 = Math.min(from.x, to.x) - pad,
			x1 = Math.max(from.x, to.x) + pad;
		const z0 = Math.min(from.z, to.z) - pad,
			z1 = Math.max(from.z, to.z) + pad;
		for (let cx = Math.floor(x0 / CELL); cx <= Math.floor(x1 / CELL); cx++)
			for (let cz = Math.floor(z0 / CELL); cz <= Math.floor(z1 / CELL); cz++)
				for (const p of this.grid.get(this.key(cx, cz)) ?? []) {
					if (this.states.has(p) !== dented || p.x < x0 || p.x > x1 || p.z < z0 || p.z > z1)
						continue;
					const kind = breakKindOf(p.item)!;
					if (dented && kind !== 'car') continue;
					const [w, h, d] = itemSize(p.item);
					const top = p.y + h * p.scale;
					const r =
						kind === 'tree'
							? TRUNK * p.scale + body.reach
							: Math.min(w, d) * 0.5 * p.scale + body.reach;
					const c = Math.cos(p.yaw),
						s = Math.sin(p.yaw);
					for (let i = 0; i <= steps; i++) {
						const t = i / steps;
						const x = from.x + (to.x - from.x) * t;
						const y = from.y + (to.y - from.y) * t;
						const z = from.z + (to.z - from.z) * t;
						if (y - body.below > top || y + body.above < p.y) continue;
						const dx = x - p.x,
							dz = z - p.z;
						let inside: boolean;
						if (kind === 'car') {
							// Into the car's own frame (Babylon's yaw: local x -> (cos, -sin), z -> (sin, cos)).
							const u = dx * c - dz * s,
								v = dx * s + dz * c;
							inside =
								Math.abs(u) < (w / 2) * p.scale + body.reach &&
								Math.abs(v) < (d / 2) * p.scale + body.reach;
						} else inside = dx * dx + dz * dz < r * r;
						if (inside) {
							if (!(dented && i === 0)) found.set(p, t);
							break;
						}
					}
				}
		return [...found].sort((a, b) => a[1] - b[1]).map(([p]) => p);
	}

	/**
	 * The cars already dented that a hit at `at` lands within `reach` metres of
	 * (to the edge of the footprint, height counting, as `near`): what a second
	 * hit finishes off (#430).
	 */
	brokenCarsNear(at: Vec3, reach: number): Placement[] {
		return this.states.size ? this.carsNear(at, reach, true) : [];
	}

	/**
	 * Every car, whole or dented (with `broken`, dented only), that a hit at
	 * `at` lands within `reach` metres of, as `brokenCarsNear` (#479: a missile
	 * on a car hurts it).
	 */
	carsNear(at: Vec3, reach: number, broken = false): Placement[] {
		const out: Placement[] = [];
		if (!(reach > 0)) return out;
		const pad = reach + 4;
		for (let cx = Math.floor((at.x - pad) / CELL); cx <= Math.floor((at.x + pad) / CELL); cx++)
			for (let cz = Math.floor((at.z - pad) / CELL); cz <= Math.floor((at.z + pad) / CELL); cz++)
				for (const p of this.grid.get(this.key(cx, cz)) ?? []) {
					if ((broken && !this.states.has(p)) || breakKindOf(p.item) !== 'car') continue;
					const [w, h, d] = itemSize(p.item);
					const edge = Math.min(w, d) * 0.5 * p.scale;
					const flat = Math.max(Math.hypot(p.x - at.x, p.z - at.z) - edge, 0);
					const dy = Math.max(p.y - at.y, at.y - (p.y + h * p.scale), 0);
					if (Math.hypot(flat, dy) <= reach) out.push(p);
				}
		return out;
	}

	/**
	 * The first car, whole or dented, a round going from `from` to `to` passes
	 * through (#479), and how far along (0..1) it enters; null for none. A car
	 * is its footprint turned to its heading, `pad` metres wider all round, as
	 * tall as it stands now (a dented one, as low as it was squashed). Rounds
	 * do not stop at cars (core/gun), so the line runs on to where it landed.
	 */
	carOnLine(from: Vec3, to: Vec3, pad = 0): { placement: Placement; t: number } | null {
		if (!this.cars) return null;
		const { bottom, top } = this.cars;
		const dy = to.y - from.y;
		// Only the stretch of the line low enough to touch a car.
		let t0 = 0,
			t1 = 1;
		if (Math.abs(dy) < 1e-9) {
			if (from.y < bottom - pad || from.y > top + pad) return null;
		} else {
			const a = (bottom - pad - from.y) / dy,
				b = (top + pad - from.y) / dy;
			t0 = Math.max(t0, Math.min(a, b));
			t1 = Math.min(t1, Math.max(a, b));
			if (t0 > t1) return null;
		}
		const dx = to.x - from.x,
			dz = to.z - from.z;
		const len = Math.hypot(dx, dz) * (t1 - t0);
		const steps = Math.max(1, Math.ceil(len / (CELL / 2)));
		const seen = new Set<number>();
		let best: { placement: Placement; t: number } | null = null;
		for (let i = 0; i <= steps; i++) {
			const t = t0 + ((t1 - t0) * i) / steps;
			const cx0 = Math.floor((from.x + dx * t) / CELL),
				cz0 = Math.floor((from.z + dz * t) / CELL);
			for (let cx = cx0 - 1; cx <= cx0 + 1; cx++)
				for (let cz = cz0 - 1; cz <= cz0 + 1; cz++) {
					const key = this.key(cx, cz);
					if (seen.has(key)) continue;
					seen.add(key);
					for (const p of this.grid.get(key) ?? []) {
						if (breakKindOf(p.item) !== 'car') continue;
						const enter = this.enters(p, from, to, pad);
						if (enter !== null && (!best || enter < best.t)) best = { placement: p, t: enter };
					}
				}
		}
		return best;
	}

	/** Where (0..1) the line from `from` to `to` enters car `p`'s box, or null if it misses. */
	private enters(p: Placement, from: Vec3, to: Vec3, pad: number): number | null {
		const [w, h, d] = itemSize(p.item);
		const flat = this.states.get(p)?.flat ?? 1;
		const c = Math.cos(p.yaw),
			s = Math.sin(p.yaw);
		// Into the car's own frame, as `crossed`.
		const ox = from.x - p.x,
			oz = from.z - p.z;
		const vx = to.x - from.x,
			vz = to.z - from.z;
		const o = [ox * c - oz * s, from.y - p.y, ox * s + oz * c];
		const v = [vx * c - vz * s, to.y - from.y, vx * s + vz * c];
		const lo = [-(w / 2) * p.scale - pad, -pad, -(d / 2) * p.scale - pad];
		const hi = [(w / 2) * p.scale + pad, h * p.scale * flat + pad, (d / 2) * p.scale + pad];
		let near = 0,
			far = 1;
		for (let k = 0; k < 3; k++) {
			if (Math.abs(v[k]!) < 1e-12) {
				if (o[k]! < lo[k]! || o[k]! > hi[k]!) return null;
				continue;
			}
			const a = (lo[k]! - o[k]!) / v[k]!,
				b = (hi[k]! - o[k]!) / v[k]!;
			near = Math.max(near, Math.min(a, b));
			far = Math.min(far, Math.max(a, b));
			if (near > far) return null;
		}
		return near;
	}

	/**
	 * Breaks one prop now, knocked from `from` (#413): it falls or crumples away
	 * from it, as a hit there would break it. False if it was already broken.
	 */
	knock(p: Placement, from: Vec3, now: number): boolean {
		if (this.states.has(p) || !breakKindOf(p.item)) return false;
		const state = this.stateFor(p, from, now);
		this.states.set(p, state);
		this.live.push({ placement: p, state });
		this.unheard.push({ placement: p, state });
		return true;
	}

	/**
	 * A hit at `at`: breaks the props in reach, nearest first (at most `perHit`),
	 * rippling outward from `now + delayMs`. Returns how many it set going.
	 */
	hit(cause: BreakCause, at: Vec3, now: number, strength = 1, delayMs = 0): number {
		let n = 0;
		let last = -Infinity;
		const most = cause === 'dumbfire' ? this.blastPerHit : this.perHit;
		for (const { placement, distance } of this.near(cause, at, strength)) {
			if (n >= most) break;
			const jitter = this.random() * BREAKABLES.jitterMs;
			// Never sooner than the one before it: nearest first, always.
			const start = Math.max(
				last,
				now + delayMs + (distance / BREAKABLES.rippleSpeed) * 1000 + jitter
			);
			last = start;
			const state = this.stateFor(placement, at, start);
			this.states.set(placement, state);
			this.live.push({ placement, state });
			this.unheard.push({ placement, state });
			n++;
		}
		return n;
	}

	private stateFor(p: Placement, at: Vec3, start: number): BrokenState {
		const r = this.random;
		const kind = breakKindOf(p.item)!;
		const height = itemSize(p.item)[1] * p.scale;
		const sign = () => (r() < 0.5 ? -1 : 1);
		// Away from the hit; a hit right on it, any way at all.
		let dx = p.x - at.x,
			dz = p.z - at.z;
		const len = Math.hypot(dx, dz);
		if (len < 0.05) {
			const a = r() * Math.PI * 2;
			dx = Math.cos(a);
			dz = Math.sin(a);
		} else {
			dx /= len;
			dz /= len;
		}
		const base = {
			kind,
			at: start,
			durMs: 0,
			dirX: 0,
			dirZ: 0,
			angle: 0,
			flat: 1,
			spread: 1,
			roll: 0,
			pitch: 0
		};
		if (kind === 'car') {
			const c = BREAKABLES.car;
			return {
				...base,
				durMs: lerp(c.durMs, r()),
				flat: lerp(c.flat, r()),
				spread: lerp(c.spread, r()),
				roll: lerp(c.tilt, r()) * sign(),
				pitch: lerp(c.tilt, r()) * sign()
			};
		}
		const f = BREAKABLES[kind];
		const swerve = (r() * 2 - 1) * f.wander;
		const cos = Math.cos(swerve),
			sin = Math.sin(swerve);
		const [lo, hi] = f.durMs;
		const per = kind === 'tree' ? 110 : 65;
		const dur = kind === 'tree' ? height * per : 520 + height * per;
		return {
			...base,
			durMs: Math.min(Math.max(dur, lo), hi),
			dirX: dx * cos - dz * sin,
			dirZ: dx * sin + dz * cos,
			angle: lerp(f.angle, r())
		};
	}

	/**
	 * The props that have started to break since the last call, once each, in
	 * the order they started: what the ear is told (#225).
	 */
	started(now: number): { placement: Placement; kind: BreakKind }[] {
		if (!this.unheard.length) return [];
		const due: Pending[] = [];
		const keep: Pending[] = [];
		for (const p of this.unheard) (now >= p.state.at ? due : keep).push(p);
		this.unheard = keep;
		return due
			.sort((a, b) => a.state.at - b.state.at)
			.map((p) => ({ placement: p.placement, kind: p.state.kind }));
	}

	/**
	 * Which items need their instances written again at `now`: any with a prop
	 * starting or still moving. An item comes up once more the frame its last
	 * prop comes to rest; after that, a broken prop costs nothing per frame.
	 */
	moving(now: number): ReadonlySet<ItemRef> {
		const items = new Set<ItemRef>();
		if (!this.live.length) return items;
		const keep: Pending[] = [];
		for (const p of this.live) {
			if (now < p.state.at) {
				keep.push(p);
				continue;
			}
			items.add(p.placement.item);
			if (now < p.state.at + p.state.durMs) keep.push(p);
		}
		this.live = keep;
		return items;
	}

	/** A new run: every prop standing again. */
	reset(): void {
		this.states.clear();
		this.live = [];
		this.unheard = [];
	}
}

/** Progress 0..1 of a state at `now`; below 0 it has not started. */
export function progress(s: BrokenState, now: number): number {
	return (now - s.at) / s.durMs;
}

type V3 = [number, number, number];

/** Rodrigues: `v` turned by `a` about the unit axis `k`. */
function turn(v: V3, k: V3, a: number): V3 {
	const c = Math.cos(a),
		s = Math.sin(a);
	const dot = k[0] * v[0] + k[1] * v[1] + k[2] * v[2];
	const cross: V3 = [
		k[1] * v[2] - k[2] * v[1],
		k[2] * v[0] - k[0] * v[2],
		k[0] * v[1] - k[1] * v[0]
	];
	return [
		v[0] * c + cross[0] * s + k[0] * dot * (1 - c),
		v[1] * c + cross[1] * s + k[1] * dot * (1 - c),
		v[2] * c + cross[2] * s + k[2] * dot * (1 - c)
	];
}

/** A fall: from standing to `angle` by the end of FALL, speeding up as it goes, then a small bounce. */
export function fallAngle(angle: number, u: number): number {
	const x = clamp01(u);
	if (x < FALL) return angle * (x / FALL) ** 2;
	const w = (x - FALL) / (1 - FALL);
	return angle * (1 - 0.06 * Math.sin(Math.PI * w));
}

/** A squash: 0 to 1 with a small overshoot, then rest. */
export function squash(u: number): number {
	const x = clamp01(u);
	const c1 = 1.9;
	const c3 = c1 + 1;
	return 1 + c3 * (x - 1) ** 3 + c1 * (x - 1) ** 2;
}

/**
 * Writes the instance matrix of broken prop `p` at `now` into `out` slot `at`
 * (row-major, as kitView.instanceMatrix: a row is where a local axis goes), and
 * returns whether it did: false while the prop still stands.
 */
export function writeBroken(
	out: Float32Array,
	at: number,
	p: Placement,
	s: BrokenState,
	now: number
): boolean {
	const u = progress(s, now);
	if (u < 0) return false;
	const e: V3[] = [
		[p.scale, 0, 0],
		[0, p.scale, 0],
		[0, 0, p.scale]
	];
	let lift = 0;
	if (s.kind === 'car') {
		const k = squash(u);
		const sy = 1 + (s.flat - 1) * k;
		const sxz = 1 + (s.spread - 1) * k;
		e[0] = [sxz * p.scale, 0, 0];
		e[1] = [0, sy * p.scale, 0];
		e[2] = [0, 0, sxz * p.scale];
		// Roll and pitch, in the car's own frame, before its yaw.
		const roll = s.roll * clamp01(k),
			pitch = s.pitch * clamp01(k);
		for (let i = 0; i < 3; i++) {
			let v = turn(e[i]!, [0, 0, 1], roll);
			v = turn(v, [1, 0, 0], pitch);
			e[i] = v;
		}
	} else {
		const theta = fallAngle(s.angle, u);
		// The width keeps it off the ground it lies on.
		const [w, , d] = itemSize(p.item);
		lift = Math.min(w, d) * 0.3 * p.scale * Math.sin(theta);
		// Axis up x direction: leans the top toward the direction.
		const axis: V3 = [s.dirZ, 0, -s.dirX];
		// Yaw first (the item's own facing), then the fall about its foot.
		const c = Math.cos(p.yaw),
			sn = Math.sin(p.yaw);
		for (let i = 0; i < 3; i++) {
			const v = e[i]!;
			// Babylon's yaw, as instanceMatrix: x goes to (cos, 0, -sin), z to (sin, 0, cos).
			const yawed: V3 = [v[0] * c + v[2] * sn, v[1], -v[0] * sn + v[2] * c];
			e[i] = turn(yawed, axis, theta);
		}
		out.set([...e[0]!, 0, ...e[1]!, 0, ...e[2]!, 0, p.x, p.y + lift, p.z, 1], at * 16);
		return true;
	}
	// A car: yaw after the squash.
	const c = Math.cos(p.yaw),
		sn = Math.sin(p.yaw);
	const rows = e.map((v): V3 => [v[0] * c + v[2] * sn, v[1], -v[0] * sn + v[2] * c]);
	out.set([...rows[0]!, 0, ...rows[1]!, 0, ...rows[2]!, 0, p.x, p.y + lift, p.z, 1], at * 16);
	return true;
}
