// The protoculture canister (#3244) in cellView, from the real baked GLB.
import { readFileSync } from 'node:fs';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Vector3 } from '@babylonjs/core/Maths/math';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { Scene } from '@babylonjs/core/scene';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { loadInBabylon } from '../../../tools/assets/babylon';
import { DECOY, type ThrownCell } from '../../core/earth/decoy';
import { auditShadows } from '../shadowPolicy';
import { applyCanisterPart, CANISTER_URL, loadCanister, type CanisterFile } from './canisterModel';
import { CELL_SIZE, createCellView } from './cellView';

const asked = vi.hoisted(() => ({ options: [] as object[] }));

vi.mock('@babylonjs/core/Loading/sceneLoader', async (original) => {
	const real = await original<typeof import('@babylonjs/core/Loading/sceneLoader')>();
	return {
		...real,
		LoadAssetContainerAsync: (url: string, scene: Scene, options: object) => {
			asked.options.push(options);
			return real.LoadAssetContainerAsync(
				`data:;base64,${readFileSync(`public${url}`).toString('base64')}`,
				scene,
				{ ...options, pluginExtension: '.glb' }
			);
		}
	};
});

let scene: Scene;
let canister: CanisterFile;

beforeAll(async () => {
	await loadInBabylon(`public${CANISTER_URL}`);
	scene = new Scene(new NullEngine());
	new FreeCamera('eye', new Vector3(0, 1.5, -4), scene);
	canister = await loadCanister(scene);
});

afterAll(() => {
	scene.getEngine().dispose();
});

describe('the protoculture canister (#3244)', () => {
	it('stands at CELL_SIZE.tall from y = 0, keeps the drum proportions, and separates the glowing band', () => {
		const { body, band } = canister;
		let minX = Infinity;
		let maxX = -Infinity;
		let minY = Infinity;
		let maxY = -Infinity;
		let minZ = Infinity;
		let maxZ = -Infinity;
		for (let i = 0; i < body.positions.length; i += 3) {
			const x = body.positions[i]!;
			const y = body.positions[i + 1]!;
			const z = body.positions[i + 2]!;
			if (x < minX) minX = x;
			if (x > maxX) maxX = x;
			if (y < minY) minY = y;
			if (y > maxY) maxY = y;
			if (z < minZ) minZ = z;
			if (z > maxZ) maxZ = z;
		}
		expect(minY).toBeCloseTo(0, 3);
		expect(maxY).toBeCloseTo(CELL_SIZE.tall, 3);
		expect(maxX - minX).toBeCloseTo(0.089, 2);
		expect(maxZ - minZ).toBeCloseTo(0.089, 2);
		// Lean enough for 32 canisters drawn at once.
		expect(body.indices.length / 3 + band.indices.length / 3).toBeLessThan(1000);
		expect(band.indices.length / 3).toBeGreaterThan(20);
		expect(canister.bandMidY).toBeGreaterThan(CELL_SIZE.tall * 0.7);
		expect(canister.bandMidY).toBeLessThan(CELL_SIZE.tall * 0.95);
	});

	it('loads its paint as display values, so the sealed band is rose-pink and not crimson', () => {
		expect(asked.options[0]).toMatchObject({
			pluginOptions: { gltf: { useSRGBBuffers: false } }
		});
		// Still marked as display colour, so the drum's PBR converts it.
		expect(canister.map.gammaSpace).toBe(true);
	});

	it('faces outward in Babylon left-handed winding with smooth curved normals', () => {
		const { positions: p, normals: n, indices: idx } = canister.body;
		let outward = 0;
		let inward = 0;
		let smooth = 0;
		for (let i = 0; i < idx.length; i += 3) {
			const a = idx[i]! * 3;
			const b = idx[i + 1]! * 3;
			const c = idx[i + 2]! * 3;
			const e1x = p[b]! - p[a]!;
			const e1y = p[b + 1]! - p[a + 1]!;
			const e1z = p[b + 2]! - p[a + 2]!;
			const e2x = p[c]! - p[a]!;
			const e2y = p[c + 1]! - p[a + 1]!;
			const e2z = p[c + 2]! - p[a + 2]!;
			const fx = e1y * e2z - e1z * e2y;
			const fy = e1z * e2x - e1x * e2z;
			const fz = e1x * e2y - e1y * e2x;
			const nx = n[a]! + n[b]! + n[c]!;
			const ny = n[a + 1]! + n[b + 1]! + n[c + 1]!;
			const nz = n[a + 2]! + n[b + 2]! + n[c + 2]!;
			// Babylon left-handed front faces have cross_RH(e1, e2) . n < 0 (same as CreateCylinder).
			if (fx * nx + fy * ny + fz * nz < 0) outward++;
			else inward++;
			if (n[a] !== n[b] || n[a + 2] !== n[b + 2]) smooth++;
		}
		expect(inward).toBe(0);
		expect(outward).toBe(idx.length / 3);
		expect(smooth).toBeGreaterThan(200);
	});

	it('replaces the stand-in in cellView with the same draw counts across sealed, calling and spent states', async () => {
		const viewScene = new Scene(new NullEngine());
		new FreeCamera('eye', new Vector3(0, 1.5, -4), viewScene);
		const view = createCellView(viewScene);
		await view.ready;
		const body = viewScene.getMeshByName('Cells') as Mesh;
		const ring = viewScene.getMeshByName('Cells: bands') as Mesh;
		const bright = viewScene.getMeshByName('Cells: cracked bands') as Mesh;
		expect(body.getTotalIndices()).toBe(canister.body.indices.length);
		expect(ring.getTotalIndices()).toBe(canister.band.indices.length);
		expect(bright.getTotalIndices()).toBe(canister.band.indices.length);

		const at = { x: 0, y: 0, z: 0 };
		const calling: ThrownCell = { id: 1, at, before: at, yaw: 0, thrownAt: 0, crackedAt: 1000 };
		const spent: ThrownCell = { id: 2, at, before: at, yaw: 0, thrownAt: 0, crackedAt: 1000 };
		view.frame(
			[
				{ ...at, yaw: 0 },
				view.thrown(calling, 2000, 1),
				view.thrown(spent, 1000 + DECOY.callMs, 1)
			],
			{ x: 0, y: 1.5, z: -4 }
		);
		expect(body.thinInstanceCount).toBe(3);
		expect(ring.thinInstanceCount).toBe(1);
		expect(bright.thinInstanceCount).toBe(1);
		expect(auditShadows(viewScene)).toEqual([]);
		view.dispose();
		viewScene.getEngine().dispose();
	});

	it('strips stale vertex colour buffers when replacing a coloured stand-in mesh', () => {
		const mesh = new Mesh('stand-in', scene);
		mesh.setVerticesData('position', [0, 0, 0, 1, 0, 0, 0, 1, 0]);
		mesh.setVerticesData('color', [1, 0, 0, 1, 0, 1, 0, 1, 0, 0, 1, 1]);
		mesh.setIndices([0, 1, 2]);
		applyCanisterPart(mesh, canister.body);
		expect(mesh.isVerticesDataPresent('color')).toBe(false);
		expect(mesh.getTotalIndices()).toBe(canister.body.indices.length);
		mesh.dispose();
	});
});
