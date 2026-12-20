// The Destroid's cutscene hatch (#2157): the deck, rims, doors and edges sit
// directly under and around the Destroid while it rises and fires, so they must
// receive the city's cast shadows through the shadow rig.
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import type { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { Scene } from '@babylonjs/core/scene';
import { describe, expect, it, vi } from 'vitest';
import { createStrikeView } from './strikeView';

const rig = vi.hoisted(() => ({
	received: [] as { material: ShaderMaterial; kind: 'city' | 'prop' }[]
}));

vi.mock('./shadowRig', () => ({
	rigOf: () => ({
		mode: 'full',
		castReach: () => 600,
		cast: () => {},
		receive: (material: ShaderMaterial, kind: 'city' | 'prop') => {
			rig.received.push({ material, kind });
		}
	})
}));

vi.mock('./kitView', async (actual) => {
	const mod = await actual<typeof import('./kitView')>();
	return {
		...mod,
		loadKit: () => new Promise(() => {})
	};
});

describe('Destroid hatch receives city shadows (#2157)', () => {
	it('wires the hatch deck, rims, doors and edges to the shadow rig', () => {
		rig.received.length = 0;
		const scene = new Scene(new NullEngine());
		const view = createStrikeView(scene);
		view.frame({
			eye: { x: 0, y: 12, z: -20 },
			ms: 0,
			beacons: [],
			lamp: null,
			destroid: null,
			rounds: [],
			marks: [],
			hatch: {
				at: { x: 0, y: 0, z: 0 },
				yaw: 0,
				open: 1,
				deck: 0,
				shaft: {
					corners: [
						[-10, -10],
						[10, -10],
						[10, 10],
						[-10, 10]
					],
					top: 0,
					foot: -20,
					floored: false
				}
			}
		});

		const receivedMaterials = new Set(rig.received.map((r) => r.material));
		expect(receivedMaterials.size).toBeGreaterThan(0);

		const hatchSurfaces = scene.meshes.filter((m) =>
			/^Strike: hatch (deck|rim|door|edge)/.test(m.name)
		);
		expect(hatchSurfaces.length).toBeGreaterThanOrEqual(9);
		for (const mesh of hatchSurfaces) {
			expect(
				receivedMaterials.has(mesh.material as ShaderMaterial),
				`${mesh.name} should use a shadow-receiving material`
			).toBe(true);
		}

		view.dispose();
		scene.dispose();
	});
});
