/**
 * The items the pilot can hold, as the radar and the beams see them (#1247).
 * David, 2026-12-13: "when a player drops an item, it should appear on their
 * radar if it did originally".
 *
 * Each item that is marked before it is picked up is marked again where it
 * lies once it is dropped, and is in no list while it is held:
 *
 * - **The repair kit** (#446, #925): its rack while the kit is on it (no rack
 *   while one is in the hand, none whose kit is out; a depot never falls, #1955);
 *   lying where it was dropped; in the hand, nowhere.
 * - **The targeting beacon** (#927, #998): its shelf; lying where it was
 *   dropped; planted, where it stands until the strike is over (used in
 *   place, no beam); in the hand, nowhere.
 * - **Minmei's tape** (#450, #690): lying where it was dropped. Its shelf and
 *   the stereo are the cassette's own targets (render/city/biome cassetteKit),
 *   which already mark the tape on its shelf and drop it once it is taken.
 * - **A cell of Protoculture** (#2897, Earth): wherever it lies, with a beam
 *   (#3185). Beside or in a house that came down too: it lies clear of the pile
 *   or on it, and can still be taken. One thrown (#2900) is no longer an item.
 *
 * Read only off the run's core records (#813): the repair's, the beacon's and
 * the hand's (core/hand: one item at most, `dropped` what lies in the world).
 * A dropped item's id is its drop's (`dropped.<n>`), so the same item put down
 * somewhere else is a new point where it lies now. Engine-free.
 */
import type { Vec3 } from '../math';
import type { Beacon } from '../beacon/beacon';
import { emptyRacks, type Rack, type Repair } from '../depot/repair';
import type { LootKind, LootPoint } from '../onfoot/loot';
import { droppedKitRacks, type Hand, type HeldKind } from './hand';

/** What each item is on the radar: its kind's colour and shape (onfoot/loot LOOT_LOOK). */
export const ITEM_LOOT: Readonly<Record<Exclude<HeldKind, 'mine'>, LootKind>> = {
	kit: 'toolkit',
	tape: 'cassette',
	beacon: 'beacon',
	cell: 'protoculture'
};

/** The run's records an item's mark reads (core/run Run). */
export interface ItemState {
	readonly repair?: Repair | null;
	readonly beacon?: Beacon | null;
	readonly hand?: Hand | null;
	/** The racks whose kit is in another player's hand (#2427, core/run `Others`). */
	readonly others?: { readonly racks: readonly number[] };
}

/** Where the items live (core/run RunRules): the depots' racks, the beacon's shelf. */
export interface ItemHomes {
	readonly racks?: readonly Rack[] | null | undefined;
	readonly beaconShelf?: Vec3 | null | undefined;
}

/** Every holdable item's mark now (#1247): at home, lying where it was dropped, or planted; never held. */
export function itemLoot(run: ItemState, homes: ItemHomes): LootPoint[] {
	const points: LootPoint[] = [];
	const r = run.repair;
	if (r && !r.toolkit) {
		const out = emptyRacks(r, [...droppedKitRacks(run.hand), ...(run.others?.racks ?? [])]);
		for (const k of homes.racks ?? [])
			if (!out.includes(k.building))
				points.push({ id: `rack.${k.building}`, kind: 'toolkit', ...k.at });
	}
	const bk = run.beacon;
	if (bk?.phase === 'shelf' && homes.beaconShelf)
		points.push({ id: 'beacon', kind: 'beacon', ...homes.beaconShelf });
	// Planted, still marked where it stands until the strike is over (#998): used in place, no beam.
	if (bk?.phase === 'planted' && bk.planted)
		points.push({ id: 'beacon', kind: 'beacon', ...bk.planted.at, inPlace: true });
	for (const d of run.hand?.dropped ?? []) {
		// Earth's mines (#2901) are found by eye: no beam, no mark.
		if (d.item.kind === 'mine') continue;
		points.push({
			id: `dropped.${d.id}`,
			kind: ITEM_LOOT[d.item.kind],
			...d.at
		});
	}
	return points;
}
