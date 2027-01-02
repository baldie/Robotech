// The prop kits Macross City instances (#318): David's glTF packs, baked by
// tools/assets/kit.ts into public/assets/kits/<kit>/scene.glb, one named node
// per item. Engine-free: the names only, so core and the pipeline agree on them.

export const KIT_IDS = [
	'rivercars',
	'lights',
	'street',
	'vending',
	'trees',
	'grove',
	'boxes',
	'furniture',
	'office',
	'sd_macross',
	'tape',
	'doll',
	'boombox',
	'missiles',
	'dumbfire',
	'repairkit',
	'destroid',
	'queadluun',
	'beacon',
	'acunit',
	'megaprops',
	'jsprops',
	'rcprops',
	'relief',
	'shopgoods',
	'bunkerdress',
	'marketprops',
	'checkposts',
	'depotstores',
	'breakprops',
	'holdjoin',
	'roofplant',
	'alleyprops',
	'shopfit',
	'rooms',
	'prefabs',
	'towers',
	'venue',
	'openprefabs',
	'homes',
	'yards',
	'ruins',
	'nature',
	'salvage',
	'parkedvf1',
	'torrak',
	'storeconsole',
	'deckgear'
] as const;

export type KitId = (typeof KIT_IDS)[number];

/**
 * Kits drawn only inside a building (#317): fetched when an interior is first
 * built, never with the street's, so they cost the boot nothing.
 */
export const INDOOR_KITS: readonly KitId[] = [
	'office',
	'shopgoods',
	'bunkerdress',
	'shopfit',
	'rooms',
	'venue',
	// The U.N. Spacy hangar's two parked fighters (#1602): fetched when the hall is first built.
	'parkedvf1',
	// The depots' store consoles (#2176): fetched with the room or the hall one stands in.
	'storeconsole'
];

/**
 * Kits no run draws (#436): models kept for later, loaded only by the debug
 * viewer (render/city/kitViewer.ts, `?kit=<id>`). Outside every frame budget.
 */
export const VIEWER_KITS: readonly KitId[] = ['sd_macross'];

/**
 * The pickups' kits (#539): Minmei's tape and its stereo, and the run's
 * supplies. Fetched when a run lays them out, never with the street's.
 */
export const PICKUP_KITS: readonly KitId[] = [
	'tape',
	'boombox',
	'missiles',
	'dumbfire',
	'doll',
	'repairkit',
	'beacon'
];

/**
 * The targeting beacon's Destroid (#927): a whole mech, not a pickup, fetched
 * only once a beacon is planted, never with the street's.
 */
export const STRIKE_KITS: readonly KitId[] = ['destroid'];

/**
 * A foe's own model (#1289): Miriya's Queadluun-Rau, the final boss; the
 * Torrak siege walker (#1836). Fetched when a wave first dresses a foe in it
 * (render/foeModels), never with the street's.
 */
export const FOE_KITS: readonly KitId[] = ['queadluun', 'torrak'];

/**
 * Kits shipped sealed (#632, core/sealed.ts): their licence forbids any form a
 * player could extract, so the game fetches an encrypted blob and opens it in
 * memory (render/sealedModel.ts), never a glb. Sealed under the kit's id.
 */
export const SEALED_KITS: readonly KitId[] = [
	'grove',
	'acunit',
	'megaprops',
	'jsprops',
	'rcprops',
	'relief',
	'shopgoods',
	'bunkerdress',
	'marketprops',
	'checkposts',
	'depotstores',
	'breakprops',
	'holdjoin',
	'roofplant',
	'alleyprops',
	'shopfit',
	'rooms',
	'prefabs',
	'towers',
	'venue',
	'openprefabs',
	'homes',
	'yards',
	'ruins',
	'nature',
	'salvage',
	'storeconsole',
	'deckgear'
];

/**
 * The street props of the city upgrade's slice 2 (#1045): one kit from each
 * EH98 pack, picked by the street's character (core/city/streets).
 */
export const STREET_PROP_KITS: readonly KitId[] = ['megaprops', 'jsprops', 'rcprops'];

/** How tall every street lamp stands, metres: the city's own T-lamp, and each pack's lamp baked to it (#1045). */
export const LAMP_HEIGHT = 7.5;

/** The Japanese Street pack's accent trees (#1045, the spec's E5): sakura, maple and a garden pine. */
export const JS_TREES = ['sakura', 'maple', 'niwaki'] as const;

/**
 * The Japanese Street pack's shops whose street storeys the facade relief
 * cuts into shopfronts (#1051, core/city/relief): one item each, `relief/shop-<kind>`.
 */
export const JS_SHOPFRONTS = [
	'ramen',
	'cafe',
	'bakery',
	'greengrocer',
	'flowers',
	'books',
	'barber',
	'laundromat'
] as const;
export type Shopfront = (typeof JS_SHOPFRONTS)[number];

/**
 * The shopfronts that also come plain (#1292, the city upgrade's slice 8):
 * the same cut with the Japanese fascia and its lettering left off, so only
 * the awning shows: `relief/plain-<kind>`. A shop whose English sign has no
 * Japanese partner (layout `SIGN_PARTNERS`) wears one of these, so no ramen
 * sign hangs over a BANK. The four with an awning: without the fascia the
 * others are next to nothing.
 */
export const JS_PLAIN_SHOPFRONTS = ['cafe', 'bakery', 'flowers', 'books'] as const;

/** Each shopfront is simplified toward this many triangles (#1051): its lettering, drawn by the dozen. */
export const RELIEF_SHOP_TRIANGLES = 200;

/**
 * The homes' furniture (#1290, the city upgrade's slice 7, core/city/rooms):
 * the `rooms` kit's items, from the Mega Kit's `interiors/`. A living room's
 * sofa, armchair, coffee table, TV unit, rug, lamp, bookcase, plant and print;
 * a kitchen's counters, sink, stove, fridge, wall cabinets, table and chairs;
 * a bedroom's bed, nightstands, wardrobe and dresser. Each faces +z as baked.
 */
export const ROOM_PIECES = [
	'sofa',
	'armchair',
	'coffee-table',
	'tv-unit',
	'rug',
	'floor-lamp',
	'bookshelf',
	'plant',
	'wall-art',
	'dining-table',
	'dining-chair',
	'counter',
	'sink',
	'stove',
	'fridge',
	'wall-cabinet',
	'bed',
	'nightstand',
	'wardrobe',
	'dresser'
] as const;
export type RoomPiece = (typeof ROOM_PIECES)[number];

/**
 * The flats' finish (#1313, slice 7 part 2, core/city/roomShell), from the same
 * Mega Kit `interiors/`, in the `rooms` kit: a partition's `wall` panel (its
 * skirting on +z, run up above 2.2 m to the 3.7 m storey), the bare `skirting`
 * for its other face, the `floor-wood` and `floor-tiles` 3 m tiles (their top
 * at the floor, the slab under it), and `wall_window`'s `sill`, under each pane
 * inside. Drawn only: nothing stops the pilot or falls in a wreck (`isShell`).
 */
export const ROOM_SHELL = ['wall', 'skirting', 'floor-wood', 'floor-tiles', 'sill'] as const;
export type RoomShellPiece = (typeof ROOM_SHELL)[number];

const SHELL_ITEMS: ReadonlySet<string> = new Set(ROOM_SHELL.map((p) => `rooms/${p}`));

/**
 * How thin a kit piece may be and still lie on something as a sheet (#1515):
 * a sheet of paper, an oil stain, a desk pad, a rug. Its top is within this
 * of what it lies on, too near for the depth buffer to hold from across a
 * room, so it is drawn with the coplanar rule's pull (render/coplanar
 * `kitFlat`), as lane paint on the road is.
 */
export const FLAT_ITEM = 0.02;

/**
 * Which of the coplanar rule's floor kinds a kit item is drawn as (#1515):
 * `floor` the flats' floor tiles, laid over the building's own floor (their top
 * a few millimetres over it); `flat` a piece thinner than `FLAT_ITEM` lying on
 * a floor, a desk or the street; null anything else.
 */
export function kitOverlay(item: ItemRef): 'floor' | 'flat' | null {
	if (item === 'rooms/floor-wood' || item === 'rooms/floor-tiles') return 'floor';
	const size = ITEM_SIZES[item];
	return size && size[1] <= FLAT_ITEM ? 'flat' : null;
}

/**
 * Part of a room's shell, not its furniture (#1313): the office pack's wall
 * panels (#417) and the flats' finish (`ROOM_SHELL`). Drawn only: the pilot
 * walks past and over them (the walls behind them stop him), a wreck leaves
 * them standing, and furniture is spaced off the walls, not off them.
 */
export function isShell(item: string): boolean {
	return item.startsWith('office/wall-') || SHELL_ITEMS.has(item);
}

/**
 * The shop units' floor fixtures (#1218, the city upgrade's slice N9): the
 * `shopfit` kit's items, from the Supermarket pack (checkout, gondola, end cap,
 * bakery case, deli counter, freezer, baskets) and Tactical City (coffee bar,
 * cafe table, barber chair, shop counter). Placed by core/city/shopFit.
 */
export const SHOP_FIXTURES = [
	'checkout',
	'gondola',
	'endcap',
	'bakery',
	'deli',
	'freezer',
	'baskets',
	'coffeebar',
	'cafetable',
	'barberchair',
	'counter'
] as const;
export type ShopFixture = (typeof SHOP_FIXTURES)[number];

/**
 * Shops' and lobbies' furniture (#1313, slice 7 part 2, the `venue` kit), cut
 * from River City's venues with interiors: the tower lobby's tree planter, the
 * Grand Hotel's potted tree, velvet sofa and marble coffee table, Cafe Rosa's
 * bistro table with its two chairs, and La Riva's dining table with its two
 * chairs and candle. And the long pieces (part 3): the tower lobby's curved
 * front desk and the hotel's long one, Cafe Rosa's counter with its pastry case
 * and the cup shelf from the wall behind it (its lowest board at its foot), La
 * Riva's bar with four stools, the bakery's display. Each centred on its
 * footprint, facing +z as baked (a table set's chairs on -z and +z, a desk's
 * and a counter's customers on +z). Lobbies take the lounge, the plants and a
 * front desk (core/city/office); cafes and diners the bistro sets and a
 * counter or the bar, noodle bars the dining sets, bakeries the display
 * (core/city/shopFit).
 */
export const VENUE_PIECES = [
	'planter',
	'potted-tree',
	'sofa',
	'coffee-table',
	'bistro-set',
	'dining-set',
	'desk-curved',
	'desk-long',
	'cafe-counter',
	'cup-shelf',
	'bar',
	'bakery-display'
] as const;
export type VenuePiece = (typeof VENUE_PIECES)[number];

/** The Supermarket pack's goods on the shop shelves (#1061): the `shopgoods` kit's products. */
export const SHOP_GOODS = [
	'can',
	'soda',
	'cereal',
	'juice',
	'milk',
	'pasta',
	'chips',
	'jam'
] as const;

/**
 * The depot bunker's room dressed as a room inside a warship (#1214, the city
 * upgrade's slice N5, core/city/bunkerDress): the `bunkerdress` kit's items, cut
 * from EH98's Utilities & Grime (pipes on a 0.25 m grid, cable trays, power
 * gear, lamps, two floor marks), Kitbash (panels, rungs, a kick plate) and the
 * Supermarket (the pallet rack and its boxes). Each keeps the pack's own pivot:
 * a pipe runs from its origin along +x, a wall item stands on the plane z = 0
 * facing +z, a Kitbash part lies on y = 0 facing +y.
 */
