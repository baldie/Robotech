/**
 * Air conditioners taking fire (#1124): a round that strikes a unit stops at
 * it, sparks and puffs there, and after a few the unit lets go; a missile's
 * burst or a heavy foot's shock close by is enough at once. The release is
 * core/city/acUnits' own fall (`AcUnits.release`, the same as a building's
 * `wound`): one release pose, one rubble result, and a unit down never lets go
 * twice.
 *
 * The hit box is for weapon rounds only: the units stay out of every collision
 * set (core/world/contact), so the pilot and the foes still pass them, as
 * before. #10's model A, as the breakable props (core/city/breakables):
 * nothing is simulated.
 *
 * Cheap on purpose: the units are bucketed on plan once, a round's line is
 * cut to the heights units hang at, and only the buckets it crosses there are
 * tested. Engine-free: render/city/acUnitView draws the sparks and puffs.
 */
import type { Vec3 } from '../math';
import { AC_UNITS, type AcUnit, type AcUnits } from './acUnits';
import type { BreakCause } from './breakables';
import { itemSize } from './kits';

/** The tuning, one place. Pacing guesses, not yet seen by David (Taste.md). */
export const AC_HITS = {
	/** Gun rounds a unit takes before it lets go. */
	rounds: 3,
	/**
	 * How far (m, at no strength and at full) each cause shakes a unit loose
	 * at once: to its middle for a burst or a slam; on plan, for a foot's
	 * shock on the street under it (the wall carries it up). Rounds count, a
	 * scrape and the burner do nothing.
	 */
	reach: {
		missile: [5, 7],
		dumbfire: [20, 24],
		slam: [2, 3],
		landing: [2.5, 5],
		stomp: [1.5, 3]
	} as Readonly<Partial<Record<BreakCause, readonly [number, number]>>>,
	/** The causes whose reach is on plan. */
	onPlan: ['landing', 'stomp'] as readonly BreakCause[],
	/** The hit box a hair bigger than the unit (m), so a round grazing it still counts. */
	pad: 0.05,
	/** The buckets on plan (m). */
	cell: 8
} as const;

/** A round stopped by a unit: which, where on it, and how far along its line (0..1). */
export interface AcStrike {
	readonly unit: AcUnit;
	readonly at: Vec3;
	readonly t: number;
}

/** A hit landing on a unit: where, when (s on the ruins' clock), and the unit. */
export interface AcHit {
	readonly unit: AcUnit;
	readonly at: Vec3;
	readonly when: number;
}

const [W, H, D] = itemSize(AC_UNITS.item);

const cellKey = (cx: number, cz: number) => cx * 73856093 + cz;

/**
 * The run's units under fire: their buckets, the rounds each has taken, and
 * the hits still in flight to them. Seconds are the ruins' clock, as AcUnits.
 */
export class AcUnitHits {
	private readonly grid = new Map<number, AcUnit[]>();
	private readonly taken = new Map<AcUnit, number>();
	private pending: AcHit[] = [];
	private readonly low: number;
	private readonly high: number;

	constructor(readonly units: AcUnits) {
		const C = AC_HITS.cell;
		let low = Infinity,
			high = -Infinity;
		for (const u of units.units) {
			const { x, y, z } = u.placement;
			const r = (Math.hypot(W, D) / 2) * u.placement.scale + AC_HITS.pad;
			low = Math.min(low, y - AC_HITS.pad);
			high = Math.max(high, y + H * u.placement.scale + AC_HITS.pad);
			for (let cx = Math.floor((x - r) / C); cx <= Math.floor((x + r) / C); cx++)
				for (let cz = Math.floor((z - r) / C); cz <= Math.floor((z + r) / C); cz++) {
					const k = cellKey(cx, cz);
					const list = this.grid.get(k);
					if (list) list.push(u);
					else this.grid.set(k, [u]);
				}
		}
		this.low = low;
		this.high = high;
	}

