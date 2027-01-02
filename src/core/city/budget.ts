// What the prop kits (#318) cost a frame, and how far each item is drawn.
// Engine-free, so the budget test can sweep a whole city without a GPU.
//
// The city's own budget (render/city/build.test.ts) is 450,000 triangles on a
// desktop and 300,000 on low power. The kits draw on top of the shell, less
// the kinds they stand in for (dressing.ts MODELLED_KINDS), so the frame's
// cost is the shell's plus the kit instances within reach of the eye; the
// reaches below are what keep that under the line (kit.test.ts measures it).
import { HOME_MID_IDS } from '../earth/homePlans';
import { RUIN_MID_IDS } from '../earth/ruinPlans';
import type { Placement } from './dressing';
import { itemTriangles, LAMP_HEAD, LAMP_ITEM, shut, STREET_PROP_KITS, type ItemRef } from './kits';

/**
 * Metres within which an item's full model is drawn, by kit, on a desktop.
 * A car is the pack's own, every triangle, and none is drawn past 130 m: a
 * simplified car lost its wheels and lamps (#330), so the far ones go instead.
 */
const REACH: Readonly<Record<string, number>> = {
	rivercars: 130,
	lights: 90,
	trees: 70,
	grove: 70,
	street: 60,
	vending: 160,
	// The air conditioners on the walls (#1060): near the eye only, as the facade relief.
	acunit: 90,
	boxes: 110,
	// The street's heaps that break (#1210): as far as the boxes they stand for.
	breakprops: 110,
	furniture: 80,
	// The shop shelves and their goods (#1061): indoors, near the pilot only.
	shopgoods: 40,
	// The bunker's dressing (#1214): one room underground, its far wall about 10 m off.
	bunkerdress: 30,
	// The store consoles (#2176): one in the bunker's room, one in the hangar's hall, seen from the lift.
	storeconsole: 60,
	// The shop units' floor fixtures (#1218): indoors, a unit at most 18 m across.
	shopfit: 40,
	// The homes' furniture (#1290): indoors, one floor, a flat at most a corridor's length.
	rooms: 40,
	// Shops' and lobbies' furniture (#1313): indoors, one floor, a lobby at most a floor across.
	venue: 40,
	// What the shops left on the pavements in the evacuation (#1212): small, near the eye only.
	marketprops: 60,
	// The alleys' bags, dumpsters, meters and stains (#1216): small, behind the buildings, near the eye only.
	alleyprops: 50,
	// The checkpoints at the road exits (#1211): near the eye only, as the street's
	// clutter; the booth, floodlight, gate and sign by ITEM_REACH, then their copies.
	checkposts: 70,
	// The EH98 street props (#1045): the old street kit's reach; their lamps,
	// signals, vending machines, trees and landmarks have their own (ITEM_REACH).
	megaprops: 60,
	jsprops: 60,
	rcprops: 60,
	// The facade relief (#1051): near the eye only; past it the painted wall is all
	// there is, and the prop shader's dissolve hands it over (render/city/propShader).
	relief: 120,
	// The UN Spacy depots' stores (#1213, core/city/depotStores): a few dozen on an apron, at
	// most two aprons in reach (DEPOT.spacing 260 m); past it the apron's roundel is all there is.
	depotstores: 150,
	// The hold's wall base and end doors (#1217, core/city/holdJoin): the end wall's doors stand
	// 100 to 130 m apart, so at most three are in reach; past it the hold's own wall is all there is.
	holdjoin: 120,
	// The Prometheus's deck hardware (#2457): the space run's alone, with its own reach
	// (core/spaceDress spaceDressReach); no city draws it.
	deckgear: 120,
	// The beacon and the Destroid Monster (#927, render/city/strikeView): one of each, drawn as far
	// as the strike view draws them, so their shadows' reach (CAST_REACH) can be checked against it.
	beacon: 400,
	destroid: 3000,
	// The rooftop plant (#1215, core/city/roofPlant): roofs are most of what a Veritech
	// sees, so its pieces reach farther than the street's; past it, the long and tall
	// ones are boxes (ITEM_STAND_INS) and the small ones go.
	roofplant: 110,
	// Pre-built buildings (#1295, core/city/prefabs): a whole building, at most one of each
	// kind in a city 250 m apart, so two or three in reach; past it the shell's stand-in, the model's
	// own boxes in its wall colour, takes over under the prop shader's dissolve.
	prefabs: 600,
	// River City's landmark towers (#1294): at most four in a city, 150 m apart, whole this far;
	// past it their coarse copies (STAND_INS) hold the silhouette across the city.
	towers: 700,
	// The pre-built buildings you can walk into (#1381): see-through, so whole only as far as
	// their insides are drawn (core/city/stream ALL_INTERIORS); past it a copy with opaque glass.
	openprefabs: 180,
	// The Earth town's homes (#2912): each stands once, see-through, so whole as far as its
	// inside is drawn; past it a copy with its windows dark.
	homes: 150,
	yards: 90,
	// Standing ruins further out in the Earth town (#3405): whole near the eye, coarse silhouettes past it.
	ruins: 180,
	// Earth town's plants and rocks (#3407): small ground foliage to 90 m (matching yards); trees & desert landmarks farther (ITEM_REACH).
	nature: 90,
	// Earth town salvage props (#3444): streets, roofs, ruins and the wrecked Alpha.
	salvage: 120
};

