/**
 * The plans of the Earth town's suburban homes (#2912): what each house of the
 * Low Poly Suburb pack (EH98), and the post-apocalyptic pack's `ruin_house`,
 * is inside, as measured from its model: its outer walls, rooms, doorways,
 * windows, stair and roof. In the pack's own frame and metres (front +z, ground
 * y = 0, x as in its file), turned into the world by ./homeInterior.
 *
 * Read by the game (./homePrefabs and ./homeInterior build the insides and the solids from it) and by
 * the bake (tools/assets/homes wears the models by it), so a window boarded in
 * the model is one nothing sees through.
 *
 * Six kinds come worn in two ways and badly hurt in one; the ruin is hurt as
 * the pack made it. So no two homes in a town are the same model, and no two
 * hurt ones are hurt alike. Taste call (materials): guesses, not yet seen by
 * David (Taste.md).
 */
import type { Rect } from '../city/layout';
import type { HomeUse } from '../city/rooms';

export const HOME_KINDS = ['ranch', 'colonial', 'bungalow', 'cape', 'farmhouse', 'mobile'] as const;
export type HomeKind = (typeof HOME_KINDS)[number];
/** `a` and `b`: worn. `hurt`: a roof holed or gone. */
export const HOME_WEARS = ['a', 'b', 'hurt'] as const;
export type HomeWear = (typeof HOME_WEARS)[number];
export type HomeId = `${HomeKind}-${HomeWear}` | 'ruin';

export const HOME_IDS: readonly HomeId[] = [
	...HOME_KINDS.flatMap((k) => HOME_WEARS.map((w): HomeId => `${k}-${w}`)),
	'ruin'
];
export const isHurt = (id: HomeId): boolean => id === 'ruin' || id.endsWith('-hurt');
export const kindOf = (id: HomeId): HomeKind | 'ruin' =>
	id === 'ruin' ? id : (id.slice(0, id.lastIndexOf('-')) as HomeKind);

/**
 * The homes whose far copy lost the most to see of them as it took over (#4504: of a home's pixels
 * there, 17 to 23% changed), so each has a middle copy (`<id>.mid`) between. The ruined house loses
 * as much, but a middle copy of its rubble cost twice theirs and won back half as much.
 */
export const HOME_MID_IDS: readonly HomeId[] = HOME_IDS.filter((id) =>
	['colonial', 'cape', 'mobile'].includes(kindOf(id))
);

/** The packs' houses are a tenth or so small for our people and doors: this makes their storeys our 4 m. */
export const HOME_SCALE = 1.38;

export type HomeSide = 'x0' | 'x1' | 'z0' | 'z1';
/** An opening in an outer wall: from and to along it (x on a z side, z on an x side), its sill and head. */
export type HomeHole = readonly [side: HomeSide, from: number, to: number, y0: number, y1: number];
/** An inside wall: on `x` it stands at x = `at` and runs along z; then its doorways, from and to. */
export interface HomeWall {
	readonly on: 'x' | 'z';
	readonly at: number;
	readonly from: number;
	readonly to: number;
	readonly gaps: readonly (readonly [number, number])[];
}
/** A room, wall face to wall face; no `use`: a hall or a bathroom, left bare. */
export interface HomeRoom extends Rect {
	readonly use?: HomeUse;
}
export interface HomeStorey {
	readonly y: number;
	readonly ceiling: number;
	readonly walls: readonly HomeWall[];
	readonly rooms: readonly HomeRoom[];
	readonly windows: readonly HomeHole[];
}
/** A solid outside its walls: a box, or with `slope` a roof's slant falling toward that side. */
export interface HomeSolid extends Rect {
	readonly y0: number;
	readonly y1: number;
	readonly slope?: { readonly side: HomeSide; readonly drop: number };
	/** Part of the roof: gone with it. */
	readonly roof?: true;
	/** Out in the yard: no part of its pile when it comes down (core/city/layout `Part.outlying`). */
	readonly outlying?: true;
}
export interface HomePlan {
	/** Its outer walls' faces, and their thickness. */
	readonly body: Rect;
	readonly wall: number;
	/** How far down it is set (m, the pack's): the mobile home's skirt is sunk. */
	readonly sunk?: number;
	/** All its model covers on plan, its porch and eaves with it (a hurt one's: `footOf`). */
	readonly foot: Rect;
	/** Its front doorway first. */
	readonly doors: readonly HomeHole[];
	readonly storeys: readonly HomeStorey[];
	/** Its one flight: from its foot to its head along z, between two x. */
	readonly stair?: {
		readonly x0: number;
		readonly x1: number;
		readonly foot: number;
		readonly head: number;
	};
	readonly solids: readonly HomeSolid[];
}

