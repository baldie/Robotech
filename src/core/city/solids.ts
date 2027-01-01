// What of the city's dressing the pilot on foot cannot walk through (#1012).
// Engine-free.
//
// The city draws two kinds of dressing: the layout's props the shell builds
// (render/city/build.ts: planters, roof machinery), and the kit items
// dressing.ts places (cars, poles, trees, benches, shelters, boxes...). Each
// used to get a solid only where some system remembered it: cars and poles
// did, a planter did not, so the pilot stood waist-deep in one (#1012).
//
// Now every kind says what it is to the pilot, in an exhaustive table:
// `PROP_SOLIDS` over every PropKind (a new kind is a compile error until it
// has a row), `kitSolidity` over every kit item (anything without a rule of
// its own is solid as its baked box), and `THING_SOLIDS` over the
// evacuation's litter. A row is a shape (the boxes it stands as), or a
// pointer to whoever owns its solid, or walk-through with the reason why.
// The world (core/world/city) and the roof exit (interior.ts roofKit) build
// their boxes from here; solids.test and solids.sweep.test hold every kind
// in a sample of cities, and in every city, to what render draws.
import { box, type Box } from '../collision/proxy';
import { isNatureCover, isNatureOpen, natureLocalBoxes, type NatureId } from '../earth/naturePlans';
import { breakKindOf } from './breakables';
import { itemSize, type ItemRef } from './kits';
import type { Prop, PropKind } from './layout';
import { BEACON_POST, ROOF_DIMS } from './roofs';
import type { Placement } from './dressing';
import type { ThingKind } from './evacuation';

/** A planter's box at size 1 (render/city/build.ts draws it): its half-width and its soil's top, metres. */
export const PLANTER = { half: 3, top: 1 } as const;

/** Where a prop's solid lives in the world. */
export type Solidity =
	/** In the street's box set (core/world/city, LAYER.DRESSING): these boxes. */
	| { readonly by: 'street'; readonly shape: (p: Prop) => Box[] }
	/** On a roof, the roof exit's (interior.ts roofKit), the one way a pilot gets up there: these boxes. */
	| { readonly by: 'roof'; readonly shape: (p: Prop) => Box[] }
	/** Someone else's solid: drawn as a kit item (its placement's rule), or built by the roof exit. */
	| { readonly by: 'own'; readonly why: string }
	/** Walk-through on purpose. */
	| { readonly by: 'open'; readonly why: string };

const yawQuat = (yaw: number) => ({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) });

/** An upright turn `q`, turned on by `yaw`. */
const turned = (q: Box['orientation'], yaw: number) => {
	const t = yawQuat(yaw);
	return { x: 0, y: q.y * t.w + q.w * t.y, z: 0, w: q.w * t.w - q.y * t.y };
};

/** A box on plan at (x, z), turned by `yaw`, its local half sizes hx, hz, from y0 up to y1. */
export function standing(
	x: number,
	z: number,
	yaw: number,
	hx: number,
	hz: number,
	y0: number,
	y1: number
): Box {
	return box({ x, y: (y0 + y1) / 2, z }, { x: hx, y: (y1 - y0) / 2, z: hz }, yawQuat(yaw));
}

/**
 * A disc as nine boxes turned every 20°, each a thin slab whose corners lie
 * on its rim (10° either side of its axis): nowhere more than 1.5% of its
 * radius short of the rim, and never past it.
 */
function disc(x: number, z: number, r: number, y0: number, y1: number): Box[] {
	const half = (10 * Math.PI) / 180;
	return Array.from({ length: 9 }, (_, k) =>
		standing(x, z, (k * 20 * Math.PI) / 180, r * Math.sin(half), r * Math.cos(half), y0, y1)
	);
}

/** A ball pressed flat on its floor (render's blob: radius r, half-height ry, centre cy), as tiers of discs inside it. */
function ellipsoid(x: number, z: number, cy: number, r: number, ry: number, floor: number): Box[] {
	const out: Box[] = [];
	// Tiers up from its floor (or its belly) to its top, each as wide as the ball at its own top.
	const bottom = Math.max(floor, cy - ry);
	const steps = [0, 0.3, 0.55, 0.75, 0.9].map((s) => cy + s * ry);
	const levels = [bottom, ...steps.filter((y) => y > bottom + 1e-6)];
	for (let i = 0; i < levels.length; i++) {
		const y0 = levels[i]!;
		const y1 = levels[i + 1] ?? cy + 0.97 * ry;
		const s = Math.max(Math.abs(y0 - cy), Math.abs(y1 - cy)) / ry;
		if (s >= 1) continue;
		out.push(...disc(x, z, r * Math.sqrt(1 - s * s), y0, y1));
	}
	return out;
}