export const BUNKER_DRESS = [
	'pipe-m-050',
	'pipe-m-100',
	'pipe-m-200',
	'pipe-m-elbow',
	'pipe-m-tee',
	'pipe-m-clamp',
	'pipe-m-hanger',
	'valve-m-gate',
	'pipe-l-200',
	'pipe-l-elbow',
	'pipe-l-tee',
	'pipe-l-clamp',
	'tray',
	'tray-cables',
	'tray-hanger',
	'breaker-panel',
	'cabinet',
	'meter-box',
	'wall-lamp',
	'beacon',
	'panel-access',
	'panel-vented',
	'panel-hatch',
	'ladder-rungs',
	'kick-plate',
	'pallet-rack',
	'pallet-boxes',
	'oil-stain',
	'crack'
] as const;
export type BunkerDressItem = (typeof BUNKER_DRESS)[number];

/**
 * The hold's wall base and its end doors in plated, vented, piped detail
 * (#1217, the city upgrade's slice N8, core/city/holdJoin): the `holdjoin`
 * kit's items, cut from EH98's Hard-Surface Kitbash (armour plates, a vented
 * panel, a louvre, a radiator, a greeble block, a long piston) and Utilities &
 * Grime (the flanged 0.4 m pipe). Each keeps the pack's own pivot: a Kitbash
 * part lies on y = 0 facing +y, the pipe runs from its origin along +x. Hand
 * sized in the packs, so they are placed 3 to 8 times over.
 */
export const HOLD_JOIN_ITEMS = [
	'plate',
	'plate-b',
	'plate-vented',
	'louvre',
	'radiator',
	'greeble',
	'piston',
	'pipe'
] as const;
export type HoldJoinItem = (typeof HOLD_JOIN_ITEMS)[number];

/**
 * The hardware on the Prometheus's flight deck (#2457, core/deckGear): the
 * `deckgear` kit's items, cut from EH98's Hard-Surface Kitbash. Hand sized in
 * the pack, so they stand on the deck 14 to 50 times over.
 */
export const DECK_GEAR_ITEMS = [
	'plate',
	'vented',
	'tank',
	'canister',
	'mushroom',
	'scoop',
	'fan',
	'heatsink',
	'dish',
	'mast',
	'radar',
	'greeble',
	'stack',
	'pipes',
	'light'
] as const;
export type DeckGearItem = (typeof DECK_GEAR_ITEMS)[number];

/** Kits the space run draws, never the city: outside the street's fetch and its budget. */
export const SPACE_KITS: readonly KitId[] = ['deckgear'];

/** Kits only the Earth town draws (#2912, #3405, #3407, #3444): fetched there and nowhere else, on a budget of their own. */
export const TOWN_KITS: readonly KitId[] = ['homes', 'yards', 'ruins', 'nature', 'salvage'];

/**
 * The UN Spacy stores round each depot's blockhouse (#1213, core/city/depotStores):
 * the `depotstores` kit's items, from the Military Checkpoint pack and the
 * Supermarket's boxed pallet.
 */
export const DEPOT_STORES = [
	'office',
	'container',
	'generator',
	'mast',
	'floodlight',
	'flag',
	'crate',
	'pallet',
	'ammo',
	'drum',
	'can',
	'truck',
	'boxes'
] as const;
export type DepotStore = (typeof DEPOT_STORES)[number];

/**
 * The props that break into a drawn heap (#1210, the city upgrade's slice N1):
 * the `breakprops` kit's items, each with its `.broken` heap (`brokenOf`).
 */
export const BREAK_PROPS = [
	'crate',
	'crate-large',
	'crate-long',
	'carton',
	'pallet',
	'barrier'
] as const;

/** A heap's triangles at most, as a share of its prop's whole (#1210, the slice's budget). */
export const BROKEN_PER_WHOLE = 2.5;

/**
 * The item a heap's budget is reckoned on (#1210): its own prop whole, but the
 * concrete barrier's, which is 28 triangles: its seven chunks cut to 70 read as
 * crumpled paper, so it is reckoned on the old `street/jersey` (200) it stands for.
 */
export function heapBudgetOf(item: ItemRef): number {
	const whole = item.replace(/\.broken$/, '') as ItemRef;
	const on = whole === 'breakprops/barrier' ? 'street/jersey' : whole;
	return Math.floor(BROKEN_PER_WHOLE * ITEM_TRIANGLES[on]!);
}

/** The heap a breaking prop leaves (#1210), or null for any other item. */
export function brokenOf(item: string): ItemRef | null {
	if (!item.startsWith('breakprops/') || item.includes('.')) return null;
	return `${item}.broken` as ItemRef;
}

/**
 * The rooftop plant (#1215, the city upgrade's slice N6, core/city/roofPlant):
 * the Utilities & Grime pack's ducts, turbine vents, cabinets and L pipes, the
 * `roofplant` kit's items. Each lies along +x from its origin where the pack
 * put it, so a run is a list of snapped placements.
 */
export const ROOF_PLANT_ITEMS = [
	'duct-2',
	'duct-up',
	'duct-end',
	'louvre',
	'ventilator',
	'transformer',
	'cabinet',
	'pipe-2',
	'pipe-elbow',
	'pipe-stand',
	'pipe-cap'
] as const;
export type RoofPlantItem = (typeof ROOF_PLANT_ITEMS)[number];

/**
 * Low Poly Tactical City's whole buildings (#1295, core/city/prefabs): the
 * `prefabs` kit's items, each dropped onto a lot of its size in place of a
 * generated building, sealed shut (exterior only).
 */
export const PREFAB_IDS = [
	'bank',
	'city_hall',
	'shops_row',
	'apartments',
	'warehouse',
	'cafe_pavilion',
	'parking_garage'
] as const;
export type PrefabId = (typeof PREFAB_IDS)[number];

/**
 * The pre-built buildings you can walk into (#1381, core/city/prefabs
 * OPEN_PREFABS): the `openprefabs` kit's items, each with its coarse copy
 * (`<id>.far`, opaque glass) past the model's reach. The first slice: the
 * bank and the cafe pavilion; the second: the shops row, the flats and city hall.
 */
export const OPEN_PREFAB_IDS = [
	'bank',
	'cafe_pavilion',
	'shops_row',
	'apartments',
	'city_hall'
] as const satisfies readonly PrefabId[];
export type OpenPrefabId = (typeof OPEN_PREFAB_IDS)[number];

/**
 * River City's landmark towers (#1294, core/city/prefabs): the `towers` kit's
 * items, a few on downtown lots in a generated tower's place, sealed shut
 * (exterior only). The twist, the sail, the diagrid and the town hall: David's
 * A on #1310, as its recommendation scoped it (no needle: 275 m, past MAX_TOP).
 */
export const TOWER_IDS = ['twist', 'sail', 'diagrid', 'town_hall'] as const;
export type TowerId = (typeof TOWER_IDS)[number];

/** The most triangles a landmark tower's coarse copy (`<id>.far`) keeps: its silhouette over the city. */
export const TOWER_FAR_TRIANGLES = 1200;

/** River City's landmarks (#1045): one in each plaza, park and the square (core/city/landmarks). */
export const RC_LANDMARKS = ['bandstand', 'rotunda', 'statue', 'ring'] as const;

/**
 * The grove's trees (#632): Lux Art Studios' ten stylized broadleaves, as
 * tools/assets/blender/grove.py names them, each with its `.mid` and `.far`.
 */
export const GROVE_TREES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j'] as const;

/**
 * The kits whose items are trees: the old pack's (`?trees=old`) and the grove
 * (#632). The Japanese Street pack's accent trees (#1045) are in a kit of
 * street props too: `isTreeItem` knows them by name.
 */
export const TREE_KITS: readonly KitId[] = ['trees', 'grove'];

/** The accent trees (#1045), each with its `.mid` and `.far`. */
const JS_TREE_ITEM = new RegExp(`^jsprops/(${JS_TREES.join('|')})(\\.mid|\\.far)?$`);
/** The Earth town's trees (#3407, core/earth/naturePlans): oaks, birches, dead trees and Joshua trees, with their `.mid` and `.far` (#4294). */
const NATURE_TREE_ITEM =
	/^nature\/(oak-[abc]|birch-[ab]|dead-tree|dead-desert-tree|joshua-tree)(\.mid|\.far)?$/;

/** Whether an item is a tree, of any kit: it breaks, falls, burns and sounds as one. */
export function isTreeItem(item: string): boolean {
	return (
		item.startsWith('trees/') ||
		item.startsWith('grove/') ||
		JS_TREE_ITEM.test(item) ||
		NATURE_TREE_ITEM.test(item)
	);
}

/** Where the game fetches a kit from. */
export function kitUrl(id: KitId): string {
	return `/assets/kits/${id}/scene.glb`;
}

/** An item in a kit, as `kit/item`: the name a placement asks for. */
export type ItemRef = `${KitId}/${string}`;

/** The car shapes the layout and the dressing ask for. */
export type CarShape = 'car' | 'sedan' | 'van';
export type CarSet = Readonly<Record<CarShape, readonly ItemRef[]>>;

/**
 * River City's six cars (#1044, David's answer 7 on the city upgrade: every
 * car is one of these, no kei cars): a hatch, an EV or a classic for a car,
 * a sedan most often or a taxi for a sedan, the van for a van.
 */
export const RIVER_CARS = {
	car: ['rivercars/hatch', 'rivercars/ev', 'rivercars/classic'],
	sedan: ['rivercars/sedan', 'rivercars/sedan', 'rivercars/taxi'],
	van: ['rivercars/van']
} as const satisfies CarSet;

/** The kits whose items are cars. */
export const CAR_KITS: readonly KitId[] = ['rivercars'];

/**
 * What a blown River City car leaves (#1044, answer 7: scorch and rubble,
 * nothing else): a low heap built in code (core/city/carRubble), one of
 * three by the car.
 */
export const CAR_RUBBLE = [
	'rivercars/rubble-a',
	'rivercars/rubble-b',
	'rivercars/rubble-c'
] as const;

/** Whether an item is a car (any kit's, a door left open or a far hull too): not its rubble. */
export function isCar(item: string): boolean {
	const kit = item.slice(0, item.indexOf('/'));
	return (CAR_KITS as readonly string[]).includes(kit) && !item.includes('/rubble-');
}

/** A River City car with its driver's door left open (#1044, #336's cut). */
export const openDoor = (item: ItemRef): ItemRef =>
	item.startsWith('rivercars/') && !item.includes('.') ? (`${item}.open` as ItemRef) : item;

/** The car shut for one with its door open: what it stands, is spaced and collides as. */
export const shut = (item: ItemRef): ItemRef =>
	item.endsWith('.open') ? (item.slice(0, -'.open'.length) as ItemRef) : item;

/**
 * Each item's width (x), height (y) and depth (z) in metres, as baked: for
 * stacking, spacing and clearance. tools/assets/kit.test.ts holds it to
 * public/assets/kits/kits.json.
 */