const wall = (
	on: 'x' | 'z',
	at: number,
	from: number,
	to: number,
	...gaps: (readonly [number, number])[]
): HomeWall => ({ on, at, from, to, gaps });
const room = (x0: number, x1: number, z0: number, z1: number, use?: HomeUse): HomeRoom => ({
	x0,
	x1,
	z0,
	z1,
	...(use ? { use } : {})
});
/** A gable's two slopes over `r`, its ridge along x or z at `top`, its eaves at `eave`. */
const gable = (r: Rect, ridge: 'x' | 'z', eave: number, top: number): HomeSolid[] => {
	const mid = ridge === 'x' ? (r.z0 + r.z1) / 2 : (r.x0 + r.x1) / 2;
	const drop = top - eave;
	const both = { y0: eave, y1: top, roof: true as const };
	return ridge === 'x'
		? [
				{ ...r, z1: mid, ...both, slope: { side: 'z0', drop } },
				{ ...r, z0: mid, ...both, slope: { side: 'z1', drop } }
			]
		: [
				{ ...r, x1: mid, ...both, slope: { side: 'x0', drop } },
				{ ...r, x0: mid, ...both, slope: { side: 'x1', drop } }
			];
};
const post = (x: number, z: number, y0: number, y1: number, half = 0.1): HomeSolid => ({
	x0: x - half,
	x1: x + half,
	z0: z - half,
	z1: z + half,
	y0,
	y1
});
const slab = (
	x0: number,
	x1: number,
	z0: number,
	z1: number,
	y0: number,
	y1: number
): HomeSolid => ({
	x0,
	x1,
	z0,
	z1,
	y0,
	y1
});

const RANCH: HomePlan = {
	body: { x0: -9, x1: 3, z0: -4.5, z1: 4.5 },
	wall: 0.2,
	foot: { x0: -9.45, x1: 9.45, z0: -4.95, z1: 7.5 },
	doors: [
		['z1', -2.7, -1.7, 0.2, 2.3],
		['z0', -5.5, -4.5, 0.2, 2.3]
	],
	storeys: [
		{
			y: 0.2,
			ceiling: 2.7,
			walls: [
				wall('x', -3.6, -4.3, 4.3, [-3.05, -2.15], [1.95, 2.85]),
				wall('z', -0.8, -8.8, 2.8, [-6.45, -5.55], [-2.05, -1.15])
			],
			rooms: [
				room(-8.8, -3.66, -4.3, -0.86, 'bedroom'),
				room(-8.8, -3.66, -0.74, 4.3, 'bedroom'),
				room(-3.54, 2.8, -0.74, 4.3, 'living'),
				room(-3.54, 2.8, -4.3, -0.86, 'kitchen')
			],
			windows: [
				['z1', -7.8, -6.6, 1.1, 2.4],
				['z1', -5.3, -4.3, 1.1, 2.4],
				['z1', -0.6, 1.8, 1, 2.4],
				['z0', -7.9, -6.9, 1.1, 2.4],
				['z0', -1.9, -0.5, 1.4, 2.4],
				['z0', 0.9, 1.9, 1.4, 2.4],
				['x0', 1.5, 2.5, 1.1, 2.4],
				['x0', -2.5, -1.5, 1.1, 2.4]
			]
		}
	],
	solids: [
		// The garage, shut, and the roof over each of the two.
		slab(3, 9, -2.5, 4.5, 0, 2.66),
		slab(-3, -1.4, 4.5, 6, 0, 0.2),
		post(-3, 5.9, 0.2, 2.5, 0.08),
		post(-1.4, 5.9, 0.2, 2.5, 0.08),
		...gable({ x0: -4.5, x1: -1.5, z0: -4.95, z1: 4.95 }, 'x', 2.7, 4.9),
		{
			x0: -9.45,
			x1: -4.5,
			z0: -2.4,
			z1: 2.4,
			y0: 2.7,
			y1: 4.9,
			slope: { side: 'x0', drop: 2.2 },
			roof: true
		},
		{
			x0: -1.5,
			x1: 3.45,
			z0: -2.4,
			z1: 2.4,
			y0: 2.7,
			y1: 4.9,
			slope: { side: 'x1', drop: 2.2 },
			roof: true
		},
		...gable({ x0: 3, x1: 9.45, z0: -1, z1: 3 }, 'z', 2.66, 4.5)
	]
};

/** A chimney of brick up the outside of a wall, from the ground to its cap. */
const chimney = slab;
/** A porch's rail, as wide as its handrail, from its deck to its top: its balusters are too close to pass between. */
const rail = slab;
/** Every one's width and height, in the plan's units: how ./shotMarks knows it from a wall. */
export const RAIL = { wide: 0.14, tall: 0.88 } as const;

