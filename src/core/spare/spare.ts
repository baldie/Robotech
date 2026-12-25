/**
 * The parked Veritech and its one spare (#451, the roguelike loop, design
 * note PR #429). David, on the call (2026-12-09):
 *
 * - the Zentraedi can attack your parked Veritech if they see it, but a
 *   parked Veritech makes no noise, so it only draws them by being seen
 *   (guide/roam: the intruder's eyes, the same spotting as #449);
 * - you are alerted when it is under attack, so you can get back to it
 *   (`underAttack`: core/death/alarm sounds it, main.ts marks the machine);
 * - if it is destroyed, bay doors open in the ground on the far side of the
 *   city and a spare Veritech is pushed up (`placeBay`, `riseOf`); you make
 *   it all the way there on foot. Since #1774 (David, 2026-12-16: "the spare
 *   veritech should spawn on a lowered platform in the bunker") it waits
 *   instead on the lowered deck of the hangar furthest from the wreck
 *   (`furthestHangar`, core/run spareInHangar); the street bay is the
 *   fallback in a city with no hangar, or with `?sparehangar=off`;
 * - one spare a run: lose the second and the run ends in MIA (core/run);
 * - the spare keeps your protoculture ticks but comes up nearly empty: the
 *   gun pod charged, no missiles and no toolkit (`spareMeters`).
 *
 * Standard since David kept it (#619); `?spare=off` is the kill switch. It
 * needs Death (#441, `?death=off` turns both off): losing a machine is death's,
 * so without it nothing is lost.
 *
 * Engine-free. core/run keeps a `Hangar` on the run; every number in SPARE is
 * a guess (taste:pacing), not yet seen by David.
 */
import { gap, point, spread } from '../city/placement';
import { baseMeters, type MeterTuning, type Meters } from '../meters/meters';
import type { Box } from '../collision/proxy';
import type { Vec3 } from '../math';
import { blockedOver, runway, TAKEOFF } from './takeoff';

export const SPARE = {
	/** Spares a run: one (David). */
	spares: 1,
	/**
	 * Where the bay may open, from where the machine was lost, metres on plan:
	 * the far side of the city (David), and #439 rule 4, away from where the
	 * player parks. Out past `near`, a long run; inside `far`, about a minute's
	 * sprint at most (8.5 m/s), so the run is the tense minute, not a chore.
	 */
	near: 450,
	far: 800,
	/** And this far from the intruder, so the spare is not up under its guns. */
	clearOfIntruder: 200,
	/** An intersection with a car, a lamp or a pylon this close to its middle cannot take a bay. */
	clearOfProps: 12,
	/** The doors slide open over this, ms... */
	doorsMs: 1600,
	/** ...then the lift pushes the machine up from `depth` metres down, over this. */
	riseMs: 4200,
	depth: 14,
	/** The under-attack alert holds this long after the last round at the machine, ms. */
	alertMs: 4000,
	/**
	 * The spare waits (#674, standard; `?sparewait=off` is the kill switch):
	 * up its bay as a Fighter on its wheels, and out of the Zentradi's world
	 * until the pilot first climbs in (`Hangar.untouched`). Off, it comes up
	 * standing in Guardian, a target from the moment it is up, as #451 had it.
	 * The street bay's alone (#1774): in a hangar the spare always waits.
	 */
	waits: true as boolean,
	/**
	 * Its engines cold while it waits (#730, standard; `?sparethrust=on` is the
	 * kill switch): on its wheels with nobody in it, no flame, no pilot glow and
	 * no engine note, until the pilot climbs in. On, it idles there as #674 had it.
	 */
	cold: true as boolean,
	/**
	 * It waits in a hangar (#1774, standard; `?sparehangar=off` is the `sim`
	 * kill switch): on the lowered deck of the U.N. Spacy hangar furthest from
	 * where the machine went down, not up a street bay. Off, or in a city with
	 * no hangar, it comes up a street bay as #451 had it.
	 */
	hangar: true as boolean
} as const;

export type SpareTuning = typeof SPARE;

/** The bay the spare rises from: where on the street, and when it began to open. */
export interface Bay {
	readonly at: Vec3;
	/** The run's clock when the doors began to open, ms. */
	readonly atMs: number;
}

