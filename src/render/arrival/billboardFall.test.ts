/**
 * The Miss Macross board and posters on the real arrival city (#2542): each
 * piece goes with its own building when it falls, comes back on a new run, and
 * stays hidden while the arrival hides the whole city.
 */
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { missMacross } from '../../core/city/billboard';
import { RuinSim } from '../../core/city/ruinSim';
import { defaultGrazeTuning } from '../../core/collision/graze';
import { loadArrivalCity, type ArrivalCity } from './index';

describe('the Miss Macross billboard when its building falls (#2542)', () => {
	let scene: Scene;
	let city: ArrivalCity;
	beforeAll(() => {
		const ctx = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
		vi.stubGlobal(
			'OffscreenCanvas',
			class {
				getContext() {
					return ctx;
				}
			}
		);
		scene = new Scene(new NullEngine());
		city = loadArrivalCity(scene, '?cityseed=3', { lowPower: false, graze: defaultGrazeTuning });
		city.show(true);
	});
	afterAll(() => {
		scene.dispose();
		vi.unstubAllGlobals();
	});

	const pieces = () => scene.meshes.filter((m) => m.name.startsWith('Miss Macross billboard'));
	const drawn = () => pieces().filter((m) => m.isEnabled() && m.isVisible).length;
	const frame = () => scene.onBeforeRenderObservable.notifyObservers(scene);

	it('draws it while the city stands, drops the board with its building, and not with the arrival hiding the city', () => {
		const layout = city.city.layout;
		const placed = missMacross(layout);
		const home = placed.billboard!.building;
		const b = layout.buildings[home]!;
		const total = drawn();
		expect(total).toBeGreaterThan(0);

		// Bring the board's building down as a run does: missiles, then the clock on.
		const rules = new RuinSim(city.city.sim);
		const at = { x: (b.lot.x0 + b.lot.x1) / 2, y: 3, z: (b.lot.z0 + b.lot.z1) / 2 };
		for (let i = 0; i < 400; i++) rules.ruins.hit('missile', at, 0, 1, 0, 20);
		for (let t = 0; t < 120; t += 0.5) rules.ruins.step(t);
		expect(rules.ruins.fallenIds()).toContain(home);
		city.city.ruins!.step(rules.state, undefined, 120_000);

		frame();
		const afterFall = drawn();
		expect(afterFall).toBeLessThan(total);
		// Pieces on other buildings stay, unless the board's building had them all.
		if (placed.posters.some((p) => p.building !== home)) expect(afterFall).toBeGreaterThan(0);

		// A new run: it all comes back.
		city.city.ruins!.reset();
		frame();
		expect(drawn()).toBe(total);

		// The arrival hides the city (Restart pass): nothing of it is drawn, frame after frame.
		city.show(false);
		frame();
		frame();
		expect(drawn()).toBe(0);
		city.show(true);
		frame();
		expect(drawn()).toBe(total);
	});
});