const COLONIAL: HomePlan = {
	body: { x0: -5, x1: 5, z0: -4, z1: 4 },
	wall: 0.2,
	foot: { x0: -5.91, x1: 5.3, z0: -4.45, z1: 5.9 },
	doors: [
		['z1', -0.5, 0.5, 0.2, 2.3],
		['z0', 0.9, 1.9, 0.2, 2.3]
	],
	storeys: [
		{
			y: 0.2,
			ceiling: 2.9,
			walls: [
				wall('x', -1.2, -3.8, 3.8, [-3.65, -2.75], [2.15, 3.05]),
				wall('x', 2.2, -0.6, 3.8, [2.15, 3.05]),
				wall('z', -0.6, 2.2, 4.8, [3.15, 4.05])
			],
			rooms: [
				room(-4.8, -1.26, -3.8, 3.8, 'living'),
				room(0.1, 4.8, -3.8, -0.66, 'kitchen'),
				room(2.26, 4.8, -0.54, 3.8, 'bedroom'),
				room(-1.14, 2.14, -0.66, 3.8)
			],
			windows: [
				['z1', -3.65, -2.55, 1.1, 2.4],
				['z1', 2.55, 3.65, 1.1, 2.4],
				['z0', -3.65, -2.55, 1.1, 2.4],
				['z0', -0.55, 0.55, 1.3, 2.3],
				['x0', 1.1, 2.1, 1.1, 2.4],
				['x0', -2.7, -1.7, 1.1, 2.4],
				['x1', 1.1, 2.1, 1.1, 2.4],
				['x1', -2.1, -1.1, 1.1, 2.4]
			]
		},
		{
			y: 3.1,
			ceiling: 5.7,
			walls: [
				wall('x', -1.2, -3.8, 3.8, [-3.65, -2.75], [1.55, 2.45]),
				wall('z', 0.2, -4.8, -1.2, [-3.45, -2.55]),
				wall('x', 2.2, -3.8, 3.8, [-2.25, -1.35])
			],
			rooms: [
				room(-4.8, -1.26, -3.8, 0.14, 'bedroom'),
				room(-4.8, -1.26, 0.26, 3.8, 'bedroom'),
				room(2.26, 4.8, -3.8, 3.8, 'bedroom'),
				room(-1.14, 2.14, -3.8, 3.8)
			],
			windows: [
				['z1', -3.65, -2.55, 4, 5.3],
				['z1', -0.5, 0.5, 4, 5.3],
				['z1', 2.55, 3.65, 4, 5.3],
				['z0', -3.65, -2.55, 4, 5.3],
				['z0', -0.4, 0.4, 4.3, 5.2],
				['z0', 2.55, 3.65, 4, 5.3],
				['x0', 1.1, 2.1, 4, 5.3],
				['x0', -2.1, -1.1, 4, 5.3],
				['x1', 1.1, 2.1, 4, 5.3],
				['x1', -2.1, -1.1, 4, 5.3]
			]
		}
	],
	stair: { x0: -1.1, x1: -0.1, foot: 1, head: -2.25 },
	solids: [
		slab(-1.2, 1.2, 4, 5.5, 0, 0.2),
		post(-1.1, 5.3, 0.2, 2.9),
		post(1.1, 5.3, 0.2, 2.9),
		chimney(-5.85, -5, -0.5, 0.5, 0, 8.92),
		...gable({ x0: -5.3, x1: 5.3, z0: -4.45, z1: 4.45 }, 'x', 5.53, 8.2)
	]
};

