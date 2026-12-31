/**
 * What goes off or comes down in the town, as evidence (#4057): the armour's missiles where
 * they burst, mines, cars, and houses. Each is one occurrence where it happened, on the step
 * it did, and one that sets off another is two. The smoke and dust they leave are #4056's.
 */
import type { Building } from '../../city/layout';
import { footprintOf } from '../../city/ruin';
import type { Vec3 } from '../../math';
import { HEARS } from '../soldierStep';
import { SHAKES } from '../trooperStep';
import type { Channel, Fact } from './evidence';
import type { Producer } from './producers';

/** Guesses, but for how far each is heard and felt, which is the game's own (to be tuned with ./evidence `LIMITS`). */
export const BLAST = {
	flash: { strength: 1, reach: 150 },
	sight: { strength: 0.8, reach: 100 },
	sound: { strength: 1, reach: HEARS.blast },
	shake: { strength: 1, reach: SHAKES.blast }
} as const;
/** How far one spreads (m), as a missile's does at full strength: on a wall this far up, it still shakes the ground. */
const SPREAD = 3;

export const COLLAPSE = {
	sight: { strength: 1, reach: 120 },
	sound: { strength: 1, reach: 150 },
	shake: { strength: 1, reach: 150 },
	/** It is seen by the top of it going, this far over the roof (m): its own walls hide its middle from every side. */
	over: 2
} as const;

const blast = (key: string, at: Vec3, echo: readonly Channel[]): Fact => ({
	source: 'blast',
	key,
	at,
	radius: SPREAD,
	channels: BLAST,
	echo,
	danger: true
});
/** A car's is told at the road under it: a metre up, as the houses and the glass take it. */
const overRoad = ({ x, y, z }: Vec3): Vec3 => ({ x, y: y + 1, z });

/**
 * Every blast of the step. A Soldier has heard the missiles and the mines already, and a
 * buried Shock Trooper felt them all (../soldierStep, ../trooperStep); of a car a Soldier
 * has heard nothing.
 */
export const wentOff: Producer = ({ was, step }) => {
	const { armour, mines, carBlasts, street, run } = step;
	const left = new Set(run.mines?.set.map((m) => m.id));
	// `blew` is where they went off, in the order they lay (../mineStep `minesGo`).
	const gone = mines?.blew ? (was.mines?.set.filter((m) => !left.has(m.id)) ?? []) : [];
	return [
		...(armour?.bursts ?? []).map((b, k) => blast(`missile:${k}`, b.at, ['sound', 'shake'])),
		...(mines?.blew ?? []).map((at, k) =>
			blast(`mine:${gone[k]?.id ?? `at${k}`}`, at, ['sound', 'shake'])
		),
		...(carBlasts ?? []).map((c) => blast(`car:${c.id}`, overRoad(c.at), ['shake'])),
		// The street's own say it a metre up already (city/street).
		...(street?.blasts ?? []).map((c) => blast(`parked:${c.id}`, c.at, ['shake']))
	];
};

function collapse(id: number, b: Building): Fact {
	const { x0, x1, z0, z1 } = footprintOf(b);
	const { over, ...channels } = COLLAPSE;
	const top = Math.max(...b.parts.map((p) => p.y1)) + over;
	return {
		source: 'collapse',
		key: `house:${id}`,
		at: {
			x: (x0 + x1) / 2,
			y: top,
			z: (z0 + z1) / 2
		},
		// All of it comes down on the ground, though it is told by its top.
		radius: Math.max(Math.hypot(x1 - x0, z1 - z0) / 2, top - Math.min(...b.parts.map((p) => p.y0))),
		channels,
		danger: true
	};
}

/** A house as it starts down. Its rumble before that is an older path's: they get clear of it (../houseHarm `shakenBy`). */
export const houseFell: Producer = ({ step, rules }) =>
	(step.ruins?.events ?? []).flatMap(({ kind, building }) => {
		const b = kind === 'fall' ? rules.scouts?.world.layout.buildings[building] : undefined;
		return b ? [collapse(building, b)] : [];
	});