/** Low power draws every item over a shorter reach. */
export const LOW_POWER_REACH = 0.6;

/**
 * The coarser stand-ins drawn past an item's full model, nearest first, by
 * kit: `<item><suffix>` out to `reach` metres on a desktop, each from where
 * the one before it fades out. The full model is always the pack's own, every
 * triangle of it (#330); only these are simplified (tools/assets/kits.ts).
 */
const CAR_HULL = [{ suffix: '.far', reach: 300 }] as const;
const TREE_STAND_INS = [
	{ suffix: '.mid', reach: 220 },
	{ suffix: '.far', reach: 1100 }
] as const;

/** A stand-in by its suffix on the item's own name, or another item outright (a pack lamp's T-lamp, #1045). */
type StandInRule =
	| { readonly suffix: string; readonly reach: number }
	| { readonly item: ItemRef; readonly reach: number };

const STAND_INS: Readonly<Record<string, readonly StandInRule[]>> = {
	// A box hull past the car's own reach, so it does not pop in at 130 m (#330).
	rivercars: CAR_HULL,
	lights: [{ suffix: '.far', reach: 380 }],
	street: [{ suffix: '.far', reach: 180 }],
	trees: TREE_STAND_INS,
	// The grove (#632): the same reaches, each stand-in no heavier than the old one's.
	grove: TREE_STAND_INS,
	// The EH98 street props (#1045): a coarser copy to the old street kit's 180 m,
	// where an item has one (`baked` below); the lamps, signals, trees and
	// landmarks by ITEM_STAND_INS.
	megaprops: [{ suffix: '.far', reach: 180 }],
	jsprops: [{ suffix: '.far', reach: 180 }],
	rcprops: [{ suffix: '.far', reach: 180 }],
	// The landmark towers (#1294): what they are for is steering by from the air, so
	// their coarse copies reach across the city (2,400 m wide), then the shell's stand-in.
	towers: [{ suffix: '.far', reach: 2400 }],
	// The walk-in prefabs (#1381): their glass opaque past their insides' reach, as the sealed ones' reach.
	openprefabs: [{ suffix: '.far', reach: 600 }],
	// Seen from the ruins, the mesa and the air over them: a town with a hole in its middle would show.
	homes: [{ suffix: '.far', reach: 1400 }],
	ruins: [{ suffix: '.far', reach: 1400 }]
};

