// Multi-Enforcer and multi-Battloid view pooling for Earth endless waves (#4360).
import { readFileSync } from 'node:fs';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { Scene } from '@babylonjs/core/scene';
import { describe, expect, it } from 'vitest';
import { loadInBabylon } from '../../../tools/assets/babylon';
import { enforcerAt, FRESH, muzzleOf } from '../../core/earth/enforcer';
import { beamLine } from '../../core/earth/enforcerBeam';
import { royalAt } from '../../core/earth/royal';
import { launched } from '../../core/earth/royalSwarm';
import { townOf } from '../../core/earth/scout.checks';
import { ENFORCER_URL, loadEnforcer } from './enforcerModel';
import { createEnforcerView } from './enforcerView';
import { loadRoyal, ROYAL_URL } from './royalModel';
import { createRoyalView } from './royalView';

const { world } = townOf(5);

describe('Earth endless multi-heavy views (#4360)', () => {
	it('pre-allocates two Enforcers and draws both beams when two fire at once', async () => {
		await loadInBabylon(`public${ENFORCER_URL}`);
		const scene = new Scene(new NullEngine());
		const url = `data:;base64,${readFileSync(`public${ENFORCER_URL}`).toString('base64')}`;
		const view = createEnforcerView(scene, loadEnforcer(scene, url));
		await view.ready;
		const made = scene.meshes.length;
		const a0 = enforcerAt(world, { x: 60, z: -12 }, -Math.PI / 2, 10);
		const b0 = enforcerAt(world, { x: 60, z: 12 }, -Math.PI / 2, 11);
		const lineA = beamLine(world, muzzleOf(a0), { x: 20, y: 1.1, z: -12 });
		const lineB = beamLine(world, muzzleOf(b0), { x: 20, y: 1.1, z: 12 });
		const a = {
			...a0,
			enforcer: {
				...FRESH,
				phase: 'beam' as const,
				ms: 500,
				aim: { x: 20, y: 0, z: -12 },
				line: lineA
			}
		};
		const b = {
			...b0,
			enforcer: {
				...FRESH,
				phase: 'beam' as const,
				ms: 500,
				aim: { x: 20, y: 0, z: 12 },
				line: lineB
			}
		};
		view.frame([a, b], 1, 1000);
		view.frame([a, b], 1, 1016);
		const rods = scene.meshes.filter((m) => m.name === 'Invid Enforcer beam' && m.isEnabled());
		expect(rods).toHaveLength(12);
		expect(scene.meshes.length).toBe(made);
		view.dispose();
		scene.getEngine().dispose();
	});

	it('pre-allocates four black Battloids, recycles vanished corpses mid-wave, and renders 40+ simultaneous swarm missiles', async () => {
		const scene = new Scene(new NullEngine());
		const url = `data:;base64,${readFileSync(`public${ROYAL_URL}`).toString('base64')}`;
		const view = createRoyalView(scene, (paint) => loadRoyal(scene, paint, url));
		await view.ready;
		const made = scene.meshes.length;
		const blacks = [1, 2, 3, 4].map((id) =>
			royalAt(world, { x: -30, z: id * 10 }, 0, id, 6, 'black')
		);
		const swarm = Array.from({ length: 40 }, (_, k) =>
			launched(
				{
					id: `m${k}`,
					nth: k % 10,
					from: { x: -30, y: 10, z: 0 },
					at: { x: 0, y: 1, z: 0 },
					heading: 0
				},
				1 + (k % 4)
			)
		);
		view.frame(blacks, swarm, 1, 100);
		expect(scene.meshes.length).toBe(made);
		const bodiesMesh = scene.meshes.find((m) => m.name === 'Royal missile') as Mesh;
		expect(bodiesMesh.thinInstanceCount).toBe(40);
		// Kill all 4 on the ground (flight cleared, as royal.ts does on landing) and let them vanish,
		// then bring 4 more black Battloids while the dead records stay in the wave list.
		const dead = blacks.map(({ flight: _f, ...s }) => {
			void _f;
			return {
				...s,
				position: { ...s.position, y: 0 },
				health: { ...s.health, left: 0 },
				fell: true as const
			};
		});
		let clock = 100;
		for (let t = 0; t < 120; t++) view.frame(dead, [], 1, (clock += 100));
		const nextFour = [5, 6, 7, 8].map((id) =>
			royalAt(world, { x: -40, z: id * 10 }, 0, id, 6, 'black')
		);
		view.frame([...dead, ...nextFour], [], 1, clock + 100);
		expect(scene.meshes.length).toBe(made);
		view.dispose();
		scene.getEngine().dispose();
	});
});
