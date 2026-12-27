/**
 * What a fallen building's contents do (#531, David's addition on #454).
 * Engine-free.
 *
 * - **Protoculture** inside it: some is thrown out onto the rubble, where it
 *   can be seen and picked up from the pile (`scatterPickups`); the rest is
 *   buried with the building. A fallen building is closed to the foot world
 *   (core/onfoot/world `at`), so the radar (#415) no longer finds what is
 *   buried there, only what lies on the pile (#3328). Nothing tells the
 *   Zentraedi pods: they never went for it.
 * - **The stereo and the tape** (#450): core/cassette wreckBuilding.
 * - **The depots** (#446) never fall (#1955: they are bunkers), so they
 *   have no contents to lose. A neighbour's rubble keeps to its own lot.
 * - **The spare's bay** (#451) opens only at a street crossing
 *   (core/spare/bays), never in a building's lot, so no rubble ever covers it.
 * - **The run's supplies** (#443) lie at the kerb, outside every footprint,
 *   so no rubble ever buries one either.
 */
import { seeded } from '../breach/random';
import type { Box } from '../collision/proxy';
import type { CityLayout } from './layout';
import { pickupGuess, type Pickup } from './protoculture';
import { ruinSeed, terraceBoxes, type RubbleShape } from './ruin';

/*
 * Taste calls (pacing): guesses, not yet seen by David.
 */
export const CONTENTS = {
	/** Share of a fallen building's protoculture thrown out onto its rubble; at least one if it had any. */
	scatter: 0.5,
	/** Kept this far in from the pile's foot (m), so it lies on the rubble, not the pavement. */
	inset: 1.2
} as const;

/** The pile's top at (x, z): its highest terrace there, or its foot. */
export function pileTop(terraces: readonly Box[], ground: number, x: number, z: number): number {
	let top = ground;
	for (const b of terraces)
		if (Math.abs(x - b.center.x) <= b.half.x && Math.abs(z - b.center.z) <= b.half.z)
			top = Math.max(top, b.center.y + b.half.y);
	return top;
}

/**
 * The protoculture `pickups` of fallen building `id` that are thrown out onto
 * its rubble: about CONTENTS.scatter of them (one at least), each on the pile
 * where a pilot can walk up to it. The same for the same city and building.
 * The rest are buried. `pickups` are its own not yet collected: their ids
 * are kept, so one collected off the pile is collected for the run.
 */
export function scatterPickups(
	layout: CityLayout,
	id: number,
	shape: RubbleShape,
	pickups: readonly Pick<Pickup, 'id' | 'kind' | 'floor'>[],
	/** Every one thrown onto the pile, none buried (#1822, the Endless economy). */
	all = false
): Pickup[] {
	if (!pickups.length) return [];
	const rnd = seeded(ruinSeed(layout.seed, id) ^ 0x531);
	const terraces = terraceBoxes(shape);
	const { foot } = shape;
	const m = Math.min(CONTENTS.inset, (foot.x1 - foot.x0) / 4, (foot.z1 - foot.z0) / 4);
	const thrown = pickups.filter((_, i) => i === 0 || rnd() < CONTENTS.scatter || all);
	return thrown.map((p) => {
		const x = foot.x0 + m + (foot.x1 - foot.x0 - 2 * m) * rnd();
		const z = foot.z0 + m + (foot.z1 - foot.z0 - 2 * m) * rnd();
		return {
			id: p.id,
			kind: p.kind,
			building: id,
			floor: p.floor,
			x,
			y: pileTop(terraces, shape.ground, x, z),
			z
		};
	});
}

/**
 * A fallen building's own protoculture not yet collected (#531), for
 * `scatterPickups`: the floors the roll puts them on, and its window doll
 * (#1483) and rooftop doll (#1822) first, so the window's is always one thrown
 * onto the pile (#1619): never left in mid-air where the second floor was,
 * nor buried with the rest.
 *
 * From the roll alone, never from what a pilot's walking in has placed since
 * (#2425): which insides are built is each player's own, and the rubble must be
 * the same for all. The roll names another floor only where the one it picked
 * had no clear spot; one taken there still counts, so none comes back.
 */
export function ruinPickups(
	layout: CityLayout,
	id: number,
	found: {
		windows(): readonly Pick<Pickup, 'id' | 'kind' | 'floor' | 'building'>[];
		roofs?(): readonly Pick<Pickup, 'id' | 'kind' | 'floor' | 'building'>[];
	},
	/** The run's (`Run.collected`). */
	collected: ReadonlySet<string>
): Pick<Pickup, 'id' | 'kind' | 'floor'>[] {
	const dolls = [...found.windows(), ...(found.roofs?.() ?? [])]
		.filter((d) => d.building === id)
		.map(({ id, kind, floor }) => ({ id, kind, floor }));
	const guess = pickupGuess(layout, id).map((f) => ({
		id: `${id}.${f.floor}`,
		kind: 'crystal' as const,
		floor: f.floor
	}));
	const left = guess.filter((p) => !collected.has(p.id));
	const elsewhere = [...collected].filter(
		(c) =>
			c.startsWith(`${id}.`) && !dolls.some((d) => d.id === c) && !guess.some((p) => p.id === c)
	);
	return [
		...dolls.filter((d) => !collected.has(d.id)),
		...left.slice(0, Math.max(0, left.length - elsewhere.length))
	];
}