/**
 * A pack's street lamp past its reach (#1045, the spec's slice 2): the city's
 * own T-lamp, 28 triangles, out to 300 m; then its lit head alone, 4, out to
 * the 1,300 m the T-lamp was drawn to (#386), so the lamps still line the
 * streets from across the city.
 */
const LAMP_STAND_INS: readonly StandInRule[] = [
	{ item: LAMP_ITEM, reach: 300 },
	{ item: LAMP_HEAD, reach: 1300 }
];

/** Metres out to which the rooftop plant's boxes are drawn (#1215), on a desktop. */
export const PLANT_FAR = 500;

/**
 * The Earth town's trees in leaf (#4294): a copy half as fine across the street, then the pack's own
 * model, 204 to 310 triangles, out to where it was drawn whole (#3407). It casts their shadow too.
 */
const LEAFY_STAND_INS: readonly StandInRule[] = [
	{ suffix: '.mid', reach: 120 },
	{ suffix: '.far', reach: 480 }
];

/** The Earth town's bushes and desert shrubs (#4504): as its trees, each copy nearer as a bush is a quarter their size, out to where the kit was drawn. */
const BUSH_STAND_INS: readonly StandInRule[] = [
	{ suffix: '.mid', reach: 55 },
	{ suffix: '.far', reach: 90 }
];

/**
 * The Earth town's pre-built buildings whose far copies lost the most of them (#4504, core/earth
 * HOME_MID_IDS and RUIN_MID_IDS): a middle one, its casings, shutters, boards and bricks still on
 * it, between its reach and the far one.
 */
const MIDDLE_STAND_INS: readonly StandInRule[] = [
	{ suffix: '.mid', reach: 320 },
	{ suffix: '.far', reach: 1400 }
];

/** Stand-ins by item, ahead of their kit's. */
const ITEM_STAND_INS: Readonly<Partial<Record<ItemRef, readonly StandInRule[]>>> = {
	'megaprops/lamp': LAMP_STAND_INS,
	'jsprops/light': LAMP_STAND_INS,
	'rcprops/lamp': LAMP_STAND_INS,
	// The utility pole, its own coarse copy out as far as the lamps' T-lamp.
	'jsprops/pole': [{ suffix: '.far', reach: 300 }],
	'megaprops/signal': [{ suffix: '.far', reach: 380 }],
	'megaprops/crossing': [{ suffix: '.far', reach: 380 }],
	// The accent trees: no `.mid`, their `.far` (20 triangles) from the grove's near reach.
	'jsprops/sakura': [{ suffix: '.far', reach: 1100 }],
	'jsprops/maple': [{ suffix: '.far', reach: 1100 }],
	'jsprops/niwaki': [{ suffix: '.far', reach: 1100 }],
	'rcprops/bandstand': [{ suffix: '.far', reach: 900 }],
	'rcprops/rotunda': [{ suffix: '.far', reach: 900 }],
	'rcprops/ring': [{ suffix: '.far', reach: 900 }],
	// A checkpoint's heavy pieces (#1211): the booth, the floodlight, the gate and the sign seen
	// down the street, their coarse copies out to where the lamps' own copies go.
	'checkposts/booth': [{ suffix: '.far', reach: 200 }],
	'checkposts/floodlight': [{ suffix: '.far', reach: 200 }],
	'checkposts/gate': [{ suffix: '.far', reach: 160 }],
	'checkposts/sign': [{ suffix: '.far', reach: 160 }],
	// The rooftop plant (#1215): its ducts, pipes, vents and cabinets as boxes, as the roofs' old plant was.
	'roofplant/duct-2': [{ suffix: '.far', reach: PLANT_FAR }],
	'roofplant/pipe-2': [{ suffix: '.far', reach: PLANT_FAR }],
	'roofplant/ventilator': [{ suffix: '.far', reach: PLANT_FAR }],
	'roofplant/transformer': [{ suffix: '.far', reach: PLANT_FAR }],
	'roofplant/cabinet': [{ suffix: '.far', reach: PLANT_FAR }],
	'nature/oak-a': LEAFY_STAND_INS,
	'nature/oak-b': LEAFY_STAND_INS,
	'nature/oak-c': LEAFY_STAND_INS,
	'nature/birch-a': LEAFY_STAND_INS,
	'nature/birch-b': LEAFY_STAND_INS,
	'nature/dead-tree': [{ suffix: '.far', reach: 480 }],
	'nature/dead-desert-tree': [{ suffix: '.far', reach: 420 }],
	'nature/bush-a': BUSH_STAND_INS,
	'nature/bush-b': BUSH_STAND_INS,
	'nature/desert-shrub-a': BUSH_STAND_INS,
	'nature/desert-shrub-b': BUSH_STAND_INS,
	...Object.fromEntries(
		[...HOME_MID_IDS.map((id) => `homes/${id}`), ...RUIN_MID_IDS.map((id) => `ruins/${id}`)].map(
			(item) => [item, MIDDLE_STAND_INS]
		)
	)
};

