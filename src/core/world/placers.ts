import type { Box } from '../collision/proxy';
import { macrossCity } from '../city/levels';
import { pickHullEdge } from '../city/pick';
import type { CityLayout, Sign } from '../city/layout';
import {
	dressCity,
	MODELLED_KINDS,
	parkedCars,
	PLANTER_TOP,
	type Placement
} from '../city/dressing';
import type { PropKind } from '../city/layout';
import { itemSize, type ItemRef } from '../city/kits';
import {
	GROUND,
	interiorFor,
	streetDoorsOf,
	type Floor,
	type Interior,
	type StreetDoor
} from '../city/interior';
import { furnishInterior } from '../city/furnish';
import { beaconSite } from '../beacon/site';
import { depotsOf } from '../depot/depots';
import { depotStores, type StorePiece } from '../city/depotStores';
import { evacuate as evacuation, THING_REACH } from '../city/evacuation';
import { doorLeaves, SHUTTER_PROUD } from '../city/shutters';
import { missMacross, type WallBoard } from '../city/billboard';
import { stairOf } from '../city/levels';
import { placeSupplies, clearOf } from '../city/supplies';
import { SUPPLIES } from '../meters/supplies';
import { supplyBox } from './pickups';
import { kitBoxes, kitSolidity } from '../city/solids';
import { checkpointPlacements, checkpointsIn } from '../city/checkpoints';
import { bayCandidates } from '../spare/bays';
import { bayWithRunway } from '../spare/spare';
import { blockedOver, runway, TAKEOFF } from '../spare/takeoff';
import { WHEELED_BODY } from '../onfoot/shape';
import { seeded } from '../breach/random';
import { withDepots } from '../depot/depots';
import { withSignBands } from '../city/signBands';
import {
	CARRY,
	carriedBeacon,
	carriedKit,
	carriedTape,
	BEACON_SPIN,
	type KitCarrier
} from '../depot/carry';
import { jointFrames, pilotBody, type PilotBodyInput } from '../onfoot/pilotRig';
import { multiply, rotateVector, type Quat, type Vec3 } from '../math';
import { boxBounds } from './bounds';
import { cityWorld, type CityWorld } from './city';
import { LAYER, SOLID } from './layers';
import { view } from './world';
import { PLACE_TOLERANCE, standingBox, yawBox, type Placed, type PlaceSite } from './placement';

/**
 * Every placer in the game, registered with the one validator (#971 S6):
 * ./placement holds the rules, this the list. Each entry turns what one placer
 * put down in a city into `PlaceSite`s, its things as boxes with the rules
 * they keep. `placement.test.ts` runs every entry over a seeded sample of
 * cities, `placement.sweep.test.ts` over every seed, and
 * `placement.registry.test.ts` holds every placer export in `src/core` to an
 * entry here (or to `CHECKED_ELSEWHERE`), so a new placer cannot skip it.
 *
 * Engine-free; only tests import it.
 */

/** The shell's props that stand rooted in the ground: a planter's box, a shrub. */
const ROOTED: ReadonlySet<PropKind> = new Set<PropKind>(['planter', 'shrub']);

/** One city as the game builds it (render/city/biome): the layout, its depots, its dressing and its one world. */
export interface PlacementCity {
	readonly seed: number;
	readonly layout: CityLayout;
	readonly dressing: readonly Placement[];
	readonly evacuationCars: readonly Placement[];
	/** The UN Spacy stores on the depots' aprons (#1213). */
	readonly stores: readonly StorePiece[];
	readonly world: CityWorld;
	/** What things stand on: the solids' tops, the decks, the raised ground. */
	readonly ground: readonly Box[];
	/** What nothing on the street may go into: buildings and what is built over the street, not the rails' air. */
	readonly built: readonly Box[];
	/** Building `id`'s parts. */
	parts(id: number): Box[];
}

export function placementCity(seed: number): PlacementCity {
	// The signs off the windows (#1386), last, as core/city/simCity lays the city.
	const layout = withSignBands(withDepots(macrossCity(seed, { hull: pickHullEdge('') })));
	const dressing = dressCity(layout, { lowPower: false });
	const evac = evacuation(layout, { lowPower: false }, dressing);
	const stores = depotStores(layout);
	const world = cityWorld(layout, { extraCars: evac.cars, placements: dressing, stores });
	const byBuilding = new Map<number, Box[]>();
	for (const e of world.boxes)
		if (e.building !== undefined && e.layers & LAYER.BUILDING) {
			const list = byBuilding.get(e.building) ?? [];
			list.push(e.box);
			byBuilding.set(e.building, list);
		}
	return {
		seed,
		layout,
		dressing,
		evacuationCars: evac.cars,
		stores,
		world,
		ground: view(world, SOLID | LAYER.GROUND | LAYER.DECK, LAYER.RAILS | LAYER.CAR),
		built: view(world, LAYER.BUILDING | LAYER.STRUCTURE | LAYER.HOLD_DRESS, LAYER.RAILS),
		parts: (id) => byBuilding.get(id) ?? []
	};
}

/** Building ids sampled for the inside placers: every `every`th. */
export interface PlacerOptions {
	readonly every: number;
}

export interface Placer {
	/** The issue that asked for what it places. */
	readonly issue: number;
	/** It builds buildings' insides: the sweep runs it on fewer cities, every building (placement.checks). */
	readonly inside?: boolean;
	/** The `src/core` exports it stands for, `path#name` from `src/core/`: the registry test reads these. */
	readonly covers: readonly string[];
	sites(city: PlacementCity, options: PlacerOptions): PlaceSite[];
}

const quatY = (yaw: number): Quat => ({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) });
const quatX = (a: number): Quat => ({ x: Math.sin(a / 2), y: 0, z: 0, w: Math.cos(a / 2) });

/** A kit item's box as drawn: its foot at the origin, centred on plan, turned `yaw` then tipped `tip` about its own x. */
export function itemBox(
	item: ItemRef,
	at: Vec3,
	yaw: number,
	scale = 1,
	tip = 0,
	spin = 0,
	stretch = 1
): Box {
	const [w, h, d] = itemSize(item);
	const q = multiply(multiply(quatY(yaw), quatX(tip)), quatY(spin));
	const up = rotateVector(q, { x: 0, y: (h * scale) / 2, z: 0 });
	return {
		center: { x: at.x + up.x, y: at.y + up.y, z: at.z + up.z },
		half: { x: (w * scale * stretch) / 2, y: (h * scale) / 2, z: (d * scale) / 2 },
		orientation: q
	};
}

