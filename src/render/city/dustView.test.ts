import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Vector3 } from '@babylonjs/core/Maths/math';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { createArmour, type Drive, type MovedCar } from '../../core/drive';
import type { Scout } from '../../core/earth/scout';
import { RINGS } from '../../core/earth/land';
import { townLayout } from '../../core/earth/town';
import { looseBikes } from '../../core/smoke/dustRaised';
import { SPRITE_STRIDE } from '../../core/smoke/system';
import { createDustView } from './dustView';
import { CITY_LOOK } from './looks';

let engine: NullEngine;
let scene: Scene;
const TOWN = townLayout(5);
const SAND_X = -(RINGS.spine + RINGS.sand[1] + 20);
beforeEach(() => {
	engine = new NullEngine();
	scene = new Scene(engine);
	new FreeCamera('eye', new Vector3(SAND_X, 3, -40), scene);
});
afterEach(() => engine.dispose());

const EYE = { x: SAND_X, y: 3, z: -40 };
/** Ridden along the sand west of the town for a couple of seconds: the puffs drawn at the end. */
function ridden(over: Partial<Drive>, scouts: readonly Scout[] = [], trails = true) {
	const view = createDustView(scene, TOWN, CITY_LOOK, { lowPower: true, trails });
	const drive = { cls: 'cyclone', dead: false, vx: 0, vz: 40, ...over } as Drive;
	for (let ms = 0; ms <= 2000; ms += 20) {
		const rider = { position: { x: SAND_X, y: 0, z: (40 * ms) / 1000 }, facing: 0 };
		view.frame(drive, rider, scouts, 1, ms, EYE);
	}
	return view;
}

it('is one mesh, drawn only while there is dust, and none after a new run', () => {
	const view = ridden({});
	const [mesh] = view.meshes;
	expect(scene.meshes).toEqual([mesh]);
	expect(mesh!.isVisible).toBe(true);
	expect(mesh!.thinInstanceCount).toBeGreaterThan(5);
	view.reset();
	expect(mesh!.isVisible).toBe(false);
	view.frame(null, null, [], 1, 2020, EYE);
	expect(mesh!.isVisible).toBe(false);
});

it('raises none from a car, a Cyclone in the air, a dead one or one in armour (#3238)', () => {
	const kinds: Partial<Drive>[] = [
		{ cls: 'car' },
		{ air: true },
		{ dead: true },
		{ armour: { ...createArmour(), k: 1, up: true } }
	];
	for (const over of kinds) expect(ridden(over).meshes[0]!.isVisible).toBe(false);
});

it('raises it behind an Invid on the move, and none once it is down', () => {
	const at = { x: SAND_X, y: 0, z: 0 };
	const invid = (left: number) =>
		({
			id: 1,
			position: at,
			before: { position: at, heading: 0 },
			speed: 17,
			health: { left }
		}) as unknown as Scout;
	expect(ridden({ cls: 'car' }, [invid(3)]).meshes[0]!.isVisible).toBe(true);
	expect(ridden({ cls: 'car' }, [invid(0)]).meshes[0]!.isVisible).toBe(false);
});

it('raises it at the boots of an armour skidding on the sand, tails or none (#3372)', () => {
	const skids = { armour: { ...createArmour(), k: 1, up: true, skid: {} } };
	for (const trails of [true, false]) {
		expect(ridden(skids, [], trails).meshes[0]!.isVisible).toBe(true);
		expect(ridden({ ...skids, air: true }, [], trails).meshes[0]!.isVisible).toBe(false);
	}
	// Without the tails' toggle, wheels raise none.
	const view = ridden({}, [], false);
	expect(view.meshes[0]!.isVisible).toBe(false);
	const street = TOWN.streets.find((s) => s.axis === 'x')!;
	const dirtSide = TOWN.streets.find((s) => s.paved === null)!;
	expect(view.paved({ x: (street.from + street.to) / 2, y: 0, z: street.at })).toBe(true);
	expect(view.paved({ x: street.from + 1, y: 0, z: street.at })).toBe(false);
	expect(view.paved({ x: street.to - 1, y: 0, z: street.at })).toBe(false);
	expect(
		view.paved(
			dirtSide.axis === 'x'
				? { x: (dirtSide.from + dirtSide.to) / 2, y: 0, z: dirtSide.at }
				: { x: dirtSide.at, y: 0, z: (dirtSide.from + dirtSide.to) / 2 }
		)
	).toBe(false);
	expect(view.paved(EYE)).toBe(false);
});

