import { afterEach, describe, expect, it, vi } from 'vitest';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Vector3 } from '@babylonjs/core/Maths/math';
import { Scene } from '@babylonjs/core/scene';
import { placeSupplies } from '../../core/city/supplies';
import { cityLayout } from '../../core/city/layout';
import { CITY_LOOK } from './looks';
import { loadKit, proceduralSource, type KitItems } from './kitView';
import { createSupplyView, SUPPLY_KITS } from './supplyView';

vi.mock('./kitView', async (original) => ({
	...(await original<typeof import('./kitView')>()),
	loadKit: vi.fn()
}));

const engines: NullEngine[] = [];
afterEach(() => {
	engines.splice(0).forEach((e) => e.dispose());
	vi.restoreAllMocks();
});

/** A view with its kits loaded (stand-in models), and the meshes it draws its crates with. */
async function setup() {
	const engine = new NullEngine();
	engines.push(engine);
	const scene = new Scene(engine);
	vi.mocked(loadKit).mockImplementation(async (s, id) => {
		const source = proceduralSource(s, `source ${id}`, {
			positions: new Float32Array([0, 0, 0, 0.2, 0, 0, 0, 0.45, 0]),
			indices: new Uint32Array([0, 1, 2]),
			colors: new Float32Array(12).fill(1)
		});
		return new Map([[`${id}/${id}`, source]]) as unknown as KitItems;
	});
	const view = createSupplyView(scene, CITY_LOOK);
	await new Promise((r) => setTimeout(r, 0));
	// Every mesh the supplies draw: the code models and the kits' instances.
	const drawn = () =>
		scene.meshes.filter(
			(m) => m.name.startsWith('Supplies') && m.isEnabled() && !m.name.includes('source')
		);
	return { view, drawn };
}

describe('the last crate of a run (#2525)', () => {
	const eye = new Vector3(0, 10, 0);
	const list = placeSupplies(cityLayout(1234), () => false, 1);
	const near = list.map((s) => ({ ...s, x: 0, y: 0, z: 0 }));

	for (const [name, gone] of [
		['an empty list', []],
		['a null list', null]
	] as const)
		it(`stops drawing every crate and its shadow when the run goes to ${name}`, async () => {
			expect(Object.keys(SUPPLY_KITS).length).toBeGreaterThan(0);
			const { view, drawn } = await setup();
			view.frame(near.slice(0, 1), eye);
			expect(drawn().length).toBeGreaterThan(0);
			view.frame(gone, eye);
			expect(drawn().map((m) => m.name)).toEqual([]);
		});
});