export const ITEM_SIZES: Readonly<Record<ItemRef, readonly [number, number, number]>> = {
	'doll/doll': [0.345, 0.447, 0.205],
	'repairkit/repairkit': [0.56, 0.315, 0.277],
	'beacon/beacon': [0.445, 0.499, 0.36],
	'destroid/legA': [6.649, 9.465, 11.63],
	'destroid/legB': [5.79, 9.424, 11.652],
	'destroid/body': [23.098, 17.143, 30.727],
	'queadluun/miriya': [11.791, 18.67, 11.775],
	'torrak/torrak': [16.005, 18.67, 11.148],
	'storeconsole/console': [1.64, 1.5, 0.768],
	'parkedvf1/fighter': [13.057, 4.063, 14.222],
	'boxes/open': [1.117, 0.457, 0.649],
	'boxes/carton': [0.876, 0.455, 0.335],
	'boxes/crate': [0.589, 0.455, 0.723],
	'boxes/cube': [0.337, 0.307, 0.337],
	'boxes/tote': [0.614, 0.282, 0.319],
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
	'lights/signal.far': [0.876, 6.499, 0.995],
	'lights/crossing': [0.63, 3.827, 0.671],
	'lights/crossing.far': [0.63, 3.827, 0.671],
	'street/bench': [1.791, 0.965, 0.624],
	'street/bench.far': [1.791, 0.965, 0.624],
	'street/bin': [0.557, 0.805, 0.583],
	'street/bin.far': [0.557, 0.798, 0.583],
	'street/basket': [0.645, 0.797, 0.645],
	'street/basket.far': [0.645, 0.797, 0.645],
	'street/shelter': [3.43, 2.332, 1.323],
	'street/shelter.far': [3.43, 2.317, 1.323],
	'street/aboard': [0.483, 0.789, 0.4],
	'street/aboard.far': [0.483, 0.789, 0.4],
	'street/postbox': [0.853, 1.602, 0.601],
	'street/postbox.far': [0.853, 1.602, 0.601],
	'street/cone': [0.443, 0.811, 0.443],
	'street/cone.far': [0.443, 0.811, 0.443],
	'street/barrel': [0.695, 0.935, 0.695],
	'street/barrel.far': [0.695, 0.935, 0.695],
	'street/jersey': [2.541, 1.167, 0.49],
	'street/jersey.far': [2.541, 1.167, 0.49],
	'street/fence': [1.98, 0.919, 0.252],
	'street/fence.far': [1.97, 0.918, 0.252],
	'street/sawhorse': [1.716, 0.75, 0.331],
	'street/sawhorse.far': [1.716, 0.75, 0.331],
	'street/cafe': [2.12, 1.132, 2.013],
	'street/cafe.far': [2.12, 1.132, 2.013],
	'rivercars/hatch': [2.081, 1.5, 4.044],
	'rivercars/hatch.open': [2.709, 1.5, 4.044],
	'rivercars/hatch.far': [2.081, 1.5, 4.044],
	'rivercars/ev': [2.038, 1.52, 3.894],
	'rivercars/ev.open': [2.734, 1.52, 3.894],
	'rivercars/ev.far': [2.038, 1.52, 3.894],
	'rivercars/classic': [1.99, 1.47, 4.494],
	'rivercars/classic.open': [2.869, 1.47, 4.494],
	'rivercars/classic.far': [1.99, 1.47, 4.494],
	'rivercars/sedan': [2.082, 1.47, 4.794],
	'rivercars/sedan.open': [2.82, 1.47, 4.794],
	'rivercars/sedan.far': [2.082, 1.47, 4.794],
	'rivercars/taxi': [2.082, 1.69, 4.794],
	'rivercars/taxi.open': [2.82, 1.69, 4.794],
	'rivercars/taxi.far': [2.082, 1.69, 4.794],
	'rivercars/van': [2.388, 2.044, 5.044],
	'rivercars/van.open': [3.017, 2.044, 5.044],
	'rivercars/van.far': [2.388, 2.044, 5.044],
	'trees/pine': [2.912, 8.045, 3.022],
	'trees/pine.mid': [2.912, 7.882, 3.022],
	'trees/pine.far': [2.498, 8.045, 2.602],
	'trees/fir': [4.119, 9.412, 4.355],
	'trees/fir.mid': [3.902, 9.223, 4.355],
	'trees/fir.far': [3.178, 7.901, 3.314],
	'trees/spruce': [5.207, 10.228, 4.672],
	'trees/spruce.mid': [4.834, 10.003, 4.585],
	'trees/spruce.far': [4.676, 10.228, 4.28],
	'trees/sapling': [2.048, 4.546, 1.883],
	'trees/sapling.mid': [2.03, 4.543, 1.782],
	'trees/sapling.far': [1.66, 2.936, 1.621],
	'grove/a': [4.885, 8.126, 4.838],
	'grove/a.mid': [4.756, 8.125, 4.471],
	'grove/a.far': [4.305, 7.524, 3.659],
	'grove/b': [5.624, 8.669, 6.482],
	'grove/b.mid': [5.502, 8.669, 6.044],
	'grove/b.far': [4.702, 8.039, 4.916],
	'grove/c': [6.882, 9.404, 5.275],
	'grove/c.mid': [6.72, 9.404, 4.883],
	'grove/c.far': [5.886, 8.99, 4.406],
	'grove/d': [5.918, 7.382, 4.435],
	'grove/d.mid': [5.773, 7.382, 4.058],
	'grove/d.far': [5.089, 6.87, 3.761],
	'grove/e': [4.618, 7.841, 5.222],
	'grove/e.mid': [4.497, 7.841, 4.875],
	'grove/e.far': [4.201, 8.282, 4.336],
	'grove/f': [4.137, 6.741, 4.054],
	'grove/f.mid': [3.96, 6.741, 3.753],
	'grove/f.far': [3.447, 6.347, 3.396],
	'grove/g': [6.275, 8.477, 5.66],
	'grove/g.mid': [6.139, 8.474, 5.246],
	'grove/g.far': [5.09, 8.75, 4.681],
	'grove/h': [5.995, 9.539, 5.536],
	'grove/h.mid': [5.868, 9.484, 5.186],
	'grove/h.far': [5.347, 8.86, 4.554],
	'grove/i': [5.558, 7.897, 5.235],
	'grove/i.mid': [5.414, 7.897, 4.83],
	'grove/i.far': [4.037, 8.061, 3.973],
	'grove/j': [5.457, 10.709, 4.925],
	'grove/j.mid': [5.311, 10.709, 4.556],
	'grove/j.far': [4.88, 10.642, 4.222],
	'vending/vending': [1.206, 1.804, 0.8],
	'office/desk': [1.663, 0.758, 0.659],
	'office/desk-wide': [1.842, 0.772, 0.891],
	'office/desk-booth': [1.93, 1.125, 1.663],
	'office/desk-corner': [1.726, 1.127, 1.157],
	'office/shelf': [0.771, 0.275, 0.261],
	'office/reception': [2.792, 1.097, 0.925],
	'office/chair': [0.801, 1.184, 0.786],
	'office/chair-blue': [0.479, 0.984, 0.561],
	'office/chair-red': [0.479, 0.984, 0.561],
	'office/chair-plain': [0.554, 1.023, 0.508],
	'office/chair-stack': [0.43, 1.051, 0.439],
	'office/cabinet-low': [0.592, 0.475, 0.606],
	'office/cabinet-mid': [0.592, 0.949, 0.606],
	'office/cabinet-tall': [1.157, 2.536, 0.539],
	'office/bookshelf': [1.236, 2.646, 0.364],
	'office/copier': [1.269, 1.802, 1.083],
	'office/cooler': [0.486, 1.723, 0.542],
	'office/plant': [0.783, 1.732, 0.765],
	'office/flower': [0.12, 0.257, 0.12],
	'office/whiteboard': [2.494, 2.649, 0.889],
	'office/board': [1.656, 1.918, 0.046],
	'office/canvas': [1.729, 1.72, 0.03],
	'office/frame': [2.11, 1.194, 0.033],
	'office/clock': [0.47, 0.447, 0.103],
	'office/armchair': [0.835, 1.065, 0.826],
	'office/armchair-wide': [1, 0.864, 1],
	'office/armchair-blue': [0.872, 0.869, 0.992],
	'office/armchair-green': [0.872, 0.869, 0.992],
	'office/table-low': [1.108, 0.441, 0.553],
	'office/table-high': [2.637, 0.98, 1.089],
	'office/table-square': [1.767, 0.765, 1.767],
	'office/table-long': [5.041, 0.765, 1.767],
	'office/counter': [3.108, 1.431, 0.722],
	'office/coffee': [0.465, 0.642, 0.68],
	'office/microwave': [0.753, 0.448, 0.519],
	'office/bin': [0.28, 0.314, 0.28],
	'office/carton': [0.791, 0.679, 0.659],
	'office/carton-small': [0.474, 0.393, 0.474],
	'office/rug': [1.734, 0.049, 1.734],
	'office/rug-wide': [2.128, 0.01, 2.736],
	'office/monitor': [0.677, 0.584, 0.2],
	'office/keyboard': [0.391, 0.01, 0.151],
	'office/mouse': [0.058, 0.037, 0.083],
	'office/cup': [0.116, 0.176, 0.116],
	'office/mug': [0.199, 0.175, 0.129],
	'office/takeaway': [0.104, 0.167, 0.104],
	'office/paper': [0.59, 0, 0.515],
	'office/laptop': [0.345, 0.331, 0.295],
	'office/notebook': [0.321, 0.168, 0.247],
	'office/books': [0.351, 0.113, 0.327],
	'office/books-stack': [0.557, 0.379, 0.291],
	'office/files': [0.329, 0.274, 0.346],
	'office/file': [0.067, 0.267, 0.23],
	'office/phone': [0.199, 0.089, 0.215],
	'office/calculator': [0.115, 0.02, 0.176],
	'office/pad': [0.614, 0.005, 0.274],
	'office/desk-stand': [0.398, 0.681, 0.257],
	'office/speaker': [0.073, 0.1, 0.093],
	'office/crumple': [0.129, 0.114, 0.122],
	'office/pedestal': [0.511, 0.679, 0.633],
	'office/pedestal-drawer': [0.46, 0.223, 0.582],
	'office/wall-a-4': [2.198, 3.7, 0.322],
	'office/wall-a-2': [1.099, 3.7, 0.322],
	'office/wall-a-1': [0.55, 3.7, 0.322],
	'office/wall-b-4': [2.198, 3.7, 0.322],
	'office/wall-b-2': [1.099, 3.7, 0.322],
	'office/wall-b-1': [0.55, 3.7, 0.322],
	'office/wall-c-4': [2.198, 3.7, 0.322],
	'office/wall-c-2': [1.099, 3.7, 0.296],
	'office/wall-c-1': [0.55, 3.7, 0.296],
	'sd_macross/regult': [8.155, 18.67, 8.686],
	'sd_macross/glaug': [10.795, 16.55, 17.187],
	'sd_macross/miriya': [10.202, 16.75, 8.773],
	'sd_macross/battlesuit': [13.309, 16.4, 9.907],
	'tape/tape': [0.15, 0.024, 0.124],
	'boombox/boombox': [1.395, 1.014, 0.468],
	'boombox/display': [0.892, 0.173, 0],
	'missiles/missiles': [2.8, 1.344, 2.454],
	'dumbfire/dumbfire': [3.6, 3.202, 2.077],
	'acunit/unit': [1.2, 0.933, 0.467],
	'shopgoods/shelf': [2.46, 2.35, 0.532],
	'shopgoods/can': [0.082, 0.11, 0.082],
	'shopgoods/soda': [0.066, 0.123, 0.066],
	'shopgoods/cereal': [0.2, 0.3, 0.072],
	'shopgoods/juice': [0.084, 0.24, 0.073],
	'shopgoods/milk': [0.092, 0.25, 0.092],
	'shopgoods/pasta': [0.18, 0.24, 0.062],
	'shopgoods/chips': [0.2, 0.27, 0.082],
	'shopgoods/jam': [0.084, 0.1, 0.084],
	// The bunker's dressing (#1214): the packs' own sizes, as baked.
	'bunkerdress/pipe-m-050': [0.5, 0.238, 0.25],
	'bunkerdress/pipe-m-100': [1, 0.238, 0.25],
	'bunkerdress/pipe-m-200': [2, 0.238, 0.25],
	'bunkerdress/pipe-m-elbow': [0.375, 0.238, 0.375],
	'bunkerdress/pipe-m-tee': [0.5, 0.238, 0.375],
	'bunkerdress/pipe-m-clamp': [0.14, 0.237, 0.368],
	'bunkerdress/pipe-m-hanger': [0.092, 0.618, 0.237],
	'bunkerdress/valve-m-gate': [0.5, 0.57, 0.297],
	'bunkerdress/pipe-l-200': [2, 0.51, 0.51],
	'bunkerdress/pipe-l-elbow': [0.755, 0.51, 0.755],
	'bunkerdress/pipe-l-tee': [1, 0.51, 0.755],
	'bunkerdress/pipe-l-clamp': [0.2, 0.437, 0.718],
	'bunkerdress/tray': [2, 0.08, 0.34],
	'bunkerdress/tray-cables': [2.001, 0.037, 0.252],
	'bunkerdress/tray-hanger': [0.061, 0.54, 0.49],
	'bunkerdress/breaker-panel': [0.615, 0.9, 0.195],
	'bunkerdress/cabinet': [0.515, 0.7, 0.245],
	'bunkerdress/meter-box': [0.24, 0.42, 0.133],
	'bunkerdress/wall-lamp': [0.31, 0.359, 0.375],
	'bunkerdress/beacon': [0.114, 0.18, 0.16],
	'bunkerdress/panel-access': [1, 0.07, 0.7],
	'bunkerdress/panel-vented': [1, 0.043, 1],
	'bunkerdress/panel-hatch': [1, 0.1, 1],
	'bunkerdress/ladder-rungs': [0.321, 0.064, 0.524],
	'bunkerdress/kick-plate': [1, 0.016, 0.15],
	'bunkerdress/pallet-rack': [2.9, 3.713, 1.08],
	'bunkerdress/pallet-boxes': [1.2, 1.214, 0.8],
	'bunkerdress/oil-stain': [1.632, 0, 1.873],
	'bunkerdress/crack': [1.514, 0, 0.842],
	'marketprops/cart': [0.58, 1.015, 1.057],
	'marketprops/basket': [0.492, 0.409, 0.357],
	'marketprops/handtruck': [0.56, 1.314, 0.45],
	'marketprops/box': [0.61, 0.405, 0.405],
	'marketprops/boxopen': [0.61, 0.423, 0.724],
	'checkposts/jersey': [3, 0.81, 0.626],
	'checkposts/water': [2.04, 1.01, 0.5],
	'checkposts/block': [1.24, 0.668, 0.64],
	'checkposts/barrel': [0.72, 1.02, 0.702],
	'checkposts/cone': [0.4, 0.72, 0.4],
	'checkposts/boom': [5.1, 1, 0.5],
	'checkposts/twall': [1.5, 3.68, 1.2],
	'checkposts/booth': [2.4, 2.96, 2.478],
	'checkposts/booth.far': [2.4, 2.96, 2.478],
	'checkposts/floodlight': [3.75, 7.08, 2.64],
	'checkposts/floodlight.far': [3.75, 7.08, 2.64],
	'checkposts/gate': [6.289, 2.34, 0.129],
	'checkposts/gate.far': [6.271, 2.3, 0.071],
	'checkposts/sign': [1.6, 2.1, 0.084],
	'checkposts/sign.far': [1.6, 2.1, 0.067],
	// The hold's join (#1217): the packs' own sizes, as baked; placed 3 to 8 times over.
	// The Prometheus's deck hardware (#2457).
	'deckgear/plate': [1, 0.12, 1],
	'deckgear/vented': [1, 0.043, 1],
	'deckgear/tank': [0.6, 0.278, 0.256],
	'deckgear/canister': [0.14, 0.5, 0.14],
	'deckgear/mushroom': [0.26, 0.2, 0.26],
	'deckgear/scoop': [0.453, 0.12, 0.3],
	'deckgear/fan': [0.4, 0.09, 0.4],
	'deckgear/heatsink': [0.4, 0.14, 0.3],
	'deckgear/dish': [0.6, 0.39, 0.6],
	'deckgear/mast': [0.181, 0.604, 0.114],
	'deckgear/radar': [0.5, 0.28, 0.12],
	'deckgear/greeble': [0.4, 0.14, 0.3],
	'deckgear/stack': [0.3, 0.17, 0.24],
	'deckgear/pipes': [0.36, 0.128, 0.14],
	'deckgear/light': [0.4, 0.042, 0.08],
	'holdjoin/plate': [1, 0.12, 1],
	'holdjoin/plate-b': [1, 0.151, 0.9],
	'holdjoin/plate-vented': [1, 0.043, 1],
	'holdjoin/louvre': [0.6, 0.06, 0.5],
	'holdjoin/radiator': [0.7, 0.12, 0.4],
	'holdjoin/greeble': [0.4, 0.14, 0.3],
	'holdjoin/piston': [0.96, 0.123, 0.097],
	'holdjoin/pipe': [2, 0.51, 0.51],
	'depotstores/office': [6.43, 4.39, 3.13],
	'depotstores/container': [6.17, 2.602, 2.58],
	'depotstores/generator': [2.1, 1.819, 1],
	'depotstores/mast': [6.189, 10.006, 5.4],
	'depotstores/floodlight': [3.75, 7.08, 2.64],
	'depotstores/flag': [1.8, 6.08, 0.5],
	'depotstores/crate': [1.7, 0.57, 0.62],
	'depotstores/pallet': [1.2, 1.032, 1],
	'depotstores/ammo': [0.8, 0.32, 0.39],
	'depotstores/drum': [0.6, 0.9, 0.585],
	'depotstores/can': [0.359, 0.5, 0.194],
	'depotstores/truck': [2.94, 3.208, 7.382],
	'depotstores/boxes': [1.2, 1.214, 0.8],
	'jsprops/light': [0.361, 7.5, 2.291],
	'jsprops/pole': [1.8, 10.5, 1.563],
	'jsprops/pole.far': [1.8, 9.56, 1.555],
	'jsprops/phone': [1.1, 2.42, 1.119],
	'jsprops/phone.far': [1.1, 2.34, 1.119],
	'jsprops/vending': [1, 1.83, 0.745],
	'jsprops/vending.far': [1, 1.83, 0.74],
	'jsprops/lantern': [0.475, 1.14, 0.505],
	'jsprops/bench': [2, 0.85, 0.47],
	'jsprops/mailbox': [0.5, 1.39, 0.42],
	'jsprops/bicycle': [0.577, 1.094, 1.795],
	'jsprops/plants': [1.895, 0.705, 0.417],
	'jsprops/sakura': [6.656, 5.825, 6.379],
	'jsprops/sakura.far': [4.382, 5.381, 5.19],
	'jsprops/maple': [3.625, 4.834, 3.34],
	'jsprops/maple.far': [2.787, 4.469, 3.127],
	'jsprops/niwaki': [3.204, 4.295, 1.646],
	'jsprops/niwaki.far': [2.145, 4.124, 1.556],
	'megaprops/lamp': [0.559, 7.5, 2.326],
	'megaprops/signal': [1.077, 6.5, 0.962],
	'megaprops/signal.far': [1.077, 6.5, 0.635],
	'megaprops/crossing': [0.635, 3.83, 0.567],
	'megaprops/crossing.far': [0.635, 3.83, 0.374],
	'megaprops/bench': [1.8, 0.95, 0.57],
	'megaprops/bin': [0.556, 0.93, 0.57],
	'megaprops/shelter': [3.48, 2.9, 1.6],
	'megaprops/shelter.far': [3.47, 2.9, 1.6],
	'rcprops/lamp': [0.559, 7.5, 2.772],
	'rcprops/bench': [2.517, 0.864, 0.6],
	'rcprops/bandstand': [11.6, 6.6, 11.6],
	'rcprops/bandstand.far': [11.6, 6.6, 11.6],
	'rcprops/rotunda': [10.4, 9, 10.4],
	'rcprops/rotunda.far': [10.046, 9, 10.046],
	'rcprops/statue': [1.6, 3.79, 1.6],
	'rcprops/ring': [17.859, 18.935, 9.892],
	'rcprops/ring.far': [17.81, 18.021, 9.711],
	// The facade relief (#1051): its balcony and shopfronts.
	'relief/shop-ramen': [5.72, 1.602, 0.37],
	'relief/shop-cafe': [5.7, 1.54, 1.334],
	'relief/shop-bakery': [5.7, 1.54, 1.334],
	'relief/shop-greengrocer': [6, 1.16, 0.22],
	'relief/shop-flowers': [5.7, 1.54, 1.334],
	'relief/shop-books': [5.7, 1.54, 1.328],
	'relief/shop-barber': [5.6, 1.16, 0.22],
	'relief/shop-laundromat': [5.34, 0.72, 0.132],
	'relief/plain-cafe': [5.7, 0.754, 1.334],
	'relief/plain-bakery': [5.7, 0.754, 1.334],
	'relief/plain-flowers': [5.7, 0.754, 1.334],
	'relief/plain-books': [5.7, 0.748, 1.328],
	'relief/balcony': [2, 0.95, 0.928],
	// Props that break into a drawn heap (#1210): each whole, and its `.broken` heap.
	'breakprops/crate': [0.6, 0.612, 0.622],
	'breakprops/crate.broken': [0.986, 0.43, 1.169],
	'breakprops/crate-large': [1, 1.012, 1.022],
	'breakprops/crate-large.broken': [1.741, 0.674, 1.972],
	'breakprops/crate-long': [1.54, 0.4, 0.56],
	'breakprops/crate-long.broken': [2.249, 0.402, 1.016],
	'breakprops/carton': [0.51, 0.366, 0.41],
	'breakprops/carton.broken': [0.952, 0.244, 0.799],
	'breakprops/pallet': [1.2, 0.145, 1.2],
	'breakprops/pallet.broken': [2.065, 0.145, 1.856],
	'breakprops/barrier': [2, 0.8, 0.6],
	'breakprops/barrier.broken': [3.043, 0.6, 1.08],
	// The rooftop plant (#1215): the pack's own sizes, each from its own origin.
	'roofplant/duct-2': [2, 0.35, 0.55],
	'roofplant/duct-up': [0.691, 0.691, 0.55],
	'roofplant/duct-end': [0.255, 0.36, 0.56],
	'roofplant/louvre': [1.04, 0.78, 0.118],
	'roofplant/ventilator': [0.5, 0.72, 0.5],
	'roofplant/transformer': [1.32, 1.56, 0.72],
	'roofplant/cabinet': [0.515, 0.7, 0.245],
	'roofplant/pipe-2': [2, 0.51, 0.51],
	'roofplant/pipe-elbow': [0.755, 0.51, 0.755],
	'roofplant/pipe-stand': [0.3, 0.714, 0.52],
	'roofplant/pipe-cap': [0.175, 0.51, 0.51],
	'alleyprops/dumpster': [2.1, 1.38, 1.5],
	'alleyprops/bags': [1.438, 0.786, 1.232],
	'alleyprops/bag': [0.574, 0.6, 0.561],
	'alleyprops/baggreen': [0.579, 0.586, 0.572],
	'alleyprops/cardboard': [1.025, 0.09, 0.835],
	'alleyprops/box': [0.781, 0.433, 0.4],
	'alleyprops/litter': [1.312, 0.089, 1.277],
	'alleyprops/meter': [0.24, 0.42, 0.133],
	'alleyprops/junction': [0.21, 0.235, 0.097],
	'alleyprops/oil': [1.632, 0, 1.873],
	'alleyprops/crack': [1.922, 0, 1.485],
	'alleyprops/puddle': [2.267, 0, 1.796],
	'shopfit/checkout': [3.1, 2.4, 1.585],
	'shopfit/gondola': [2.46, 1.84, 1],
	'shopfit/endcap': [1.16, 1.95, 0.612],
	'shopfit/bakery': [1.84, 1.35, 0.81],
	'shopfit/deli': [2.4, 1.45, 1.02],
	'shopfit/freezer': [2, 0.884, 0.9],
	'shopfit/baskets': [0.66, 1.12, 0.44],
	'shopfit/coffeebar': [3.06, 1.5, 0.76],
	'shopfit/cafetable': [1.315, 0.92, 1.725],
	'shopfit/barberchair': [0.7, 1.25, 0.62],
	'shopfit/counter': [2.46, 1.4, 0.76],
	'rooms/sofa': [2.1, 0.95, 0.9],
	'rooms/armchair': [0.9, 0.95, 0.84],
	'rooms/coffee-table': [1.1, 0.475, 0.64],
	'rooms/tv-unit': [1.8, 1.42, 0.51],
	'rooms/rug': [2.4, 0.018, 1.7],
	'rooms/floor-lamp': [0.4, 1.71, 0.4],
	'rooms/bookshelf': [1.04, 1.91, 0.36],
	'rooms/plant': [0.939, 1.53, 0.893],
	'rooms/wall-art': [0.92, 0.64, 0.03],
	'rooms/dining-table': [1.6, 0.76, 0.96],
	'rooms/dining-chair': [0.42, 0.92, 0.42],
	'rooms/counter': [1.24, 0.92, 0.665],
	'rooms/sink': [1.24, 1.22, 0.665],
	'rooms/stove': [0.94, 0.925, 0.665],
	'rooms/fridge': [0.74, 1.86, 0.73],
	'rooms/wall-cabinet': [1.2, 0.7, 0.375],
	'rooms/bed': [1.68, 1.02, 2.18],
	'rooms/nightstand': [0.52, 1.04, 0.452],
	'rooms/wardrobe': [1.26, 2.06, 0.655],
	'rooms/dresser': [1.36, 1.543, 0.535],
	'rooms/wall': [3, 3.7, 0.18],
	'rooms/skirting': [3, 0.1, 0.03],
	'rooms/floor-wood': [3.008, 0.062, 3],
	'rooms/floor-tiles': [3, 0.062, 3],
	'rooms/sill': [1.68, 0.06, 0.33],
	'prefabs/bank': [20.5, 12, 15.91],
	'prefabs/city_hall': [40.38, 12.55, 17.745],
	'prefabs/shops_row': [55.43, 10.95, 13.9],
	'prefabs/apartments': [36.565, 16.85, 15.825],
	'prefabs/warehouse': [36.315, 8.8, 33.6],
	'prefabs/cafe_pavilion': [17.201, 5.2, 14.601],
	'prefabs/parking_garage': [20.027, 10.5, 34.61],
	'openprefabs/bank': [20.5, 12, 15.91],
	'openprefabs/bank.far': [20.5, 12, 15.91],
	'openprefabs/cafe_pavilion': [17.201, 5.2, 14.601],
	'openprefabs/cafe_pavilion.far': [17.201, 5.2, 14.601],
	'openprefabs/shops_row': [55.43, 10.95, 13.9],
	'openprefabs/shops_row.far': [55.43, 10.95, 13.88],
	'openprefabs/apartments': [36.565, 16.85, 15.825],
	'openprefabs/apartments.far': [36.485, 16.85, 15.731],
	'openprefabs/city_hall': [40.38, 12.55, 17.745],
	'openprefabs/city_hall.far': [40.38, 12.55, 17.745],
	'homes/ranch-a': [18.9, 4.9, 12.45],
	'homes/ranch-a.far': [18.9, 4.9, 12.45],
	'homes/ranch-b': [18.9, 4.9, 12.45],
	'homes/ranch-b.far': [18.9, 4.9, 12.45],
	'homes/ranch-hurt': [18.58, 4.9, 12.45],
	'homes/ranch-hurt.far': [18.5, 4.9, 12.45],
	'homes/colonial-a': [11.21, 9.15, 10.35],
	'homes/colonial-a.mid': [11.21, 8.996, 10.35],
	'homes/colonial-a.far': [11.21, 8.92, 10.35],
	'homes/colonial-b': [11.21, 9.15, 10.35],
	'homes/colonial-b.mid': [11.21, 9.046, 10.35],
	'homes/colonial-b.far': [11.21, 8.92, 10.35],
	'homes/colonial-hurt': [11.21, 9.15, 10.35],
	'homes/colonial-hurt.mid': [11.21, 8.999, 10.35],
	'homes/colonial-hurt.far': [11.21, 8.92, 10.35],
	'homes/bungalow-a': [10.5, 5.45, 15.35],
	'homes/bungalow-a.far': [10.5, 5.22, 15.35],
	'homes/bungalow-b': [10.5, 5.45, 15.35],
	'homes/bungalow-b.far': [10.5, 5.22, 15.35],
	'homes/bungalow-hurt': [10.5, 5.1, 15.17],
	'homes/bungalow-hurt.far': [10.5, 5.1, 15.17],
	'homes/cape-a': [9.7, 7.15, 9.4],
	'homes/cape-a.mid': [9.7, 7.005, 9.4],
	'homes/cape-a.far': [9.7, 6.92, 9.4],
	'homes/cape-b': [9.7, 7.15, 9.47],
	'homes/cape-b.mid': [9.7, 7.039, 9.47],
	'homes/cape-b.far': [9.7, 6.92, 9.47],
	'homes/cape-hurt': [9.7, 7.251, 15.957],
	'homes/cape-hurt.mid': [9.7, 7.025, 15.957],
	'homes/cape-hurt.far': [9.7, 7.021, 15.169],
	'homes/farmhouse-a': [13.85, 9.55, 11.562],
	'homes/farmhouse-a.far': [13.85, 9.32, 11.562],
	'homes/farmhouse-b': [13.85, 9.55, 11.57],
	'homes/farmhouse-b.far': [13.85, 9.32, 11.57],
	'homes/farmhouse-hurt': [13.85, 9.32, 12.512],
	'homes/farmhouse-hurt.far': [13.85, 9.2, 12.512],
	'homes/mobile-a': [17.035, 3.509, 8],
	'homes/mobile-a.mid': [17, 3.625, 8],
	'homes/mobile-a.far': [16.2, 3.509, 8],
	'homes/mobile-b': [17.194, 3.509, 8],
	'homes/mobile-b.mid': [17.226, 3.613, 8],
	'homes/mobile-b.far': [16.2, 3.509, 8],
	'homes/mobile-hurt': [17.065, 5.291, 8],
	'homes/mobile-hurt.mid': [17.017, 5.407, 8],
	'homes/mobile-hurt.far': [16.15, 5.291, 8],
	'homes/ruin': [9.531, 9.35, 9.776],
	'homes/ruin.far': [9.419, 9.35, 9.776],
	'yards/picket': [3.012, 1.392, 0.138],
	'yards/picket-gap': [3.045, 1.391, 0.236],
	'yards/picket-down': [3.012, 0.461, 1.667],
	'yards/privacy': [3, 2.22, 0.192],
	'yards/privacy-down': [3, 0.528, 2.4],
	'yards/mailbox': [0.833, 1.448, 0.72],
	'yards/swings': [7.2, 2.713, 2.291],
	'yards/trampoline': [5.045, 3.07, 5.247],
	'yards/bike': [1.389, 0.76, 1.781],
	'ruins/ruin-shop': [13.042, 6.6, 11.061],
	'ruins/ruin-shop.far': [12.909, 6.6, 10.943],
	'ruins/ruin-shell': [12.265, 10.047, 9.267],
	'ruins/ruin-shell.mid': [12.12, 10.047, 9.222],
	'ruins/ruin-shell.far': [12.12, 9.633, 9.129],
	'ruins/ruin-warehouse': [20.8, 8.584, 13.705],
	'ruins/ruin-warehouse.far': [20.8, 8.54, 13.704],
	'ruins/ruin-gas': [16.341, 6.6, 14.668],
	'ruins/ruin-gas.far': [16.341, 6.6, 14.588],
	'ruins/water-tower': [6.7, 17.3, 6.803],
	'ruins/water-tower.far': [6.7, 17.3, 6.7],
	// The Earth town's plants and rocks (#3407, core/earth/naturePlans).
	'nature/oak-a': [5.447, 6.38, 5.426],
	'nature/oak-a.mid': [5.447, 6.38, 5.426],
	'nature/oak-a.far': [5.447, 6.38, 5.426],
	'nature/oak-b': [4.984, 5.294, 3.675],
	'nature/oak-b.mid': [4.984, 5.294, 3.675],
	'nature/oak-b.far': [4.984, 5.294, 3.675],
	'nature/oak-c': [6.598, 8.167, 7.256],
	'nature/oak-c.mid': [6.598, 8.167, 7.256],
	'nature/oak-c.far': [6.598, 8.167, 7.256],
	'nature/birch-a': [3.141, 8.165, 3.043],
	'nature/birch-a.mid': [3.141, 8.165, 3.043],
	'nature/birch-a.far': [3.141, 8.165, 3.043],
	'nature/birch-b': [2.586, 7.065, 2.441],
	'nature/birch-b.mid': [2.586, 7.065, 2.441],
	'nature/birch-b.far': [2.586, 7.065, 2.441],
	'nature/dead-tree': [6.025, 7.522, 5.168],
	'nature/dead-tree.far': [6.025, 7.522, 5.168],
	'nature/dead-desert-tree': [3.931, 5.278, 3.339],
	'nature/dead-desert-tree.far': [3.931, 5.278, 3.339],
	'nature/joshua-tree': [3.356, 4.065, 3.292],
	'nature/boulder': [5.072, 3.144, 4.862],
	'nature/rock-c': [4.361, 1.401, 3.593],
	'nature/mesa-rock': [5.619, 6.054, 5.21],
	'nature/rock-arch': [8.021, 5.054, 2.436],
	'nature/sandstone-b': [3.127, 1.493, 2.509],
	'nature/sandstone-c': [5.302, 2.174, 4.656],
	'nature/saguaro-a': [2.635, 4.531, 0.884],
	'nature/saguaro-b': [3.115, 6.031, 2.949],
	'nature/saguaro-c': [0.93, 2.631, 0.509],
	'nature/prickly-pear': [0.679, 1.148, 0.335],
	'nature/rock-a': [1.219, 0.584, 1.096],
	'nature/rock-b': [1.865, 1.113, 2.066],
	'nature/rock-flat': [2.683, 0.592, 2.334],
	'nature/sandstone-a': [1.756, 0.832, 1.465],
	'nature/stump': [1.21, 0.513, 1.229],
	'nature/log-a': [3.016, 0.712, 0.65],
	'nature/log-b': [2.005, 0.521, 0.488],
	'nature/bush-a': [1.387, 0.786, 1.661],
	'nature/bush-a.mid': [1.387, 0.786, 1.661],
	'nature/bush-a.far': [1.387, 0.786, 1.661],
	'nature/bush-b': [0.958, 0.544, 1.136],
	'nature/bush-b.mid': [0.958, 0.544, 1.136],
	'nature/bush-b.far': [0.958, 0.544, 1.136],
	'nature/fern-a': [1.378, 0.213, 1.289],
	'nature/fern-b': [0.99, 0.146, 0.909],
	'nature/grass-a': [0.311, 0.463, 0.426],
	'nature/grass-b': [0.384, 0.343, 0.243],
	'nature/flower-yellow': [0.388, 0.513, 0.428],
	'nature/flower-white': [0.377, 0.445, 0.28],
	'nature/flower-purple': [0.42, 0.496, 0.346],
	'nature/vine': [1.2, 3.051, 0.335],
	'nature/desert-shrub-a': [0.873, 0.648, 1.137],
	'nature/desert-shrub-a.mid': [0.873, 0.648, 1.137],
	'nature/desert-shrub-a.far': [0.873, 0.648, 1.137],
	'nature/desert-shrub-b': [0.667, 0.378, 0.743],
	'nature/desert-shrub-b.mid': [0.667, 0.378, 0.743],
	'nature/desert-shrub-b.far': [0.667, 0.378, 0.743],
	'nature/desert-grass': [0.519, 0.439, 0.276],
	'salvage/car-hood': [1.32, 0.761, 0.86],
	'salvage/engine-block': [1.023, 0.41, 0.75],
	'salvage/alpha-wreck': [7.606, 5.008, 5.847],
	'salvage/alpha-core': [0.556, 0.472, 0.21],
	'salvage/wall-hole': [0.967, 0.961, 0.154],
	'salvage/wall-wires': [0.636, 0.658, 0.215],
	'salvage/wall-pipes': [0.582, 0.78, 0.121],
	'salvage/floor-hole': [1.1, 0.84, 0.035],
	'salvage/floor-pipes': [0.88, 0.42, 0.084],
	'salvage/server-rack': [0.84, 2.16, 0.95],
	'salvage/server-blades': [0.6, 0.69, 0.377],
	'salvage/fuel-pump': [1.24, 2.34, 0.996],
	'salvage/fuel-pump-open': [1.339, 2.02, 0.808],
	'salvage/fuel-pump-guts': [0.416, 0.67, 0.242],
	'salvage/ac-group': [4.1, 1.041, 1.483],
	'salvage/ac-guts': [0.771, 0.492, 0.234],
	'salvage/dumpster-rusty': [2.058, 1.198, 2.718],
	'salvage/dumpster-scrap': [0.447, 0.315, 0.64],
	'salvage/lawn-mower': [0.62, 0.95, 1.242],
	'salvage/mower-engine': [0.29, 0.21, 0.3],
	'salvage/radio-table': [1.2, 0.825, 1.076],
	'salvage/radio-unit': [0.91, 1.05, 0.435],
	'salvage/forklift': [2.08, 3, 3.3],
	'salvage/forklift-battery': [0.64, 0.506, 0.276],
	'salvage/air-station': [0.802, 1.721, 0.571],
	'salvage/air-compressor': [0.2, 0.56, 0.19],
	'salvage/scooter': [0.72, 1.136, 1.564],
	'salvage/scooter-motor': [0.375, 0.235, 0.205],
	'towers/twist': [33.236, 155.2, 33.236],
	'towers/twist.far': [32.952, 155.2, 32.951],
	'towers/sail': [36.095, 140.8, 23.812],
	'towers/sail.far': [36.095, 140.8, 23.299],
	'towers/diagrid': [35.438, 147.65, 35.438],
	'towers/diagrid.far': [35.436, 140.15, 35.436],
	'towers/town_hall': [30.4, 44.34, 19.58],
	'towers/town_hall.far': [30.4, 41.74, 19.58],
	'venue/planter': [1.6, 2.929, 1.6],
	'venue/potted-tree': [1.383, 2.476, 1.453],
	'venue/sofa': [3.4, 0.87, 0.85],
	'venue/coffee-table': [1.6, 0.42, 0.8],
	'venue/bistro-set': [0.76, 0.92, 1.68],
	'venue/dining-set': [1, 0.92, 1.88],
	'venue/desk-curved': [7.518, 1.14, 2.906],
	'venue/desk-long': [8.08, 1.1, 0.86],
	'venue/cafe-counter': [7.68, 1.59, 0.86],
	'venue/cup-shelf': [7.6, 1.02, 0.35],
	'venue/bar': [5.78, 1.1, 1.529],
	'venue/bakery-display': [7.68, 1.45, 0.86]
};

