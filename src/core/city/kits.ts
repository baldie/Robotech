// The prop kits Macross City instances (#318): David's glTF packs, baked by
// tools/assets/kit.ts into public/assets/kits/<kit>/scene.glb, one named node
// per item. Engine-free: the names only, so core and the pipeline agree on them.

export const KIT_IDS = [
	'car1',
	'car2',
	'car3',
	'car4',
	'suv',
	'lights',
	'street',
	'vending',
	'trees',
	'boxes',
	'furniture'
] as const;

export type KitId = (typeof KIT_IDS)[number];

/** Where the game fetches a kit from. */
export function kitUrl(id: KitId): string {
	return `/assets/kits/${id}/scene.glb`;
}

/** An item in a kit, as `kit/item`: the name a placement asks for. */
export type ItemRef = `${KitId}/${string}`;

/** The cars, one per kit, that stand in for the city's wedges, sedans and vans. */
export const CARS = {
	car: ['car3/puma', 'car2/boxy'],
	sedan: ['car4/coupe', 'car3/puma'],
	van: ['suv/suv', 'car1/truck']
} as const satisfies Record<string, readonly ItemRef[]>;

/**
 * Each item's width (x), height (y) and depth (z) in metres, as baked: for
 * stacking, spacing and clearance. tools/assets/kit.test.ts holds it to
 * public/assets/kits/kits.json.
 */
export const ITEM_SIZES: Readonly<Record<ItemRef, readonly [number, number, number]>> = {
	'boxes/open': [1.117, 0.457, 0.649],
	'boxes/carton': [0.876, 0.455, 0.335],
	'boxes/crate': [0.589, 0.455, 0.723],
	'boxes/cube': [0.337, 0.307, 0.337],
	'boxes/tote': [0.614, 0.282, 0.319],
	'car1/truck': [2.488, 2.902, 5.499],
	'car2/boxy': [1.648, 1.567, 3.891],
	'car3/puma': [1.741, 1.226, 4.182],
	'car4/coupe': [1.834, 1.287, 4.279],
	'furniture/sofa': [2.102, 0.836, 0.874],
	'furniture/armchair': [1.005, 0.836, 0.874],
	'furniture/table': [1.394, 0.426, 0.9],
	'furniture/stool': [0.337, 0.417, 0.337],
	'furniture/cabinet': [0.875, 1.998, 0.564],
	'furniture/sideboard': [1.807, 0.425, 0.428],
	'furniture/tv': [1.404, 0.767, 0.18],
	'furniture/lamp': [0.548, 1.43, 0.548],
	'furniture/plant': [1.254, 0.995, 1.178],
	'furniture/fern': [0.5, 0.357, 0.545],
	'lights/signal': [0.876, 6.499, 1.025],
	'lights/crossing': [0.63, 3.827, 0.671],
	'street/bench': [1.791, 0.965, 0.624],
	'street/bin': [0.557, 0.805, 0.583],
	'street/basket': [0.645, 0.797, 0.645],
	'street/shelter': [3.43, 2.332, 1.323],
	'street/aboard': [0.483, 0.789, 0.4],
	'street/postbox': [0.853, 1.602, 0.601],
	'street/cone': [0.443, 0.811, 0.443],
	'street/barrel': [0.695, 0.935, 0.695],
	'street/jersey': [2.541, 1.167, 0.49],
	'street/fence': [1.98, 0.919, 0.252],
	'street/sawhorse': [1.716, 0.75, 0.331],
	'street/cafe': [2.116, 1.132, 2.01],
	'suv/suv': [2, 1.867, 4.565],
	'trees/pine': [2.912, 8.045, 3.022],
	'trees/fir': [4.119, 9.223, 4.355],
	'trees/spruce': [5.207, 10.228, 4.672],
	'trees/sapling': [2.048, 4.543, 1.883],
	'trees/pine.far': [2.498, 8.045, 2.602],
	'trees/fir.far': [3.178, 7.901, 3.314],
	'trees/spruce.far': [4.676, 10.228, 4.28],
	'trees/sapling.far': [1.66, 2.936, 1.621],
	'vending/vending': [1.206, 1.804, 0.8]
};

/** Each item's triangles, as baked: for the frame budget (budget.ts). Held to kits.json by kit.test.ts. */
export const ITEM_TRIANGLES: Readonly<Record<ItemRef, number>> = {
	'boxes/open': 300,
	'boxes/carton': 299,
	'boxes/crate': 76,
	'boxes/cube': 168,
	'boxes/tote': 282,
	'car1/truck': 529,
	'car2/boxy': 472,
	'car3/puma': 500,
	'car4/coupe': 506,
	'furniture/sofa': 756,
	'furniture/armchair': 452,
	'furniture/table': 76,
	'furniture/stool': 68,
	'furniture/cabinet': 800,
	'furniture/sideboard': 84,
	'furniture/tv': 54,
	'furniture/lamp': 246,
	'furniture/plant': 800,
	'furniture/fern': 800,
	'lights/signal': 400,
	'lights/crossing': 402,
	'street/bench': 328,
	'street/bin': 228,
	'street/basket': 616,
	'street/shelter': 400,
	'street/aboard': 232,
	'street/postbox': 176,
	'street/cone': 182,
	'street/barrel': 400,
	'street/jersey': 200,
	'street/fence': 400,
	'street/sawhorse': 400,
	'street/cafe': 622,
	'suv/suv': 534,
	'trees/pine': 300,
	'trees/fir': 331,
	'trees/spruce': 300,
	'trees/sapling': 299,
	'trees/pine.far': 24,
	'trees/fir.far': 24,
	'trees/spruce.far': 24,
	'trees/sapling.far': 23,
	'vending/vending': 278
};

/** An item's size, or a throw for a name no kit has. */
export function itemSize(item: ItemRef): readonly [number, number, number] {
	const size = ITEM_SIZES[item];
	if (!size) throw new Error(`no kit item '${item}'`);
	return size;
}

/** An item's triangles, or a throw for a name no kit has. */
export function itemTriangles(item: ItemRef): number {
	const n = ITEM_TRIANGLES[item];
	if (n === undefined) throw new Error(`no kit item '${item}'`);
	return n;
}
