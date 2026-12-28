// Everything made for an Earth run can be ready, so its loading card never waits out its
// cap (#3094, #3412). All of the place at once: a new view is covered without a test of its own.
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { BaseTexture } from '@babylonjs/core/Materials/Textures/baseTexture';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, expect, it, vi } from 'vitest';
import { defaultGrazeTuning } from '../../core/collision/graze';
import { biomeReady } from '../biomeReady';
import { BACKDROP_SETTLED, CITY_PROPS_SETTLED } from '../settle';
import { blankCanvases, compileAsWebGL } from '../webglReady.checks';
import { loadCityBiome } from './biome';

afterEach(() => {
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

it('says ready well inside the cap, with everything Earth makes at load in the scene', async () => {
	// A canvas that takes any drawing: Node has none.
	const pen: unknown = new Proxy(() => pen, {
		get: (_, key) => (key === Symbol.toPrimitive ? () => 0 : pen),
		set: () => true
	});
	vi.stubGlobal(
		'OffscreenCanvas',
		class {
			constructor(
				readonly width: number,
				readonly height: number
			) {}
			getContext = () => pen;
		}
	);
	const engine = new NullEngine();
	const refused = compileAsWebGL(engine);
	blankCanvases(engine);
	// Files never arrive here; the settle flags wait for those. A canvas has to be uploaded.
	const real = BaseTexture.prototype.isReady;
	vi.spyOn(BaseTexture.prototype, 'isReady').mockImplementation(function (this: BaseTexture) {
		return this instanceof DynamicTexture ? real.call(this) : true;
	});
	const scene = new Scene(engine);
	new FreeCamera('eye', new Vector3(0, 2, 0), scene);
	loadCityBiome(scene, '?biome=earth&cityseed=5', { lowPower: false, graze: defaultGrazeTuning });
	expect(scene.getMeshByName('Invid thrust'), 'not Earth').toBeTruthy();

	let answer: boolean | null = null;
	void biomeReady(scene, {
		city: true,
		precompile: true,
		capMs: 8000,
		target: { [BACKDROP_SETTLED]: true, [CITY_PROPS_SETTLED]: true }
	}).then((a) => (answer = a));
	while (answer === null) {
		// Drawn, not only told so: a draw leaves the engine in the eye's pass, as the wait finds it.
		scene.render();
		await new Promise((r) => setTimeout(r, 0));
	}
	expect({ answer, refused: [...refused] }).toEqual({ answer: true, refused: [] });
	scene.dispose();
	engine.dispose();
}, 30_000);