/** Each item's triangles, as baked: for the frame budget (budget.ts). Held to kits.json by kit.test.ts. */
export const ITEM_TRIANGLES: Readonly<Record<ItemRef, number>> = {
	'doll/doll': 978,
	'repairkit/repairkit': 220,
	'beacon/beacon': 890,
	'destroid/legA': 764,
	'destroid/legB': 764,
	'destroid/body': 5528,
	'queadluun/miriya': 6270,
	'torrak/torrak': 8000,
	'storeconsole/console': 156,
	'parkedvf1/fighter': 8563,
	'boxes/open': 396,
	'boxes/carton': 350,
	'boxes/crate': 76,
	'boxes/cube': 168,
	'boxes/tote': 282,
	'furniture/sofa': 756,
	'furniture/armchair': 452,
	'furniture/table': 76,
	'furniture/stool': 68,
	'furniture/cabinet': 976,
	'furniture/sideboard': 84,
	'furniture/tv': 54,
	'furniture/lamp': 246,
	'furniture/plant': 804,
	'furniture/fern': 844,
	'lights/signal': 1132,
	'lights/signal.far': 110,
	'lights/crossing': 924,
	'lights/crossing.far': 116,
	'street/bench': 328,
	'street/bench.far': 190,
	'street/bin': 228,
	'street/bin.far': 116,
	'street/basket': 1200,
	'street/basket.far': 402,
	'street/shelter': 432,
	'street/shelter.far': 236,
	'street/aboard': 232,
	'street/aboard.far': 116,
	'street/postbox': 176,
	'street/postbox.far': 125,
	'street/cone': 182,
	'street/cone.far': 109,
	'street/barrel': 454,
	'street/barrel.far': 189,
	'street/jersey': 200,
	'street/jersey.far': 115,
	'street/fence': 480,
	'street/fence.far': 132,
	'street/sawhorse': 466,
	'street/sawhorse.far': 214,
	'street/cafe': 1352,
	'street/cafe.far': 532,
	'rivercars/hatch': 2322,
	'rivercars/hatch.open': 2322,
	'rivercars/hatch.far': 36,
	'rivercars/ev': 2764,
	'rivercars/ev.open': 2764,
	'rivercars/ev.far': 36,
	'rivercars/classic': 3212,
	'rivercars/classic.open': 3212,
	'rivercars/classic.far': 36,
	'rivercars/sedan': 3246,
	'rivercars/sedan.open': 3246,
	'rivercars/sedan.far': 36,
	'rivercars/taxi': 3230,
	'rivercars/taxi.open': 3230,
	'rivercars/taxi.far': 36,
	'rivercars/van': 3328,
	'rivercars/van.open': 3328,
	'rivercars/van.far': 36,
	'trees/pine': 1212,
	'trees/pine.mid': 197,
	'trees/pine.far': 24,
	'trees/fir': 1365,
	'trees/fir.mid': 217,
	'trees/fir.far': 24,
	'trees/spruce': 740,
	'trees/spruce.mid': 129,
	'trees/spruce.far': 24,
	'trees/sapling': 749,
	'trees/sapling.mid': 149,
	'trees/sapling.far': 23,
	'grove/a': 739,
	'grove/a.mid': 128,
	'grove/a.far': 22,
	'grove/b': 740,
	'grove/b.mid': 128,
	'grove/b.far': 22,
	'grove/c': 740,
	'grove/c.mid': 128,
	'grove/c.far': 22,
	'grove/d': 740,
	'grove/d.mid': 128,
	'grove/d.far': 22,
	'grove/e': 739,
	'grove/e.mid': 128,
	'grove/e.far': 22,
	'grove/f': 740,
	'grove/f.mid': 128,
	'grove/f.far': 22,
	'grove/g': 740,
	'grove/g.mid': 128,
	'grove/g.far': 22,
	'grove/h': 642,
	'grove/h.mid': 128,
	'grove/h.far': 22,
	'grove/i': 739,
	'grove/i.mid': 128,
	'grove/i.far': 22,
	'grove/j': 740,
	'grove/j.mid': 128,
	'grove/j.far': 22,
	'vending/vending': 729,
	'office/desk': 120,
	'office/desk-wide': 28,
	'office/desk-booth': 124,
	'office/desk-corner': 128,
	'office/shelf': 68,
	'office/reception': 50,
	'office/chair': 297,
	'office/chair-blue': 113,
	'office/chair-red': 113,
	'office/chair-plain': 120,
	'office/chair-stack': 283,
	'office/cabinet-low': 70,
	'office/cabinet-mid': 128,
	'office/cabinet-tall': 160,
	'office/bookshelf': 192,
	'office/copier': 347,
	'office/cooler': 120,
	'office/plant': 273,
	'office/flower': 148,
	'office/whiteboard': 212,
	'office/board': 115,
	'office/canvas': 12,
	'office/frame': 98,
	'office/clock': 142,
	'office/armchair': 114,
	'office/armchair-wide': 158,
	'office/armchair-blue': 108,
	'office/armchair-green': 108,
	'office/table-low': 86,
	'office/table-high': 108,
	'office/table-square': 140,
	'office/table-long': 118,
	'office/counter': 233,
	'office/coffee': 238,
	'office/microwave': 157,
	'office/bin': 120,
	'office/carton': 60,
	'office/carton-small': 64,
	'office/rug': 72,
	'office/rug-wide': 12,
	'office/monitor': 110,
	'office/keyboard': 28,
	'office/mouse': 40,
	'office/cup': 40,
	'office/mug': 38,
	'office/takeaway': 50,
	'office/paper': 6,
	'office/laptop': 68,
	'office/notebook': 60,
	'office/books': 44,
	'office/books-stack': 122,
	'office/files': 119,
	'office/file': 76,
	'office/phone': 62,
	'office/calculator': 76,
	'office/pad': 28,
	'office/desk-stand': 110,
	'office/speaker': 49,
	'office/crumple': 72,
	'office/pedestal': 138,
	'office/pedestal-drawer': 76,
	'office/wall-a-4': 36,
	'office/wall-a-2': 44,
	'office/wall-a-1': 44,
	'office/wall-b-4': 36,
	'office/wall-b-2': 44,
	'office/wall-b-1': 44,
	'office/wall-c-4': 36,
	'office/wall-c-2': 16,
	'office/wall-c-1': 16,
	'sd_macross/regult': 6580,
	'sd_macross/glaug': 7836,
	'sd_macross/miriya': 6270,
	'sd_macross/battlesuit': 5398,
	'tape/tape': 153,
	'boombox/boombox': 398,
	'boombox/display': 105,
	'missiles/missiles': 92,
	'dumbfire/dumbfire': 995,
	'acunit/unit': 72,
	'shopgoods/shelf': 180,
	'shopgoods/can': 96,
	'shopgoods/soda': 48,
	'shopgoods/cereal': 36,
	'shopgoods/juice': 72,
	'shopgoods/milk': 32,
	'shopgoods/pasta': 24,
	'shopgoods/chips': 56,
	'shopgoods/jam': 80,
	// The bunker's dressing (#1214).
	'bunkerdress/pipe-m-050': 108,
	'bunkerdress/pipe-m-100': 108,
	'bunkerdress/pipe-m-200': 108,
	'bunkerdress/pipe-m-elbow': 208,
	'bunkerdress/pipe-m-tee': 216,
	'bunkerdress/pipe-m-clamp': 160,
	'bunkerdress/pipe-m-hanger': 144,
	'bunkerdress/valve-m-gate': 412,
	'bunkerdress/pipe-l-200': 276,
	'bunkerdress/pipe-l-elbow': 444,
	'bunkerdress/pipe-l-tee': 480,
	'bunkerdress/pipe-l-clamp': 160,
	'bunkerdress/tray': 144,
	'bunkerdress/tray-cables': 516,
	'bunkerdress/tray-hanger': 92,
	'bunkerdress/breaker-panel': 854,
	'bunkerdress/cabinet': 506,
	'bunkerdress/meter-box': 192,
	'bunkerdress/wall-lamp': 276,
	'bunkerdress/beacon': 136,
	'bunkerdress/panel-access': 308,
	'bunkerdress/panel-vented': 128,
	'bunkerdress/panel-hatch': 704,
	'bunkerdress/ladder-rungs': 204,
	'bunkerdress/kick-plate': 152,
	'bunkerdress/pallet-rack': 384,
	'bunkerdress/pallet-boxes': 456,
	'bunkerdress/oil-stain': 58,
	'bunkerdress/crack': 130,
	'marketprops/cart': 684,
	'marketprops/basket': 204,
	'marketprops/handtruck': 180,
	'marketprops/box': 60,
	'marketprops/boxopen': 84,
	'checkposts/jersey': 88,
	'checkposts/water': 100,
	'checkposts/block': 160,
	'checkposts/barrel': 276,
	'checkposts/cone': 152,
	'checkposts/boom': 332,
	'checkposts/twall': 448,
	'checkposts/booth': 932,
	'checkposts/booth.far': 124,
	'checkposts/floodlight': 556,
	'checkposts/floodlight.far': 140,
	'checkposts/gate': 2136,
	'checkposts/gate.far': 394,
	'checkposts/sign': 1496,
	'checkposts/sign.far': 100,
	// The Prometheus's deck hardware (#2457).
	'deckgear/plate': 24,
	'deckgear/vented': 128,
	'deckgear/tank': 468,
	'deckgear/canister': 320,
	'deckgear/mushroom': 228,
	'deckgear/scoop': 24,
	'deckgear/fan': 312,
	'deckgear/heatsink': 440,
	'deckgear/dish': 376,
	'deckgear/mast': 520,
	'deckgear/radar': 204,
	'deckgear/greeble': 220,
	'deckgear/stack': 176,
	'deckgear/pipes': 404,
	'deckgear/light': 56,
	// The hold's join (#1217).
	'holdjoin/plate': 24,
	'holdjoin/plate-b': 148,
	'holdjoin/plate-vented': 128,
	'holdjoin/louvre': 260,
	'holdjoin/radiator': 220,
	'holdjoin/greeble': 220,
	'holdjoin/piston': 300,
	'holdjoin/pipe': 276,
	'depotstores/office': 644,
	'depotstores/container': 748,
	'depotstores/generator': 492,
	'depotstores/mast': 780,
	'depotstores/floodlight': 556,
	'depotstores/flag': 212,
	'depotstores/crate': 84,
	'depotstores/pallet': 396,
	'depotstores/ammo': 72,
	'depotstores/drum': 296,
	'depotstores/can': 128,
	'depotstores/truck': 1952,
	'depotstores/boxes': 456,
	'jsprops/light': 124,
	'jsprops/pole': 1102,
	'jsprops/pole.far': 50,
	'jsprops/phone': 1622,
	'jsprops/phone.far': 50,
	'jsprops/vending': 1563,
	'jsprops/vending.far': 70,
	'jsprops/lantern': 192,
	'jsprops/bench': 132,
	'jsprops/mailbox': 140,
	'jsprops/bicycle': 468,
	'jsprops/plants': 272,
	'jsprops/sakura': 288,
	'jsprops/sakura.far': 18,
	'jsprops/maple': 132,
	'jsprops/maple.far': 18,
	'jsprops/niwaki': 220,
	'jsprops/niwaki.far': 14,
	'megaprops/lamp': 108,
	'megaprops/signal': 276,
	'megaprops/signal.far': 18,
	'megaprops/crossing': 276,
	'megaprops/crossing.far': 18,
	'megaprops/bench': 132,
	'megaprops/bin': 156,
	'megaprops/shelter': 524,
	'megaprops/shelter.far': 98,
	'rcprops/lamp': 128,
	'rcprops/bench': 40,
	'rcprops/bandstand': 314,
	'rcprops/bandstand.far': 104,
	'rcprops/rotunda': 1416,
	'rcprops/rotunda.far': 102,
	'rcprops/statue': 158,
	'rcprops/ring': 710,
	'rcprops/ring.far': 112,
	// The facade relief (#1051): its balcony and shopfronts.
	'relief/shop-ramen': 198,
	'relief/shop-cafe': 217,
	'relief/shop-bakery': 164,
	'relief/shop-greengrocer': 192,
	'relief/shop-flowers': 162,
	'relief/shop-books': 174,
	'relief/shop-barber': 180,
	'relief/shop-laundromat': 188,
	'relief/plain-cafe': 170,
	'relief/plain-bakery': 170,
	'relief/plain-flowers': 170,
	'relief/plain-books': 60,
	'relief/balcony': 24,
	// Props that break into a drawn heap (#1210): each whole, and its `.broken` heap.
	'breakprops/crate': 192,
	'breakprops/crate.broken': 466,
	'breakprops/crate-large': 192,
	'breakprops/crate-large.broken': 435,
	'breakprops/crate-long': 72,
	'breakprops/crate-long.broken': 161,
	'breakprops/carton': 36,
	'breakprops/carton.broken': 82,
	'breakprops/pallet': 132,
	'breakprops/pallet.broken': 301,
	'breakprops/barrier': 28,
	'breakprops/barrier.broken': 228,
	// The rooftop plant (#1215).
	'roofplant/duct-2': 48,
	'roofplant/duct-up': 76,
	'roofplant/duct-end': 144,
	'roofplant/louvre': 156,
	'roofplant/ventilator': 288,
	'roofplant/transformer': 404,
	'roofplant/cabinet': 296,
	'roofplant/pipe-2': 276,
	'roofplant/pipe-elbow': 444,
	'roofplant/pipe-stand': 232,
	'roofplant/pipe-cap': 208,
	'alleyprops/dumpster': 104,
	'alleyprops/bags': 960,
	'alleyprops/bag': 160,
	'alleyprops/baggreen': 160,
	'alleyprops/cardboard': 140,
	'alleyprops/box': 48,
	'alleyprops/litter': 84,
	'alleyprops/meter': 192,
	'alleyprops/junction': 144,
	'alleyprops/oil': 58,
	'alleyprops/crack': 212,
	'alleyprops/puddle': 50,
	'shopfit/checkout': 412,
	'shopfit/gondola': 636,
	'shopfit/endcap': 900,
	'shopfit/bakery': 616,
	'shopfit/deli': 204,
	'shopfit/freezer': 1404,
	'shopfit/baskets': 700,
	'shopfit/coffeebar': 184,
	'shopfit/cafetable': 244,
	'shopfit/barberchair': 112,
	'shopfit/counter': 48,
	'rooms/sofa': 132,
	'rooms/armchair': 108,
	'rooms/coffee-table': 96,
	'rooms/tv-unit': 164,
	'rooms/rug': 24,
	'rooms/floor-lamp': 100,
	'rooms/bookshelf': 768,
	'rooms/plant': 56,
	'rooms/wall-art': 48,
	'rooms/dining-table': 60,
	'rooms/dining-chair': 72,
	'rooms/counter': 84,
	'rooms/sink': 108,
	'rooms/stove': 380,
	'rooms/fridge': 72,
	'rooms/wall-cabinet': 60,
	'rooms/bed': 132,
	'rooms/nightstand': 180,
	'rooms/wardrobe': 96,
	'rooms/dresser': 176,
	'rooms/wall': 24,
	'rooms/skirting': 12,
	'rooms/floor-wood': 84,
	'rooms/floor-tiles': 132,
	'rooms/sill': 12,
	'prefabs/bank': 4860,
	'prefabs/city_hall': 8624,
	'prefabs/shops_row': 23232,
	'prefabs/apartments': 20748,
	'prefabs/warehouse': 5708,
	'prefabs/cafe_pavilion': 4108,
	'prefabs/parking_garage': 6254,
	'openprefabs/bank': 4945,
	'openprefabs/bank.far': 4945,
	'openprefabs/cafe_pavilion': 4162,
	'openprefabs/cafe_pavilion.far': 4162,
	'openprefabs/shops_row': 23797,
	'openprefabs/shops_row.far': 5712,
	'openprefabs/apartments': 20484,
	'openprefabs/apartments.far': 4356,
	'openprefabs/city_hall': 8868,
	'openprefabs/city_hall.far': 1990,
	'homes/ranch-a': 4139,
	'homes/ranch-a.far': 582,
	'homes/ranch-b': 4361,
	'homes/ranch-b.far': 584,
	'homes/ranch-hurt': 4568,
	'homes/ranch-hurt.far': 752,
	'homes/colonial-a': 5359,
	'homes/colonial-a.mid': 1989,
	'homes/colonial-a.far': 806,
	'homes/colonial-b': 5508,
	'homes/colonial-b.mid': 1985,
	'homes/colonial-b.far': 802,
	'homes/colonial-hurt': 5910,
	'homes/colonial-hurt.mid': 2282,
	'homes/colonial-hurt.far': 979,
	'homes/bungalow-a': 4265,
	'homes/bungalow-a.far': 584,
	'homes/bungalow-b': 4302,
	'homes/bungalow-b.far': 583,
	'homes/bungalow-hurt': 4505,
	'homes/bungalow-hurt.far': 598,
	'homes/cape-a': 3136,
	'homes/cape-a.mid': 1307,
	'homes/cape-a.far': 475,
	'homes/cape-b': 3155,
	'homes/cape-b.mid': 1308,
	'homes/cape-b.far': 461,
	'homes/cape-hurt': 4276,
	'homes/cape-hurt.mid': 1988,
	'homes/cape-hurt.far': 839,
	'homes/farmhouse-a': 6378,
	'homes/farmhouse-a.far': 1365,
	'homes/farmhouse-b': 6298,
	'homes/farmhouse-b.far': 1349,
	'homes/farmhouse-hurt': 8054,
	'homes/farmhouse-hurt.far': 1410,
	'homes/mobile-a': 3616,
	'homes/mobile-a.mid': 1428,
	'homes/mobile-a.far': 526,
	'homes/mobile-b': 3723,
	'homes/mobile-b.mid': 1462,
	'homes/mobile-b.far': 518,
	'homes/mobile-hurt': 4227,
	'homes/mobile-hurt.mid': 1628,
	'homes/mobile-hurt.far': 637,
	'homes/ruin': 5246,
	'homes/ruin.far': 1593,
	'yards/picket': 316,
	'yards/picket-gap': 188,
	'yards/picket-down': 364,
	'yards/privacy': 264,
	'yards/privacy-down': 360,
	'yards/mailbox': 166,
	'yards/swings': 576,
	'yards/trampoline': 1176,
	'yards/bike': 676,
	'ruins/ruin-shop': 2936,
	'ruins/ruin-shop.far': 691,
	'ruins/ruin-shell': 6019,
	'ruins/ruin-shell.mid': 2494,
	'ruins/ruin-shell.far': 928,
	'ruins/ruin-warehouse': 4642,
	'ruins/ruin-warehouse.far': 660,
	'ruins/ruin-gas': 2677,
	'ruins/ruin-gas.far': 522,
	'ruins/water-tower': 1384,
	'ruins/water-tower.far': 473,
	// The Earth town's plants and rocks (#3407, core/earth/naturePlans).
	'nature/oak-a': 2494,
	'nature/oak-a.mid': 1132,
	'nature/oak-a.far': 264,
	'nature/oak-b': 2143,
	'nature/oak-b.mid': 968,
	'nature/oak-b.far': 218,
	'nature/oak-c': 3000,
	'nature/oak-c.mid': 1332,
	'nature/oak-c.far': 310,
	'nature/birch-a': 3185,
	'nature/birch-a.mid': 1321,
	'nature/birch-a.far': 204,
	'nature/birch-b': 3130,
	'nature/birch-b.mid': 1322,
	'nature/birch-b.far': 204,
	'nature/dead-tree': 1512,
	'nature/dead-tree.far': 602,
	'nature/dead-desert-tree': 1512,
	'nature/dead-desert-tree.far': 602,
	'nature/joshua-tree': 722,
	'nature/boulder': 120,
	'nature/rock-c': 140,
	'nature/mesa-rock': 280,
	'nature/rock-arch': 356,
	'nature/sandstone-b': 60,
	'nature/sandstone-c': 60,
	'nature/saguaro-a': 406,
	'nature/saguaro-b': 502,
	'nature/saguaro-c': 310,
	'nature/prickly-pear': 200,
	'nature/rock-a': 40,
	'nature/rock-b': 60,
	'nature/rock-flat': 20,
	'nature/sandstone-a': 60,
	'nature/stump': 108,
	'nature/log-a': 76,
	'nature/log-b': 76,
	'nature/bush-a': 832,
	'nature/bush-a.mid': 355,
	'nature/bush-a.far': 100,
	'nature/bush-b': 688,
	'nature/bush-b.mid': 291,
	'nature/bush-b.far': 80,
	'nature/fern-a': 252,
	'nature/fern-b': 216,
	'nature/grass-a': 48,
	'nature/grass-b': 40,
	'nature/flower-yellow': 438,
	'nature/flower-white': 438,
	'nature/flower-purple': 438,
	'nature/vine': 604,
	'nature/desert-shrub-a': 635,
	'nature/desert-shrub-a.mid': 277,
	'nature/desert-shrub-a.far': 80,
	'nature/desert-shrub-b': 652,
	'nature/desert-shrub-b.mid': 289,
	'nature/desert-shrub-b.far': 80,
	'nature/desert-grass': 48,
	'salvage/car-hood': 168,
	'salvage/engine-block': 508,
	'salvage/alpha-wreck': 1045,
	'salvage/alpha-core': 336,
	'salvage/wall-hole': 266,
	'salvage/wall-wires': 128,
	'salvage/wall-pipes': 188,
	'salvage/floor-hole': 132,
	'salvage/floor-pipes': 152,
	'salvage/server-rack': 389,
	'salvage/server-blades': 240,
	'salvage/fuel-pump': 440,
	'salvage/fuel-pump-open': 315,
	'salvage/fuel-pump-guts': 148,
	'salvage/ac-group': 567,
	'salvage/ac-guts': 216,
	'salvage/dumpster-rusty': 418,
	'salvage/dumpster-scrap': 124,
	'salvage/lawn-mower': 260,
	'salvage/mower-engine': 100,
	'salvage/radio-table': 156,
	'salvage/radio-unit': 156,
	'salvage/forklift': 330,
	'salvage/forklift-battery': 108,
	'salvage/air-station': 314,
	'salvage/air-compressor': 112,
	'salvage/scooter': 301,
	'salvage/scooter-motor': 100,
	'towers/twist': 5512,
	'towers/twist.far': 1132,
	'towers/sail': 8088,
	'towers/sail.far': 1640,
	'towers/diagrid': 13268,
	'towers/diagrid.far': 3784,
	'towers/town_hall': 9669,
	'towers/town_hall.far': 1072,
	'venue/planter': 188,
	'venue/potted-tree': 188,
	'venue/sofa': 96,
	'venue/coffee-table': 44,
	'venue/bistro-set': 216,
	'venue/dining-set': 204,
	'venue/desk-curved': 336,
	'venue/desk-long': 74,
	'venue/cafe-counter': 1908,
	'venue/cup-shelf': 1996,
	'venue/bar': 376,
	'venue/bakery-display': 2644
};

