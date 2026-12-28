/**
 * Cars that blow up (#479, David): every parked car in Macross City takes so
 * many rounds, then goes up in a fireball and burns out to a charred wreck that
 * stays for the run. Its alarm, if it was going, stops with it. Engine-free:
 * how much a car takes, which hits have landed, and when it blows.
 * core/city/street finds the car a round passes through (breakables
 * `carOnLine`) on the tick; render/city/breakablesView draws, sounds and burns
 * what the step says.
 *
 * Every round that lands on a car shows (#890): a spark where it strikes, a
 * dent once it has taken `dentAt`, then the blast.
 *
 * Standard since it shipped, David asked for it directly; `?carblast=off` is
 * the kill switch. Pacing guess, not yet seen by David: every number here.
 */
import { CAR_FUSE, fuseBurnt, lightFuse, type Fuse } from '../drive/fuse';
import type { InvidKind } from '../earth/tremors';

export const CAR_BLAST = {
	/**
	 * Full-weight rounds a car takes before it blows. The Veritech's own land at
	 * core/combat/damage VERITECH's share (#638), so 96 of them: a little under
	 * five seconds of the pod (20 a second, core/gun GUN), inside one full
	 * charge (120 rounds, core/meters). It was 16 (128 Veritech rounds) until
	 * #890: more than a full charge, so a car under one burst never blew.
	 * The intruder's rounds count whole; a missile, 5 (VERITECH's half of 10).
	 */
	hp: 12,
	/**
	 * Damage at which a car under fire dents (#890): it crumples where it is
	 * hit, its alarm and hazards going (#807). 24 Veritech rounds, 1.2 s of fire.
	 */
	dentAt: 3,
	/** The spark a round makes where it strikes a car (#890), metres across. */
	sparkSize: 1.4,
	/** Metres a car's box is widened by for a round: a tracer that grazes it counts. */
	pad: 0.2,
	/**
	 * A missile bursting this near a car (m, to its footprint, height counting)
	 * does `missileDamage` to it: one on it nearly finishes it, a second does.
	 */
	missileReach: 3,
	missileDamage: 10,
	/** The dumbfire's blast (#445) this near a car blows it outright. */
	dumbfireReach: 8,
	/**
	 * The blast hurts the street round it as a missile burst of this strength
	 * does (core/city/breakables reachOf): its neighbours dent, the glass
	 * goes, a car beside it that has taken fire may go up too.
	 */
	knockStrength: 0.3,
	/** A blast this far (m) from the ear or nearer is heard at full; half at `halfAt`. */
	halfAt: 60,
	/** Further than this (m), not heard. */
	farthest: 700
} as const;

/** `?carblast=off` (a kill switch, #479): the cars never blow, as before. On otherwise. */
export function pickCarBlast(search: string): boolean {
	const raw = new URLSearchParams(search).get('carblast')?.trim().toLowerCase();
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	return !(raw === 'off' || raw === '0' || raw === 'false');
}

interface Point {
	readonly x: number;
	readonly y: number;
	readonly z: number;
}

/** What a hit that has landed did to its car. */
export interface CarHit<K> {
	readonly key: K;
	/**
	 * `hit`: a round on it; `dent`: the hit that took it to `dentAt` (#890),
	 * where it crumples; `ignite`: the round that emptied it, lighting its
	 * fuse (#1853, drive/fuse); `blast`: the fuse burnt down, and it blows.
	 */
	readonly kind: 'hit' | 'dent' | 'ignite' | 'blast';
	/** When it landed, or blew (ms of the run's clock). */
	readonly at: number;
	/** Where it struck the car, when the shot said (#890: its spark). */
	readonly point?: Point;
	/** On a `blast`: the Invid that set this car off (#3571), if any. */
	readonly who?: InvidKind;
}

/** A hit on its way to a car: what it does, when it lands and where on it. */
interface Pending<K> {
	readonly key: K;
	readonly due: number;
	readonly damage: number;
	readonly point?: Point;
	readonly who?: InvidKind;
}

/** A street car's key: its prop id in the run (#2425); any name in a test. */
type CarKey = string | number;

/** What the run's street cars have taken (#2425, `Run.street`): plain data, replaced and never written in place. */
export interface DamageState<K extends CarKey> {
	/** Damage landed on each car. */
	readonly taken: Readonly<Partial<Record<K, number>>>;
	/** Cars blown. */
	readonly wrecks: readonly K[];
	/** Cars burning, each on its fuse (#1853). */
	readonly fuses: readonly { readonly key: K; readonly fuse: Fuse }[];
	/** Hits in the air. */
	readonly pending: readonly Pending<K>[];
}