	/** Whether `u` still hangs on its wall: neither let go nor gone with its building. */
	hanging(u: AcUnit): boolean {
		return !this.units.stateOf(u) && !this.units.isGone(u);
	}

	/** Rounds `u` has taken this run. */
	hits(u: AcUnit): number {
		return this.taken.get(u) ?? 0;
	}

	/**
	 * The first unit still hanging that the line `from` to `to` strikes, or
	 * null. Only the buckets the line crosses at the units' heights are asked.
	 */
	strike(from: Vec3, to: Vec3): AcStrike | null {
		const dx = to.x - from.x,
			dy = to.y - from.y,
			dz = to.z - from.z;
		// Cut to the heights units hang at: a round over the roofs or down on the street asks nothing.
		let t0 = 0,
			t1 = 1;
		if (Math.abs(dy) < 1e-9) {
			if (from.y < this.low || from.y > this.high) return null;
		} else {
			const a = (this.low - from.y) / dy,
				b = (this.high - from.y) / dy;
			t0 = Math.max(0, Math.min(a, b));
			t1 = Math.min(1, Math.max(a, b));
			if (t0 > t1) return null;
		}
		let best: AcStrike | null = null;
		let bestT = Infinity;
		const test = (list: readonly AcUnit[] | undefined) => {
			if (!list) return;
			for (const u of list) {
				const t = boxEntry(u, from, dx, dy, dz);
				if (t !== null && t < bestT && this.hanging(u)) {
					bestT = t;
					best = {
						unit: u,
						t,
						at: { x: from.x + dx * t, y: from.y + dy * t, z: from.z + dz * t }
					};
				}
			}
		};
		// A walk through the buckets on plan (Amanatides and Woo), between t0 and t1.
		const C = AC_HITS.cell;
		const x0 = from.x + dx * t0,
			z0 = from.z + dz * t0;
		const x1 = from.x + dx * t1,
			z1 = from.z + dz * t1;
		let cx = Math.floor(x0 / C),
			cz = Math.floor(z0 / C);
		const ex = Math.floor(x1 / C),
			ez = Math.floor(z1 / C);
		const sx = Math.sign(x1 - x0),
			sz = Math.sign(z1 - z0);
		const lx = x1 - x0,
			lz = z1 - z0;
		const stepX = lx !== 0 ? C / Math.abs(lx) : Infinity;
		const stepZ = lz !== 0 ? C / Math.abs(lz) : Infinity;
		let nextX = lx > 0 ? ((cx + 1) * C - x0) / lx : lx < 0 ? (cx * C - x0) / lx : Infinity;
		let nextZ = lz > 0 ? ((cz + 1) * C - z0) / lz : lz < 0 ? (cz * C - z0) / lz : Infinity;
		test(this.grid.get(cellKey(cx, cz)));
		for (let guard = 0; (cx !== ex || cz !== ez) && guard < 4096; guard++) {
			if (nextX < nextZ) {
				cx += sx;
				nextX += stepX;
			} else {
				cz += sz;
				nextZ += stepZ;
			}
			test(this.grid.get(cellKey(cx, cz)));
		}
		return best;
	}

	/**
	 * A round from `from` to `to`, fired at `now` (s) and landing `delay` s
	 * later: if a unit still hanging is on its line, the round stops there and
	 * the unit takes it; at AC_HITS.rounds it lets go when that round lands.
	 * Returns where it stopped, or null if it passes.
	 */
	shoot(from: Vec3, to: Vec3, now: number, delay = 0): AcStrike | null {
		const strike = this.strike(from, to);
		if (!strike) return null;
		const when = now + delay * strike.t;
		const n = this.hits(strike.unit) + 1;
		this.taken.set(strike.unit, n);
		this.pending.push({ unit: strike.unit, at: strike.at, when });
		if (n >= AC_HITS.rounds) this.units.release(strike.unit, when);
		return strike;
	}

