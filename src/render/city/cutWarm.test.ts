// The door cut and a raid's first hole compile nothing in play (#3026): a browser that
// links a shader the moment it is asked for (Firefox) froze for seconds at the first door.
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { BaseTexture } from '@babylonjs/core/Materials/Textures/baseTexture';
import { Vector3 } from '@babylonjs/core/Maths/math';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { breachCut } from '../arrival/index';
import { wallBreach } from '../../core/arrival/wall';
import { cityLayout } from '../../core/city/layout';
import { townLayout } from '../../core/earth/town';
import { precompile } from '../precompile';
import { createCity, type CityView, type DoorCut } from './index';
import { CITY_LOOK } from './looks';

const layout = cityLayout(3);
const town = townLayout(5);

describe('the city’s cuts are compiled behind the card (#3026)', () => {
	let engine: NullEngine;
	let scene: Scene;
	let view: CityView;
	/** `place` in a scene of its own. */
	const stand = (place: typeof layout) => {
		engine = new NullEngine();
		scene = new Scene(engine);
		new FreeCamera('eye', new Vector3(0, 2, 0), scene);
		// The null engine never uploads a texture: call them in, so a material gets as far as its shader.
		vi.spyOn(BaseTexture.prototype, 'isReady').mockReturnValue(true);
		// As the game makes it (render/city/biome): buildings that fall, every inside seen into.
		view = createCity(scene, place, { lowPower: true, look: CITY_LOOK, ruins: true, see: true });
	};
	const clear = () => {
		scene.dispose();
		engine.dispose();
	};
	beforeEach(() => stand(layout));
	afterEach(() => {
		clear();
		vi.restoreAllMocks();
	});

	/** The shader programs the engine holds compiled now, by their source and defines. */
	const compiled = () =>
		Object.keys(
			(engine as unknown as { _compiledEffects: Record<string, unknown> })._compiledEffects
		);
	/** What `play` compiles once the card's readiness pass (render/biomeReady) is over. */
	async function compiledBy(play: () => void): Promise<string[]> {
		precompile(scene);
		await scene.whenReadyAsync();
		scene.render();
		const before = new Set(compiled());
		play();
		return compiled().filter((k) => !before.has(k));
	}
	const worn = (name: RegExp) =>
		new Set(scene.meshes.filter((m) => name.test(m.name)).map((m) => m.material?.name));

	it('the first open door', async () => {
		const door: DoorCut = { a: [0, 0], b: [2, 0], out: [0, 1], y0: 0, y1: 3 };
		const made = await compiledBy(() => view.doors!([door]));
		expect(made.length, 'shader programs compiled at the first door').toBe(0);
		// And so it is cut there and then, on every tile at once.
		expect(worn(/^City tile/)).toEqual(new Set(['City, a door open']));
	});

	it('a raid’s first hole in a hull with no cut yet', async () => {
		view.breaches!([]);
		const hole = breachCut(wallBreach(layout), false);
		const made = await compiledBy(() => view.breaches!([hole]));
		expect(made.length, 'shader programs compiled at the first hole').toBe(0);
		expect(worn(/^City hold$/)).toEqual(new Set(['City hold, its breaches cut']));
	});

	it('a house sinking by an open door, in the Earth town (#3562)', async () => {
		// Its ground wears its own material and it has no trams: only the tiles wear the city's.
		clear();
		stand(town);
		const door: DoorCut = { a: [0, 0], b: [2, 0], out: [0, 1], y0: 0, y1: 3 };
		const built = town.buildings.findIndex((b) => !b.prefab);
		precompile(scene);
		await scene.whenReadyAsync();
		view.doors!([door]);
		scene.render();
		// Babylon lets go of a shader nothing wears once the frame is over.
		await new Promise((done) => setTimeout(done, 5));
		engine.endFrame();
		const made = await compiledBy(() => {
			view.ruins!.sink(built);
			scene.render();
		});
		expect(made.length, 'shader programs compiled as the house sinks').toBe(0);
	});
});
