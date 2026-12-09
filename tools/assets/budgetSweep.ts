// The frame budget with the kits (#318), for kit.test.ts (one pinned frame,
// in the edit loop) and kit-budget.bake.test.ts (the whole sweep): the shell's
// triangles, less the kinds the kits draw, plus every kit instance the view
// would upload from an eye. Nothing moves in the city (#331).
// Held to the city's own lines (render/city/build.test.ts).
import { GATHER_SLACK, trianglesFrom } from '../../src/core/city/budget';
import { dressCity, shellLayout } from '../../src/core/city/dressing';
import { CITY } from '../../src/core/city/layout';
import { macrossCity } from '../../src/core/city/levels';
import { buildCity, triangleCounts } from '../../src/render/city/build';

export const LINE = { desktop: 450_000, lowPower: 300_000 } as const;

export interface Frame {
	readonly triangles: number;
	readonly at: readonly [number, number];
}

/** The worst frame of one city over eyes at street height, `step` metres apart. */
export function worstFrame(
	seed: number,
	levels: boolean,
	lowPower: boolean,
	eyes: 'grid' | readonly (readonly [number, number])[],
	step = 60
): Frame {
	const layout = macrossCity(seed, { levels });
	const shell = Object.values(triangleCounts(buildCity(shellLayout(layout), { lowPower }))).reduce(
		(a, b) => a + b,
		0
	);
	const placed = dressCity(layout, { lowPower });
	const points: (readonly [number, number])[] = [];
	if (eyes === 'grid') {
		for (let x = CITY.x0; x <= CITY.x1; x += step)
			for (let z = CITY.z0; z <= CITY.z1; z += step) points.push([x, z]);
	} else points.push(...eyes);
	let worst: Frame = { triangles: 0, at: [0, 0] };
	for (const [x, z] of points) {
		const eye = [x, 2, z] as const;
		const n = shell + trianglesFrom(placed, eye, lowPower, GATHER_SLACK);
		if (n > worst.triangles) worst = { triangles: n, at: [x, z] };
	}
	return worst;
}
