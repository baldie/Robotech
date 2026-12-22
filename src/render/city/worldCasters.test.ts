import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { Scene } from '@babylonjs/core/scene';
import { describe, expect, it } from 'vitest';
import { castShadow } from '../shadowPolicy';
import { gatherWorldCasters } from './worldCasters';

describe('world casters in the city rig (#1650)', () => {
	it('takes the shown ones nearest first, under the budget, and none hidden', () => {
		const scene = new Scene(new NullEngine());
		const at = (name: string, x: number) => {
			const m = CreateBox(name, { size: 1 }, scene);
			m.position.x = x;
			m.computeWorldMatrix(true);
			return m;
		};
		const far = at('far', 50);
		const near = at('near', 5);
		const off = at('off', 1);
		off.setEnabled(false);
		castShadow(scene, [far, near, off]);
		const out = gatherWorldCasters(scene, { x: 0, y: 0, z: 0 }, 1e6, []);
		expect(out.map((m) => m.name)).toEqual(['near', 'far']);
		// A box is 12 triangles: the budget takes one.
		expect(gatherWorldCasters(scene, { x: 0, y: 0, z: 0 }, 12, []).map((m) => m.name)).toEqual([
			'near'
		]);
		expect(gatherWorldCasters(scene, { x: 0, y: 0, z: 0 }, 1e6, [], (m) => m !== near)).toEqual([
			far
		]);
	});
});