const placementBox = (p: Placement): Box =>
	itemBox(
		p.item,
		{ x: p.x, y: p.y + (p.rise ?? 0), z: p.z },
		p.yaw,
		p.scale,
		p.tip ?? 0,
		0,
		p.stretch ?? 1
	);

/** A doorway's opening as a box `depth` through its wall (#1065). */
function doorwayBox(d: StreetDoor, depth: number): Box {
	const len = Math.hypot(d.b[0] - d.a[0], d.b[1] - d.a[1]);
	const h = d.y1 - d.y0;
	return yawBox(
		// Its sill on the floor slab, its head a hair under the lintel.
		{ x: (d.a[0] + d.b[0]) / 2, y: d.y0 + (h - 0.05) / 2, z: (d.a[1] + d.b[1]) / 2 },
		{ x: len / 2 - 0.05, y: (h - 0.05) / 2, z: depth / 2 },
		Math.atan2(d.out[0], d.out[1])
	);
}

/** The ground a doorway opens onto, `reach` out from its face, as wide as it and head high (#1065). */
function approachBox(d: StreetDoor, reach: number): Box {
	const len = Math.hypot(d.b[0] - d.a[0], d.b[1] - d.a[1]);
	const h = 1.9;
	return yawBox(
		{
			x: (d.a[0] + d.b[0]) / 2 + d.out[0] * (reach / 2 + 0.15),
			y: d.y0 + h / 2,
			z: (d.a[1] + d.b[1]) / 2 + d.out[1] * (reach / 2 + 0.15)
		},
		{ x: len / 2, y: h / 2, z: reach / 2 },
		Math.atan2(d.out[0], d.out[1])
	);
}

/** The city's own site: its bounds, ground and what is built. */
const streetSite = (c: PlacementCity, name: string, items: Placed[], apart = false): PlaceSite => ({
	name: `city ${c.seed} ${name}`,
	items,
	bounds: c.world.bounds,
	ground: c.ground,
	solid: c.built,
	apart
});

/** A building's inside as a site: what stands on its floors and goes into none of its walls or columns. */
function insideSite(
	c: PlacementCity,
	id: number,
	inside: Interior,
	list: readonly Placement[]
): PlaceSite {
	const ground: Box[] = [];
	const solid: Box[] = [];
	for (const f of inside.floors)
		for (const b of f.boxes) {
			// A floor's slab is what things stand on; the rest (walls, columns) is what they stay out of.
			(b.half.y <= 0.3 ? ground : solid).push(b);
		}
	return {
		name: `city ${c.seed} building ${id}`,
		items: list.map((p, i) => ({
			what: `${p.item} ${i} (${p.x.toFixed(2)}, ${p.y.toFixed(2)}, ${p.z.toFixed(2)})`,
			box: placementBox(p),
			rules: ['grounded', 'noOverlap'] as const
		})),
		ground,
		solid,
		// A television on its stand, a tote on a crate.
		stack: true
	};
}

/** A board on a wall (a sign, a poster): `depth` proud of it at (x, z), its face out along `yaw`, from `y` up `height`. */
function wallBoard(
	x: number,
	y: number,
	z: number,
	yaw: number,
	width: number,
	height: number,
	depth: number
) {
	const ox = Math.sin(yaw),
		oz = Math.cos(yaw);
	const ax = Math.cos(yaw),
		az = -Math.sin(yaw);
	const box = yawBox(
		{ x: x + (ox * depth) / 2, y: y + height / 2, z: z + (oz * depth) / 2 },
		{ x: width / 2, y: height / 2, z: depth / 2 },
		yaw
	);
	// Its back's corners, a hair into the wall.
	const back = (s: number, h: number): Vec3 => ({
		x: x + ax * s * (width / 2) - ox * 0.01,
		y: y + h,
		z: z + az * s * (width / 2) - oz * 0.01
	});
	return { box, attach: [back(-1, 0), back(1, 0), back(-1, height), back(1, height)] };
}

/**
 * How far a street door's sill may stand over the ground outside it: the
 * building's own floor slab (interior GROUND) is the threshold, a step up
 * from the street or the terrace (m).
 */
export const DOOR_SILL = GROUND + PLACE_TOLERANCE.contact;

/** How far a shop sign's board stands off its wall (render/city/build SIGN_DEPTH). */
export const SIGN_DEPTH = 0.4;

// ---------------------------------------------------------------- the pilot's hand

/** The right fist's centre in the right hand joint's frame (render/city/pilotView GRIP). */
export const GRIP = { x: -0.05, y: -0.025, z: 0.01 } as const;

/** Poses the hand is checked in: still, walking and running at four phases, crouched, kneeling, jumping. */
export const HELD_POSES: readonly PilotBodyInput[] = [
	{ stride: 0, gait: 0, crouch: 0, air: 0, vy: 0, carry: 1, moving: 0 },
	...[0, 0.25, 0.5, 0.75].flatMap((stride) => [
		{ stride, gait: 0.5, crouch: 0, air: 0, vy: 0, carry: 1, moving: 1 },
		{ stride, gait: 1, crouch: 0, air: 0, vy: 0, carry: 1, moving: 1, pace: 8.5 },
		{ stride, gait: 0.5, crouch: 1, air: 0, vy: 0, carry: 1, moving: 1 }
	]),
	{ stride: 0, gait: 0, crouch: 1, air: 0, vy: 0, carry: 1, moving: 0 },
	{ stride: 0, gait: 0, crouch: 0, air: 1, vy: 4, carry: 1 },
	{ stride: 0, gait: 0, crouch: 0, air: 1, vy: -4, carry: 1 }
];

/** A model-frame point in the scene, the pilot at the origin facing +z: glTF's x mirrored (as pilotView draws it). */
const mirror = (v: Vec3): Vec3 => ({ x: -v.x, y: v.y, z: v.z });

