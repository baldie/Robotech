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
import { CAR_FUSE, fuseBurnt, lightFuse, type Fuse } from '../drive/fuse';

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
}

type Pending<K> = { key: K; due: number; damage: number; point: Point | undefined };

/**
 * The run's damage to its cars, keyed by car. A hit is booked when it is
 * fired, `due` when the round lands, and counts from then. The hit that
 * empties a car lights its fuse (#1853, drive/fuse CAR_FUSE, the same rule as
 * a driven or moved car's): it burns, its hits still sparking and changing
 * nothing, and blows when the fuse burns down. A wreck takes no more; a new
 * run makes every car whole.
 */
export class CarDamage<K> {
	private readonly taken = new Map<K, number>();
	private readonly wrecks = new Set<K>();
	private readonly fuses = new Map<K, Fuse>();
	private pending: Pending<K>[] = [];

	constructor(
		private readonly hp: number = CAR_BLAST.hp,
		private readonly dentAt: number = CAR_BLAST.dentAt,
		private readonly fuseMs: number = CAR_FUSE.ms
	) {}

	/** Rounds landed on a car so far. */
	hits(key: K): number {
		return this.taken.get(key) ?? 0;
	}

	/** Whether a car has blown. */
	isWreck(key: K): boolean {
		return this.wrecks.has(key);
	}

	/** Whether a car is burning, its fuse lit (#1853). */
	isBurning(key: K): boolean {
		return this.fuses.has(key);
	}

	/** The cars burning now (#1853), for the view's fire. */
	burning(): IterableIterator<K> {
		return this.fuses.keys();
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

	/**
	 * At `now`: the rounds that have landed, in the order they did (the one
	 * that empties a car lights it), then the cars whose fuse burnt down.
	 */
	frame(now: number): CarHit<K>[] {
		if (!this.pending.length && !this.fuses.size) return [];
		const out: CarHit<K>[] = [];
		if (this.pending.length) {
			const due: Pending<K>[] = [];
			const keep: Pending<K>[] = [];
			for (const p of this.pending) (p.due <= now ? due : keep).push(p);
			this.pending = keep;
			for (const p of due.sort((a, b) => a.due - b.due)) {
				if (this.wrecks.has(p.key)) continue;
				const before = this.taken.get(p.key) ?? 0;
				const lit = this.fuses.has(p.key);
				// Burning, a round still rings and sparks; it never shortens the fuse.
				const taken = lit ? before : before + p.damage;
				this.taken.set(p.key, taken);
				const kind = lit
					? 'hit'
					: taken >= this.hp
						? 'ignite'
						: before < this.dentAt && taken >= this.dentAt
							? 'dent'
							: 'hit';
				if (kind === 'ignite') this.fuses.set(p.key, lightFuse(p.due, this.fuseMs));
				out.push(
					p.point
						? { key: p.key, kind, at: p.due, point: p.point }
						: { key: p.key, kind, at: p.due }
				);
			}
		}
		for (const [key, fuse] of this.fuses) {
			if (!fuseBurnt(fuse, now)) continue;
			this.fuses.delete(key);
			this.wrecks.add(key);
			out.push({ key, kind: 'blast', at: fuse.until });
		}
		return out;
	}

	/** A car taken off the street whole (#1129): the rounds still in the air for it land on nothing, and its fire is out. */
	drop(key: K): void {
		this.pending = this.pending.filter((p) => p.key !== key);
		this.fuses.delete(key);
	}

	/** A new run: every car whole, nothing in the air. */
	reset(): void {
		this.taken.clear();
		this.wrecks.clear();
		this.fuses.clear();
		this.pending = [];
	}
}

/** 0..1: a blast's level `distance` metres off. */
export function blastFalloff(distance: number): number {
	if (!(distance >= 0) || distance >= CAR_BLAST.farthest) return 0;
	return CAR_BLAST.halfAt / (CAR_BLAST.halfAt + distance);
}