/** One stand-in drawn for an item: from `near` metres (where the one before fades) out to `reach`. */
export interface StandIn {
	readonly item: ItemRef;
	readonly near: number;
	readonly reach: number;
}

const standInCache = [
	new Map<ItemRef, readonly StandIn[]>(),
	new Map<ItemRef, readonly StandIn[]>()
];

/**
 * The stand-ins drawn for `item` past its reach, nearest first; none for most.
 * Kept per item: the budget sweep asks once per placement per eye.
 */
export function standInsOf(item: ItemRef, lowPower: boolean): readonly StandIn[] {
	const cache = standInCache[lowPower ? 1 : 0]!;
	const known = cache.get(item);
	if (known) return known;
	const kit = item.split('/')[0]!;
	const scale = lowPower ? LOW_POWER_REACH : 1;
	let near = reachOf(item, lowPower);
	// A car with its door left open (#1044) is the shut car's hull past its reach; rubble has none.
	const own = item.endsWith('.open') ? shut(item) : item;
	const rules = item.includes('/rubble-') ? [] : (ITEM_STAND_INS[own] ?? STAND_INS[kit] ?? []);
	const made: StandIn[] = [];
	for (const rule of rules) {
		const drawn = 'item' in rule ? rule.item : (`${own}${rule.suffix}` as ItemRef);
		// The street props' own copies only where the bake made one (#1045).
		if (STREET_PROP_KITS.includes(kit as never) && !('item' in rule) && !baked(drawn)) continue;
		made.push({ item: drawn, near, reach: rule.reach * scale });
		near = rule.reach * scale;
	}
	cache.set(item, made);
	return made;
}

/**
 * Items drawn farther than their kit (#386): the street lamp is the shell's
 * own geometry when it is off, seen across the whole city, so the instanced
 * one is too (the city is 2400 m wide).
 */