/** Limbs the held thing must keep out of, as boxes between joints: legs, body, head, the other arm. */
const LIMBS: readonly [string, string, number][] = [
	['upper_leg_L', 'lower_leg_L', 0.075],
	['lower_leg_L', 'foot_L', 0.06],
	['upper_leg_R', 'lower_leg_R', 0.075],
	['lower_leg_R', 'foot_R', 0.06],
	['hips', 'chest', 0.13],
	['neck', 'head', 0.1],
	['upper_arm_L', 'lower_arm_L', 0.05],
	['lower_arm_L', 'hand_L', 0.045]
];

/** A box from a to b, `r` round. */
function limb(a: Vec3, b: Vec3, r: number): Box {
	const d = { x: b.x - a.x, y: b.y - a.y, z: b.z - a.z };
	const l = Math.hypot(d.x, d.y, d.z) || 1e-6;
	// The shortest turn from +y onto d.
	const u = { x: d.x / l, y: d.y / l, z: d.z / l };
	const w = 1 + u.y;
	const q: Quat = w < 1e-6 ? { x: 1, y: 0, z: 0, w: 0 } : normalise({ x: u.z, y: 0, z: -u.x, w });
	return {
		center: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2 },
		half: { x: r, y: l / 2, z: r },
		orientation: q
	};
}

function normalise(q: Quat): Quat {
	const l = Math.hypot(q.x, q.y, q.z, q.w);
	return { x: q.x / l, y: q.y / l, z: q.z / l, w: q.w / l };
}

/** The pilot's body and fist in one pose, at the origin facing +z, soles on y = 0. */
export function heldPose(input: PilotBodyInput): { grip: Vec3; body: Box[] } {
	const pose = pilotBody(input);
	const { at, turn } = jointFrames(pose);
	const g = rotateVector(turn.hand_R, GRIP);
	const grip = mirror({ x: at.hand_R.x + g.x, y: at.hand_R.y + g.y, z: at.hand_R.z + g.z });
	const body = LIMBS.map(([a, b, r]) =>
		limb(mirror(at[a as keyof typeof at]), mirror(at[b as keyof typeof at]), r)
	);
	return { grip, body };
}

/** The things the pilot carries (#862, #918, #927), each where carry.ts puts it for this fist. */
export function heldThings(c: KitCarrier): Placed[] {
	const kit = carriedKit(c);
	const tape = carriedTape(c);
	const beacon = carriedBeacon(c);
	const grip = c.grip!;
	return [
		{
			what: 'repair kit',
			box: itemBox('repairkit/repairkit', kit, kit.yaw),
			rules: ['gripped', 'noOverlap', 'insideVolume'],
			grip
		},
		{
			what: 'disc case',
			box: itemBox('tape/tape', tape, tape.yaw, CARRY.tapeScale, tape.tip),
			rules: ['gripped', 'noOverlap', 'insideVolume'],
			grip
		},
		{
			what: 'beacon',
			box: itemBox('beacon/beacon', beacon, beacon.yaw, 1, beacon.tip, BEACON_SPIN),
			rules: ['gripped', 'noOverlap', 'insideVolume'],
			grip
		}
	];
}

// ---------------------------------------------------------------- the registry

/** Things standing on the street: on their surface, in nothing built. */
const standing = (
	c: PlacementCity,
	name: string,
	list: readonly Placement[],
	rules: Placed['rules'] = ['grounded', 'noOverlap'],
	apart = false
): PlaceSite =>
	streetSite(
		c,
		name,
		list.map((p, i) => ({
			what: `${name} ${i} ${p.item} (${p.x.toFixed(1)}, ${p.z.toFixed(1)})`,
			box: placementBox(p),
			rules
		})),
		apart
	);

