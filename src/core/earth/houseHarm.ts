/**
 * The Invid and the town's houses (#3418). David: "the enforcer and the Royal
 * Command Battloid ... should be the only ones capable of bringing a building
 * down. This means that the others can damage a building up until a point but
 * not beyond that", and "It's less about the number of beams and more about the
 * damage done."
 *
 * - **What they do to one** is damage, off the one strength every building has
 *   (city/ruin): it falls when there is none left, whoever took it. Nothing
 *   counts hits.
 * - **Who can finish it** is `FELLS`. Any other's damage stops just short of the
 *   last leg (city/ruin `Ruins.wear`): so when every window goes, something that
 *   can bring it down is at it, and it is time to get out.
 * - **What it does to them.** One in, on or right against a house as it starts to
 *   sink goes down with it. They know what the rumble means and get clear
 *   (`shakenBy`), but one with its eyes on its quarry stays too long.
 *
 * Whoever does the harm says so on the step (`RunStep.invidHits`), a beam on
 * every tick it is on a wall (`beamHarm`). The Enforcer's is ./enforcerStep's; the
 * Royal Command Battloid does not fight yet: its own is here for it.
 *
 * Engine-free. Taste call (pacing): every number is a guess, not yet seen by
 * David (Taste.md).
 */
import type { Rect } from '../city/layout';
import type { Vec3 } from '../math';
import { grown, type Spot } from './openGround';
import type { InvidKind } from './tremors';

/** Something of theirs landing on whatever is at `at`: how much it takes off a house there. */
export interface InvidHit {
	readonly who: InvidKind;
	readonly at: Vec3;
	readonly damage: number;
	/** Not now, whoever it is: enough of them are coming down already (#3426, ./enforcerBeam `spared`). */
	readonly spares?: true;
}

/** Which of them can bring a house down. */
export const FELLS: Readonly<Record<InvidKind, boolean>> = {
	scout: false,
	soldier: false,
	shockTrooper: false,
	enforcer: true,
	royalCommand: true
};

export const INVID_HARM = {
	/** A Scout's claw on a wall, of a house's 80: one alone takes about 36 s to do its worst. */
	claw: 2,
	/** An Enforcer's beam, for each second it is on the house: one burning badly (28 left) goes in under a second and a half. */
	beam: 20,
	/** It harms the house it lands in, or this near (m). */
	reach: 0.5
} as const;

/** What an Enforcer's beam takes off the house it is on in `dtMs`. */
export const beamHarm = (dtMs: number): number => (INVID_HARM.beam * dtMs) / 1000;

export const HOUSE_FALL = {
	/** An Invid whose middle is this near a falling house's walls (m) goes down with it: it stands 2.4 off one it is up against. */
	near: 3.5,
	/** It gets this much further off than that (m). */
	clear: 1.5,
	/** It knows the rumble for what it is after this long, ms... */
	noticeMs: 600,
	/** ...and with its quarry in sight, only this long into its 4 s: too late to get clear, turning round. */
	holdMs: 3400
} as const;

/** A house rumbling: its plan, and how long it has (ms). */
export interface Rumble {
	readonly building: number;
	readonly plan: Rect;
	readonly ms: number;
}

/** Whether `p` is within `by` of `r` on plan. */
export const beside = (r: Rect, { x, z }: Spot, by: number): boolean => {
	const g = grown(r, by);
	return x > g.x0 && x < g.x1 && z > g.z0 && z < g.z1;
};

/** The house coming down that one at `here`, its quarry in sight or not (`has`), makes off from now. */
export const shakenBy = (
	rumbles: readonly Rumble[],
	here: Spot,
	has: boolean
): Rumble | undefined =>
	rumbles.find(
		(r) =>
			r.ms >= (has ? HOUSE_FALL.holdMs : HOUSE_FALL.noticeMs) &&
			beside(r.plan, here, HOUSE_FALL.near + HOUSE_FALL.clear)
	);

/** Where it gets clear of `r` soonest, of the spots it can stand on (`free`); null where it can't. */
export function clearOfFall(r: Rumble, here: Spot, free: (p: Spot) => Spot): Spot | null {
	const by = HOUSE_FALL.near + HOUSE_FALL.clear;
	const out = grown(r.plan, by + 0.5);
	const off = (p: Spot) => Math.hypot(p.x - here.x, p.z - here.z);
	const [best] = [
		{ x: out.x0, z: here.z },
		{ x: out.x1, z: here.z },
		{ x: here.x, z: out.z0 },
		{ x: here.x, z: out.z1 }
	]
		.map(free)
		.filter((p) => !beside(r.plan, p, by))
		.sort((a, b) => off(a) - off(b));
	return best ?? null;
}
