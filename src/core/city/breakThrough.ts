// Running over a breakable (#413): a car, tree, light, sign or bin slows
// whatever runs into it and never stops it. Engine-free, and one rule for the
// player's craft in every form and the city's intruder alike. What still stops
// a mover is what cannot break: buildings, the hold, the decks, the tram line.
import { breakKindOf, type ThroughBody } from './breakables';
import type { Lead } from '../guide/lead';
import { pointAt, type Path } from '../mission/path';
import { itemSize, shut, type ItemRef } from './kits';

/** The tuning, one place. Taste call (pacing): every number is a guess. */
export const BREAK_THROUGH = {
	/**
	 * The mover's mass, kg: a VF-1 at about its loaded weight. The intruder
	 * goes through on the same rule (nothing in canon gives its mass).
	 */
	moverMass: 18_000,
	/**
	 * How much more an object holds a mover back than its mass alone: a car's
	 * wheels on the road, a post bolted down, a tree's roots. Inelastic with
	 * this, a parked car costs a craft about a fifth of its speed.
	 */
	grip: 3,
	/** Whatever one step runs through, at least this share of the speed is kept: it never stops. */
	minKept: 0.4,
	/** The jolt: camera shake per m/s lost, and at most this much. */
	joltPerMs: 0.05,
	joltMax: 1.2
} as const;

/** Mass (kg) by item at scale 1; a kit missing here takes its kind's. Guesses. */
const MASS: Readonly<Partial<Record<ItemRef, number>>> = {
	// River City's (#1044): a car's kerb weight, its door left open or not (`shut`).
	'rivercars/hatch': 1150,
	'rivercars/ev': 1500,
	'rivercars/classic': 1200,
	'rivercars/sedan': 1400,
	'rivercars/taxi': 1400,
	'rivercars/van': 2100,
	'lights/signal': 250,
	'lights/crossing': 120,
	'street/lamp': 200,
	'vending/vending': 300,
	'street/postbox': 120,
	'street/barrel': 40,
	'street/bin': 30,
	'street/basket': 15,
	'street/sawhorse': 15,
	'street/aboard': 10,
	'street/cone': 3,
	// The EH98 street props (#1045): as the old item in their place, by what they are.
	'megaprops/lamp': 200,
	'jsprops/light': 200,
	'rcprops/lamp': 200,
	'jsprops/pole': 900,
	'megaprops/signal': 250,
	'megaprops/crossing': 120,
	'jsprops/vending': 300,
	'jsprops/phone': 250,
	'jsprops/mailbox': 60,
	'megaprops/bin': 30,
	'jsprops/bicycle': 15,
	'yards/picket': 20,
	'yards/picket-gap': 15,
	'yards/privacy': 40,
	'yards/mailbox': 15,
	'yards/bike': 10,
	// The heaps (#1210): what a full crate or a pallet weighs; the barrier is concrete.
	'breakprops/crate': 25,
	'breakprops/crate-large': 60,
	'breakprops/crate-long': 40,
	'breakprops/carton': 5,
	'breakprops/pallet': 20,
	'breakprops/barrier': 900
};

const KIND_MASS = { car: 1300, pole: 100, tree: 600, heap: 25 } as const;

/**
 * An item's mass, kg. A tree grows with its height (trees/fir at scale 1 is
 * about 9 m, 600 kg), as the cube of its scale.
 */
export function massOf(item: ItemRef, scale = 1): number {
	const kind = breakKindOf(item);
	if (!kind) return 0;
	if (kind === 'tree') return KIND_MASS.tree * (itemSize(item)[1] / 9) * scale ** 3;
	return MASS[shut(item)] ?? KIND_MASS[kind];
}

/**
 * The speed kept (m/s) after running through an object of `mass` kg at
 * `speed` m/s: an inelastic knock, so what is lost grows with the object's
 * mass and with the speed. Never below `minKept` of the speed: slowed, not stopped.
 */
export function breakThrough(
	mass: number,
	speed: number,
	moverMass: number = BREAK_THROUGH.moverMass
): number {
	if (mass <= 0 || speed <= 0) return speed;
	const held = mass * BREAK_THROUGH.grip;
	const share = moverMass / (moverMass + held);
	return speed * Math.max(share, BREAK_THROUGH.minKept);
}

/** Everything one step ran through, in turn: the speed kept, never below `minKept` of it. */
export function breakThroughAll(
	masses: readonly number[],
	speed: number,
	moverMass: number = BREAK_THROUGH.moverMass
): number {
	let kept = speed;
	for (const m of masses) kept = breakThrough(m, kept, moverMass);
	return Math.max(kept, speed * BREAK_THROUGH.minKept);
}

/** The camera's jolt for `lost` m/s of speed. */
export function joltOf(lost: number): number {
	return Math.min(BREAK_THROUGH.joltMax, Math.max(0, lost) * BREAK_THROUGH.joltPerMs);
}

/**
 * The space a mover sweeps through the street's props: `reach` metres either
 * side of its centre line, from `below` under its centre to `above` over it.
 */
export type Body = ThroughBody;

/** The fighter: the fuselage, not the wingtips. */
export const FIGHTER_BODY: Body = { reach: 2.5, below: 1.5, above: 1.5 };

/** Guardian or Battloid on its legs, the centre `footHeight` over the soles. */
export const legsBody = (footHeight: number): Body => ({
	reach: 2,
	below: footHeight,
	above: 3
});

/** The intruder: a power armour's frame. */
export const INTRUDER_BODY: Body = { reach: 2, below: 2.5, above: 2.5 };

/**
 * The intruder, slowed (#413): `kept` of this step's travel along its route,
 * the rest given back. Its own pace takes it on from there next step.
 */
export function slowLead(lead: Lead, path: Path, kept: number): Lead {
	const step = Math.hypot(
		lead.position.x - lead.before.x,
		lead.position.y - lead.before.y,
		lead.position.z - lead.before.z
	);
	if (step <= 0 || kept >= 1) return lead;
	const travelled = Math.max(0, lead.travelled - step * (1 - kept));
	return { ...lead, travelled, position: pointAt(path, travelled) };
}

/** A contact at least this fast (m/s) into a wall is a slam; slower, a scrape. */
export const SLAM_SPEED = 12;

/** What a contact at `speed` m/s is to the street and the glass, and how hard (0 to 1). */
export function slamOf(speed: number): { cause: 'slam' | 'scrape'; strength: number } {
	return {
		cause: speed >= SLAM_SPEED ? 'slam' : 'scrape',
		strength: Math.min(1, Math.max(0, (speed - SLAM_SPEED) / 60))
	};
}
