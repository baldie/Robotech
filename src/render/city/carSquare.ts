// The square of the driven car's fine shadow map (#2766): the car, and any
// other player's pilot standing by it, whom the pilots' map (pilotGroup.ts)
// would have drawn had the car not taken its slot. Engine-free, so a test runs
// it on plain records.
import type { CarCaster, PilotCaster, RemoteCaster } from '../casters';
import { PILOT_GROUP_REACH } from './pilotGroup';
import { PILOT_MAP } from './shadowMath';

export interface CarSquare {
	readonly center: readonly [number, number, number];
	/** Half the square's side (m). The car's own ball, so a turn never changes the texel. */
	readonly half: number;
	/** The remote pilots by the car, drawn with it. */
	readonly pilots: readonly PilotCaster[];
}

/** A few texels round the car, so its outline never touches the map's edge (receivers read the inner 98%). */
const MARGIN = 1.04;

export function carSquare(car: CarCaster, remotes: Iterable<RemoteCaster>): CarSquare {
	const pilots: PilotCaster[] = [];
	let half = car.radius * MARGIN;
	for (const { pilot } of remotes) {
		if (!pilot?.meshes.some((m) => !m.isDisposed() && m.getTotalVertices() > 0)) continue;
		const d = Math.hypot(pilot.x - car.x, pilot.y + PILOT_MAP.middle - car.y, pilot.z - car.z);
		if (d > PILOT_GROUP_REACH) continue;
		pilots.push(pilot);
		half = Math.max(half, d + PILOT_MAP.half);
	}
	return { center: [car.x, car.y, car.z], half, pilots };
}