const BUNGALOW: HomePlan = {
	body: { x0: -4.5, x1: 4.5, z0: -6, z1: 6 },
	wall: 0.2,
	foot: { x0: -5.25, x1: 5.25, z0: -6.6, z1: 8.75 },
	doors: [
		['z1', 1.2, 2.2, 0.2, 2.3],
		['z0', -3.1, -2.1, 0.2, 2.3]
	],
	storeys: [
		{
			y: 0.2,
			ceiling: 2.7,
			walls: [
				wall('z', 0.8, -4.3, 4.3, [-3.05, -2.15], [2.15, 3.05]),
				wall('x', 0.4, -5.8, 0.8, [-2.05, -1.15]),
				wall('z', -3.2, 0.4, 4.3, [1.95, 2.85])
			],
			rooms: [
				room(-4.3, 4.3, 0.86, 5.8, 'living'),
				room(-4.3, 0.34, -5.8, 0.74, 'bedroom'),
				room(0.46, 4.3, -5.8, -3.26, 'kitchen'),
				room(0.46, 4.3, -3.14, 0.74, 'bedroom')
			],
			windows: [
				['z1', -3.4, -1.2, 1, 2.4],
				['z0', -0.2, 1, 1.4, 2.4],
				['z0', 2.3, 3.3, 1.4, 2.4],
				['x0', 3.5, 4.5, 1.1, 2.4],
				['x0', 0.7, 1.7, 1.1, 2.4],
				['x0', -2.5, -1.5, 1.1, 2.4],
				['x0', -5, -4.2, 1.1, 2.4],
				['x1', 3.3, 4.3, 1.1, 2.4],
				['x1', -0.1, 0.9, 1.1, 2.4],
				['x1', -4.1, -3.1, 1.1, 2.4]
			]
		}
	],
	solids: [
		// Its porch: the deck, three stone piers and the rails between, open before the door. Then its chimney.
		slab(-4.5, 4.5, 6, 8.4, 0, 0.2),
		post(-4.2, 8.1, 0.2, 2.6, 0.25),
		post(0.3, 8.1, 0.2, 2.6, 0.25),
		post(4.2, 8.1, 0.2, 2.6, 0.25),
		rail(-4.4, 0.8, 8.13, 8.27, 0.2, 1.08),
		rail(2.6, 4.4, 8.13, 8.27, 0.2, 1.08),
		chimney(4.5, 4.9, -1.95, -1.05, 0, 5.22),
		...gable({ x0: -5.25, x1: 5.25, z0: -6.6, z1: 6.6 }, 'z', 2.57, 4.9)
	]
};

const CAPE: HomePlan = {
	body: { x0: -4.5, x1: 4.5, z0: -3.75, z1: 3.75 },
	wall: 0.2,
	foot: { x0: -4.85, x1: 4.85, z0: -4.1, z1: 5.3 },
	doors: [
		['z1', -0.5, 0.5, 0.2, 2.3],
		['z0', -0.1, 0.9, 0.2, 2.3]
	],
	storeys: [
		{
			y: 0.2,
			ceiling: 2.7,
			walls: [
				wall('x', -1, -3.55, 3.55, [-2.25, -1.35], [1.75, 2.65]),
				wall('x', 1, -0.3, 3.55, [1.15, 2.05]),
				wall('z', -0.3, 1, 4.3, [2.15, 3.05])
			],
			rooms: [
				room(-4.3, -1.06, -3.55, 3.55, 'living'),
				room(-0.94, 4.3, -3.55, -0.36, 'kitchen'),
				room(1.06, 4.3, -0.24, 3.55, 'bedroom'),
				room(-0.94, 0.94, -0.36, 3.55)
			],
			windows: [
				['z1', -3.1, -2.1, 1.1, 2.4],
				['z1', 2.1, 3.1, 1.1, 2.4],
				['z0', -3.1, -2.1, 1.1, 2.4],
				['z0', 2.55, 3.45, 1.4, 2.4],
				['x0', 0.9, 1.9, 1.1, 2.4],
				['x0', -1.9, -0.9, 1.1, 2.4],
				['x1', 0.9, 1.9, 1.1, 2.4],
				['x1', -2.1, -1.1, 1.1, 2.4]
			]
		}
	],
	solids: [
		slab(-0.8, 0.8, 3.75, 4.8, 0, 0.2),
		...gable({ x0: -4.8, x1: 4.8, z0: -4.1, z1: 4.1 }, 'x', 2.59, 6.2)
	]
};

