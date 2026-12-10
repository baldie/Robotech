// The kit viewer (#436): a debug look at one prop kit's items in the city's
// own cel shading, for models baked but drawn nowhere in a run yet (the SD
// Macross figures). `?kit=<id>` opens the city with the kit's items stood in
// a row across a street, and a free eye in front of them; nothing else
// about the city changes. Debug only: no Options entry, as no player sees it.
// Engine-free: where the items stand and where the eye starts.
import type { Vec3 } from '../math';
import type { Placement } from './dressing';
import { CITY, type CityLayout } from './layout';
import { ITEM_SIZES, KIT_IDS, type ItemRef, type KitId } from './kits';

/** `?kit=<id>`: the kit to look at, or null for every other visit (an unknown id included). */
export function pickKitViewer(search: string): KitId | null {
	const value = new URLSearchParams(search).get('kit')?.trim().toLowerCase();
	return (KIT_IDS as readonly string[]).includes(value ?? '') ? (value as KitId) : null;
}

/**
 * Parts cut out of another item to be drawn over it (#539): stood on their
 * host, as the game draws them, rather than in a spot of their own.
 */
const OVERLAYS: Partial<Record<ItemRef, ItemRef>> = { 'boombox/display': 'boombox/boombox' };

/** Metres between two items' sides in the row. */
export const VIEWER_GAP = 3;
/** How far down the street from the city's west edge the row stands. */
const VIEWER_X = CITY.x0 + 340;

export interface KitLineup {
	readonly placements: readonly Placement[];
	/** Where the eye starts, and what it looks at: the row's middle, a little over half its height up. */
	readonly eye: Vec3;
	readonly target: Vec3;
}

/**
 * A kit's items (its stand-ins left out) in a row across a wide street, on
 * the street at y = 0, each turned to face the eye, which stands back down
 * the road (-x) far enough to take in the whole row.
 */
export function kitLineup(layout: CityLayout, kit: KitId): KitLineup {
	const all = (Object.keys(ITEM_SIZES) as ItemRef[]).filter(
		(ref) => ref.startsWith(`${kit}/`) && !/\.(mid|far)$/.test(ref)
	);
	const items = all.filter((ref) => !OVERLAYS[ref]);
	// The widest street down x with no planted median, so no tree stands in the row.
	const street = layout.streets
		.filter((s) => s.axis === 'x' && s.median === 0)
		.reduce<CityLayout['streets'][number] | null>(
			(a, s) => (a && a.width >= s.width ? a : s),
			null
		);
	const centre = street?.at ?? 0;
	// Facing -x, an item's own width (x) runs along z.
	const widths = items.map((ref) => ITEM_SIZES[ref]![0]);
	const row = widths.reduce((n, w) => n + w, 0) + VIEWER_GAP * Math.max(0, items.length - 1);
	const tallest = Math.max(1, ...items.map((ref) => ITEM_SIZES[ref]![1]));
	// From +z down: on screen (Babylon's frame, the kit mirrored in x) the first item stands on the left.
	let z = centre + row / 2;
	const placements = items.map((item, i): Placement => {
		const w = widths[i]!;
		const at = z - w / 2;
		z -= w + VIEWER_GAP;
		// Yaw 0 faces +z; -90 degrees turns the front toward -x, the eye.
		return { item, x: VIEWER_X, y: 0, z: at, yaw: -Math.PI / 2, scale: 1, prop: -1 };
	});
	for (const ref of all) {
		const host = placements.find((p) => p.item === OVERLAYS[ref]);
		if (host) placements.push({ ...host, item: ref });
	}
	const back = Math.max(row, tallest) * 1.1 + 10;
	return {
		placements,
		eye: { x: VIEWER_X - back, y: tallest * 0.55, z: centre },
		target: { x: VIEWER_X, y: tallest * 0.5, z: centre }
	};
}