/**
 * Items the game builds itself rather than bake (#386): the street lamp, the
 * shell's own T-lamp (render/city/build.ts) instanced so it can topple (#224).
 * Not in kits.json, so not in the tables above; render/city/lampItem.test.ts
 * holds these to the geometry.
 */
export const PROCEDURAL_ITEMS = {
	'street/lamp': { size: [0.7, 7.5, 2.85], triangles: 28 },
	// The T-lamp's lit head alone (#1045, render/city/build lampHeadGeometry): a pack lamp's farthest copy.
	'street/lamp-head': { size: [0.7, 0.3, 1], triangles: 4 },
	// A blown car's rubble (#1044, core/city/carRubble): carRubble.test holds these to the geometry.
	'rivercars/rubble-a': { size: [2.026, 0.577, 3.601], triangles: 32 },
	'rivercars/rubble-b': { size: [2.302, 0.49, 3.957], triangles: 38 },
	'rivercars/rubble-c': { size: [2.064, 0.581, 3.409], triangles: 32 },
	// The facade relief's head and sill (#1051, core/city/relief RELIEF_BOXES): relief.test holds these to the geometry.
	'relief/head': { size: [1, 0.2, 0.16], triangles: 10 },
	'relief/sill': { size: [1, 0.12, 0.22], triangles: 10 },
	// The towers' fin, band, podium canopy and crown (#1052, core/city/towerRelief), the same boxes.
	'relief/fin': { size: [1, 1, 0.45], triangles: 10 },
	'relief/band': { size: [1, 1, 0.2], triangles: 10 },
	'relief/canopy': { size: [1, 0.3, 1.4], triangles: 10 },
	'relief/crown': { size: [1, 1, 0.4], triangles: 12 },
	// A torn shopfront (#1291, core/city/reliefRuin tornGeometry): a fascia and rags; reliefRuin.test holds it to the geometry.
	'relief/torn': { size: [1, 1, 0.29], triangles: 20 },
	// The rooftop plant's boxes past its reach (#1215, core/city/roofPlant PLANT_BOXES): roofPlant.test holds these to the geometry.
	'roofplant/duct-2.far': { size: [2, 0.35, 0.55], triangles: 10 },
	'roofplant/ventilator.far': { size: [0.5, 0.72, 0.5], triangles: 10 },
	'roofplant/transformer.far': { size: [1.32, 1.56, 0.72], triangles: 10 },
	'roofplant/cabinet.far': { size: [0.515, 0.7, 0.245], triangles: 10 },
	'roofplant/pipe-2.far': { size: [2, 0.51, 0.51], triangles: 10 },
	// A paper lantern's cord in a tall room (#1318, render/city/build cordGeometry): whiteDragon.test holds it to the geometry.
	'jsprops/cord': { size: [0.005, 1, 0.005], triangles: 8 }
} as const satisfies Partial<
	Record<ItemRef, { size: readonly [number, number, number]; triangles: number }>
