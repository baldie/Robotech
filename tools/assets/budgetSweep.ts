// The frame budget with the kits (#318), for kit.test.ts (one pinned frame,
// in the edit loop) and kit-budget.bake.test.ts (the whole sweep): the shell's
// triangles, less the kinds the kits draw, plus every kit instance the view
// would upload from an eye. Nothing moves in the city (#331).
// Held to the city's own lines (render/city/build.test.ts).
import { GATHER_SLACK, trianglesFrom } from '../../src/core/city/budget';
import { alleyPlacements, alleysIn } from '../../src/core/city/alleys';
import { checkpointPlacements, checkpointsIn } from '../../src/core/city/checkpoints';
import { dressCity, shellLayout, type Placement } from '../../src/core/city/dressing';
import { evacuate, type Evacuation } from '../../src/core/city/evacuation';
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

export interface BudgetCity {
	readonly layout: ReturnType<typeof macrossCity>;
	readonly plant: ReturnType<typeof roofPlant>;
	/** The shell's triangles, less the roof plant's replaced boxes. */
	readonly shell: number;
	readonly dressing: readonly Placement[];
}

/** Deep-freezes plain data (objects and arrays), so a case that wrote to a shared city would throw. */
function freezeDeep<T>(value: T): T {
	if (value === null || typeof value !== 'object' || Object.isFrozen(value)) return value;
	const proto = Object.getPrototypeOf(value);
	if (proto !== Object.prototype && !Array.isArray(value)) return value;
	Object.freeze(value);
	for (const v of Object.values(value)) freezeDeep(v);
	return value;
}

// Each city is built once per file (#1608): the cases share it, frozen. Bounded, so a sweep over
// many seeds does not hold them all.
const CACHE_LIMIT = 6;
const cities = new Map<string, BudgetCity>();
const evacuations = new Map<string, Evacuation>();

function remember<V>(map: Map<string, V>, key: string, make: () => V): V {
	const hit = map.get(key);
	if (hit) return hit;
	const made = make();
	map.set(key, made);
	if (map.size > CACHE_LIMIT) map.delete(map.keys().next().value as string);
	return made;
}

/** One city's layout, shell and dressing for the budget, built once per (seed, lowPower) and frozen. */
export function budgetCity(seed: number, lowPower: boolean): BudgetCity {
	return remember(cities, `${seed}:${lowPower}`, () => buildBudgetCity(seed, lowPower));
}

/** The evacuation over that city's dressing (#336), built once per key and frozen. */
export function budgetEvacuation(seed: number, lowPower: boolean): Evacuation {
	return remember(evacuations, `${seed}:${lowPower}`, () => {
		const { layout, dressing } = budgetCity(seed, lowPower);
		return freezeDeep(evacuate(layout, { lowPower }, dressing));
	});
}

function buildBudgetCity(seed: number, lowPower: boolean): BudgetCity {
	const layout = macrossCity(seed);
	// The rooftop plant (#1215, standard): its pieces instanced, the boxes they replace off the shell.
	const plant = roofPlant(layout);
	const shell = Object.values(
		triangleCounts(buildCity(withoutReplaced(shellLayout(layout), plant), { lowPower }))
	).reduce((a, b) => a + b, 0);
	const dressing = dressCity(layout, { lowPower });
	return freezeDeep({ layout, plant, shell, dressing });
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
	const { layout, plant, shell, dressing } = budgetCity(seed, lowPower);
	let placed: readonly Placement[] = dressing;
	let cars: readonly Placement[] = [];
	let signs = 0;
	if (evacuation) {
		const e = budgetEvacuation(seed, lowPower);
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
	if (evacuation) placed = [...placed, ...goodsPlacements(budgetEvacuation(seed, lowPower).things)];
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