const ITEM_REACH: Readonly<Partial<Record<ItemRef, number>>> = {
	'street/lamp': 1300,
	// The EH98 street props (#1045): a pack's lamp, then the T-lamp past it (LAMP_STAND_INS).
	'megaprops/lamp': 120,
	'jsprops/light': 120,
	'rcprops/lamp': 120,
	'jsprops/pole': 120,
	// As the old signals and vending machine.
	'megaprops/signal': 90,
	'megaprops/crossing': 90,
	'jsprops/vending': 160,
	// The accent trees at the grove's reach.
	'jsprops/sakura': 70,
	'jsprops/maple': 70,
	'jsprops/niwaki': 70,
	// The landmarks are seen across a park; the statue, 158 triangles, has no lighter copy.
	'rcprops/bandstand': 200,
	'rcprops/rotunda': 200,
	'rcprops/ring': 200,
	'rcprops/statue': 400,
	// The small things on the pavement, with no coarser copy: drawn whole out to 100 m.
	// The depot stores' big pieces (#1213): a Guardian coming in over an apron sees the
	// office, containers, masts and truck from the air; the crates and drums stay at the kit's 150.
	'depotstores/office': 220,
	'depotstores/container': 220,
	'depotstores/mast': 220,
	'depotstores/floodlight': 220,
	'depotstores/truck': 220,
	'depotstores/flag': 220,
	'megaprops/bench': 100,
	'megaprops/bin': 100,
	'jsprops/bench': 100,
	'jsprops/mailbox': 100,
	'jsprops/bicycle': 100,
	'jsprops/plants': 100,
	'jsprops/lantern': 100,
	// River City's bench is 40 triangles, with no lighter copy: drawn whole as far as the others' copies.
	'rcprops/bench': 180,
	// The wrecked Alpha Fighter poking out of the ruins (#3444): seen from down the street.
	'salvage/alpha-wreck': 260,
	// The towers' relief (#1052, core/city/towerRelief): a tower is seen from farther than a
	// shop's front, so its fins, bands and canopy reach twice the low rise's 120 m. Its crown,
	// 12 triangles a wall and its own far copy, is drawn across the city with the skyline.
	'relief/fin': 240,
	'relief/band': 240,
	'relief/canopy': 240,
	'relief/crown': 1100,
	// A checkpoint's heavy pieces (#1211) whole this far, then their coarse copies (ITEM_STAND_INS).
	'checkposts/booth': 80,
	'checkposts/floodlight': 80,
	'checkposts/gate': 60,
	'checkposts/sign': 60,
	// Earth town's trees (#4294): finer near the eye, then their coarser copies (ITEM_STAND_INS).
	'nature/oak-a': 45,
	'nature/oak-b': 45,
	'nature/oak-c': 45,
	'nature/birch-a': 45,
	'nature/birch-b': 45,
	'nature/dead-tree': 45,
	'nature/dead-desert-tree': 45,
	// Its bushes and desert shrubs (#4504), the same way.
	'nature/bush-a': 28,
	'nature/bush-b': 28,
	'nature/desert-shrub-a': 28,
	'nature/desert-shrub-b': 28,
	// Earth town's other tall plants, boulders and desert landmarks (#3407): hold their silhouettes across rings.
	'nature/joshua-tree': 360,
	'nature/saguaro-a': 400,
	'nature/saguaro-b': 420,
	'nature/saguaro-c': 340,
	'nature/boulder': 480,
	'nature/rock-c': 420,
	'nature/rock-b': 240,
	'nature/mesa-rock': 650,
	'nature/rock-arch': 650,
	'nature/sandstone-c': 480,
	'nature/sandstone-b': 260,
	'nature/prickly-pear': 160,
	'nature/vine': 200
};

/** Whether a kit item exists, baked or built. */
function baked(item: ItemRef): boolean {
	try {
		itemTriangles(item);
		return true;
	} catch {
		return false;
	}
}

/** Each item's on a desktop, looked up once: the counts ask it of every instance (#4032). */
const reaches = new Map<ItemRef, number>();

export function reachOf(item: ItemRef, lowPower: boolean): number {
	let whole = reaches.get(item);
	if (whole === undefined)
		reaches.set(item, (whole = ITEM_REACH[item] ?? REACH[item.split('/')[0]!] ?? 200));
	return whole * (lowPower ? LOW_POWER_REACH : 1);
}

/**
 * Metres from the eye a kit's props still throw a shadow (#334, City shadows).
 * Every kit casts (#1650): one listed here over its own reach, any other over
 * DEFAULT_CAST_REACH, cut to the span its items are wholly drawn. The shadow
 * is a silhouette drawn from the coarsest stand-in, so this is shorter than
 * the draw's reach, and always inside that span: a prop dissolving out (#353)
 * never leaves a full shadow behind (shadow.test.ts holds every kit to it).
 */
