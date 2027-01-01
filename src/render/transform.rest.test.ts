/**
 * The Battloid stood at ease (#2885), on the rigs the game loads
 * (public/assets/vermillion, not LFS), the desktop's and the phone's: the gun
 * pod up and clear of the head and shoulder, all the way there and back, the
 * left fist by the hip.
 */
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import draco3d from 'draco3dgltf';
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { AssetContainer } from '@babylonjs/core/assetContainer';
import { Scene } from '@babylonjs/core/scene';
import '@babylonjs/loaders/glTF/2.0';
import type { Gait } from '../core/guardian/guardian';
import { createTransformView, type TransformView } from './transform';

const STILL: Gait = { left: 0, right: 0, bob: 0 };
const GUN = /GUN_Bone/;
const HEAD = /Bone\.Head/;
/** The right shoulder: its joint and pauldron, and the upper arm. */
const SHOULDER = /Shoulder_Joint(_\d+)?_R_|Right Shoulder_\d+$/;
const FIST = /Wrist_STATIC\.L_/;

describe.each([
	'vermillion/battloid',
	'vermillion/battloid-lite',
	'new-veritech/battloid',
	'new-veritech/battloid-lite'
])('the Battloid at ease (#2885), %s', (v) => {
	const dir = `public/assets/${v}/`;
	const engine = new NullEngine();
	/** Every vertex, by the pivot its mesh hangs on, in its mesh node's frame. */
	const verts: { owner: string; node: TransformNode; at: Vector3 }[] = [];
	let rig: AssetContainer;
	let view: TransformView;

	const pose = (rest: number) => {
		view.pose(1, STILL, 1, 0, 0, null, rest);
		for (const n of rig.rootNodes) n.computeWorldMatrix(true);
		for (const n of rig.transformNodes) n.computeWorldMatrix(true);
	};
	/** A pivot's place; the rig as loaded here faces -z, its right -x. */
	const at = (re: RegExp) =>
		rig.transformNodes
			.find((n) => re.test(n.name))!
			.getAbsolutePosition()
			.clone();
	/** The vertices of the parts `re` names, where they are now. */
	const cloud = (re: RegExp) =>
		verts
			.filter((p) => re.test(p.owner))
			.map((p) => Vector3.TransformCoordinates(p.at, p.node.getWorldMatrix()));
	const gap = (a: Vector3[], b: Vector3[]) => {
		let best = Infinity;
		for (const p of a) for (const q of b) best = Math.min(best, Vector3.DistanceSquared(p, q));
		return Math.sqrt(best);
	};

	beforeAll(async () => {
		const io = new NodeIO()
			.registerExtensions(ALL_EXTENSIONS)
			.registerDependencies({ 'draco3d.decoder': await draco3d.createDecoderModule() });
		const g = JSON.parse(readFileSync(`${dir}scene.gltf`, 'utf8'));
		for (const n of g.nodes) delete n.mesh;
		for (const k of ['meshes', 'materials', 'textures', 'images', 'samplers']) delete g[k];
		g.extensionsRequired = [];
		g.extensionsUsed = [];
		const bin = readFileSync(`${dir}scene.bin`).toString('base64');
		g.buffers[0].uri = `data:application/octet-stream;base64,${bin}`;
		rig = await LoadAssetContainerAsync(`data:${JSON.stringify(g)}`, new Scene(engine), {
			pluginExtension: '.gltf'
		});
		rig.addAllToScene();
		view = createTransformView(rig.animationGroups)!;
		for (const node of (await io.read(`${dir}scene.gltf`)).getRoot().listNodes()) {
			const owner = node.getParentNode()?.getName() ?? '';
			if (!node.getMesh() || ![GUN, HEAD, SHOULDER].some((re) => re.test(owner))) continue;
			const n = rig.transformNodes.find((t) => t.name === node.getName())!;
			for (const p of node.getMesh()!.listPrimitives()) {
				const pos = p.getAttribute('POSITION')!;
				for (let i = 0; i < pos.getCount(); i++)
					verts.push({ owner, node: n, at: Vector3.FromArray(pos.getElement(i, [])) });
			}
		}
	});
	afterAll(() => engine.dispose());

	it('keeps the gun clear of the head and the shoulder, all the way there', () => {
		for (const k of [0, 0.25, 0.5, 0.75, 1]) {
			pose(k);
			const gun = cloud(GUN);
			expect(gun.length).toBeGreaterThan(20);
			expect(gap(gun, cloud(HEAD)), `head at ${k}`).toBeGreaterThan(2);
			expect(gap(gun, cloud(SHOULDER)), `shoulder at ${k}`).toBeGreaterThan(0.5);
		}
	});

	it('points the barrel up, ahead and away from the head', () => {
		pose(1);
		const gun = cloud(GUN);
		const [low, high] = [
			gun.reduce((a, b) => (b.y < a.y ? b : a)),
			gun.reduce((a, b) => (b.y > a.y ? b : a))
		];
		const barrel = high.subtract(low).normalize();
		const up = (Math.asin(barrel.y) * 180) / Math.PI;
		expect(up).toBeGreaterThan(35);
		expect(up).toBeLessThan(65);
		expect(barrel.z).toBeLessThan(-0.4);
		expect(barrel.x).toBeLessThan(0);
	});

	it('brings the right elbow in and hangs the left fist beside the hip', () => {
		pose(0);
		const elbow = at(/Right Shoulder\.001_/);
		pose(1);
		expect(at(/Right Shoulder\.001_/).x).toBeGreaterThan(elbow.x);
		const fist = at(FIST);
		const hip = at(/LEG\.UPPER\.L_/);
		expect(Math.abs(fist.y - hip.y)).toBeLessThan(1);
		expect(fist.x).toBeGreaterThan(hip.x + 1);
	});

	it('leaves the arms alone at 0, and before it has stood up', () => {
		view.pose(1, STILL, 0.5);
		const mid = at(FIST);
		view.pose(1, STILL, 0.5, 0, 0, null, 1);
		expect(Vector3.Distance(at(FIST), mid)).toBeLessThan(1e-6);
	});
});