const FARMHOUSE: HomePlan = {
	body: { x0: -5.5, x1: 5.5, z0: -4.25, z1: 4.25 },
	wall: 0.2,
	foot: { x0: -8.05, x1: 5.8, z0: -4.66, z1: 6.9 },
	doors: [
		['z1', -0.1, 0.9, 0.2, 2.3],
		['z0', 0.4, 1.4, 0.2, 2.3]
	],
	storeys: [
		{
			y: 0.2,
			ceiling: 2.9,
			walls: [
				wall('x', -1, -4.05, 4.05, [-3.25, -2.35], [1.95, 2.85]),
				wall('z', -1, 0.3, 5.3, [1.95, 2.85])
			],
			rooms: [
				room(-5.3, -1.06, -4.05, 4.05, 'living'),
				room(0.3, 5.3, -4.05, -1.06, 'kitchen'),
				room(1.1, 5.3, -0.94, 4.05, 'living'),
				room(-0.94, 1.1, -4.05, 4.05)
			],
			windows: [
				['z1', -3.95, -2.85, 0.9, 2.4],
				['z1', 2.85, 3.95, 0.9, 2.4],
				['z0', -3.9, -2.9, 1.1, 2.4],
				['z0', -2.1, -1.1, 1.3, 2.4],
				['z0', 2.8, 4.4, 1.4, 2.4],
				['x0', 1.5, 2.5, 1.1, 2.4],
				['x1', 1.3, 2.3, 1.1, 2.4],
				['x1', -2.3, -1.3, 1.1, 2.4]
			]
		},
		{
			y: 3.1,
			ceiling: 5.7,
			walls: [
				wall('x', -1, -4.05, 4.05, [1.15, 2.05]),
				wall('x', 1.8, -4.05, 4.05, [-0.85, 0.05]),
				wall('z', -1.2, -5.3, -1, [-3.45, -2.55])
			],
			rooms: [
				room(-5.3, -1.06, -4.05, -1.26, 'bedroom'),
				room(-5.3, -1.06, -1.14, 4.05, 'bedroom'),
				room(1.86, 5.3, -4.05, 4.05, 'bedroom'),
				room(-0.94, 1.74, -4.05, 4.05)
			],
			windows: [
				['z1', -3.95, -2.85, 4, 5.3],
				['z1', -0.1, 0.9, 4, 5.3],
				['z1', 2.85, 3.95, 4, 5.3],
				['z0', -3.9, -2.9, 4, 5.3],
				['z0', -0.4, 0.4, 4.3, 5.2],
				['z0', 2.9, 3.9, 4, 5.3],
				['x0', 1.3, 2.3, 4, 5.3],
				['x0', -2.3, -1.3, 4, 5.3],
				['x1', 1.3, 2.3, 4, 5.3],
				['x1', -2.3, -1.3, 4, 5.3]
			]
		}
	],
	stair: { x0: -0.9, x1: 0.1, foot: 2, head: -1.25 },
	solids: [
		// The porch round two sides: its deck, posts and rails, its roof too high and thin to matter.
		// Open before the front door, and at the side from the corner to the first rail.
		slab(-7.9, 5.6, 4.25, 6.6, 0, 0.2),
		slab(-7.9, -5.5, -4.25, 4.25, 0, 0.2),
		...[-7.6, -5.3, -1.8, 1.8, 5.3].map((x) => post(x, 6.4, 0.2, 2.8, 0.08)),
		...[-1.6, 2.2].map((z) => post(-7.6, z, 0.2, 2.8, 0.08)),
		rail(-5.4, -0.5, 6.43, 6.57, 0.2, 1.08),
		rail(1.3, 5.4, 6.43, 6.57, 0.2, 1.08),
		rail(-7.77, -7.63, -1.9, 2.2, 0.2, 1.08),
		...gable({ x0: -5.8, x1: 5.8, z0: -4.65, z1: 4.65 }, 'x', 5.52, 8.8)
	]
};

const MOBILE: HomePlan = {
	body: { x0: -8, x1: 8, z0: -2.3, z1: 2.3 },
	wall: 0.2,
	sunk: 0.5,
	foot: { x0: -8.1, x1: 8.1, z0: -3.1, z1: 4.9 },
	doors: [
		['z1', -1.65, -0.75, 0.7, 2.7],
		['z0', 2.35, 3.25, 0.7, 2.7]
	],
	storeys: [
		{
			y: 0.7,
			ceiling: 2.9,
			walls: [
				wall('x', -6.4, -2.1, 2.1, [-1.45, -0.55]),
				wall('x', -4, -2.1, 2.1, [-1.05, -0.15]),
				wall('x', 4.2, -2.1, 2.1, [0.35, 1.25])
			],
			rooms: [
				room(-7.8, -6.46, -2.1, 2.1),
				room(-6.34, -4.06, -2.1, 2.1, 'bedroom'),
				room(-3.94, 4.14, -2.1, 2.1, 'living'),
				room(4.26, 7.8, -2.1, 2.1, 'kitchen')
			],
			windows: [
				['z1', -6.8, -5.8, 1.7, 2.6],
				['z1', -4.5, -3.1, 1.7, 2.6],
				['z1', 1.4, 3, 1.7, 2.6],
				['z1', 5.3, 6.3, 1.7, 2.6],
				['z0', -6.1, -5.1, 1.7, 2.6],
				['z0', -0.8, -0.2, 2.1, 2.6],
				['z0', 5.7, 6.7, 1.7, 2.6],
				['x0', -0.45, 0.45, 1.7, 2.6],
				['x1', -0.45, 0.45, 1.7, 2.6]
			]
		}
	],
	solids: [
		// Its two decks, sunk with it to a step's height.
		slab(-2.6, 0.2, 2.3, 4, 0, 0.7),
		slab(2.2, 3.4, -3.1, -2.3, 0, 0.7),
		// The front one's rails, open at its steps and along its right-hand end past the first of them.
		rail(-2.57, -2.43, 2.4, 3.9, 0.7, 1.58),
		rail(-2.5, -1.7, 3.83, 3.97, 0.7, 1.58),
		rail(0.03, 0.17, 2.4, 3.1, 0.7, 1.58),
		...gable({ x0: -8.1, x1: 8.1, z0: -2.45, z1: 2.45 }, 'x', 2.97, 3.45)
	]
};