/** A roof machine's box, as the roof exit has stood it since #409: its dims, the pole alone for a mast or an aerial. */
function machine(p: Prop): Box[] {
	const dims = ROOF_DIMS[p.kind as keyof typeof ROOF_DIMS];
	const thin = p.kind === 'mast' || p.kind === 'aerial';
	const hx = thin ? 0.2 : dims.hx * p.size,
		hz = thin ? 0.2 : dims.hz * p.size;
	const turned = Math.abs(Math.sin(p.yaw)) > 0.5;
	return [standing(p.x, p.z, 0, turned ? hz : hx, turned ? hx : hz, p.y, p.y + p.height)];
}

const KIT =
	'drawn as a kit item (dressing.ts MODELLED_KINDS): its placement is solid by kitSolidity';

/**
 * Every layout prop kind, to the pilot on foot. Exhaustive: a new PropKind
 * does not compile until it says.
 */
export const PROP_SOLIDS: { readonly [K in PropKind]: Solidity } = {
	lamp: { by: 'own', why: KIT },
	crate: { by: 'own', why: KIT },
	canister: { by: 'own', why: KIT },
	tree: { by: 'own', why: KIT },
	car: { by: 'own', why: KIT },
	sedan: { by: 'own', why: KIT },
	van: { by: 'own', why: KIT },
	bench: { by: 'own', why: KIT },
	signal: { by: 'own', why: KIT },
	// The concrete box with its grass on top (#1012): too tall to step onto (0.45 m), low enough to jump onto.
	planter: {
		by: 'street',
		shape: (p) => [
			standing(
				p.x,
				p.z,
				p.yaw,
				PLANTER.half * p.size,
				PLANTER.half * p.size,
				p.y,
				p.y + PLANTER.top * p.size
			)
		]
	},
	ac: { by: 'roof', shape: machine },
	tank: { by: 'roof', shape: machine },
	mast: { by: 'roof', shape: machine },
	vent: { by: 'roof', shape: machine },
	chiller: { by: 'roof', shape: machine },
	duct: { by: 'roof', shape: machine },
	housing: { by: 'roof', shape: machine },
	stilt: { by: 'roof', shape: machine },
	dish: { by: 'roof', shape: machine },
	aerial: { by: 'roof', shape: machine },
	// A garden roof's bush: render's blob at 1.2 m, 1.6 m round and 1.3 m half-high, on the roof.
	shrub: {
		by: 'roof',
		shape: (p) => ellipsoid(p.x, p.z, p.y + 1.2 * p.size, 1.6 * p.size, 1.3 * p.size, p.y)
	},
	// Sized in metres: the drum (1.04 r round, 1.5 m high), then the dome on it, pressed flat on the drum.
	dome: {
		by: 'roof',
		shape: (p) => [
			...disc(p.x, p.z, p.size * 1.04, p.y, p.y + 1.5),
			...ellipsoid(p.x, p.z, p.y + 1.5, p.size, p.size * 0.75, p.y + 1.5)
		]
	},
	// Sized in metres: its 0.6 m frame, then the glass pyramid to its height, in tiers inside it.
	skylight: {
		by: 'roof',
		shape: (p) => {
			const s = p.size / 2;
			const out = [standing(p.x, p.z, p.yaw, s, s, p.y, p.y + 0.6)];
			const rise = p.height - 0.6;
			// Each tier 0.85 the width of the last, up to where the pyramid is a fifth as wide.
			for (let a = 0; rise > 0 && 1 - a > 0.2;) {
				const b = 1 - (1 - a) * 0.85;
				const h = s * (1 - b);
				out.push(standing(p.x, p.z, p.yaw, h, h, p.y + 0.6 + a * rise, p.y + 0.6 + b * rise));
				a = b;
			}
			return out;
		}
	},
	headhouse: {
		by: 'own',
		why: 'the roof exit builds the headhouse, its walls and its door (interior.ts RoofExit)'
	},
	rail: {
		by: 'own',
		why: 'the roof exit builds the edge rails round the roof it comes out on (interior.ts RoofExit)'
	},
	// A warning light: on its own stub post at a tower's corner (color 1), or on a mast's tip, which is solid itself.
	beacon: {
		by: 'roof',
		shape: (p) => (p.color === 1 ? [standing(p.x, p.z, 0, 0.15, 0.15, p.y, p.y + BEACON_POST)] : [])
	}
};

