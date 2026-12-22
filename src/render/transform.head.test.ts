/**
 * The Battloid's head toward the aim (#2603), on the rigs the game loads
 * (public/assets/vermillion, not LFS), the desktop's and the phone's: its
 * pieces turn as one about the neck, the foot of the neck stays down in the
 * collar at every limit, and nothing else moves.
 */
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import draco3d from 'draco3dgltf';
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { AssetContainer } from '@babylonjs/core/assetContainer';
import { Scene } from '@babylonjs/core/scene';
import '@babylonjs/loaders/glTF/2.0';
import type { Gait } from '../core/guardian/guardian';
import { HEAD_PART } from './craftPose';
import { HEAD_LOOK } from './headLook';
import { createTransformView, type TransformView } from './transform';

const AT_REST: Gait = { left: 0, right: 0, bob: 0 };
const NECK = /Bone\.Head_\d+$/;
/** The top of the collar the neck goes down into (the cockpit's nose), from the neck's pivot, metres. */
const COLLAR = -0.014;

describe.each(['battloid', 'battloid-lite'])("the Battloid's head (#2603), %s", (v) => {
	const dir = `public/assets/vermillion/${v}/`;
	const engine = new NullEngine();
	/** The foot of the neck: its lowest vertices, in their mesh node's frame. */
	const foot: { node: string; at: Vector3 }[] = [];
	let rig: AssetContainer;
	let view: TransformView;
	let craft: TransformNode;

	const pivots = () => rig.transformNodes.filter((n) => n.name.startsWith('Transform:'));
	const at = (n: TransformNode, local = Vector3.Zero()) => {
		for (let p = n.parent; p; p = p.parent) p.computeWorldMatrix(true);
		return Vector3.TransformCoordinates(local, n.computeWorldMatrix(true));
	};
	const neck = () => at(rig.transformNodes.find((n) => NECK.test(n.name))!);
	/** A point `right`, `up`, `ahead` of the neck, metres, in the craft's own heading. */
	const from = (right: number, up: number, ahead: number) => {
		const q = craft.rotationQuaternion!;
		return neck().add(new Vector3(right, up, ahead).rotateByQuaternionToRef(q, new Vector3()));
	};
	const pose = () => view.pose(1, AT_REST, 1);
	const look = (target: Vector3 | null, dtMs = 5000, stand = 1) => {
		view.pose(1, AT_REST, stand);
		view.look({ target, dtMs }, stand);
	};
	const places = () => {
		const out = new Map<string, Vector3[]>();
		for (const n of pivots())
			out.set(n.name, [at(n), at(n, new Vector3(1, 0, 0)), at(n, new Vector3(0, 0, 1))]);
		return out;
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
		const scene = new Scene(engine);
		rig = await LoadAssetContainerAsync(`data:${JSON.stringify(g)}`, scene, {
			pluginExtension: '.gltf'
		});
		rig.addAllToScene();
		craft = new TransformNode('craft', scene);
		craft.position.set(120, 11, -40);
		craft.rotationQuaternion = Quaternion.RotationAxis(Vector3.Up(), 0.7);
		// The model's nose loads as -z: turned to the craft's +z, as render/scene hangs it.
		const heading = new TransformNode('heading', scene);
		heading.parent = craft;
		heading.rotationQuaternion = Quaternion.RotationAxis(Vector3.Up(), Math.PI);
		rig.rootNodes[0]!.parent = heading;
		view = createTransformView(rig.animationGroups)!;
		pose();
		const pivot = neck();
		for (const node of (await io.read(`${dir}scene.gltf`)).getRoot().listNodes()) {
			if (!HEAD_PART.test(node.getParentNode()?.getName() ?? '') || !node.getMesh()) continue;
			const n = rig.transformNodes.find((t) => t.name === node.getName())!;
			for (const p of node.getMesh()!.listPrimitives()) {
				const pos = p.getAttribute('POSITION')!;
				for (let i = 0; i < pos.getCount(); i++) {
					const local = Vector3.FromArray(pos.getElement(i, []));
					if (at(n, local).y - pivot.y < -0.2) foot.push({ node: node.getName(), at: local });
				}
			}
		}
	});
	afterAll(() => engine.dispose());
	beforeEach(() => look(null));

	it('has the head and both its lasers’ pivots', () => {
		expect(pivots().filter((n) => HEAD_PART.test(n.name))).toHaveLength(3);
		expect(foot.length).toBeGreaterThan(5);
	});

	it.each([
		['left', -20, 0],
		['right', 20, 0],
		['up', 0, 10],
		['down and right', 15, -5]
	])('faces an aim to its %s, every piece as one', (_, right, up) => {
		pose();
		const target = from(right, up, 30);
		const heads = pivots().filter((n) => HEAD_PART.test(n.name));
		const before = heads.map((n) => Matrix.Invert(n.computeWorldMatrix(true)));
		const rest = target.subtract(neck()).normalize();
		look(target);
		const pivot = neck();
		const turns = heads.map((n, i) => {
			at(n);
			return before[i]!.multiply(n.getWorldMatrix());
		});
		const nose = new Vector3(0, 0, 1).rotateByQuaternionToRef(
			craft.rotationQuaternion!,
			new Vector3()
		);
		for (const m of turns) {
			// Straight ahead before, at the target now, about the one neck.
			expect(Vector3.Distance(Vector3.TransformNormal(nose, m), rest)).toBeLessThan(1e-3);
			expect(Vector3.Distance(Vector3.TransformCoordinates(pivot, m), pivot)).toBeLessThan(1e-3);
		}
	});

	it('moves nothing but the head', () => {
		pose();
		const before = places();
		look(from(30, 10, 10));
		for (const [name, now] of places()) {
			const moved = Math.max(...now.map((p, i) => Vector3.Distance(p, before.get(name)![i]!)));
			if (HEAD_PART.test(name)) expect(moved, name).toBeGreaterThan(0.1);
			else expect(moved, name).toBeLessThan(1e-6);
		}
	});

	it('holds at its limits, the foot of the neck still down in the collar', () => {
		for (const right of [-100, 0, 100])
			for (const up of [-300, 0, 300]) {
				pose();
				look(from(right, up, 1));
				const { yaw, pitch } = view.head();
				expect(yaw).toBeCloseTo(Math.sign(right) * HEAD_LOOK.yaw, 4);
				expect(pitch).toBeCloseTo(up > 0 ? HEAD_LOOK.up : up < 0 ? -HEAD_LOOK.down : 0, 4);
				const y = neck().y;
				for (const f of foot) {
					const n = rig.transformNodes.find((t) => t.name === f.node)!;
					expect(at(n, f.at).y - y, `${right}, ${up}`).toBeLessThan(COLLAR);
				}
			}
	});

	it('eases there and back home, and leaves the clip alone at home or off the Battloid pose', () => {
		pose();
		const home = places();
		const target = from(100, 0, 1);
		look(target, 16);
		expect(view.head().yaw).toBeGreaterThan(0);
		expect(view.head().yaw).toBeLessThan(HEAD_LOOK.yaw * 0.25);
		look(target);
		look(target, 16, 0.5);
		expect(view.head().yaw).toBeLessThan(HEAD_LOOK.yaw);
		look(null);
		expect(view.head()).toEqual({ yaw: 0, pitch: 0 });
		for (const [name, now] of places())
			for (const [i, p] of now.entries())
				expect(Vector3.Distance(p, home.get(name)![i]!), name).toBeLessThan(1e-6);
	});
});
