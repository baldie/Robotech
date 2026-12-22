// The frame budget with the kits (#318), for kit.test.ts (one pinned frame,
// in the edit loop) and kit-budget.bake.test.ts (the whole sweep): the shell's
// triangles, less the kinds the kits draw, plus every kit instance the view
// would upload from an eye. Nothing moves in the city (#331).
// Held to the city's own lines (render/city/build.test.ts).
import { GATHER_SLACK, trianglesFrom } from '../../src/core/city/budget';
import { alleyPlacements, alleysIn } from '../../src/core/city/alleys';
import { checkpointPlacements, checkpointsIn } from '../../src/core/city/checkpoints';
import { dressCity, shellLayout, type Placement } from '../../src/core/city/dressing';
import { evacuate } from '../../src/core/city/evacuation';
import { goodsPlacements } from '../../src/core/city/evacuationGoods';
import { CITY } from '../../src/core/city/layout';
import { macrossCity } from '../../src/core/city/levels';
import { cityWorld } from '../../src/core/world/city';
import { plantFor, roofPlant, withoutReplaced } from '../../src/core/city/roofPlant';
import { buildCity, triangleCounts } from '../../src/render/city/build';
import { evacuationTriangles } from '../../src/render/city/evacuationGeometry';

export const LINE = { desktop: 450_000, lowPower: 300_000 } as const;

export interface Frame {
	readonly triangles: number;
	readonly at: readonly [number, number];
}

/**
 * One city's layout, rooftop plant, shell triangles and dressing, built once per
 * (seed, power) and shared by every frame measured on it (#1603). They are pure
 * functions of the seed, and nothing below changes them, so the counts are the
 * same as building them each time; the edit loop's frame-budget cases measure
 * seeds 11 and 29 again and again, and rebuilding each city took most of their time.
 * A few entries only: the full sweep walks every seed once.
 */
interface City {
	readonly layout: ReturnType<typeof macrossCity>;
	readonly plant: ReturnType<typeof roofPlant>;
	readonly shell: number;
	readonly dressing: readonly Placement[];
}
const CITIES = new Map<string, City>();
const KEEP = 4;

/** Deep-freezes plain data (objects and arrays), so a case that wrote to a shared city would throw (#1608). */
function freezeDeep<T>(value: T): T {
	if (value === null || typeof value !== 'object' || Object.isFrozen(value)) return value;
	const proto = Object.getPrototypeOf(value);
	if (proto !== Object.prototype && !Array.isArray(value)) return value;
	Object.freeze(value);
	for (const v of Object.values(value)) freezeDeep(v);
	return value;
}

export function cityFor(seed: number, lowPower: boolean): City {
	const key = `${seed}:${lowPower}`;
	const hit = CITIES.get(key);
	if (hit) return hit;
	const layout = CITIES.get(`${seed}:${!lowPower}`)?.layout ?? macrossCity(seed);
	// The rooftop plant (#1215, standard): its pieces instanced, the boxes they replace off the shell.
	const plant = roofPlant(layout);
	const shell = Object.values(
		triangleCounts(buildCity(withoutReplaced(shellLayout(layout), plant), { lowPower }))
	).reduce((a, b) => a + b, 0);
	const city: City = freezeDeep({
		layout,
		plant,
		shell,
		dressing: dressCity(layout, { lowPower })
	});
	if (CITIES.size >= KEEP) CITIES.delete(CITIES.keys().next().value!);
	CITIES.set(key, city);
	return city;
}

/** The worst frame of one city over eyes at street height, `step` metres apart. */
export function worstFrame(
	seed: number,
	lowPower: boolean,
	eyes: 'grid' | readonly (readonly [number, number])[],
	step = 60,
	/** With Options > Experimental > Evacuation signs on (#336): its jam cars, and all its own meshes counted as in view. */
	evacuation = false
): Frame {
	const { layout, plant, shell, dressing } = cityFor(seed, lowPower);
	let placed: readonly Placement[] = dressing;
	let cars: readonly Placement[] = [];
	let signs = 0;
	// The evacuation (#336) is planned once: its cars join the street, its things join the kits below.
	const e = evacuation ? evacuate(layout, { lowPower }, dressing) : undefined;
	if (e) {
		cars = e.cars;
		placed = [...placed, ...cars];
		signs = evacuationTriangles(e, lowPower);
	}
	// The checkpoints at the road exits (#1211), standard: laid round the street as it stands.
	const world = cityWorld(layout, { extraCars: cars, placements: placed });
	placed = [...placed, ...checkpointPlacements(checkpointsIn(world, { lowPower, driving: false }))];
	// The alleys' bins, bags, meters and stains (#1216), standard: laid round the same world.
	placed = [...placed, ...alleyPlacements(alleysIn(world, { lowPower }))];
	// The shops' things in the evacuation (#1212): kit instances, counted with the kits.
	if (e) placed = [...placed, ...goodsPlacements(e.things)];
	placed = [...placed, ...plantFor(plant.pieces, lowPower).map((p) => p.placement)];
	const points: (readonly [number, number])[] = [];
	if (eyes === 'grid') {
		for (let x = CITY.x0; x <= CITY.x1; x += step)
			for (let z = CITY.z0; z <= CITY.z1; z += step) points.push([x, z]);
	} else points.push(...eyes);
	let worst: Frame = { triangles: 0, at: [0, 0] };
	for (const [x, z] of points) {
		const eye = [x, 2, z] as const;
		const n = shell + signs + trianglesFrom(placed, eye, lowPower, GATHER_SLACK);
		if (n > worst.triangles) worst = { triangles: n, at: [x, z] };
	}
	return worst;
}
