/**
 * Where the rider's shots land on Earth (#3451): the hand blaster's, the
 * Cyclone's saddle gun's and its armour's, on a wall, the ground or a tree.
 * Engine-free, and only reads: the layout, the street, and what the step says
 * landed. ./city says how each sounds and how many at once; src/main.ts places it.
 *
 * David brought no file for these and said to use the city's sounds (#3480 A),
 * so each is what the gun pod's round makes there in Macross City: his
 * `concrete_damage`, `roof_damage` and `small_tree_damage`, and his
 * `wood_splinter` takes on a wooden home or fence (#3454).
 *
 * What has its own sound already is left to it: glass, a car, a rock (./nature),
 * and whatever the shot breaks, but a wooden crate: that splinters under every
 * shot, the last one too, and its crunch follows as it goes (#4291).
 *
 * Taste call (taste:audio): which sound for what is a guess, not yet heard by David.
 */
import { breakKindOf, isPanel, offBox, TRUNK } from '../city/breakables';
import type { Placement } from '../city/dressing';
import type { CityLayout } from '../city/layout';
import { buildingParts, groundSurface, surfaceAt } from '../city/surface';
import type { Vec3 } from '../math';
import type { RunRules, RunStep } from '../run';
import { impactEvent, isCrate, type CityEvent } from './city';
import { isRock, onRock } from './nature';
import { timberHit } from './timber';

/** A bolt this near (m) a thing is on it: it lands right on what stopped it. */
const ON = 0.3;

export interface ShotLanding {
	readonly event: CityEvent;
	readonly at: Vec3;
	/** Ms its bolt flies first. */
	readonly delayMs: number;
}

type Step = Pick<RunStep, 'blaster' | 'armour' | 'street'> & {
	readonly run: Pick<RunStep['run'], 'cars' | 'street'>;
};

/** What of the street a bolt landing at `at` struck: `own` for what sounds for itself, null for nothing. */
function streetEvent(
	{ run, street }: Step,
	placements: readonly Placement[],
	at: Vec3
): CityEvent | 'own' | null {
	const breaks = run.street?.breaks;
	if (onRock(placements, at, ON)) return 'own';
	for (const [id, p] of placements.entries()) {
		// Nothing the town holds is as wide as this.
		if (Math.abs(p.x - at.x) > 12 || Math.abs(p.z - at.z) > 12) continue;
		// Through an arch, or past its edge: not on its stone.
		if (isRock(p.item)) continue;
		const kind = breakKindOf(p.item);
		if (kind === 'tree') {
			if (breaks?.down[id] || breaks?.gone[id] || at.y < p.y) continue;
			// A trunk is a square post to a bolt: its corners are the furthest off.
			if (Math.hypot(p.x - at.x, p.z - at.z) <= TRUNK * p.scale * Math.SQRT2 + ON) return 'treeHit';
			continue;
		}
		if (offBox(p, at) > ON) continue;
		if (kind === 'car') {
			if (!breaks?.gone[id]) return 'own';
			continue;
		}
		const crate = isCrate(p.item);
		// Broken by this very shot: a crate splinters where it lands (#4291) and crunches as it
		// goes; anything else has only its own crunch, on the way.
		if (breaks?.due.includes(id) || street?.broke?.some((b) => b.id === id))
			return crate ? 'timber' : 'own';
		if (breaks?.down[id] || breaks?.gone[id]) continue;
		if (crate) return 'timber';
		return isPanel(p.item) ? 'timber' : 'ground';
	}
	return null;
}

/** Whether a bolt landing at `at` struck a car the player moved, or the Cyclone. */
function onMoved({ run }: Step, rules: Pick<RunRules, 'drive'>, at: Vec3): boolean {
	return !!run.cars?.some((m) => {
		const car = rules.drive?.cars[m.id];
		if (!car) return false;
		const [c, s] = [Math.cos(m.heading), Math.sin(m.heading)];
		const [dx, dz] = [at.x - m.x, at.z - m.z];
		return (
			at.y > m.y + ON / 2 &&
			at.y < m.y + car.h + ON &&
			Math.abs(dx * c - dz * s) < car.hw + ON &&
			Math.abs(dx * s + dz * c) < car.hd + ON
		);
	});
}

/** The step's shots that land on a wall, the ground or a tree, and the sound each makes there. */
export function shotLandings(
	step: Step,
	layout: CityLayout,
	placements: readonly Placement[],
	rules: Pick<RunRules, 'drive'>
): ShotLanding[] {
	const out: ShotLanding[] = [];
	for (const shot of [step.blaster?.shot, step.armour?.shot]) {
		if (shot?.lands !== 'world' || shot.pane) continue;
		const { to: at, travelMs: delayMs } = shot;
		// Core's word (#3988): among its boughs, or as the tree goes down.
		if (shot.tree) {
			out.push({ event: 'treeHit', at, delayMs });
			continue;
		}
		if (onMoved(step, rules, at)) continue;
		const struck = streetEvent(step, placements, at);
		if (struck === 'own') continue;
		const surface = surfaceAt(buildingParts(layout), at, ON);
		const event =
			struck ??
			(surface && timberHit(layout, 'round', at)?.event) ??
			impactEvent('round', surface, groundSurface(layout, at), false);
		if (event) out.push({ event, at, delayMs });
	}
	return out;
}
