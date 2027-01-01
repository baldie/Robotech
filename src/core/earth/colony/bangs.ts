/**
 * What goes off or comes down in the town, as evidence (#4057): the flash, the bang and the
 * shake of every blast of ./blasts, on the step it went off. One that sets off another is two.
 *
 * Its smoke is ./aftermath's, under the same key, so the two are one occurrence: what there
 * is to look at is all said there, and none of it here.
 */
import type { Building } from '../../city/layout';
import { footprintOf } from '../../city/ruin';
import type { RunRules } from '../../run';
import { HEARS } from '../soldierStep';
import { SHAKES } from '../trooperStep';
import { blastsIn, type Blast } from './blasts';
import type { Fact } from './evidence';
import { NO_FACTS, type Producer } from './producers';

/** Guesses, but for how far each is heard and felt, which is the game's own (to be tuned with ./evidence `LIMITS`). */
export const BLAST = {
	flash: { strength: 1, reach: 150 },
	sound: { strength: 1, reach: HEARS.blast },
	shake: { strength: 1, reach: SHAKES.blast }
} as const;
/** How far one spreads (m), as a missile's does at full strength: on a wall this far up, it still shakes the ground. */
const SPREAD = 3;

export const COLLAPSE = {
	sound: { strength: 1, reach: 150 },
	shake: { strength: 1, reach: 150 }
} as const;
/** A house is told of from this far over its roof (m), as its smoke is: its own walls hide its middle from every side. */
const OVER = 2;

/**
 * The ways an older path has told of one: a Soldier has heard the missiles and the mines, and
 * a buried Shock Trooper felt them and the cars (../soldierStep, ../trooperStep). Nobody has
 * been told of a house but by its rumble, which is over (../houseHarm `shakenBy`).
 */
const TOLD = { mine: ['sound', 'shake'], burst: ['sound', 'shake'], car: ['shake'] } as const;

function collapse(key: string, b: Building): Fact {
	const { x0, x1, z0, z1 } = footprintOf(b);
	const top = Math.max(...b.parts.map((p) => p.y1)) + OVER;
	const foot = Math.min(...b.parts.map((p) => p.y0));
	return {
		source: 'collapse',
		key,
		at: { x: (x0 + x1) / 2, y: top, z: (z0 + z1) / 2 },
		// All of it comes down on the ground, though it is told by its top.
		radius: Math.max(Math.hypot(x1 - x0, z1 - z0) / 2, top - foot),
		channels: COLLAPSE,
		danger: true
	};
}

function bangOf({ kind, key, at, building }: Blast, rules: RunRules): Fact | null {
	if (kind === 'house') {
		const b = building === undefined ? null : rules.scouts?.world.layout.buildings[building];
		return b ? collapse(key, b) : null;
	}
	if (!at) return null;
	return {
		...{ source: 'blast', key, at, radius: SPREAD },
		...{ channels: BLAST, echo: TOLD[kind], danger: true }
	};
}

export const wentOff: Producer = ({ step, rules, tick }) => {
	const blasts = blastsIn(step, tick);
	return blasts.length ? blasts.flatMap((b) => bangOf(b, rules) ?? []) : NO_FACTS;
};