>;

/** The street lamp's item name. */
export const LAMP_ITEM = 'street/lamp' as const satisfies ItemRef;

/** The T-lamp's lit head alone (#1045): a pack lamp's farthest copy (core/city/budget). */
export const LAMP_HEAD = 'street/lamp-head' as const satisfies ItemRef;

/**
 * Where each item's front really is in its baked model, as a yaw from +z
 * (#1155): the one place an item's facing is set. Every item is meant to be
 * baked facing +z (tools/assets/kit.ts), and the dressing turns that +z to
 * where the front belongs (dressing.ts `facing`). These were baked the other
 * way round: the packs' benches and bus stop already faced +z, and the bake's
 * `yaw: 180` turned them away (the old pack's bench by its `yaw: 90`, River
 * City's lamp by its `yaw: 90`, its head over the pavement and its post out
 * toward the road). Measured from the baked geometry, and held to it, by
 * fronts.test.ts: the back of a bench or a shelter, the lit head of a lamp.
 * At the next bake with the packs' sources, fold each into its bake `yaw`
 * and drop it here; that test then says so.
 */
export const ITEM_FRONTS: Partial<Record<ItemRef, number>> = {
	'street/bench': Math.PI,
	'megaprops/bench': Math.PI,
	'jsprops/bench': Math.PI,
	'rcprops/bench': Math.PI,
	'megaprops/shelter': Math.PI,
	'rcprops/lamp': Math.PI
};