it('fans off the side of a Cyclone sliding round, bigger than its tail, and marks the road (#3587)', () => {
	const widest = (over: Partial<Drive>) => {
		const view = createDustView(scene, TOWN, CITY_LOOK, {
			lowPower: true,
			trails: true,
			marks: true
		});
		const drive = { cls: 'cyclone', dead: false, vx: 0, vz: 15, ...over } as Drive;
		for (let ms = 0; ms <= 600; ms += 20) {
			const rider = { position: { x: SAND_X, y: 0, z: (15 * ms) / 1000 }, facing: Math.PI / 2 };
			view.frame(drive, rider, [], 1, ms, EYE);
		}
		return { puffs: view.meshes[0]!.thinInstanceCount, meshes: view.meshes.length };
	};
	const [rides, slides] = [widest({}), widest({ slide: { side: 1, left: 1 } })];
	expect(slides.meshes).toBe(2);
	expect(slides.puffs).toBeGreaterThan(rides.puffs);
});

it('kicks up a small puff of dust at the feet on a jump landing, even on a paved street (#3695)', () => {
	const street = TOWN.streets.find((s) => s.axis === 'x')!;
	const feet = { x: (street.from + street.to) / 2, y: 0, z: street.at };
	const eye = { x: feet.x, y: 2, z: feet.z - 5 };
	const view = createDustView(scene, TOWN, CITY_LOOK, { lowPower: false, trails: false });
	view.land(feet, 0.35, 1000);
	view.frame(null, null, [], 1, 1050, eye);
	expect(view.meshes[0]!.isVisible).toBe(true);
	expect(view.meshes[0]!.thinInstanceCount).toBeGreaterThanOrEqual(4);
	// Fades out cleanly.
	view.frame(null, null, [], 1, 2500, eye);
	expect(view.meshes[0]!.isVisible).toBe(false);
});

it('is raised by a Cyclone that rolls on with nobody on it, where it is handed one (#4065)', () => {
	const cls = () => 'cyclone' as const;
	const drawn = (over: Partial<MovedCar>, clsOf: (id: number) => 'cyclone' | 'car' = cls) => {
		const view = createDustView(scene, TOWN, CITY_LOOK, { lowPower: true });
		for (let ms = 0; ms <= 2000; ms += 20) {
			const at = { x: SAND_X, y: 0, z: (40 * ms) / 1000, heading: 0 };
			const car = { id: 3, ...at, health: 3, dead: false, vx: 0, vz: 40, ...over } as MovedCar;
			view.frame(null, null, [], 1, ms, EYE, { loose: looseBikes([car], clsOf) });
		}
		return view.meshes[0]!.isVisible;
	};
	expect(drawn({ loose: 'running' })).toBe(true);
	expect(drawn({ loose: 'off' })).toBe(true);
	expect(drawn({})).toBe(false);
	expect(drawn({ loose: 'running', dead: true })).toBe(false);
	expect(drawn({ loose: 'running', vy: -1 })).toBe(false);
	expect(drawn({ loose: 'running' }, () => 'car')).toBe(false);
});

it('is thrown up thick behind the Cyclone on the staged ride, the Invid after it and all (#4337)', () => {
	/** How much of it is to be seen from ahead, the Invid behind, the eye on it or off along the sand: every puff's own opacity, summed. */
	const seen = (ride: boolean, looking = true) => {
		const camera = scene.activeCamera as FreeCamera;
		camera.rotation.y = looking ? Math.PI : Math.PI / 2;
		const view = createDustView(scene, TOWN, CITY_LOOK, { lowPower: false });
		const drive = { cls: 'cyclone', dead: false, vx: 0, vz: 18 } as Drive;
		const invid = (z: number) => {
			const position = { x: SAND_X, y: 0, z };
			const before = { position, heading: 0 };
			return { id: 1, position, before, speed: 0, health: { left: 3 } } as unknown as Scout;
		};
		for (let ms = 0; ms <= 1500; ms += 20) {
			const z = (18 * ms) / 1000;
			const rider = { position: { x: SAND_X, y: 0, z }, facing: 0 };
			const eye = { x: SAND_X + 2, y: 2, z: z + 8 };
			camera.position.set(eye.x, eye.y, eye.z);
			camera.getViewMatrix(true);
			view.frame(drive, rider, [invid(z - 14)], 1, ms, eye, { ride });
		}
		const mesh = view.meshes[0]!;
		const puff = mesh._thinInstanceDataStorage.matrixData!;
		return Array.from(
			{ length: mesh.thinInstanceCount },
			(_, i) => puff[i * SPRITE_STRIDE + 4]!
		).reduce((a, b) => a + b, 0);
	};
	expect(seen(true)).toBeGreaterThan(2.5 * seen(false));
	// Nothing to keep in sight: all of it.
	expect(seen(true, false)).toBeGreaterThan(1.5 * seen(true));
});