export const PLACERS = {
	/** The street's dressing (#318) and its trees. */
	streetDressing: {
		issue: 318,
		covers: [
			'city/dressing.ts#dressCity',
			'city/dressing.ts#plantedTrees',
			'city/dressing.ts#onPaving'
		],
		// On its surface, or on another piece (the crate heaps, #318): not tipped ones, which lie on their sides by `rise`.
		sites: (c) => {
			const site = standing(
				c,
				'dressing',
				c.dressing.filter((p) => !(p.tip ?? 0)),
				['grounded']
			);
			// A planter's soil (the shell draws the planter): its tree stands on it.
			const soil = c.layout.props
				.filter((p) => p.kind === 'planter')
				.map((p) => standingBox(p.x, p.y, p.z, 1, PLANTER_TOP * p.size, 1, p.yaw));
			return [{ ...site, ground: [...(site.ground ?? []), ...soil], stack: true }];
		}
	},
	/**
	 * The street dressing's solids for the pilot (#1012, core/city/solids):
	 * every piece inside the thing as drawn, so the pilot meets what they see.
	 */
	dressingSolids: {
		issue: 1012,
		covers: ['city/solids.ts#kitBoxes', 'city/solids.ts#furnitureBoxes'],
		sites: (c) => [
			streetSite(
				c,
				'dressing solid',
				c.dressing.flatMap((p, i) =>
					kitSolidity(p.item) === 'dressing'
						? kitBoxes(p).map((b, k) => ({
								what: `${p.item} ${i} piece ${k} (${p.x.toFixed(1)}, ${p.z.toFixed(1)})`,
								box: b,
								opening: placementBox(p),
								rules: ['insideOpening'] as const
							}))
						: []
				)
			)
		]
	},
	/** Abandoned cars (#322), on the decks too, and the evacuation's jams (#336): grounded, in nothing built, nor in each other. */
	cars: {
		issue: 322,
		covers: [
			'city/dressing.ts#parkedCars',
			'city/dressing.ts#deckCars',
			'city/dressing.ts#tunnelCars',
			'city/evacuation.ts#evacuate'
		],
		// parkedCars has the decks' and the tunnel's in it.
		sites: (c) => [
			standing(
				c,
				'car',
				[...parkedCars(c.layout), ...c.evacuationCars],
				['grounded', 'noOverlap'],
				true
			)
		]
	},
	/**
	 * The UN Spacy's checkpoints at the road exits (#1211): every piece on its floor
	 * (the street, the highway's deck), in nothing built, nor in another piece.
	 */
	checkpoints: {
		issue: 1211,
		covers: [
			'city/checkpoints.ts#checkpointSites',
			'city/checkpoints.ts#checkpointPlacements',
			'city/checkpoints.ts#checkpointsIn'
		],
		sites: (c) => [
			standing(
				c,
				'checkposts',
				checkpointPlacements(checkpointsIn(c.world, { lowPower: false, driving: false })),
				['grounded', 'noOverlap'],
				true
			)
		]
	},
	/** Shop signs (#243): on their own building's wall, not past its end or top, in nothing else; off its windows where it can be (#1386). */
	shopSigns: {
		issue: 243,
		covers: [
			'city/layout.ts#cityLayout',
			'cassette/shopSigns.ts#withShopSigns',
			'city/signBands.ts#placeSign'
		],
		sites: (c) => [
			streetSite(
				c,
				'shop sign',
				c.layout.signs.flatMap((s: Sign, i) => {
					if (s.roof || s.building === undefined || s.building < 0) return [];
					const host = c.parts(s.building);
					const b = wallBoard(s.x, s.y, s.z, s.yaw, s.width, s.height, SIGN_DEPTH);
					return [
						{
							what: `sign ${i} '${s.label}' (building ${s.building})`,
							...b,
							host,
							rules: ['attached', 'noOverlap'] as const
						}
					];
				}),
				true
			)
		]
	},
	/** Awnings over the shopfronts (#243): on the wall, in nothing built, clear of the signs. */
	awnings: {
		issue: 243,
		covers: [],
		sites: (c) => [
			streetSite(
				c,
				'awning',
				c.layout.awnings.map((a, i) => {
					const b = wallBoard(a.x, a.y - a.drop - 0.5, a.z, a.yaw, a.width, a.drop + 0.5, a.depth);
					return { what: `awning ${i}`, box: b.box, rules: ['noOverlap'] as const };
				})
			)
		]
	},
	/** Miss Macross's billboard and posters (#440): on their building. */
	billboard: {
		issue: 440,
		covers: ['city/billboard.ts#missMacross'],
		sites: (c) => {
			const m = missMacross(c.layout);
			const posters = m.posters.map((p: WallBoard, i) => {
				const b = wallBoard(p.x, p.y, p.z, p.yaw, p.width, p.height, 0.05);
				return {
					what: `poster ${i} (building ${p.building})`,
					...b,
					host: c.parts(p.building),
					rules: ['attached', 'noOverlap'] as const
				};
			});
			return [streetSite(c, 'poster', posters)];
		}
	},
	/** The tram's station stairs (#932): every post on the street. */
	tramStairs: {
		issue: 932,
		covers: ['city/levels.ts#stairOf'],
		sites: (c) => {
			const tram = c.layout.levels?.tram;
			if (!tram) return [];
			return [
				streetSite(
					c,
					'tram stair',
					tram.stations.flatMap((st, i) =>
						stairOf(tram, st).posts.map((p, j) => ({
							what: `station ${i} post ${j}`,
							box: standingBox(
								(p.x0 + p.x1) / 2,
								0,
								(p.z0 + p.z1) / 2,
								p.x1 - p.x0,
								1,
								p.z1 - p.z0
							),
							rules: ['grounded'] as const
						}))
					)
				)
			];
		}
	},
	/** Supplies on the street (#439): standing on it, in nothing. */
	supplies: {
		issue: 439,
		covers: ['city/supplies.ts#placeSupplies'],
		sites: (c) => {
			const solids = view(c.world, SOLID);
			const list = placeSupplies(c.layout, clearOf(solids), c.seed, SUPPLIES);
			return [
				{
					...streetSite(
						c,
						'supply',
						list.map((s) => ({
							what: `supply ${s.id} ${s.kind}`,
							box: supplyBox(s),
							rules: ['grounded', 'noOverlap'] as const
						}))
					),
					solid: solids
				}
			];
		}
	},
	/**
	 * Where the spare Veritech waits on its wheels (#451, #674): the parked
	 * machine's spot. Its fuselage and wings, turned down its runway, stand on
	 * the street and in nothing.
	 */
	spareBays: {
		issue: 674,
		covers: [
			'spare/bays.ts#bayCandidates',
			'spare/spare.ts#bayWithRunway',
			'spare/spare.ts#placeBay'
		],
		sites: (c) => {
			const solids = view(c.world, SOLID, LAYER.HOLD);
			const blocked = blockedOver(solids, 0);
			// As the game asks (render/city/biome spareKit): clear of the evacuation's cars and the dressing.
			const bays = bayCandidates(c.layout, [...c.evacuationCars, ...c.dressing]);
			const rnd = seeded(c.seed);
			const items: Placed[] = [];
			for (let i = 0; i < 6 && bays.length; i++) {
				const lost = bays[Math.floor(rnd() * bays.length)]!;
				const at = bayWithRunway(bays, lost, null, rnd, solids);
				if (!at) continue;
				const { heading } = runway(at, blocked);
				const top = TAKEOFF.rideHeight + WHEELED_BODY.top;
				items.push({
					what: `spare bay ${i} (${at.x.toFixed(1)}, ${at.z.toFixed(1)})`,
					box: standingBox(
						at.x,
						0,
						at.z,
						TAKEOFF.halfSpan * 2,
						top,
						WHEELED_BODY.halfLength * 2,
						heading
					),
					rules: ['grounded', 'noOverlap', 'insideVolume']
				});
			}
			return [{ ...streetSite(c, 'spare bay', items), solid: solids }];
		}
	},
	/** Ceiling light panels (#626): hung under the ceiling, in no wall or column. */
	ceilingLights: {
		issue: 626,
		inside: true,
		covers: ['city/interior.ts#interiorFor', 'city/interior.ts#interiorBuild'],
		sites: (c, { every }) =>
			c.layout.buildings.flatMap((_, id) => {
				if (id % every) return [];
				const inside = interiorFor(c.layout, id);
				return inside.floors.map((f: Floor, k) => ({
					name: `city ${c.seed} building ${id} floor ${k}`,
					items: f.lights.map((r, j) => ({
						what: `light ${j}`,
						box: standingBox(
							(r.x0 + r.x1) / 2,
							f.ceiling - 0.05,
							(r.z0 + r.z1) / 2,
							r.x1 - r.x0,
							0.03,
							r.z1 - r.z0
						),
						rules: f.vault ? (['noOverlap'] as const) : (['noOverlap', 'hung'] as const)
					})),
					ceilingAt: () => f.ceiling - 0.02,
					solid: f.boxes
				}));
			})
	},
	/**
	 * The doors in the street doorways (#420, #529): each leaf, shut, inside
	 * its doorway, the sill on the ground outside, and in nothing built but its own building.
	 */
	doorShutters: {
		issue: 420,
		inside: true,
		covers: ['city/interior.ts#streetDoorsOf', 'city/farDoors.ts#createFarDoorPlan'],
		sites: (c, { every }) =>
			c.layout.buildings.flatMap((_, id) => {
				if (id % every) return [];
				const host = c.parts(id);
				const items: Placed[] = [];
				streetDoorsOf(c.layout, id).forEach((d, i) => {
					// A party-wall doorway (#1065) has no leaves: partyDoorways holds it.
					if (d.party !== undefined) return;
					const ux = d.b[0] - d.a[0],
						uz = d.b[1] - d.a[1];
					const len = Math.hypot(ux, uz);
					const yaw = Math.atan2(d.out[0], d.out[1]);
					const h = d.y1 - d.y0;
					const opening = yawBox(
						{
							x: (d.a[0] + d.b[0]) / 2 + d.out[0] * SHUTTER_PROUD,
							y: d.y0 + h / 2,
							z: (d.a[1] + d.b[1]) / 2 + d.out[1] * SHUTTER_PROUD
						},
						{ x: len / 2, y: h / 2, z: SHUTTER_PROUD },
						yaw
					);
					doorLeaves(0).forEach((l, k) => {
						const t = (l.from + l.to) / 2;
						const w = (l.to - l.from) * len;
						items.push({
							what: `building ${id} door ${i} leaf ${k}`,
							box: yawBox(
								{
									x: d.a[0] + ux * t + d.out[0] * SHUTTER_PROUD,
									y: d.y0 + h / 2,
									z: d.a[1] + uz * t + d.out[1] * SHUTTER_PROUD
								},
								{ x: w / 2, y: h / 2, z: 0.005 },
								yaw
							),
							opening,
							host,
							// The sill is the building's own floor slab, a step over the pavement (interior GROUND).
							contact: DOOR_SILL,
							rules: d.street
								? ['insideOpening', 'grounded', 'noOverlap']
								: ['insideOpening', 'noOverlap']
						});
					});
				});
				return items.length ? [streetSite(c, `building ${id} doors`, items)] : [];
			})
	},
	/**
	 * The party-wall doorways (#1065): each opening stands on the floor, in
	 * the wall the two buildings share and in nothing built but those two.
	 * That the neighbour cuts the same opening is deadEnds.checks'.
	 */
	partyDoorways: {
		issue: 1065,
		inside: true,
		covers: ['city/interior.ts#streetDoorsOf'],
		// Every building, not a sample: a city has only a handful.
		sites: (c) =>
			c.layout.buildings.flatMap((_, id) => {
				const items: Placed[] = [];
				streetDoorsOf(c.layout, id).forEach((d, i) => {
					if (d.party === undefined) return;
					items.push({
						what: `building ${id} party doorway ${i} into ${d.party}`,
						box: doorwayBox(d, 0.1),
						host: [...c.parts(id), ...c.parts(d.party)],
						contact: DOOR_SILL,
						rules: ['grounded', 'noOverlap']
					});
				});
				return items.length ? [streetSite(c, `building ${id} party doorways`, items)] : [];
			})
	},
	/**
	 * The ground outside each back door (#1065): two strides out from its
	 * doorway, clear of everything built, the street's dressing and the cars
	 * the evacuation left, so the door opens onto somewhere to walk.
	 */
	backDoorApproach: {
		issue: 1065,
		inside: true,
		covers: ['city/interior.ts#outsideClear'],
		sites: (c, { every }) => {
			const dressed = [...c.dressing, ...c.evacuationCars].map(placementBox);
			return c.layout.buildings.flatMap((_, id) => {
				if (id % every) return [];
				const items: Placed[] = [];
				streetDoorsOf(c.layout, id).forEach((d, i) => {
					if (!d.back) return;
					items.push({
						what: `building ${id} back door ${i}`,
						box: approachBox(d, 2.2),
						host: c.parts(id),
						contact: DOOR_SILL,
						rules: ['grounded', 'noOverlap']
					});
				});
				if (!items.length) return [];
				const site = streetSite(c, `building ${id} back doors`, items);
				return [{ ...site, solid: [...(site.solid ?? []), ...dressed] }];
			});
		}
	},
	/** Furniture and office sections (#318, #675): on a floor, in no wall or column. */
	furniture: {
		issue: 675,
		inside: true,
		covers: [
			'city/furnish.ts#furnishInterior',
			'city/furnish.ts#furnishInteriorSteps',
			'city/furnish.ts#furnishFloor',
			'city/office.ts#furnishOffices',
			'city/office.ts#furnishOfficeFloor',
			'city/office.ts#planOfficeFloor'
		],
		sites: (c, { every }) =>
			c.layout.buildings.flatMap((b, id) => {
				if (id % every || b.depot || b.prefab) return [];
				const inside = interiorFor(c.layout, id);
				return [insideSite(c, id, inside, furnishInterior(inside))];
			})
	},
	/**
	 * The props the shell draws itself (#243): the roofs' machinery on its
	 * roof. The kits draw the rest (streetDressing); the shell's planters and
	 * shrubs are boxes of soil rooted in the paving, and nothing stands on them but their trees.
	 */
	layoutProps: {
		issue: 243,
		covers: ['city/roofs.ts#roofDressing'],
		sites: (c) => [
			streetSite(
				c,
				'prop',
				c.layout.props
					.flatMap((p, i) => (MODELLED_KINDS.has(p.kind) || ROOTED.has(p.kind) ? [] : [{ p, i }]))
					.map(({ p, i }) => ({
						what: `prop ${i} ${p.kind} (${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)})`,
						box: standingBox(p.x, p.y, p.z, 0.2, Math.max(0.1, p.height), 0.2, p.yaw),
						rules: ['grounded'] as const
					}))
			)
		]
	},
	/** The UN Spacy depots' toolkit racks (#446): on the pavement before the front. */
	depots: {
		issue: 446,
		covers: ['depot/depots.ts#depotsOf'],
		sites: (c) => [
			streetSite(
				c,
				'depot',
				depotsOf(c.layout).map((d) => ({
					what: `depot ${d.building} rack`,
					box: standingBox(d.rack.x, d.rack.y, d.rack.z, 0.3, 1, 0.3),
					rules: ['grounded', 'noOverlap'] as const
				}))
			)
		]
	},
	/** The UN Spacy stores on the depots' aprons (#1213): on the apron, in nothing built, nor in each other. */
	depotStores: {
		issue: 1213,
		covers: ['city/depotStores.ts#depotStores', 'city/depotStores.ts#apronStores'],
		sites: (c) => [
			streetSite(
				c,
				'depot stores',
				c.stores.map((s, i) => ({
					what: `store ${i} ${s.placement.item} (depot ${s.building})`,
					box: placementBox(s.placement),
					rules: ['grounded', 'noOverlap', 'insideVolume'] as const
				})),
				true
			)
		]
	},
	/** The targeting beacon's shelf (#927): on the shop's floor, a step in from the door. */
	beacon: {
		issue: 927,
		covers: ['beacon/site.ts#beaconSite'],
		sites: (c) => {
			const site = beaconSite(c.layout);
			if (!site) return [];
			const inside = interiorFor(c.layout, site.building);
			return [
				{
					...insideSite(c, site.building, inside, []),
					items: [
						{
							what: `beacon in building ${site.building}`,
							box: itemBox('beacon/beacon', site.at, site.yaw),
							rules: ['grounded', 'noOverlap'] as const
						}
					]
				}
			];
		}
	},
	/** What the evacuation left on the pavements (#336): standing on them. */
	evacuationThings: {
		issue: 336,
		covers: [],
		sites: (c) => [
			streetSite(
				c,
				'left thing',
				evacuation(c.layout, { lowPower: false }, c.dressing).things.map((t, i) => ({
					what: `${t.kind} ${i} (${t.x.toFixed(1)}, ${t.z.toFixed(1)})`,
					box: standingBox(
						t.x,
						t.y,
						t.z,
						THING_REACH[t.kind] / 2,
						0.3,
						THING_REACH[t.kind] / 2,
						t.yaw
					),
					rules: ['grounded', 'noOverlap'] as const
				}))
			)
		]
	},
	/** What the pilot carries (#862, #918, #927): in the fist, in no limb, never through the floor. */
	heldItems: {
		issue: 955,
		covers: [
			'depot/carry.ts#carriedKit',
			'depot/carry.ts#carriedTape',
			'depot/carry.ts#carriedBeacon'
		],
		sites: () =>
			HELD_POSES.map((input, i) => {
				const { grip, body } = heldPose(input);
				return {
					name: `pose ${i} ${JSON.stringify(input)}`,
					items: heldThings({ x: 0, y: 0, z: 0, facing: 0, grip }),
					solid: body,
					bounds: boxBounds({ x: -9, y: 0, z: -9 }, { x: 9, y: 9, z: 9 })
				};
			})
	}
} satisfies Record<string, Placer>;