/** The turn from an item's baked +z to its front (#1155): 0 for all but `ITEM_FRONTS`. */
export const frontYaw = (item: ItemRef): number => ITEM_FRONTS[item] ?? 0;

/**
 * A pole-kind item's footprint at human height (0.1–1.8 m up: pedestal base
 * and shaft), in its drawn frame (glTF x negated into Babylon's left-handed
 * frame, as render/city/kitFrame `drawnPositions` draws it): centre `(x, z)`
 * and half-extents `(hx, hz)`, metres at scale 1 (#3965). Measured from the
 * baked models (and the T-lamp's geometry) and held to them by
 * tools/assets/postBoxes.test.ts, for tall poles whose whole bounds
 * (`ITEM_SIZES`) carry an overhanging arm, crossarm or head.
 */
export interface PostFootprint {
	readonly x: number;
	readonly z: number;
	readonly hx: number;
	readonly hz: number;
}

export const ITEM_POSTS: Partial<Record<ItemRef, PostFootprint>> = {
	'rcprops/lamp': { x: 0, z: 1.093, hx: 0.279, hz: 0.294 },
	'megaprops/lamp': { x: 0, z: 0, hx: 0.218, hz: 0.229 },
	'jsprops/light': { x: 0, z: 0, hx: 0.146, hz: 0.146 },
	'street/lamp': { x: 0, z: 0, hx: 0.15, hz: 0.15 },
	'jsprops/pole': { x: 0, z: 0, hx: 0.195, hz: 0.205 },
	'megaprops/signal': { x: 0, z: -0.173, hx: 0.165, hz: 0.173 },
	'lights/signal': { x: 0, z: -0.117, hx: 0.395, hz: 0.395 },
	'megaprops/crossing': { x: 0, z: -0.102, hx: 0.097, hz: 0.102 },
	'lights/crossing': { x: 0, z: -0.102, hx: 0.108, hz: 0.108 }
};

