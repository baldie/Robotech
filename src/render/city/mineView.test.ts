// The proximity mine (#4482) in mineView, from the real baked GLB.
import { readFileSync } from 'node:fs';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Matrix, Vector3 } from '@babylonjs/core/Maths/math';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { Scene } from '@babylonjs/core/scene';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { loadInBabylon } from '../../../tools/assets/babylon';
import { MINE } from '../../core/earth/mines';
import { add, cross, length, scale, sub, type Vec3 } from '../../core/math';
import { HAND_POSE } from '../../core/onfoot/pilotRig';
import { auditShadows } from '../shadowPolicy';
import { loadMine, MINE_GLASS, MINE_GRIP, MINE_LAMP, MINE_URL, type MineFile } from './mineModel';
import { createMineView, litGlass, MINE_LIGHT, type MineView } from './mineView';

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

describe('the proximity mine (#4482)', () => {
	it('lies on the ground, as long as MINE.across, light enough for 16', () => {
		const ys = points().map((p) => p.y);
		const xs = points().map((p) => p.x);
		expect(Math.min(...ys)).toBeCloseTo(0, 3);
		expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(MINE.across, 2);
		expect(file.body.indices.length / 3).toBeLessThan(1500);
		expect(mesh('Mines').getTotalIndices()).toBe(file.body.indices.length);
		expect(auditShadows(scene)).toEqual([]);
	});

	/** The triangles looking straight up, over `y`: their middles and areas. */
	const upward = (y: number) => {
		const p = points();
		const { indices } = file.body;
		return Array.from({ length: indices.length / 3 }, (_, i) => {
			const [a, b, c] = [0, 1, 2].map((k) => p[indices[i * 3 + k]!]!) as [Vec3, Vec3, Vec3];
			const n = cross(sub(b, a), sub(c, a));
			return {
				at: scale(add(add(a, b), c), 1 / 3),
				area: length(n) / 2,
				up: Math.abs(n.y) / length(n)
			};
		}).filter((t) => t.up > 0.99 && t.at.y > y);
	};

	it('has one plain pane of glass at MINE_LAMP, just under its rim, with no digits on it', () => {
		const top = Math.max(...points().map((p) => p.y));
		expect(top - MINE_LAMP.y).toBeGreaterThan(0.0005);
		expect(top - MINE_LAMP.y).toBeLessThan(0.003);
		const { long, wide } = MINE_GLASS;
		const inside = (p: Vec3) =>
			Math.abs(p.x - MINE_LAMP.x) < long / 2 - 0.001 &&
			Math.abs(p.z - MINE_LAMP.z) < wide / 2 - 0.001;
		// A raised digit would put corners in the middle of the pane, or anything over it.
		expect(points().filter((p) => p.y > MINE_LAMP.y - 0.002 && inside(p))).toEqual([]);
		const pane = upward(MINE_LAMP.y - 0.001).filter((t) => Math.abs(t.at.y - MINE_LAMP.y) < 3e-4);
		const area = pane.reduce((sum, t) => sum + t.area, 0);
		expect(area / (long * wide)).toBeGreaterThan(0.9);
		expect(area / (long * wide)).toBeLessThan(1.02);
	});

	it("has something for the fist at MINE_GRIP: its display's frame, from side to side", () => {
		const frame = points().filter((p) => p.y > MINE_GRIP.y);
		const xs = frame.map((p) => p.x);
		const zs = frame.map((p) => p.z);
		// The frame runs on past a glove's width, both ways, and is no wider than one closes on.
		expect(Math.min(...xs)).toBeLessThan(MINE_GRIP.x - 0.045);
		expect(Math.max(...xs)).toBeGreaterThan(MINE_GRIP.x + 0.045);
		expect(Math.min(...zs)).toBeLessThan(MINE_GRIP.z - 0.01);
		expect(Math.max(...zs)).toBeGreaterThan(MINE_GRIP.z + 0.01);
		expect(Math.max(...zs) - Math.min(...zs)).toBeLessThan(0.045);
		expect(HAND_POSE.mine.grip).toBe(MINE_GRIP.y);
	});

	it.each([0, 1, -2.4])('hangs under the fist, facing %s, and never under the floor', (facing) => {
		const by = { x: 3, y: 1, z: -2, facing };
		const grip = { x: 3.2, y: 1.8, z: -2.1 };
		view.frame([view.carried({ ...by, grip })], by);
		const at = placed('Mines', 0, new Vector3(MINE_GRIP.x, MINE_GRIP.y, MINE_GRIP.z));
		expect(Vector3.Distance(at, new Vector3(grip.x, grip.y, grip.z))).toBeLessThan(1e-4);
		// The side its display reads from, -z in its own frame, to the pilot's right.
		const out = placed('Mines', 0, new Vector3(0, 0, -1)).subtract(placed('Mines', 0));
		expect(out.x).toBeCloseTo(Math.cos(facing), 4);
		expect(out.z).toBeCloseTo(-Math.sin(facing), 4);
		expect(view.carried({ ...by, grip: { ...grip, y: 1.05 } }).y).toBe(1);
	});

	it('lights only an armed one, on its display, and no smaller on screen from far off', () => {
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
		expect(wide).toBeCloseTo((MINE_LIGHT.size * 90) / MINE_LIGHT.holds, 2);
		expect(mesh('Mines: glow').thinInstanceCount).toBe(1);
		// Its glow is on the line from there to the eye, clear of the mine's own length.
		const glow = placed('Mines: glow', 0);
		const eye = new Vector3(5, 0, 90);
		expect(Vector3.Distance(glow, seat)).toBeCloseTo(MINE_LIGHT.ahead, 4);
		expect(MINE_LIGHT.ahead).toBeGreaterThan(MINE.across / 2);
		expect(Vector3.Distance(glow, eye) + MINE_LIGHT.ahead).toBeCloseTo(
			Vector3.Distance(seat, eye),
			3
		);
		view.frame([{ x: 0, y: 0, z: 0, yaw }], { x: 0, y: 1, z: 0 });
		expect(mesh('Mines: lights').isEnabled()).toBe(false);
		expect(mesh('Mines: glow').isEnabled()).toBe(false);
	});

	it("lights the glass's own shape near by, a hair over it and under no rim", () => {
		const { long, wide } = MINE_GLASS;
		expect(litGlass(1)).toEqual({ x: long, y: MINE_LIGHT.thick, z: wide });
		expect(litGlass(MINE_LIGHT.holds).y).toBeCloseTo(MINE_LIGHT.size, 9);
		const top = Math.max(...points().map((p) => p.y));
		expect(MINE_LAMP.y + MINE_LIGHT.thick / 2).toBeGreaterThan(top);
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