const CAST_REACH: Readonly<Record<string, number>> = {
	trees: 260,
	grove: 260,
	rivercars: 90,
	lights: 110,
	vending: 90,
	street: 50,
	// The EH98 street props (#1045): as the old street kit, its tall items included.
	megaprops: 50,
	jsprops: 50,
	rcprops: 50,
	// The deployed beacon and the Destroid Monster (#1650: "if a beacon is deployed it should cast a shadow").
	beacon: 120,
	// From the roof the beacon is planted on, a few blocks off (core/beacon destroidPost).
	destroid: 600,
	// Earth town's trees, rocks and cacti (#3407): crisp cel shadows inside the dissolve span.
	nature: 55
};

/** Metres a kit not in CAST_REACH casts over (#1650): the old street kit's. */
export const DEFAULT_CAST_REACH = 50;

/**
 * A touch device shadows trees, the tall kit, the cars, the beacon and the
 * Destroid only, over a shorter reach. The cars since #1334 (David: "every car
 * casts a shadow"): their shadow is the far hull, a few triangles each; the
 * beacon and the Destroid since #1650, one instance each.
 */
const LOW_POWER_CASTERS: ReadonlySet<string> = new Set([
	'trees',
	'grove',
	'lights',
	'vending',
	'rivercars',
	'beacon',
	'destroid'
]);

/** Why a phone casts no other kit (#1650's `perf` opt-out, with its cost). */
export const LOW_POWER_CAST_NOTE =
	'a touch device casts LOW_POWER_CASTERS only: its one shadow map at a quarter of the texels (#334, #795), every other kit a pass of its own';

/** The nearest any of a kit's items stops being drawn whole (m): its own reach, or an item's shorter one. */
function wholeSpan(kit: string): number {
	let span = REACH[kit] ?? 200;
	for (const [item, reach] of Object.entries(ITEM_REACH))
		if (item.split('/')[0] === kit && reach !== undefined) span = Math.min(span, reach);
	return span;
}

export function castReachOf(kit: string, lowPower: boolean): number {
	if (lowPower && !LOW_POWER_CASTERS.has(kit)) return 0;
	const scale = lowPower ? LOW_POWER_REACH : 1;
	const own = CAST_REACH[kit];
	if (own !== undefined) return own * scale;
	// Inside the dissolve: the shader fades an item over the last 15% of its reach.
	const inside = wholeSpan(kit) * scale * 0.85 - GATHER_SLACK;
	return Math.max(0, Math.min(DEFAULT_CAST_REACH * scale, inside));
}

/** The kits that throw shadows over their own reach; every other casts over the default. */
export const CASTING_KITS: readonly string[] = Object.keys(CAST_REACH);

/**
 * Metres past its reach a fixed instance is still uploaded: the view gathers
 * them only every REGATHER metres of eye travel (props.ts), so it takes this
 * much slack. They shrink to nothing there, but their triangles still draw.
 */
export const GATHER_SLACK = 20;

/**
 * Triangles of the instances drawn from `eye`: those within reach, plus
 * `slack` metres (GATHER_SLACK, as the view gathers them).
 */
export function trianglesFrom(
	placements: readonly Pick<Placement, 'item' | 'x' | 'y' | 'z'>[],
	eye: readonly [number, number, number],
	lowPower: boolean,
	slack = 0
): number {
	let n = 0;
	for (const p of placements) {
		const r = reachOf(p.item, lowPower) + slack;
		const dx = p.x - eye[0],
			dy = p.y - eye[1],
			dz = p.z - eye[2];
		const d2 = dx * dx + dy * dy + dz * dz;
		if (d2 <= r * r) n += itemTriangles(p.item);
		// A stand-in fades in from 0.85 of the reach before it, so both draw there.
		for (const s of standInsOf(p.item, lowPower)) {
			const far = s.reach + slack;
			const near = Math.max(0, s.near * 0.85 - slack);
			if (d2 >= near * near && d2 <= far * far) n += itemTriangles(s.item);
		}
	}
	return n;
}