/** What a kit item is to the pilot on foot. */
export type KitSolidity =
	/** An abandoned car: LAYER.CAR (core/world/city carEntry), knocked over with its box. */
	| 'car'
	/** A pole or a tree: LAYER.POST (core/world/city postsByBox), its post or trunk, dropped once it is down. */
	| 'post'
	/** Large rocks and formations (#3407): LAYER.STRUCTURE, stopping movement, all shots and Invid sight. */
	| 'structure'
	/** Street furniture, cacti, small rocks, stumps and logs: LAYER.DRESSING, these boxes (`kitBoxes`). */
	| 'dressing'
	/** Soft walk-through foliage (#3407): grass, ferns, flowers, shrubs, hanging vines. */
	| 'open';

/** What stands on a circle of radius `r` about an item's middle, `n` of them, the first `from` turns round from its front. */
const around = (n: number, r: number, from: number, at: (x: number, z: number) => Box): Box[] =>
	Array.from({ length: n }, (_, k) => {
		const a = (from + k / n) * 2 * Math.PI;
		return at(r * Math.sin(a), r * Math.cos(a));
	});

/** An eight-sided slab, a corner `r` m out at its front: a box to each pair of its sides, together the whole of it. */
const octagon = (r: number, y0: number, y1: number): Box[] =>
	[0.5, 1.5, 2.5, 3.5].map((k) =>
		standing(0, 0, (k * Math.PI) / 4, r * Math.sin(Math.PI / 8), r * Math.cos(Math.PI / 8), y0, y1)
	);

