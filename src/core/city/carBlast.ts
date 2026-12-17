/**
 * Cars that blow up (#479, David): every parked car in Macross City takes so
 * many rounds, then goes up in a fireball and burns out to a charred wreck that
 * stays for the run. Its alarm, if it was going, stops with it. Engine-free:
 * how much a car takes, which hits have landed, and when it blows.
 * render/city/breakablesView.ts finds the car a round passes through
 * (core/city/breakables `carOnLine`), and draws, sounds and burns what this says.
 *
 * Every round that lands on a car shows (#890): a spark where it strikes, a
 * dent once it has taken `dentAt`, then the blast.
 *
 * Standard since it shipped, David asked for it directly; `?carblast=off` is
 * the kill switch. Pacing guess, not yet seen by David: every number here.
 */
import { CAR_FUSE } from '../drive/fuse';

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
	 * where it crumples; `blast`: the round that finished it.
	 */
	readonly kind: 'hit' | 'dent' | 'blast';
	/** When it landed (ms of the run's clock). */
	readonly at: number;
	/** Where it struck the car, when the shot said (#890: its spark). */
	readonly point?: Point;
}

type Pending<K> = { key: K; due: number; damage: number; point: Point | undefined };

/**
 * The run's damage to its cars, keyed by car. A hit is booked when it is
 * fired, `due` when the round lands, and counts from then. A wreck takes no
 * more; a new run makes every car whole.
 */
export class CarDamage<K> {
	private readonly taken = new Map<K, number>();
	private readonly wrecks = new Set<K>();
	private pending: Pending<K>[] = [];

	constructor(
		private readonly hp: number = CAR_BLAST.hp,
		private readonly dentAt: number = CAR_BLAST.dentAt
	) {}

	/** Rounds landed on a car so far. */
	hits(key: K): number {
		return this.taken.get(key) ?? 0;
	}

	/** Whether a car has blown. */
	isWreck(key: K): boolean {
		return this.wrecks.has(key);
	}

	/** Whether a car is burning, its fuse lit (#1853). Stub: the tests come first. */
	isBurning(_key: K): boolean {
		return CAR_FUSE.ms < 0;
	}

	/** The cars burning now (#1853). Stub: the tests come first. */
	burning(): IterableIterator<K> {
		return new Map<K, true>().keys();
	}

	/** Cars blown this run. */
	get wrecked(): number {
		return this.wrecks.size;
	}

	/** A round fired at a car, landing at `due` (ms) at `point`: counted once it lands. */
	shoot(key: K, due: number, damage = 1, point?: Point): void {
		if (this.wrecks.has(key) || !(damage > 0)) return;
		this.pending.push({ key, due, damage, point });
	}

	/** At `now`: the rounds that have landed, in the order they did; the last one on a car blows it. */
	frame(now: number): CarHit<K>[] {
		if (!this.pending.length) return [];
		const due: Pending<K>[] = [];
		const keep: Pending<K>[] = [];
		for (const p of this.pending) (p.due <= now ? due : keep).push(p);
		this.pending = keep;
		const out: CarHit<K>[] = [];
		for (const p of due.sort((a, b) => a.due - b.due)) {
			if (this.wrecks.has(p.key)) continue;
			const before = this.taken.get(p.key) ?? 0;
			const taken = before + p.damage;
			this.taken.set(p.key, taken);
			const kind =
				taken >= this.hp ? 'blast' : before < this.dentAt && taken >= this.dentAt ? 'dent' : 'hit';
			if (kind === 'blast') this.wrecks.add(p.key);
			out.push(
				p.point ? { key: p.key, kind, at: p.due, point: p.point } : { key: p.key, kind, at: p.due }
			);
		}
		return out;
	}

	/** A car taken off the street whole (#1129): the rounds still in the air for it land on nothing. */
	drop(key: K): void {
		this.pending = this.pending.filter((p) => p.key !== key);
	}

	/** A new run: every car whole, nothing in the air. */
	reset(): void {
		this.taken.clear();
		this.wrecks.clear();
		this.pending = [];
	}
}

/** 0..1: a blast's level `distance` metres off. */
export function blastFalloff(distance: number): number {
	if (!(distance >= 0) || distance >= CAR_BLAST.farthest) return 0;
	return CAR_BLAST.halfAt / (CAR_BLAST.halfAt + distance);
}