/** Its bays' middles along its front and back, and its sides. */
const BAYS = [-3.375, -1.125, 1.125, 3.375] as const;
const SIDE_BAYS = [-2.85, -0.95, 0.95, 2.85] as const;
/** Its walls and windows are the pack's; it came with bare rooms, so these are ours. */
const RUIN: HomePlan = {
	body: { x0: -4.5, x1: 4.5, z0: -3.8, z1: 3.8 },
	wall: 0.28,
	sunk: -0.1,
	foot: { x0: -4.75, x1: 4.75, z0: -4.3, z1: 5.5 },
	doors: [
		['z1', 0.55, 1.7, 0.1, 2.25],
		['z0', 0.6, 1.65, 0.1, 2.25]
	],
	storeys: [
		{
			y: 0.1,
			ceiling: 2.6,
			walls: [
				// Each between two bays.
				wall('x', -0.42, -3.52, 3.52, [-3.2, -2.3], [1.8, 2.7]),
				wall('z', 0, 0.7, 4.22, [2.4, 3.3])
			],
			rooms: [
				room(-4.22, -0.48, -3.52, 3.52, 'living'),
				room(0.7, 4.22, -3.52, -0.06, 'kitchen'),
				room(1.8, 4.22, 0.06, 3.52, 'bedroom'),
				room(-0.36, 1.8, -3.52, 3.52)
			],
			windows: [
				...BAYS.flatMap((x): HomeHole[] => [
					...(x === 1.125 ? [] : ([['z1', x - 0.6, x + 0.6, 0.95, 2.4]] as const)),
					...(x === 1.125 ? [] : ([['z0', x - 0.6, x + 0.6, 0.95, 2.4]] as const))
				]),
				...SIDE_BAYS.flatMap((z): HomeHole[] => [
					['x0', z - 0.5, z + 0.5, 0.95, 2.4],
					['x1', z - 0.5, z + 0.5, 0.95, 2.4]
				])
			]
		},
		{
			y: 2.8,
			ceiling: 5.5,
			walls: [
				wall('x', -0.42, -3.52, 3.52, [-3.2, -2.3]),
				wall('x', 1.8, -3.52, 3.52, [-1.6, -0.7])
			],
			rooms: [
				room(-4.22, -0.48, -3.52, 3.52, 'bedroom'),
				room(1.86, 4.22, -3.52, 3.52, 'bedroom'),
				room(-0.36, 1.74, -3.52, 3.52)
			],
			windows: [
				...BAYS.flatMap((x): HomeHole[] => [
					['z1', x - 0.6, x + 0.6, 3.75, 5.1],
					['z0', x - 0.6, x + 0.6, 3.75, 5.1]
				]),
				...SIDE_BAYS.flatMap((z): HomeHole[] => [
					['x0', z - 0.5, z + 0.5, 3.75, 5.1],
					['x1', z - 0.5, z + 0.5, 3.75, 5.1]
				])
			]
		}
	],
	stair: { x0: -0.34, x1: 0.62, foot: 1.4, head: -1.85 },
	solids: [
		slab(-1.6, 1.7, 3.8, 5.3, 0, 0.16),
		post(-1.5, 5.2, 0.16, 2.5, 0.08),
		post(1.5, 5.2, 0.16, 2.5, 0.08),
		...gable({ x0: -4.7, x1: 4.7, z0: -4.2, z1: 4.2 }, 'x', 5.4, 8.2)
	]
};

export const HOME_PLANS: Readonly<Record<HomeKind | 'ruin', HomePlan>> = {
	ranch: RANCH,
	colonial: COLONIAL,
	bungalow: BUNGALOW,
	cape: CAPE,
	farmhouse: FARMHOUSE,
	mobile: MOBILE,
	ruin: RUIN
};

/**
 * The ruin's windows the pack has sheeted over: from the outside its other boards leave gaps.
 * Held to the model by tools/assets/homeOpenings.test.ts (#3496).
 */
const RUIN_SHUT: ReadonlySet<string> = new Set([
	'z1:-3.975:0.95',
	'z1:2.775:0.95',
	'z0:-3.975:0.95',
	'x1:-3.35:0.95',
	'x1:2.35:3.75',
	'x1:0.45:3.75',
	'x1:-1.45:3.75',
	'x0:0.45:0.95',
	'z0:0.525:3.75'
]);