	/**
	 * A hit on the street at `at` (a missile's burst, a heavy foot): every
	 * unit still hanging within its reach lets go when it lands. Rounds are
	 * not counted here (`shoot` is their line). Returns how many let go.
	 */
	blast(cause: BreakCause, at: Vec3, strength: number, now: number, delay = 0): number {
		const range = AC_HITS.reach[cause];
		if (!range) return 0;
		const k = Math.min(1, Math.max(0, strength));
		const reach = range[0] + (range[1] - range[0]) * k;
		if (reach <= 0) return 0;
		const plan = AC_HITS.onPlan.includes(cause);
		const C = AC_HITS.cell;
		const when = now + delay;
		const seen = new Set<AcUnit>();
		let n = 0;
		for (let cx = Math.floor((at.x - reach) / C); cx <= Math.floor((at.x + reach) / C); cx++)
			for (let cz = Math.floor((at.z - reach) / C); cz <= Math.floor((at.z + reach) / C); cz++)
				for (const u of this.grid.get(cellKey(cx, cz)) ?? []) {
					if (seen.has(u)) continue;
					seen.add(u);
					if (!this.hanging(u)) continue;
					const c = middleOf(u);
					const d = plan
						? Math.hypot(c.x - at.x, c.z - at.z)
						: Math.hypot(c.x - at.x, c.y - at.y, c.z - at.z);
					if (d > reach) continue;
					if (this.units.release(u, when)) {
						this.pending.push({ unit: u, at: c, when });
						n++;
					}
				}
		return n;
	}

	/** The hits that landed by `now`, once each, in the order they land: for the spark, the puff and the clank. */
	landed(now: number): AcHit[] {
		if (!this.pending.length) return [];
		const due: AcHit[] = [];
		const keep: AcHit[] = [];
		for (const h of this.pending) (now >= h.when ? due : keep).push(h);
		this.pending = keep;
		return due.sort((a, b) => a.when - b.when);
	}

	/** A new run: every unit whole again. */
	reset(): void {
		this.taken.clear();
		this.pending = [];
	}
}

/** A unit's middle as it hangs. */
export function middleOf(u: AcUnit): Vec3 {
	const { x, y, z, scale } = u.placement;
	return { x, y: y + (H * scale) / 2, z };
}

/**
 * Where along `from + (dx, dy, dz)·t`, t in 0..1, the line enters unit `u`'s
 * hit box as it hangs (along its wall, up, out of its wall), or null if it
 * misses. A line that starts inside enters at 0.
 */
export function boxEntry(u: AcUnit, from: Vec3, dx: number, dy: number, dz: number): number | null {
	const k = u.placement.scale;
	const c = middleOf(u);
	const [ox, oz] = u.out;
	// Along the wall, as core/city/acUnits corners: (-out.z, out.x).
	const tx = -oz,
		tz = ox;
	const px = from.x - c.x,
		py = from.y - c.y,
		pz = from.z - c.z;
	const p = [px * tx + pz * tz, py, px * ox + pz * oz];
	const v = [dx * tx + dz * tz, dy, dx * ox + dz * oz];
	const half = [(W * k) / 2 + AC_HITS.pad, (H * k) / 2 + AC_HITS.pad, (D * k) / 2 + AC_HITS.pad];
	let lo = 0,
		hi = 1;
	for (let i = 0; i < 3; i++) {
		const pi = p[i]!,
			vi = v[i]!,
			hh = half[i]!;
		if (Math.abs(vi) < 1e-12) {
			if (pi < -hh || pi > hh) return null;
			continue;
		}
		let a = (-hh - pi) / vi,
			b = (hh - pi) / vi;
		if (a > b) [a, b] = [b, a];
		lo = Math.max(lo, a);
		hi = Math.min(hi, b);
		if (lo > hi) return null;
	}
	return lo;
}