/** Every car whole: a new run's. */
export const WHOLE_CARS: DamageState<never> = { taken: {}, wrecks: [], fuses: [], pending: [] };

/**
 * The run's damage to its cars, keyed by car. A hit is booked when it is
 * fired, `due` when the round lands, and counts from then. The hit that
 * empties a car lights its fuse (#1853, drive/fuse CAR_FUSE, the same rule as
 * a driven or moved car's): it burns, its hits still sparking and changing
 * nothing, and blows when the fuse burns down. A wreck takes no more; a new
 * run makes every car whole.
 */
export class CarDamage<K extends CarKey> {
	/** The run's record these rules read and replace (#2425). */
	state: DamageState<K> = WHOLE_CARS;

	constructor(
		private readonly hp: number = CAR_BLAST.hp,
		private readonly dentAt: number = CAR_BLAST.dentAt,
		private readonly fuseMs: number = CAR_FUSE.ms
	) {}

	/** Rounds landed on a car so far. */
	hits(key: K): number {
		return this.state.taken[key] ?? 0;
	}

	/** Whether a car has blown. */
	isWreck(key: K): boolean {
		return this.state.wrecks.includes(key);
	}

	/** Whether a car is burning, its fuse lit (#1853). */
	isBurning(key: K): boolean {
		return !!this.fuseOf(key);
	}

	/** A burning car's fuse; undefined for one not burning. */
	fuseOf(key: K): Fuse | undefined {
		return this.state.fuses.find((f) => f.key === key)?.fuse;
	}

	/** The cars burning now (#1853), for the view's fire. */
	burning(): K[] {
		return this.state.fuses.map((f) => f.key);
	}

	/** Cars blown this run. */
	get wrecked(): number {
		return this.state.wrecks.length;
	}

	/** A round fired at a car, landing at `due` (ms) at `point`: counted once it lands. */
	shoot(key: K, due: number, damage = 1, point?: Point, who?: InvidKind): void {
		if (this.isWreck(key) || !(damage > 0)) return;
		const hit = { key, due, damage, ...(point ? { point } : {}), ...(who ? { who } : {}) };
		this.state = { ...this.state, pending: [...this.state.pending, hit] };
	}

	/**
	 * At `now`: the rounds that have landed, in the order they did (the one
	 * that empties a car lights it), then the cars whose fuse burnt down.
	 */
	frame(now: number): CarHit<K>[] {
		const s = this.state;
		const due = s.pending.filter((p) => p.due <= now);
		if (!due.length && !s.fuses.some((f) => fuseBurnt(f.fuse, now))) return [];
		const out: CarHit<K>[] = [];
		const taken: Partial<Record<K, number>> = { ...s.taken };
		const fuses = [...s.fuses];
		for (const p of due.sort((a, b) => a.due - b.due)) {
			if (this.isWreck(p.key)) continue;
			const before = taken[p.key] ?? 0;
			const lit = fuses.some((f) => f.key === p.key);
			// Burning, a round still rings and sparks; it never shortens the fuse.
			const after = lit ? before : before + p.damage;
			taken[p.key] = after;
			const kind = lit
				? 'hit'
				: after >= this.hp
					? 'ignite'
					: before < this.dentAt && after >= this.dentAt
						? 'dent'
						: 'hit';
			if (kind === 'ignite') fuses.push({ key: p.key, fuse: lightFuse(p.due, this.fuseMs, p.who) });
			out.push({ key: p.key, kind, at: p.due, ...(p.point ? { point: p.point } : {}) });
		}
		const blown = fuses.filter((f) => fuseBurnt(f.fuse, now));
		for (const { key, fuse } of blown)
			out.push({ key, kind: 'blast', at: fuse.until, ...(fuse.by ? { who: fuse.by } : {}) });
		this.state = {
			taken,
			wrecks: blown.length ? [...s.wrecks, ...blown.map((f) => f.key)] : s.wrecks,
			fuses: fuses.filter((f) => !blown.includes(f)),
			pending: s.pending.filter((p) => p.due > now)
		};
		return out;
	}

	/** A car taken off the street whole (#1129): the rounds still in the air for it land on nothing, and its fire is out. */
	drop(key: K): void {
		const { pending, fuses } = this.state;
		this.state = {
			...this.state,
			pending: pending.filter((p) => p.key !== key),
			fuses: fuses.filter((f) => f.key !== key)
		};
	}

	/** A new run: every car whole, nothing in the air. */
	reset(): void {
		this.state = WHOLE_CARS;
	}
}

/** 0..1: a blast's level `distance` metres off. */
export function blastFalloff(distance: number): number {
	if (!(distance >= 0) || distance >= CAR_BLAST.farthest) return 0;
	return CAR_BLAST.halfAt / (CAR_BLAST.halfAt + distance);
}
