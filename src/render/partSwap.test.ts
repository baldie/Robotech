import { readFileSync } from 'node:fs';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader';
import { Matrix, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Scene } from '@babylonjs/core/scene';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Gait } from '../core/guardian/guardian';
import { defaultBattloidTuning, defaultGuardianTuning } from '../core/guardian/mode';
import './gltf';
import { BOOTS } from './newVeritech';
import { createPartSwap, isNewVeritech, stretchAt, SWAP_EASE, warmHidden } from './partSwap';
import { createTransformView, type TransformView } from './transform';

const STILL: Gait = { right: 0, left: 0, bob: 0 };

/** The committed models' skeletons, without a mesh to decode. */
async function rigOf(scene: Scene, model: string) {
	const dir = `public/assets/${model}/battloid/`;
	const g = JSON.parse(readFileSync(`${dir}scene.gltf`, 'utf8'));
	for (const n of g.nodes) delete n.mesh;
	for (const k of ['meshes', 'materials', 'textures', 'images', 'samplers']) delete g[k];
	g.extensionsRequired = [];
	g.extensionsUsed = [];
	const bin = readFileSync(`${dir}scene.bin`).toString('base64');
	g.buffers[0].uri = `data:application/octet-stream;base64,${bin}`;
	return LoadAssetContainerAsync(`data:${JSON.stringify(g)}`, scene, {
		pluginExtension: '.gltf'
	});
}

