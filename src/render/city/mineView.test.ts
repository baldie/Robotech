// The proximity mine (#3823) in mineView, from the real baked GLB.
import { readFileSync } from 'node:fs';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Matrix, Vector3 } from '@babylonjs/core/Maths/math';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { Scene } from '@babylonjs/core/scene';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { loadInBabylon } from '../../../tools/assets/babylon';
import { MINE } from '../../core/earth/mines';
import { auditShadows } from '../shadowPolicy';
import { loadMine, MINE_GRIP, MINE_LAMP, MINE_URL, type MineFile } from './mineModel';
import { createMineView, MINE_LIGHT, type MineView } from './mineView';

vi.mock('@babylonjs/core/Loading/sceneLoader', async (original) => {
	const real = await original<typeof import('@babylonjs/core/Loading/sceneLoader')>();
	return {
		...real,
		LoadAssetContainerAsync: (url: string, scene: Scene, options: object) =>
			real.LoadAssetContainerAsync(
				`data:;base64,${readFileSync(`public${url}`).toString('base64')}`,
				scene,
				{ ...options, pluginExtension: '.glb' }
			)
	};
});

let scene: Scene;
let file: MineFile;
let view: MineView;
const mesh = (name: string) => scene.getMeshByName(name) as Mesh;
type Sent = { readonly _thinInstanceDataStorage: { readonly matrixData: Float32Array } };
/** Where instance `k` of `name`, as sent to the GPU, puts a point of its own. */
const placed = (name: string, k: number, p = Vector3.Zero()) =>
	Vector3.TransformCoordinates(
		p,
		Matrix.FromArray((mesh(name) as unknown as Sent)._thinInstanceDataStorage.matrixData, k * 16)
	);
const points = () => {
	const p = file.body.positions;
	return Array.from({ length: p.length / 3 }, (_, i) => ({
		x: p[i * 3]!,
		y: p[i * 3 + 1]!,
		z: p[i * 3 + 2]!
	}));
};

beforeAll(async () => {
	await loadInBabylon(`public${MINE_URL}`);
	scene = new Scene(new NullEngine());
	new FreeCamera('eye', new Vector3(0, 1.5, -4), scene);
	file = await loadMine(scene);
	view = createMineView(scene);
	await view.ready;
});
afterAll(() => scene.getEngine().dispose());

describe('the proximity mine (#3823)', () => {
	it('lies on the ground, as long as MINE.across, light enough for 16', () => {
		const ys = points().map((p) => p.y);
		const xs = points().map((p) => p.x);
		expect(Math.min(...ys)).toBeCloseTo(0, 3);
		expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(MINE.across, 2);
		expect(file.body.indices.length / 3).toBeLessThan(1500);
		expect(mesh('Mines').getTotalIndices()).toBe(file.body.indices.length);
		expect(auditShadows(scene)).toEqual([]);
	});

	it('is shaded round along its sticks, not in facets', () => {
		// The upper sticks' tops, at both edges of a facet: normals that lean, and differ.
		const { positions: p, normals: n, indices } = file.body;
		let round = 0;
		for (let i = 0; i < indices.length; i += 3) {
			const [a, b, c] = [indices[i]! * 3, indices[i + 1]! * 3, indices[i + 2]! * 3];
			const long = Math.max(Math.abs(p[a]! - p[b]!), Math.abs(p[b]! - p[c]!));
			if (long < 0.25) continue;
			const alike = (u: number, v: number) =>
				n[u]! * n[v]! + n[u + 1]! * n[v + 1]! + n[u + 2]! * n[v + 2]! > 0.999;
			if (!(alike(a, b) && alike(b, c))) round++;
		}
		// Two triangles to each of a stick's facets, four sticks of ten facets or more.
		expect(round).toBeGreaterThan(80 - 1);
	});

	it('has its loop at MINE_GRIP and its lamp seat at MINE_LAMP', () => {
		const top = Math.max(...points().map((p) => p.y));
		expect(top - MINE_GRIP.y).toBeGreaterThan(0);
		expect(top - MINE_GRIP.y).toBeLessThan(0.005);
		const seat = points().filter(
			(p) => Math.hypot(p.x - MINE_LAMP.x, p.z - MINE_LAMP.z) < 0.018 && p.y > MINE_LAMP.y - 0.001
		);
		expect(seat.length).toBeGreaterThan(5);
		expect(Math.max(...seat.map((p) => p.y))).toBeCloseTo(MINE_LAMP.y, 3);
	});

	it.each([0, 1, -2.4])(
		'hangs by its loop from the fist, facing %s, and never under the floor',
		(facing) => {
			const by = { x: 3, y: 1, z: -2, facing };
			const grip = { x: 3.2, y: 1.8, z: -2.1 };
			view.frame([view.carried({ ...by, grip })], by);
			const at = placed('Mines', 0, new Vector3(MINE_GRIP.x, MINE_GRIP.y, MINE_GRIP.z));
			expect(Vector3.Distance(at, new Vector3(grip.x, grip.y, grip.z))).toBeLessThan(1e-4);
			// Its keypad, toward -z in its own frame, to the pilot's right.
			const out = placed('Mines', 0, new Vector3(0, 0, -1)).subtract(placed('Mines', 0));
			expect(out.x).toBeCloseTo(Math.cos(facing), 4);
			expect(out.z).toBeCloseTo(-Math.sin(facing), 4);
			expect(view.carried({ ...by, grip: { ...grip, y: 1.05 } }).y).toBe(1);
		}
	);

	it('lights only an armed one, on its lamp seat, and no smaller on screen from far off', () => {
		const yaw = 0.7;
		view.frame(
			[
				{ x: 0, y: 0, z: 0, yaw },
				{ x: 5, y: 0, z: 0, yaw, lit: true }
			],
			{ x: 5, y: 0, z: 90 }
		);
		expect(mesh('Mines').thinInstanceCount).toBe(2);
		expect(mesh('Mines: lights').thinInstanceCount).toBe(1);
		const seat = placed('Mines', 1, new Vector3(MINE_LAMP.x, MINE_LAMP.y, MINE_LAMP.z));
		expect(Vector3.Distance(placed('Mines: lights', 0), seat)).toBeLessThan(1e-4);
		const wide = Vector3.Distance(
			placed('Mines: lights', 0, new Vector3(0, 1, 0)),
			placed('Mines: lights', 0)
		);
		expect(wide).toBeCloseTo((MINE_LIGHT.size * 90) / MINE_LIGHT.holds, 3);
		expect(mesh('Mines: glow').thinInstanceCount).toBe(1);
		expect(Vector3.Distance(placed('Mines: glow', 0), seat)).toBeLessThan(1e-4);
		view.frame([{ x: 0, y: 0, z: 0, yaw }], { x: 0, y: 1, z: 0 });
		expect(mesh('Mines: lights').isEnabled()).toBe(false);
		expect(mesh('Mines: glow').isEnabled()).toBe(false);
	});

	it('leaves the stand-in when the file fails', async () => {
		const said = vi.spyOn(console, 'error').mockImplementation(() => undefined);
		const other = new Scene(scene.getEngine());
		const plain = createMineView(other, () => Promise.reject(new Error('offline')));
		await plain.ready;
		expect((other.getMeshByName('Mines') as Mesh).getTotalIndices()).toBe(36);
		expect(said).toHaveBeenCalledOnce();
		plain.dispose();
		other.dispose();
		said.mockRestore();
	});
});