/** What became of a window: `shut` boarded over, `broken` its glass knocked in, a few splinters left. */
export type WindowFate = 'shut' | 'broken';
export function windowFate(id: HomeId, w: HomeHole): WindowFate {
	const [side, from, , y0] = w;
	if (id === 'ruin') return RUIN_SHUT.has(`${side}:${+from.toFixed(3)}:${y0}`) ? 'shut' : 'broken';
	// A hash of the home and the window: about two in five boarded.
	let h = 0x2912;
	for (const c of `${id}${side}${from}${y0}`) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193) >>> 0;
	return (h >>> 9) % 5 < 2 ? 'shut' : 'broken';
}

/** What a hurt home lost of its roof: the opening over its top storey (its ceiling gone with it). */
export const HOME_HOLES: Readonly<Partial<Record<HomeId, Rect>>> = {
	// Burnt: the roof fell in over both bedrooms.
	'ranch-hurt': { x0: -8.7, x1: -3.9, z0: -4.2, z1: 4.2 },
	// A corner bitten out over a bedroom, from outside.
	'colonial-hurt': { x0: 2.3, x1: 4.7, z0: 0.6, z1: 3.7 },
	// No roof at all: every room open to the sky under a few bare rafters.
	'bungalow-hurt': { x0: -4.25, x1: 4.25, z0: -5.75, z1: 5.75 },
	// A tree came down across the back of it, and lies there still.
	'cape-hurt': { x0: 1.2, x1: 3.5, z0: -3.4, z1: -0.7 },
	// The wind had the whole back slope off.
	'farmhouse-hurt': { x0: -5.2, x1: 5.2, z0: -3.95, z1: -0.3 },
	// Peeled open like a tin, from one end.
	'mobile-hurt': { x0: 1, x1: 7.7, z0: -2, z1: 2 },
	// As the pack made it: a patch of the front slope down to the rafters.
	ruin: { x0: 0.4, x1: 3.3, z0: 0.6, z1: 2.4 }
};

/** A straight limb of a fallen tree, from its thick end to its thin one, square and `w` across; or a flat sheet, `w` wide. */
export interface HomeLimb {
	readonly from: readonly [x: number, y: number, z: number];
	readonly to: readonly [x: number, y: number, z: number];
	readonly w: number;
}
/**
 * The tree across the back of the hurt cape, where it is out in the yard: its
 * trunk from the ground up to the eaves, then its roots, torn up. The bake draws
 * it by these (tools/assets/homes) and they are what is solid of it (#3495).
 */
export const CAPE_TREE: { readonly trunk: HomeLimb; readonly roots: readonly HomeLimb[] } = {
	trunk: { from: [3.1, 0.1, -9.6], to: [2.5, 3.3, -3.9], w: 0.46 },
	roots: (
		[
			[3.9, 0.9, -10.1],
			[2.4, 1, -10.2],
			[3.2, 1.3, -10.3],
			[3.3, 0.1, -10.5]
		] as const
	).map((to) => ({ from: [3.1, 0.2, -9.6], to, w: 0.15 }))
};

/**
 * A limb's solids: level boxes in steps along it, `rise` high at most, each about
 * its own stretch, so there is air under a limb that climbs. No slopes: a home's
 * slants are its roof to the birds and the Scouts.
 */
function limbSolids({ from, to, w }: HomeLimb, rise = 0.2): HomeSolid[] {
	const d = [to[0] - from[0], to[1] - from[1], to[2] - from[2]] as const;
	const long = Math.hypot(...d);
	const n = Math.max(1, Math.ceil(Math.max(Math.abs(d[1]), Math.abs(d[0])) / rise));
	// Half of what it is across, upright and sideways, as it leans.
	const tall = (w / 2) * (long / Math.hypot(d[0], d[2]));
	return Array.from({ length: n }, (_, k): HomeSolid => {
		const at = (axis: 0 | 1 | 2, t: number) => from[axis] + d[axis] * t;
		const [t0, t1] = [k / n, (k + 1) / n];
		const [x, y] = [at(0, (t0 + t1) / 2), at(1, (t0 + t1) / 2)];
		const half = Math.max(w, Math.abs(d[0]) / n) / 2;
		return {
			x0: x - half,
			x1: x + half,
			z0: Math.min(at(2, t0), at(2, t1)),
			z1: Math.max(at(2, t0), at(2, t1)),
			y0: Math.max(0, y - tall),
			y1: y + tall,
			outlying: true
		};
	});
}
const TREE_SOLIDS: readonly HomeSolid[] = [CAPE_TREE.trunk, ...CAPE_TREE.roots].flatMap((l) =>
	limbSolids(l)
);

