/**
 * Every pickup still to take, read off what holds it now (#1400). David,
 * 2026-12-14: "make sure the loot beam disappears for items if they're not
 * there". A beam stood on the kerb with no crate under it.
 *
 * The cause: the page gathered the list, then kept its old one whenever the
 * new one had the same ids, and gathered at most twice a second. But a
 * pickup's id does not pin where it lies: a run's supplies are numbered by
 * their place in the list, so every new run lays crates `supply.0` to
 * `supply.23` at new kerbs; a tram car carries a crate or a dropped item along
 * (#1016); a falling building throws its protoculture onto the rubble under
 * the same ids (#531). The old beams stayed where the old crates had been.
 *
 * The rule now: the list is gathered every frame from the records that hold
 * each pickup (the run's supplies and items, the city's protoculture and the
 * cassette's targets), and the beams, the radar and the page's count take a
 * new list whenever anything about a pickup changed: its id, kind, place, or
 * whether it is used in place. Nothing is remembered but the last answer, so
 * however a pickup ends (collected, destroyed, despawned, crushed, moved,
 * re-laid by a new run) its beam goes on the step it does.
 *
 * Engine-free: the beams and the radar read what it returns.
 */
import type { Supply } from '../meters/supplies';
import { itemLoot, type ItemHomes, type ItemState } from '../hand/itemLoot';
import {
	cassetteLoot,
	protoculturePoints,
	supplyLoot,
	type LootPoint,
	type ProtocultureSource
} from './loot';

/** The run's records the list reads (core/run Run). */
export interface LootRun extends ItemState {
	readonly supplies?: readonly Supply[] | null;
}

/** What the city holds (render/city: its protoculture, its fallen buildings, the cassette's targets). */
export interface LootCity {
	readonly protoculture: ProtocultureSource | null;
	readonly buildings: number;
	/** A building that fell (#840): none of its floors' protoculture is marked. */
	readonly fallen: (building: number) => boolean;
	/** Every item's beam (#840, `?beams=all-off` the set before). */
	readonly every: boolean;
	/** Minmei's tape on its shelf and the stereo (render/city/biome cassetteKit). */
	readonly cassette: readonly { id: string; x: number; y: number; z: number }[];
}

/**
 * Every pickup there is now (#556, #1400): the protoculture placed so far,
 * the run's supplies, the kit, the beacon and any dropped item where they
 * lie (#1247), and the cassette's targets. Held items are in no list.
 */
export function lootNow(run: LootRun, homes: ItemHomes, city: LootCity): LootPoint[] {
	const points: LootPoint[] = city.protoculture
		? protoculturePoints(city.protoculture, city.buildings, city.fallen, city.every)
		: [];
	for (const s of run.supplies ?? []) points.push(supplyLoot(s));
	points.push(...itemLoot(run, homes));
	for (const t of city.cassette) points.push(cassetteLoot(t));
	return points;
}

/** The same pickups in the same places (#1400): every field, not only the ids. */
export function sameLoot(a: readonly LootPoint[], b: readonly LootPoint[]): boolean {
	if (a === b) return true;
	if (a.length !== b.length) return false;
	for (let i = 0; i < a.length; i++) {
		const p = a[i]!;
		const q = b[i]!;
		if (
			p.id !== q.id ||
			p.kind !== q.kind ||
			p.x !== q.x ||
			p.y !== q.y ||
			p.z !== q.z ||
			!p.inPlace !== !q.inPlace
		)
			return false;
	}
	return true;
}

/**
 * The list to show (#1400): the one shown already while nothing about any
 * pickup changed (so the beams and the radar, which redraw on a new list, are
 * left alone), else the new one.
 */
export const freshLoot = (
	shown: readonly LootPoint[],
	now: readonly LootPoint[]
): readonly LootPoint[] => (sameLoot(shown, now) ? shown : now);