/** Kit items whose baked box is mostly air: the boxes of what is really there, in its own frame (x, y up from its foot, z its front). */
const KIT_SHAPES: Partial<Record<ItemRef, (w: number, h: number, d: number) => Box[]>> = {
	// A fence down in the grass (#2912) is walked and ridden over.
	'yards/picket-down': () => [],
	'yards/privacy-down': () => [],
	// A swing set is its two end frames: under the bar is open.
	'yards/swings': (w, h, d) =>
		[-1, 1].map((s) =>
			box({ x: s * (w / 2 - 0.15), y: h / 2, z: 0 }, { x: 0.15, y: h / 2, z: d / 2 })
		),
	// A trampoline is its bed, a step up; its net is rags.
	'yards/trampoline': (w, _h, d) => [
		box({ x: 0, y: 0.5, z: 0 }, { x: w * 0.36, y: 0.5, z: d * 0.36 })
	],
	// A bus shelter is open at the front (+z): its back wall and its roof stop you, not the bench's air.
	'street/shelter': (w, h, d) => [
		box({ x: 0, y: h / 2, z: -d / 2 + 0.15 }, { x: w / 2, y: h / 2, z: 0.15 }),
		box({ x: 0, y: h - 0.15, z: 0 }, { x: w / 2, y: 0.15, z: d / 2 })
	],
	// The city's shelter (#4222), open at its front (-z, its back wall at +z): the wall, its two
	// ends, the bench, the roof, and the bus sign's post by the open side.
	'megaprops/shelter': () => [
		box({ x: -0.29, y: 1.21, z: 0.65 }, { x: 1.39, y: 1.21, z: 0.04 }),
		box({ x: -1.64, y: 1.21, z: 0 }, { x: 0.04, y: 1.21, z: 0.69 }),
		box({ x: 1.06, y: 1.21, z: 0 }, { x: 0.04, y: 1.21, z: 0.69 }),
		box({ x: -0.29, y: 0.25, z: 0.31 }, { x: 1, y: 0.25, z: 0.16 }),
		box({ x: -0.29, y: 2.47, z: 0 }, { x: 1.45, y: 0.05, z: 0.8 }),
		box({ x: 1.46, y: 1.45, z: -0.55 }, { x: 0.04, y: 1.45, z: 0.04 })
	],
	// A bandstand (#4222): its floor, a jump up; a post at each corner, a low rail post between
	// each two; and its roof, in tiers inside the drawn slope.
	'rcprops/bandstand': () => [
		...octagon(5.4, 0, 0.9),
		...around(8, 5, 0, (x, z) => standing(x, z, 0, 0.1, 0.1, 0.9, 4.2)),
		...around(8, 5, 1 / 16, (x, z) => standing(x, z, 0, 0.05, 0.05, 0.9, 1.8)),
		...octagon(5.8, 4.2, 4.4),
		...octagon(4.4, 4.4, 4.9),
		...octagon(3.1, 4.9, 5.35),
		...octagon(1.8, 5.35, 5.8),
		...octagon(0.6, 5.8, 6.2)
	],
	// A rotunda (#4222): its two steps, its eight columns, the ring on them and its dome, in tiers inside it.
	'rcprops/rotunda': () => [
		...disc(0, 0, 5.2, 0, 0.25),
		...disc(0, 0, 4.7, 0.25, 0.5),
		...around(8, 4.2, 0, (x, z) => standing(x, z, 0, 0.2, 0.2, 0.5, 4.6)),
		...disc(0, 0, 4.7, 4.6, 5.2),
		...disc(0, 0, 3.86, 5.2, 5.8),
		...disc(0, 0, 3.2, 5.8, 6.4),
		...disc(0, 0, 2.6, 6.4, 7),
		...disc(0, 0, 1.05, 7, 7.7)
	],
	// Earth salvage props (#3444): bodies match drawn geometry and keep open salvage bays unobstructed.
	'salvage/alpha-wreck': () => [
		box({ x: 0, y: 0.55, z: -0.35 }, { x: 2.35, y: 0.55, z: 2.05 }),
		box({ x: 0, y: 2.75, z: 0.4 }, { x: 2.55, y: 2.05, z: 1.72 })
	],
	// Its shell, from its back at z -0.45 to its open mouth; the bags spilled before it are soft.
	'salvage/dumpster-rusty': () => [box({ x: 0, y: 0.6, z: 0.185 }, { x: 1.02, y: 0.6, z: 0.635 })],
	'salvage/ac-group': () => [box({ x: 0, y: 0.52, z: -0.18 }, { x: 2.05, y: 0.52, z: 0.54 })],
	'salvage/fuel-pump-open': () => [box({ x: 0, y: 1.01, z: -0.04 }, { x: 0.44, y: 1.01, z: 0.25 })],
	'salvage/air-station': () => [box({ x: 0, y: 0.86, z: -0.04 }, { x: 0.3, y: 0.86, z: 0.19 })],
	// Its body; behind that its rear wheels, its low tail, and its cab's back: two sides and a
	// roof, open between them where the battery is taken out (#4230). Then its forks.
	'salvage/forklift': () => [
		box({ x: 0, y: 1.4, z: -0.1 }, { x: 1.04, y: 1.4, z: 0.98 }),
		box({ x: 0, y: 0.285, z: -1.14 }, { x: 0.92, y: 0.285, z: 0.06 }),
		box({ x: 0, y: 0.45, z: -1.34 }, { x: 0.5, y: 0.45, z: 0.26 }),
		box({ x: -0.475, y: 1.1, z: -1.215 }, { x: 0.125, y: 1.1, z: 0.135 }),
		box({ x: 0.475, y: 1.1, z: -1.215 }, { x: 0.125, y: 1.1, z: 0.135 }),
		box({ x: 0, y: 2.26, z: -1.215 }, { x: 0.6, y: 0.06, z: 0.135 }),
		box({ x: 0, y: 0.14, z: 1.275 }, { x: 0.5, y: 0.14, z: 0.425 })
	],
	'salvage/radio-table': () => [box({ x: 0, y: 0.4, z: -0.02 }, { x: 0.6, y: 0.4, z: 0.46 })],
	'salvage/lawn-mower': () => [box({ x: 0, y: 0.2, z: 0 }, { x: 0.31, y: 0.2, z: 0.36 })],
	'salvage/scooter': () => [box({ x: 0, y: 0.56, z: 0 }, { x: 0.18, y: 0.56, z: 0.76 })]
};

/** Every kit item, to the pilot: a car, pole/tree, large cover rock, walk-through foliage, or street furniture. */
export function kitSolidity(item: ItemRef): KitSolidity {
	const kind = breakKindOf(item);
	if (kind === 'car') return 'car';
	if (kind === 'pole' || kind === 'tree') return 'post';
	if (isNatureCover(item)) return 'structure';
	if (isNatureOpen(item)) return 'open';
	return 'dressing';
}

