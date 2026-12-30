/**
 * A wooden house breaking (#3454): which hits on the city land on one of the
 * Earth town's homes (#2912), and so splinter with David's `wood_splinter`
 * instead of the concrete's crunch. The town's plain blocks and all of Macross
 * City keep the concrete. Engine-free, and only reads: the layout, and what the
 * step says happened. ./city says how each event sounds; src/main.ts places it.
 * And how one sounds as it is badly hurt, shakes, and comes down.
 */
import type { CityLayout } from '../city/layout';
import { RUIN } from '../city/ruin';
import { SURFACE_REACH } from '../city/surface';
import { isHomeId } from '../earth/homePrefabs';
import { INVID_HARM } from '../earth/houseHarm';
import type { Vec3 } from '../math';
import type { RunStep } from '../run';
import type { CityEvent, StrikeCause } from './city';

/** Whether building `id` is one of the wooden homes. */
export function isTimber(layout: CityLayout, id: number): boolean {
	const prefab = layout.buildings[id]?.prefab;
	return !!prefab && isHomeId(prefab.id);
}

const TIMBER = new WeakMap<CityLayout, boolean>();
/** Whether `layout` has any: Macross City asks once, and no more. */
function anyTimber(layout: CityLayout): boolean {
	let any = TIMBER.get(layout);
	if (any === undefined)
		TIMBER.set(layout, (any = layout.buildings.some((_, id) => isTimber(layout, id))));
	return any;
}

/** Metres from `at` to the nearest building's walls, as its harm is measured (city/ruin `distance`), and which it is. */
function nearest(layout: CityLayout, at: Vec3): { id: number; d: number } {
	let id = -1;
	let d = Infinity;
	for (const [k, { parts }] of layout.buildings.entries())
		for (const p of parts) {
			const off = Math.hypot(
				Math.max(p.x0 - at.x, 0, at.x - p.x1),
				Math.max(p.y0 - at.y, 0, at.y - p.y1),
				Math.max(p.z0 - at.z, 0, at.z - p.z1)
			);
			if (off < d) [id, d] = [k, off];
		}
	return { id, d };
}

/** How a hit on a home sounds: ./city's event, and how hard it was, 0..1. */
export interface TimberHit {
	readonly event: 'timber' | 'timberBurst';
	readonly force: number;
}

/**
 * The sound `cause` makes at `at` if a home is what it hits, else null: a round
 * or a scrape by where it lands, a blast as far off as it harms one, softer with
 * less harm done. A foot on its roof, or the burner, harms none and sounds as it did.
 */
export function timberHit(layout: CityLayout, cause: StrikeCause, at: Vec3): TimberHit | null {
	if (cause === 'stomp' || cause === 'landing' || cause === 'burner') return null;
	if (!anyTimber(layout)) return null;
	const { id, d } = nearest(layout, at);
	if (!isTimber(layout, id)) return null;
	if (cause === 'round' || cause === 'scrape')
		return d <= SURFACE_REACH ? { event: 'timber', force: 1 } : null;
	const [full, none] = RUIN.reach[cause];
	const force = d <= full ? 1 : none > full ? Math.max(0, (none - d) / (none - full)) : 0;
	return force > 0 ? { event: 'timberBurst', force } : null;
}

/** A hit on a home, as src/main.ts's `cityHit` takes it. */
export interface TimberStrike {
	readonly cause: StrikeCause;
	readonly at: Vec3;
	readonly delayMs: number;
}

/**
 * The step's hits on the homes that nothing in the city sounds: the Invid's own
 * (a Scout's claws), where they harm one: a swipe that misses in the yard is
 * no hit. On anything but a home they stay as they were, unheard. The rider's
 * shots are ./shotLand's.
 */
export function timberStrikes(
	{ invidHits }: Pick<RunStep, 'invidHits'>,
	layout: CityLayout
): TimberStrike[] {
	return (invidHits ?? [])
		.map(({ at }): TimberStrike => ({ cause: 'slam', at, delayMs: 0 }))
		.filter((s) => timberHit(layout, s.cause, s.at) && nearest(layout, s.at).d <= INVID_HARM.reach);
}

/** A sound a building makes as its stage changes: how hard, 0..1, and how long after. */
export interface RuinSound {
	readonly event: CityEvent;
	readonly force: number;
	readonly delayMs: number;
}

/**
 * A home coming down, over the time it sinks (city/ruin `RUIN.sinkS`): one long
 * crack, the boards going, then the roof's tiles and the last of the timber landing.
 */
export const HOME_FALL: readonly RuinSound[] = [
	{ event: 'homeCrack', force: 1, delayMs: 0 },
	{ event: 'homeWeight', force: 1, delayMs: 150 },
	{ event: 'homeBoards', force: 1, delayMs: 500 },
	{ event: 'homeBoards', force: 1, delayMs: 1100 },
	{ event: 'homeRoof', force: 1, delayMs: 1700 },
	{ event: 'homeBoards', force: 1, delayMs: 2300 },
	{ event: 'homeBoards', force: 0.2, delayMs: 2900 }
];
/** How loud the blast of a building's fall (./film `buildingBlast`) is on a home, of a tower's: it is timber that is heard. */
export const HOME_BLAST = 0.35;

const one = (event: CityEvent, force: number): RuinSound[] => [{ event, force, delayMs: 0 }];

/**
 * What building `id` sounds like badly hurt (`wounded`: its windows all going),
 * shaking (`tremor`), about to come down (`rumble`) and coming down (`fall`):
 * a home as timber, any other as the city's concrete.
 */
export function ruinSounds(
	layout: CityLayout | undefined,
	id: number,
	stage: 'wounded' | 'tremor' | 'rumble' | 'fall'
): readonly RuinSound[] {
	const home = !!layout && isTimber(layout, id);
	switch (stage) {
		case 'wounded':
			return one(home ? 'timberBurst' : 'heavy', 0.7);
		case 'tremor':
			return one(home ? 'homeGroan' : 'heavy', 0.35);
		case 'rumble':
			return one(home ? 'homeGroan' : 'heavy', 1);
		case 'fall':
			return home ? HOME_FALL : one('collapse', 1);
	}
}