/**
 * The two sheets of its tin that caught on the way down off the hurt farmhouse:
 * one hung from the back eaves, one leant on the back wall from the yard, each
 * `w` across. The bake draws them by these (tools/assets/homes) and they are
 * what is solid of them (#4217).
 */
export const FARMHOUSE_TIN: { readonly hung: HomeLimb; readonly leant: HomeLimb } = {
	hung: { from: [-3.4, 5.5, -4.6], to: [-3.1, 3.2, -5.1], w: 1.1 },
	leant: { from: [2.6, 0.2, -5.4], to: [2.9, 2.6, -4.5], w: 1.2 }
};

/**
 * A steep sheet's solids: upright boxes in steps up it and across it, as it is
 * turned on plan. Each step is more than a person steps up (core/onfoot
 * `stepUp`), so a sheet leant on a wall is no stair.
 */
function sheetSolids({ from, to, w }: HomeLimb, rise = 0.4, across = 3): HomeSolid[] {
	const d = [to[0] - from[0], to[1] - from[1], to[2] - from[2]] as const;
	const n = Math.max(1, Math.floor(Math.abs(d[1]) / rise + 1e-6));
	// Level along its width, square to its lean.
	const flat = Math.hypot(d[0], d[2]);
	const [ux, uz] = [(d[2] / flat) * w, (-d[0] / flat) * w];
	const thick = 0.025;
	return Array.from({ length: n * across }, (_, i): HomeSolid => {
		const [k, c] = [Math.floor(i / across), i % across];
		const [t0, t1] = [k / n, (k + 1) / n];
		const [u0, u1] = [c / across - 0.5, (c + 1) / across - 0.5];
		const xs = [t0, t1].flatMap((t) => [u0, u1].map((u) => from[0] + d[0] * t + ux * u));
		const zs = [t0, t1].flatMap((t) => [u0, u1].map((u) => from[2] + d[2] * t + uz * u));
		const ys = [from[1] + d[1] * t0, from[1] + d[1] * t1];
		return {
			x0: Math.min(...xs),
			x1: Math.max(...xs),
			z0: Math.min(...zs) - thick,
			z1: Math.max(...zs) + thick,
			y0: Math.min(...ys),
			y1: Math.max(...ys),
			outlying: true
		};
	});
}

/** What came down on or off a hurt home and lies out past its walls: solid, and its foot takes it in. */
const FALLEN: Readonly<Partial<Record<HomeId, readonly HomeSolid[]>>> = {
	'cape-hurt': TREE_SOLIDS,
	'farmhouse-hurt': [FARMHOUSE_TIN.hung, FARMHOUSE_TIN.leant].flatMap((s) => sheetSolids(s))
};

/** All home `id`'s model covers on plan: its plan's `foot`, and behind a hurt one what fell there. */
export function footOf(id: HomeId): Rect {
	const { foot } = HOME_PLANS[kindOf(id)];
	const fallen = FALLEN[id];
	return fallen ? { ...foot, z0: Math.min(...fallen.map((s) => s.z0)) - 0.1 } : foot;
}

/** What is solid of a home besides its walls: its porch, its roof but for a hurt one's opening, what fell on or off it. */
export function solidsOf(id: HomeId): readonly HomeSolid[] {
	return [...leftOf(id), ...(FALLEN[id] ?? [])];
}

/** What is left solid of a home's roof and porch: over a hurt one's opening, nothing. */
function leftOf(id: HomeId): readonly HomeSolid[] {
	const { solids } = HOME_PLANS[kindOf(id)];
	const gone = HOME_HOLES[id];
	if (!gone || id === 'ruin') return solids;
	const over = (s: HomeSolid) =>
		s.x0 < gone.x1 - 0.1 && s.x1 > gone.x0 + 0.1 && s.z0 < gone.z1 - 0.1 && s.z1 > gone.z0 + 0.1;
	return solids.flatMap((s): HomeSolid[] => {
		if (!s.roof || !over(s)) return [s];
		// Along a ridge that runs on either side of the opening, the slope stands there still.
		if (s.slope?.side[0] !== 'z') return [];
		return [
			{ ...s, x1: gone.x0 },
			{ ...s, x0: gone.x1 }
		].filter((q) => q.x1 - q.x0 > 0.8);
	});
}

/**
 * What the yards hold (#2912), the `yards` kit's items: picket panels whole,
 * gapped and flat in the grass, a board fence standing and down, a mailbox
 * leaning, a swing set, a trampoline and a child's bike on its side.
 */
export const YARD_IDS = [
	'picket',
	'picket-gap',
	'picket-down',
	'privacy',
	'privacy-down',
	'mailbox',
	'swings',
	'trampoline',
	'bike'
] as const;
export type YardId = (typeof YARD_IDS)[number];