/**
 * A street-furniture or nature placement's boxes in the world: its baked box (or
 * the pieces `KIT_SHAPES` / `natureLocalBoxes` give it), scaled, turned to its
 * heading, on its surface. Nothing for one knocked over (#531): it lies where it fell.
 * But for one put there on its face (`Placement.solid`, #3438), which is as solid as it was.
 */
export function kitBoxes(p: Placement): Box[] {
	const [w, h, d] = itemSize(p.item).map((v) => v * p.scale) as [number, number, number];
	if (p.tip) {
		if (!p.solid) return [];
		// It runs on from its foot by its height, the way it faces (dressing.ts bodyMiddle).
		const on = (Math.sin(p.tip) * h) / 2;
		const mid = { x: p.x + Math.sin(p.yaw) * on, y: p.y + d / 2, z: p.z + Math.cos(p.yaw) * on };
		return [box(mid, { x: w / 2, y: d / 2, z: h / 2 }, yawQuat(p.yaw))];
	}
	const local = p.item.startsWith('nature/')
		? natureLocalBoxes(p.item.slice('nature/'.length) as NatureId, w, h, d)
		: (KIT_SHAPES[p.item]?.(w, h, d) ?? [
				box({ x: 0, y: h / 2, z: 0 }, { x: w / 2, y: h / 2, z: d / 2 })
			]);
	const c = Math.cos(p.yaw),
		s = Math.sin(p.yaw);
	const lift = p.y + (p.rise ?? 0);
	return local.map((b) =>
		box(
			{
				x: p.x + b.center.x * c + b.center.z * s,
				y: lift + b.center.y,
				z: p.z - b.center.x * s + b.center.z * c
			},
			b.half,
			turned(b.orientation, p.yaw)
		)
	);
}

/**
 * The evacuation's things left on the pavement (#336), to the pilot: all
 * walk-through on purpose: litter you kick through, never a wall to walk
 * round.
 */
export const THING_SOLIDS: { readonly [K in ThingKind]: Solidity } = {
	suitcase: {
		by: 'open',
		why: 'a dropped case, 0.4 m flat or 0.9 m on end and a hand thick: kicked aside, not climbed'
	},
	bag: { by: 'open', why: 'a soft bag on the ground, 0.3 m high' },
	bike: { by: 'open', why: 'lying on its side: its wheels flat, 0.2 m high' },
	papers: { by: 'open', why: 'sheets of paper flat on the pavement' },
	sign: { by: 'open', why: 'a 0.1 m post leaning hard, its board overhead' },
	// What the shops left (#1212).
	cart: { by: 'open', why: 'a wire shopping cart on wheels, or on its side: shoved aside' },
	basket: { by: 'open', why: 'a plastic basket on the ground, 0.5 m high' },
	handtruck: { by: 'open', why: 'a hand truck, a frame of thin tubes: shoved aside' },
	box: { by: 'open', why: 'an empty cardboard box, 0.5 m high: kicked aside' },
	// A bakery's and a cafe's (#1280).
	tray: { by: 'open', why: 'an empty bread tray, 0.4 m high: kicked aside' },
	menu: { by: 'open', why: 'a menu board, knee high or flat on its face: kicked aside' },
	stool: { by: 'open', why: 'a cafe stool, knee high or on its side: kicked aside' }
};

/** The street props' boxes (`by: 'street'`), for the world's DRESSING layer: each with the prop it stands for. */
export function streetPropBoxes(props: readonly Prop[]): Box[] {
	const out: Box[] = [];
	for (const p of props) {
		const rule = PROP_SOLIDS[p.kind];
		if (rule.by === 'street') out.push(...rule.shape(p));
	}
	return out;
}

/** The street furniture's boxes among `placements`, for the world's DRESSING layer. */
export function furnitureBoxes(placements: readonly Placement[]): Box[] {
	const out: Box[] = [];
	for (const p of placements)
		if (p.solid || kitSolidity(p.item) === 'dressing') out.push(...kitBoxes(p));
	return out;
}

/** Large rock cover's boxes among `placements` (#3407), for the world's STRUCTURE layer. */
export function structureBoxes(placements: readonly Placement[]): Box[] {
	const out: Box[] = [];
	for (const p of placements) if (kitSolidity(p.item) === 'structure') out.push(...kitBoxes(p));
	return out;
}
