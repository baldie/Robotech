/**
 * The roof car (#1857, David 2026-12-16): "place 1 of the cars at the top of
 * the parking garage and make that car 25% faster (top speed) than the rest.
 * model can be random (never a truck or taxi)". One car, parked properly in
 * one of the roof deck's painted bays: square inside its lines, nose in. It
 * looks like any other car of its model; its speed is the reward for finding it.
 *
 * State in core: it is one more placement of the dressing (core/city/dressing
 * `dressCity`, last, so nothing else moves), carrying its `topScale`, which
 * `drivableCars` copies onto its car record and `stepDrive` reads on the
 * fixed tick. Engine-free, as the rest of core.
 */
import { seeded } from '../breach/random';
import type { Placement } from './dressing';
import { RIVER_CARS, type ItemRef } from './kits';
import type { CityLayout } from './layout';
import { placeRect } from './prefabs';

/** The roof car's top speed against its model's own (#1857): 25% faster. The boost multiplies on top. */
export const ROOF_CAR_TOP = 1.25;

/**
 * The models it may be (#1857): every street car but the taxi, and never a
 * van or truck. The sedan once, though the street draws it twice.
 */
export const ROOF_CAR_MODELS: readonly ItemRef[] = [
	...new Set<ItemRef>(
		[...RIVER_CARS.car, ...RIVER_CARS.sedan].filter((i) => i !== 'rivercars/taxi')
	)
];

/**
 * The parking garage's roof deck (#1406, core/city/prefabs `parking_garage`):
 * its asphalt's top over the model's seat (m), and the bay the car stands in,
 * in the garage's own frame (the pack's), as the model paints it. Its roof
 * holds one row of 2.6 m bays, their lines 5 m long from x -5.96 to -0.98,
 * across the deck between the parapet's aisle and the ramp's (x 6.4 on); the
 * line pair it stands between is z -4.1 and -1.5, a bay from the middle, clear
 * of the ramp lane, its head and the stairwell (x -9.75..-6.75, z 10.33 on).
 * Nose in: it was driven in from the ramp's aisle (+x), so it faces -x.
 */
export const ROOF_BAY = { top: 6.7, x0: -5.96, x1: -0.98, z: -2.8, nose: -1 } as const;

/**
 * The roof car in `layout` (#1857), or null with no parking garage. One per
 * city, on the first garage's roof, even if a layout ever held two. Its model
 * from the city's seed on a stream of its own, so the same city parks the
 * same car and nothing else the seed draws moves. The same object to every
 * caller, as `parkedCars`' are (#3126).
 */
export function roofCar(layout: CityLayout): Placement | null {
	let car = parkedOn.get(layout);
	if (car === undefined) parkedOn.set(layout, (car = parkOnRoof(layout)));
	return car;
}

const parkedOn = new WeakMap<CityLayout, Placement | null>();

function parkOnRoof(layout: CityLayout): Placement | null {
	const garage = layout.buildings.find((b) => b.prefab?.id === 'parking_garage')?.prefab;
	if (!garage) return null;
	const rnd = seeded(layout.seed * 23 + 1857);
	const item = ROOF_CAR_MODELS[Math.floor(rnd() * ROOF_CAR_MODELS.length)]!;
	// The bay's middle, and a point a metre toward its head, on the lot as the model is drawn.
	const u = (ROOF_BAY.x0 + ROOF_BAY.x1) / 2;
	const at = placeRect(
		{ x0: u, x1: u, z0: ROOF_BAY.z, z1: ROOF_BAY.z },
		garage.x,
		garage.z,
		garage.yaw
	);
	const u1 = u + ROOF_BAY.nose;
	const ahead = placeRect(
		{ x0: u1, x1: u1, z0: ROOF_BAY.z, z1: ROOF_BAY.z },
		garage.x,
		garage.z,
		garage.yaw
	);
	return {
		item,
		x: at.x0,
		y: garage.y + ROOF_BAY.top,
		z: at.z0,
		// Placement's yaw: 0 faces +z, turning toward +x.
		yaw: Math.atan2(ahead.x0 - at.x0, ahead.z0 - at.z0),
		scale: 1,
		prop: -1,
		topScale: ROOF_CAR_TOP
	};
}