/** The run's machines (#451): spares left, the bay once one is up, and the attack on the parked one. */
export interface Hangar {
	/** Spares still in the bays. */
	readonly spares: number;
	/** The bay the spare rose from; null until the first machine is lost. */
	readonly bay: Bay | null;
	/** Where the last machine was lost, and when: the wreck burns there a while. */
	readonly wreck: { readonly at: Vec3; readonly atMs: number } | null;
	/** The run's clock when the intruder last fired on the parked machine, ms; null never (#1979: JSON-safe). */
	readonly firedAt: number | null;
	/**
	 * The spare is up its bay and nobody has climbed into it yet (#674): no
	 * foe sees it, hunts it or fires on it, and nothing hurts it. The danger
	 * is the pilot's on the way. From the first time they get in it is an
	 * ordinary Veritech. Absent reads as false.
	 */
	readonly untouched?: boolean;
	/**
	 * The hangar whose lowered deck the spare waits on (#1774), by its index in
	 * the city's hangars (`RunRules.spacy.hangars`); absent with a street bay,
	 * or before any machine is lost.
	 */
	readonly deck?: number;
}

export function createHangar(t: SpareTuning = SPARE): Hangar {
	return { spares: t.spares, bay: null, wreck: null, firedAt: null };
}

/** The spare is still out of the Zentradi's world (#674): up, or coming up, and never boarded. */
export function untouched(h: Hangar | null): boolean {
	return !!h?.untouched;
}

const spareWord = (search: string) =>
	new URLSearchParams(search).get('spare')?.trim().toLowerCase();

const offWord = (word: string | undefined) => word === 'off' || word === '0' || word === 'false';

/**
 * The spare Veritech (#451, standard since #619): the tuning; null with
 * `?spare=off`. `?spare=bay` stages the spare coming up (`spareStaged`).
 * `?sparewait=off` (#674's kill switch) brings it up as #451 had it: standing
 * in Guardian, and a target from the moment it is up. `?sparethrust=on`
 * (#730's kill switch) lets it idle, lit and humming, while it waits.
 */
export function pickSpare(search: string): SpareTuning | null {
	if (offWord(spareWord(search))) return null;
	const params = new URLSearchParams(search);
	const wait = params.get('sparewait')?.trim().toLowerCase();
	const thrust = params.get('sparethrust')?.trim().toLowerCase();
	const lit = thrust === 'on' || thrust === '1' || thrust === 'true';
	// `sim`: `?sparehangar=off` (#1774) brings back the street bay with the hangar on.
	const bay = offWord(params.get('sparehangar')?.trim().toLowerCase());
	if (!offWord(wait) && !lit && !bay) return SPARE;
	return {
		...SPARE,
		...(offWord(wait) ? { waits: false } : {}),
		...(lit ? { cold: false } : {}),
		...(bay ? { hangar: false } : {})
	};
}

/**
 * The hangar the spare waits in (#1774): of the city's hangars, the one whose
 * lift is furthest on plan from `wreck`, where the machine went down (David,
 * 2026-12-16: "let's have it spawn at the furthest"). Every depot stands
 * (#1955), so every hangar counts. Null with none.
 */
export function furthestHangar(
	hangars: readonly { readonly at: { readonly x: number; readonly z: number } }[],
	wreck: { readonly x: number; readonly z: number }
): number | null {
	let best: number | null = null;
	let far = -1;
	hangars.forEach((h, i) => {
		const d = Math.hypot(h.at.x - wreck.x, h.at.z - wreck.z);
		if (d > far) {
			far = d;
			best = i;
		}
	});
	return best;
}

/**
 * `?spare=bay` (capture and debug only): the run opens with the spare already
 * coming up at the bay nearest ahead, the pilot on foot watching it from down
 * the street. Never the way to play it: the spare is standard.
 */
export function spareStaged(search: string): boolean {
	return spareWord(search) === 'bay';
}

/**
 * `?spare=deck` and `?spare=deckin` (#1774, capture and debug only; `sim`):
 * the run opens with the spare waiting on the lowered deck of the hangar
 * furthest from where the machine stood, the pilot on foot in the hall looking
 * at it (`deck`), or already in it, ready to ride up (`deckin`). Null otherwise.
 */
export function spareDeckStaged(search: string): 'foot' | 'aboard' | null {
	const w = spareWord(search);
	return w === 'deck' ? 'foot' : w === 'deckin' ? 'aboard' : null;
}

/** The parked machine is under attack: the intruder fired on it inside `alertMs`. */
export function underAttack(h: Hangar, clock: number, t: SpareTuning = SPARE): boolean {
	return clock - (h.firedAt ?? -Infinity) < t.alertMs;
}