export type PlacerName = keyof typeof PLACERS;

/**
 * Placer exports whose placement an older, finer checker already holds (its
 * file, from `src/core/`): left there, not run twice. The registry test holds
 * each file to exist.
 */
export const CHECKED_ELSEWHERE: Readonly<Record<string, string>> = {
	// The Earth town's streets (#2893): the city's own placements, most taken away and the rest tipped
	// over; a light lying down is held clear of everything else there.
	'earth/crates.ts#leftCrates': 'earth/crates.test.ts',
	// What was left for its scrap (#3438, #3444): clear of all that stands, before no window, in reach on foot.
	'earth/scrapLeft.ts#leftScrap': 'earth/scrap.checks.ts',
	// The Invid hive's crater (#4365): among the ruins, off the streets, the houses and all that is laid there.
	'earth/hive.ts#placeHive': 'earth/hive.test.ts',
	'earth/alphaWreck.ts#alphaPlacement': 'earth/salvageProps.test.ts',
	'earth/officeStair.ts#officeAcPlacement': 'earth/salvageProps.test.ts',
	// The barricades (#3270): clear of all that stands, each with a way round.
	'earth/debris.ts#leftBarricades': 'earth/debris.test.ts',
	'earth/leftStreets.ts#leftCar': 'earth/leftStreets.test.ts',
	'earth/leftStreets.ts#leftStreets': 'earth/leftStreets.test.ts',
	// The yards of the town's homes (#2912): off every house, doorway and street, a fence for each.
	'earth/yards.ts#layYards': 'earth/homes.test.ts',
	// The town's plants and rocks, ring by ring (#3407): clear of doors, streets, trucks, garages and ways out.
	'earth/nature.ts#layEarthNature': 'earth/nature.test.ts',
	// The town's cells (#2897): against the houses and in the yards, clear of all that stands there.
	'earth/cells.ts#cellSpots': 'earth/cells.test.ts',
	// The Cyclone (#2894), beside wherever the pilot starts: held clear of all that stands there.
	'earth/town.ts#cycloneSpot': 'earth/cyclone.test.ts',
	// ...and the two mines a run starts with (#2901), the same.
	'earth/mines.ts#mineSpots': 'earth/mines.test.ts',
	// The space chase's kit dressing (#1023): drawn only, in space, the torn hull round the breach, and
	// the hardware on the Prometheus's deck (#2457), clear of the launch lane; each held by its own test.
	'deckGear.ts#deckGear': 'deckGear.test.ts',
	'deckGear.ts#deckGearDrawn': 'deckGear.test.ts',
	'spaceDress.ts#spaceDressPlacements': 'spaceDress.test.ts',
	// The facade relief reacting to damage (#1291): a piece posed off its own wall (hung, rattled,
	// sunk with its shell), a torn shopfront's rags on its shopfront's wall, and a fallen building's
	// debris on its own heap; no collision, so none is the dressing's ground rules'.
	'city/reliefRuin.ts#hungPlacement': 'city/relief.ruin.checks.ts',
	'city/reliefRuin.ts#reliefPose': 'city/relief.ruin.checks.ts',
	'city/reliefRuin.ts#rubbleDebris': 'city/relief.ruin.checks.ts',
	'city/reliefRuin.ts#tornPlacement': 'city/reliefRuin.test.ts',
	// The store's console (#2176), indoors: in each depot's room and each bunker, against a wall.
	'city/storeConsole.ts#consolePlacement': 'depot/console.test.ts',
	// A heap where its prop stood, on the ground of its stack (#1210): drawn once the prop is gone.
	'city/breakables.ts#brokenHeaps': 'city/breakProps.test.ts',
	// The planters (a PLACERS entry's boxes) stood off the road, the doors and the lamps (#3549).
	'city/planterSpots.ts#settlePlanters': 'city/planters.test.ts',
	// Hung under the awnings, off the ground: the dressing's ground rules are not theirs (#1056).
	'city/lanterns.ts#hungLanterns': 'city/lanterns.test.ts',
	// The parking garage's roof car (#1857): in its painted bay on the roof deck, off the street's ground rules; dressCity's.
	'city/roofCar.ts#roofCar': 'city/roofCar.test.ts',
	// parkedCars (a PLACERS entry) and the roof car after them: no placing of its own.
	'city/dressing.ts#standingCars': 'city/roofCar.test.ts',
	// The sim side's wrappers (#835 slice 5) over placeSupplies and bayCandidates, PLACERS entries
	// both: the same spots on the page and the server, checked where the rules are built.
	'city/simSupplies.ts#supplyPlacer': 'net/cityRules.test.ts',
	'city/simSupplies.ts#spareBays': 'net/cityRules.test.ts',
	// Against the shop units' walls, clear of the floor's furniture and doors (#1061).
	'onfoot/shelfGoods.ts#shelvesOf': 'onfoot/shelfGoods.test.ts',
	// The shop units' floor fixtures (#1218): in their units, clear of the doors and lanes, every door reaching the stair.
	'city/shopFit.ts#shopFitOf': 'city/shopFit.test.ts',
	// The White Dragon's room (#1318): in its units, clear of the lanes and each other, through shopFitOf.
	'city/whiteDragon.ts#whiteDragonFit': 'city/whiteDragon.test.ts',
	// The homes' flats (#1290): every piece in its room, snug to a wall or in its group, clear of the doors, every door reaching the stair.
	'city/rooms.ts#planHomeFloor': 'city/rooms.test.ts',
	'city/looted.ts#lootFloor': 'earth/houses.test.ts',
	// The flats' finish (#1313): panels on the partitions clear of every doorway, floor tiles off
	// the core and the wells, sills under panes (rooms.checks checkShell). Drawn only: nothing solid.
	'city/roomShell.ts#homeShell': 'city/rooms.test.ts',
	'city/roomShell.ts#shellWalls': 'city/rooms.test.ts',
	'city/roomShell.ts#shellFloors': 'city/rooms.test.ts',
	'city/roomShell.ts#shellSills': 'city/rooms.test.ts',
	// The shops' things in the evacuation (#1212): the evacuation's own spots, drawn as kit items.
	'city/evacuationGoods.ts#goodsPlacements': 'city/evacuationGoods.checks.ts',
	// On the hold's walls, not on the ground: clear of #670's dressing, the doors and each other (#1217).
	'city/holdJoin.ts#holdJoinPlacements': 'city/holdJoin.checks.ts',
	// The alleys' bins, bags, meters and stains (#1216): drawn only, walked through, against the
	// backs' walls; clear of doors, glass, streets and stairs, held by their own checks.
	'city/alleys.ts#alleyPlacements': 'city/alleys.checks.ts',
	'beacon/hatch.ts#hatchSites': 'beacon/hatch.checks.ts',
	'cassette/boards.ts#shopBoard': 'cassette/shopRoofs.checks.ts',
	'cassette/boards.ts#shopBoards': 'cassette/shopRoofs.checks.ts',
	'cassette/signs.ts#storeSigns': 'cassette/signs.checks.ts',
	'cassette/sites.ts#cassetteSites': 'cassette/sites.checks.ts',
	'cassette/sites.ts#holdSpots': 'cassette/sites.checks.ts',
	// The same spots, remembered per city (#835 slice 6): holdSpots over the sim's stand boxes.
	'city/simFoot.ts#simHoldSpots': 'cassette/sites.checks.ts',
	'cassette/cassette.ts#freeSpot': 'cassette/cassette.test.ts',
	'foes/unstick.ts#safeSpot': 'foes/unstick.test.ts',
	'cassette/shopRoofs.ts#withFlatShopRoofs': 'cassette/shopRoofs.checks.ts',
	'city/protoculture.ts#pickupsFor': 'city/protoculture.checks.ts',
	'city/protoculture.ts#pickupsSteps': 'city/protoculture.checks.ts',
	'city/ruinContents.ts#scatterPickups': 'city/ruinContents.test.ts',
	'city/bridgeDoor.ts#bridgeDoors': 'city/bridgeDoor.sweep.test.ts',
	'city/endDoors.ts#endDoors': 'city/endDoors.test.ts',
	'city/holdDress.ts#holdDress': 'city/holdDress.test.ts',
	'city/liftButtons.ts#buttonPanel': 'city/liftButtons.test.ts',
	'city/tunnel.ts#placeTunnel': 'city/tunnel.sweep.test.ts',
	'city/tunnel.ts#tunnelCarSpots': 'city/tunnel.sweep.test.ts',
	'city/wreck.ts#wreckFloor': 'city/wreck.test.ts',
	'city/wreck.ts#officeFloor': 'city/wreck.test.ts',
	// The beacon set down a step ahead on its roof (#1255), the hand's drop kept to the roof.
	'beacon/beacon.ts#plantSpot': 'beacon/beacon.test.ts',
	'hand/hand.ts#dropSpot': 'hand/hand.test.ts',
	// The car in a Battloid's hand (#2843): over its head on the palm, not standing on anything.
	'guardian/carThrow.ts#carriedCar': 'guardian/carThrow.test.ts',
	'onfoot/tram.ts#tramSpot': 'onfoot/tram.test.ts',
	'waves/raid.ts#pickLanding': 'waves/landing.checks.ts',
	'waves/raid.ts#raidEntrySpot': 'waves/raid.test.ts'
};

