/**
 * Cars that blow up (#479, David): every parked car in Macross City takes so
 * many rounds, then goes up in a fireball and burns out to a charred wreck that
 * stays for the run. Its alarm, if it was going, stops with it. Engine-free:
 * how much a car takes, which hits have landed, and when it blows.
 * render/city/breakablesView.ts finds the car a round passes through
 * (core/city/breakables `carOnLine`), and draws, sounds and burns what this says.
 *
 * Standard since it shipped, David asked for it directly; `?carblast=off` is
 * the kill switch. Pacing guess, not yet seen by David: every number here.
 */

export const CAR_BLAST = {
	/**
	 * Full-weight rounds a car takes before it blows: a gatling burst of a little
	 * under a second (20 a second, core/gun GUN). The Veritech's own land at
	 * core/combat/damage VERITECH's share (#638): 128 rounds, a missile 5.
	 */
	hp: 16,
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
	return !(raw === 'off' || raw === '0' || raw === 'false');
}

/** What a hit that has landed did to its car. */
export interface CarHit<K> {
	readonly key: K;
	/** `hit`: a round on it; `blast`: the round that finished it. */
	readonly kind: 'hit' | 'blast';
	/** When it landed (ms of the run's clock). */
	readonly at: number;
}

/**
 * The run's damage to its cars, keyed by car. A hit is booked when it is
 * fired, `due` when the round lands, and counts from then. A wreck takes no
 * more; a new run makes every car whole.
 */
export class CarDamage<K> {
	private readonly taken = new Map<K, number>();
	private readonly wrecks = new Set<K>();
	private pending: { key: K; due: number; damage: number }[] = [];

	constructor(private readonly hp: number = CAR_BLAST.hp) {}

	/** Rounds landed on a car so far. */
	hits(key: K): number {
		return this.taken.get(key) ?? 0;
	}

	/** Whether a car has blown. */
	isWreck(key: K): boolean {
		return this.wrecks.has(key);
	}

	/** Cars blown this run. */
	get wrecked(): number {
		return this.wrecks.size;
	}

	/** A round fired at a car, landing at `due` (ms): counted once it lands. */
	shoot(key: K, due: number, damage = 1): void {
		if (this.wrecks.has(key) || !(damage > 0)) return;
		this.pending.push({ key, due, damage });
	}

	/** At `now`: the rounds that have landed, in the order they did; the last one on a car blows it. */
	frame(now: number): CarHit<K>[] {
		if (!this.pending.length) return [];
		const due: { key: K; due: number; damage: number }[] = [];
		const keep: { key: K; due: number; damage: number }[] = [];
		for (const p of this.pending) (p.due <= now ? due : keep).push(p);
		this.pending = keep;
		const out: CarHit<K>[] = [];
		for (const p of due.sort((a, b) => a.due - b.due)) {
			if (this.wrecks.has(p.key)) continue;
			const taken = (this.taken.get(p.key) ?? 0) + p.damage;
			this.taken.set(p.key, taken);
			if (taken >= this.hp) {
				this.wrecks.add(p.key);
				out.push({ key: p.key, kind: 'blast', at: p.due });
			} else out.push({ key: p.key, kind: 'hit', at: p.due });
		}
		return out;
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