/** Where the bay is in its opening, at `clock`: doors 0 shut to 1 open, rise 0 down to 1 up. */
export interface Rise {
	readonly doors: number;
	readonly rise: number;
	/** Metres the machine still stands below where it will stand. */
	readonly sink: number;
	/** Up and on its feet: the pilot can board. */
	readonly up: boolean;
}

const ease = (k: number) => k * k * (3 - 2 * k);

export function riseOf(bay: Bay, clock: number, t: SpareTuning = SPARE): Rise {
	const ms = Math.max(0, clock - bay.atMs);
	const doors = ease(Math.min(1, ms / t.doorsMs));
	const k = Math.min(1, Math.max(0, (ms - t.doorsMs) / t.riseMs));
	// Out of the dark fast, then slowing onto its stops.
	const rise = 1 - (1 - k) * (1 - k);
	return { doors, rise, sink: t.depth * (1 - rise), up: k >= 1 };
}

/** The spare is still coming up: nobody can board it yet. */
export function rising(h: Hangar | null, clock: number, t: SpareTuning = SPARE): boolean {
	return !!h?.bay && !riseOf(h.bay, clock, t).up;
}

/**
 * The bay for a machine lost at `wreck`: one of `candidates` between `near`
 * and `far` of it and clear of the intruder, the pick the seed's (city/placement
 * `spread`, #439). None qualifying, the candidate furthest from the wreck
 * inside `far`, else furthest of all; null with no candidates.
 */
export function placeBay(
	candidates: readonly Vec3[],
	wreck: Vec3,
	intruder: Vec3 | null,
	rnd: () => number,
	t: SpareTuning = SPARE,
	/** Where the others are (#3031): it comes up under nobody. */
	others: readonly Vec3[] = []
): Vec3 | null {
	const lost = point(wreck.x, wreck.z);
	const within = candidates.filter((c) => gap(point(c.x, c.z), lost) <= t.far);
	const keepFrom = [
		{ area: lost, distance: t.near },
		...(intruder ? [{ area: point(intruder.x, intruder.z), distance: t.clearOfIntruder }] : []),
		...others.map((p) => ({ area: point(p.x, p.z), distance: t.clearOfIntruder }))
	];
	const [pick] = spread(within, (c) => point(c.x, c.z), rnd, { spacing: 0, max: 1, keepFrom });
	if (pick) return pick;
	const pool = within.length ? within : candidates;
	let best: Vec3 | null = null;
	let gapBest = -1;
	for (const c of pool) {
		const d = Math.hypot(c.x - wreck.x, c.z - wreck.z);
		if (d > gapBest) {
			gapBest = d;
			best = c;
		}
	}
	return best;
}

/**
 * The bay for the spare (#792): `placeBay`'s pick, unless no side of it gives
 * the takeoff its clear run of street (spare/takeoff `clearRun`), when that
 * pad is struck off and the next pick is tried. Every pad short of it, the
 * one with the longest run.
 */
export function bayWithRunway(
	bays: readonly Vec3[],
	lost: Vec3,
	intruder: Vec3 | null,
	rnd: () => number,
	ground: readonly Box[],
	tuning: SpareTuning = SPARE,
	others: readonly Vec3[] = []
): Vec3 | null {
	const runOf = new Map<Vec3, number>();
	const runAt = (c: Vec3) => {
		let r = runOf.get(c);
		if (r === undefined) {
			r = runway(c, blockedOver(ground, c.y)).run;
			runOf.set(c, r);
		}
		return r;
	};
	let pool = bays;
	for (;;) {
		const pick = placeBay(pool, lost, intruder, rnd, tuning, others);
		if (!pick) break;
		if (runAt(pick) >= TAKEOFF.clearRun) return pick;
		pool = pool.filter((c) => c !== pick);
		if (!pool.length) break;
	}
	let best: Vec3 | null = null;
	for (const c of bays) if (!best || runAt(c) > runAt(best)) best = c;
	return best;
}

/**
 * What the spare comes up with (David): the protoculture ticks kept (every
 * bar's max as it was), but nearly empty: the gun pod charged, no
 * missiles, the bay back on what a run starts with. The toolkit (#446) is not carried over either.
 * The gun comes up full to the pilot's bar: `extra` is their capacity ticks
 * (#1981), never put on the machine.
 */
export function spareMeters(m: Meters, t: MeterTuning, extra = 0): Meters {
	const base = baseMeters(t);
	return {
		missiles: { max: m.missiles.max, level: 0 },
		// Empty, so it holds what a new machine starts with (#445).
		bay: base.bay,
		gun: { max: m.gun.max, level: m.gun.max + extra },
		gunIdleMs: null
	};
}