/**
 * Exports the registry test's scan matches that place nothing that stays:
 * points for effects, movers' clamps, the world's own builders, a capture's
 * line-up. Each with why.
 */
export const NOT_PLACERS: Readonly<Record<string, string>> = {
	'city/treeSpots.ts#unplantedTree': 'says which trees dressCity leaves out; places none',
	'city/alleys.ts#alleyOwners':
		'maps each alley piece already placed to its building (#3775): reads, places nothing',
	'earth/officeStair.ts#officeOwners':
		'maps the AC cluster already placed to its office (#3444): reads, places nothing',
	'continue/continue.ts#carriedOf':
		'the score a won run carries to the next level (#2907): reads, places nothing',
	'hand/hand.ts#carriedHere':
		'whether the disc or the beacon is in this pilot’s hand (#2427): a question, places nothing',
	'place/place.ts#placeWorld':
		"the place lookup's world for a layout (#1763): the buildings and the hangar, places nothing",
	'place/place.ts#placeClaims':
		'which places claim a point (#1763): reads the shape tests, places nothing',
	'place/place.ts#placeAt':
		'what place a point is in and its rules (#1763): a lookup, places nothing',
	'city/ruinContents.ts#ruinPickups':
		"which of a fallen building's protoculture goes to scatterPickups, its window doll first (#1619): picks, places nothing",
	'cassette/cassette.ts#cassetteSpot':
		"which record store or boombox the Use acts on at the pilot's feet (#1482): reads the shops, places nothing",
	'run.ts#tapeSpot': 'cassetteSpot for the run, the shop faced (#1482): reads, places nothing',
	'drive/drive.ts#drivablePlacements':
		'the drivable cars among the placed ones, in id order (#810): reads, places nothing',
	'drive/drive.ts#seatSpot':
		"where the pilot sits inside the car they drive (#1333): a pose in the car's frame, places nothing",
	'city/prefabs.ts#placeRect':
		"turns a prefab's own box onto its lot (#1295): geometry for withPrefabs, places nothing",
	'city/prefabs.ts#placeSide':
		"turns a prefab ramp's slant onto its lot as placeRect turns its box (#1406): geometry, places nothing",
	'city/prefabs.ts#prefabPlacements':
		"each prefab building's model where the layout already stood it (#1413): reads, places nothing",
	'world/city.ts#heapsOf':
		"the world's boxes of the breaking props to their props (#1210): reads, places nothing",
	'world/city.ts#furnitureOf':
		"the world's boxes of the street furniture to their props (#3077): reads, places nothing",
	'city/street.ts#streetProps':
		'the dressing, the jams, the goods and the checkpoints already placed, in id order',
	'city/street.ts#carsOnFire':
		'which of the evacuation’s cars already placed its smoke rises from (#2486): reads, places nothing',
	'city/breakables.ts#heapStacks':
		'groups the heaps already placed by the spot they stand on (#1210): reads, places nothing',
	'city/dressing.ts#leftOpen':
		'swaps a placed car for itself with its door open (#1044): the same spot, the same box',
	'world/city.ts#carsOf': "the world's car boxes to their cars (#1044): reads, places nothing",
	'world/movers.ts#carried':
		'how far a moving car carries what stands in it: a mover, not a placed thing',
	'cassette/sites.ts#rememberSites': 'remembers the sites; places nothing',
	'city/biome.ts#breakablesSpot': 'a capture pose for the breakables shot',
	'city/supplies.ts#lineUp': 'the capture-only line-up (`?supplies=lineup`)',
	'body/placeFoes.ts#placeFoes':
		"`npm run shot`'s pods (#1315, `?shotfoes=`, capture only): foes stood on the street, not a placed prop",
	'body/placeFoes.ts#streetSpots':
		'where those pods stand: street middles, so clear of every building (#1315)',
	'onfoot/placePilot.ts#placePilot':
		"`npm run shot`'s pilot at a spot (#1315, `?shotpilot=`): a pose, not a placed thing",
	'city/shotSpots.ts#shotPilotSpot':
		'reads where `?shotpilot=` stands the pilot (#1315): places nothing',
	'city/shotSpots.ts#roomSpot':
		"reads a furnished room's key piece for the pilot's shot (#1315): places nothing",
	'city/shotSpots.ts#venueSpot':
		"reads a lobby's lounge or a cafe's table set for the pilot's shot (#1313): places nothing",
	'city/shotSpots.ts#dragonSpot':
		"reads the White Dragon's street door for the pilot's shot (#1318): places nothing",
	'city/shotSpots.ts#consoleSpot':
		"reads a store console for the pilot's shot (#2176): places nothing",
	'city/shotSpots.ts#bunkerStairSpot':
		"reads the bunker's flight for the pilot's shot (#1315): places nothing",
	'city/shotSpots.ts#sealedRoofSpot':
		"reads a sealed building's top roof for the pilot's shot (#1380): places nothing",
	'city/shotSpots.ts#walkInSpot':
		"reads a walk-in pre-built's street, door and floors for the pilot's shot (#1381): places nothing",
	'city/ruin.ts#wallSpots': 'where a hurt building puffs smoke: effect points',
	'city/ruin.ts#burstSpots': 'where a falling building bursts: effect points',
	'city/wreck.ts#ceilingSpots': 'where ceiling haze hangs: effect points',
	'city/stream.ts#pickCuts': 'which doorways are cut in the facade; the doors are doorShutters',
	'combat/wreckScorch.ts#wreckLanding': 'a scorch fitted to the surface hit: a mark, not a thing',
	'combat/wreckScorch.ts#placeWreckScorch':
		'puts a mark already fitted into its pool: a mark, not a thing',
	'guardian/floor.ts#floorSpot': "a mover's clamp: where the Guardian may stand",
	'guardian/headroom.ts#openSpot': "a mover's clamp: where the Guardian may stand",
	'guardian/hopCracks.ts#hopLanding': 'whether a landing cracks the street',
	'guardian/hopCracks.ts#guardianLanding': "how big a hard Guardian landing's cracks are (#1243)",
	'guide/entry.ts#entrySpot': "a foe's entry point: a mover, not a placed thing",
	'meters/meters.ts#loadBay': "the meters' load-out, not a place",
	'onfoot/ceilingDust.ts#dustSpots': 'where dust falls: effect points',
	'world/city.ts#postsOf': "the world's boxes for placed posts",
	'world/city.ts#postsByBox': "the world's boxes for placed posts",
	'world/placement.ts#checkSite': 'the validator itself',
	'body/foes.ts#foeSpots': 'where the live foes stand now (#1181): reads, places nothing'
};