describe('the New Veritech on today’s clip (#4282)', () => {
	const engine = new NullEngine();
	const scene = new Scene(engine);
	let nodes: TransformNode[];
	let view: TransformView;
	beforeAll(async () => {
		const rig = await rigOf(scene, 'new-veritech');
		rig.addAllToScene();
		nodes = rig.transformNodes;
		view = createTransformView(rig.animationGroups)!;
	});
	afterAll(() => engine.dispose());

	const holders = () => nodes.filter((n) => /^New:[FB]:\w+$/.test(n.name));
	const shown = () =>
		holders()
			.filter((n) => n.isEnabled())
			.map((n) => n.name);
	/** Everything the eye would see move: which parts show, and where and how large. */
	const picture = () =>
		holders().map((n) => [
			n.isEnabled(),
			...n.scaling.asArray(),
			...n.position.asArray(),
			...(n.parent as TransformNode).position.asArray()
		]);

	it('is known by its parts, and today’s is not', async () => {
		expect(isNewVeritech(nodes)).toBe(true);
		const today = (await rigOf(scene, 'vermillion')).transformNodes;
		expect(isNewVeritech(today)).toBe(false);
		expect(createPartSwap(today)).toBeNull();
	});

	it('is the fighter’s parts alone as a Fighter, and the battloid’s but for the wings stood up', () => {
		view.pose(0, STILL);
		expect(shown().filter((n) => n.startsWith('New:B'))).toEqual([]);
		view.pose(1, STILL, 1);
		expect(shown().filter((n) => n.startsWith('New:F'))).toEqual(['New:F:wingL', 'New:F:wingR']);
	});

	it('keeps the fighter’s nose, body and wings as a Guardian, on the battloid’s legs and arms', () => {
		view.pose(1, STILL);
		const on = shown();
		for (const part of ['nose', 'back', 'booster', 'wingR', 'head'])
			expect(on).toContain(`New:F:${part}`);
		for (const part of ['thighR', 'shinL', 'footR', 'upperL', 'foreR', 'handL'])
			expect(on).toContain(`New:B:${part}`);
	});

	it('never shows both of a part, nor neither', () => {
		const of = { leg: [/^New:F:(thigh|shin)/, /^New:B:(thigh|shin)/], fore: [/^New:F:fore/, /^New:B:fore/], body: [/^New:F:nose/, /^New:B:torso/] }; // prettier-ignore
		for (let i = 0; i <= 120; i++) {
			if (i <= 60) view.pose(i / 60, STILL);
			else view.pose(1, STILL, (i - 60) / 60);
			const on = shown();
			for (const [part, [f, b]] of Object.entries(of)) {
				const has = [f!, b!].map((re) => on.some((n) => re.test(n)));
				expect(has[0], `${part} at ${i}`).not.toBe(has[1]);
			}
		}
	});

	it('looks the same at a moment whichever way it got there', () => {
		const steps = Array.from({ length: 41 }, (_, i) => i / 40);
		for (const at of [(k: number) => view.pose(k, STILL), (k: number) => view.pose(1, STILL, k)]) {
			const on = steps.map((k) => (at(k), picture()));
			const back = [...steps].reverse().map((k) => (at(k), picture()));
			expect(back.reverse()).toEqual(on);
		}
	});

	it('is drawn in one shader the whole way, and the load sees it, shown or not', async () => {
		// Babylon builds another shader for a mesh scaled unevenly: every part is, as it changes over.
		const rig = await rigOf(scene, 'new-veritech');
		const all = rig.transformNodes.filter((n) => /^New:[FB]:\w+$/.test(n.name));
		const meshes = all.map((n) => {
			const mesh = new Mesh(n.name, scene);
			mesh.parent = n;
			return mesh;
		});
		const own = createTransformView(rig.animationGroups)!;
		const uneven = () => meshes.filter((m) => m.nonUniformScaling).map((m) => m.name);
		// As the loading card asks for its shaders, before anything is posed or drawn. (The wings never change.)
		const asked = uneven();
		for (let i = 0; i <= 80; i++) {
			own.pose(Math.min(1, i / 40), STILL, Math.max(0, i / 40 - 1));
			for (const m of meshes) m.computeWorldMatrix(true);
			expect(uneven(), `step ${i}`).toEqual(asked);
		}
	});

	it('has the paint of its hidden parts drawn from the load, once each, as they will draw', async () => {
		const rig = await rigOf(scene, 'new-veritech');
		const paint = { F: new StandardMaterial('F', scene), B: new StandardMaterial('B', scene) };
		for (const n of rig.transformNodes) {
			const which = /^New:([FB]):\w+$/.exec(n.name)?.[1] as 'F' | 'B' | undefined;
			if (!which) continue;
			const mesh = new Mesh(n.name, scene);
			mesh.setVerticesData('position', [0, 0, 0]);
			mesh.setVerticesData('uv', [0, 0]);
			mesh.material = paint[which];
			mesh.receiveShadows = true;
			mesh.parent = n;
		}
		createPartSwap(rig.transformNodes);
		const warm = warmHidden(rig.transformNodes);
		expect(warm.map((m) => m.material)).toEqual([paint.B]);
		const [stand] = warm;
		expect(stand!.isEnabled()).toBe(true);
		expect(stand!.nonUniformScaling).toBe(true);
		expect(stand!.receiveShadows).toBe(true);
		expect(stand!.isVerticesDataPresent('uv')).toBe(true);
		expect(stand!.isVerticesDataPresent('color')).toBe(false);
	});

	it('is its own size but for the moment it changes over', () => {
		expect(stretchAt(4, 4)).toBe(1);
		expect(stretchAt(4.01 + SWAP_EASE, 4)).toBe(0);
		for (const [progress, stand] of [
			[0, 0],
			[1, 0],
			[1, 1]
		] as const) {
			view.pose(progress, STILL, stand);
			for (const n of holders()) {
				for (const k of n.scaling.asArray()) expect(k, n.name).toBeCloseTo(1, 4);
				expect(n.position.asArray(), n.name).toEqual([0, 0, 0]);
			}
		}
	});

	/** Each boot's sole: the way it faces, and how far under the craft's pivot it is, metres. */
	const soles = () => {
		const root = nodes.find((n) => n.name === 'AssetRoot')!;
		for (let n: TransformNode | null = root; n; n = n.parent as TransformNode | null)
			n.computeWorldMatrix(true);
		return BOOTS.map(({ pivot, centre, sole }) => {
			const node = nodes.find((n) => pivot.test(n.name))!;
			node.computeWorldMatrix(true);
			const m: Matrix = node.getWorldMatrix();
			const { x, y, z } = centre;
			return {
				down: -Vector3.TransformNormal(new Vector3(sole.x, sole.y, sole.z), m).normalize().y,
				under: -Vector3.TransformCoordinates(new Vector3(x, y, z), m).y
			};
		});
	};

	it('stands flat on its boots where today’s feet stand, parked and as a Battloid', () => {
		view.pose(1, STILL, 1);
		for (const s of soles()) {
			expect(s.down).toBeGreaterThan(0.995);
			expect(Math.abs(s.under - defaultBattloidTuning.footHeight)).toBeLessThan(0.1);
		}
		view.pose(1, STILL, 0, 1);
		for (const s of soles()) {
			expect(s.down).toBeGreaterThan(0.995);
			expect(Math.abs(s.under - 8.1)).toBeLessThan(0.1);
		}
		expect(defaultGuardianTuning.footHeight).toBeLessThan(8.2);
	});

	it('keeps the planted boot flat down on one knee', () => {
		view.pose(1, STILL, 1, 0, 1);
		expect(soles()[1]!.down).toBeGreaterThan(0.99);
	});
});