/**
 * Where a pole-kind placement's shaft or body stands on plan in the world, and
 * its scaled local half-extents (#3965). Items in `ITEM_POSTS` turn their
 * drawn shaft offset by `p.yaw`; others stand on `(p.x, p.z)` by the smaller
 * side of `itemSize(p.item)`.
 */
export function postAt(p: {
	readonly item: ItemRef;
	readonly x: number;
	readonly z: number;
	readonly yaw: number;
	readonly scale: number;
}): PostFootprint {
	const shaft = ITEM_POSTS[p.item];
	if (shaft) {
		const c = Math.cos(p.yaw),
			s = Math.sin(p.yaw);
		return {
			x: p.x + (shaft.x * c + shaft.z * s) * p.scale,
			z: p.z + (-shaft.x * s + shaft.z * c) * p.scale,
			hx: shaft.hx * p.scale,
			hz: shaft.hz * p.scale
		};
	}
	const [w, , d] = itemSize(p.item);
	const r = Math.min(w, d) * 0.5 * p.scale;
	return { x: p.x, z: p.z, hx: r, hz: r };
}

/**
 * An item's size, or a throw for a name no kit has. A car with its door open
 * (#1044) is the car shut: the door is no wall, and the car stands, is
 * spaced and collides as it would shut (ITEM_SIZES keeps its true bounds).
 */
export function itemSize(item: ItemRef): readonly [number, number, number] {
	if (item.endsWith('.open')) item = shut(item);
	const size =
		ITEM_SIZES[item] ??
		(PROCEDURAL_ITEMS as Partial<Record<ItemRef, { size: readonly [number, number, number] }>>)[
			item
		]?.size;
	if (!size) throw new Error(`no kit item '${item}'`);
	return size;
}

/**
 * The pose that draws a pack piece where a placer means it (#1332). Kit items
 * are drawn as Babylon reads glTF (render/city/kitView vertexData): the pack's
 * x negated. A piece the pack models along its own +x from x = 0 (a pipe or
 * duct length, a tray, an elbow, a piston) laid by its pack frame runs back
 * from its anchor, not on from it: the roofs' duct straights stood off their
 * runs, gaps between the elbows and the vents.
 *
 * Mirroring in x is a half turn about y and then a mirror across the piece's
 * own z, so for a piece that is its own mirror across z (`'z'`: a straight,
 * a tray, a valve, a piston) the half turn alone draws it, its tip reversed;
 * across y (`'y'`: an elbow or a tee lying flat) the half turn and a tip over.
 * `yaw` and `tip` are the pose meant, in the pack's frame.
 */
export function packPose(
	yaw: number,
	tip: number,
	mirror: 'y' | 'z'
): { readonly yaw: number; readonly tip: number } {
	const t = mirror === 'z' ? -tip : Math.PI - tip;
	// Back into (-π, π], so a whole turn reads as none.
	const wrapped = Math.atan2(Math.sin(t), Math.cos(t));
	return { yaw: yaw + Math.PI, tip: Math.abs(wrapped) < 1e-9 ? 0 : wrapped };
}

/** An item's triangles, or a throw for a name no kit has. */
export function itemTriangles(item: ItemRef): number {
	const n =
		ITEM_TRIANGLES[item] ??
		(PROCEDURAL_ITEMS as Partial<Record<ItemRef, { triangles: number }>>)[item]?.triangles;
	if (n === undefined) throw new Error(`no kit item '${item}'`);
	return n;
}
