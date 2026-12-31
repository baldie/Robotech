/**
 * The Battloid with both hands on the gun (#4077), on the rigs the game loads
 * (public/assets/vermillion, not LFS), the desktop's and the phone's: the barrel
 * at what it aims at, level, high and to either side; the left hand under it;
 * the gun and arms clear of the chest and head; no pop on the way; and the
 * pieces the merges hang on turning whole.
 */
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import draco3d from 'draco3dgltf';
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader';
import { Matrix, Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { AssetContainer } from '@babylonjs/core/assetContainer';
import { Scene } from '@babylonjs/core/scene';
import '@babylonjs/loaders/glTF/2.0';
import type { Gait } from '../core/guardian/guardian';
import { barrelOf, HEAD_PART, legOf, placeUnder } from './craftPose';
import type { AimPose } from './takeAim';
import { createTransformView, type ArmReach, type TransformView } from './transform';

const STILL: Gait = { left: 0, right: 0, bob: 0 };
const GUN = /GUN_Bone/;
const LEFT_HAND = /Wrist_STATIC\.L_/;
const FOREARMS = /(Left|Right) Shoulder\.001_/;
const BODY = /Bone\.Chest|CockPit-Nose|CanopyCover|Bone\.Head_\d+$/;
const DEG = Math.PI / 180;

describe.each(['battloid', 'battloid-lite'])('the Battloid taking aim (#4077), %s', (v) => {
	const dir = `public/assets/vermillion/${v}/`;
	const engine = new NullEngine();
	const verts: { owner: string; node: TransformNode; at: Vector3 }[] = [];
	let rig: AssetContainer;
	let view: TransformView;

	const fresh = () => {
		for (const n of rig.rootNodes) n.computeWorldMatrix(true);
		for (const n of rig.rootNodes)
			for (const c of n.getDescendants(false)) c.computeWorldMatrix(true);
	};
	/** A point `far` metres off, `right` and `up` in degrees; the rig as loaded faces -z, its right -x. */
	const point = (right: number, up: number, far = 120) => ({
		x: -Math.sin(right * DEG) * Math.cos(up * DEG) * far,
		y: Math.sin(up * DEG) * far,
		z: -Math.cos(right * DEG) * Math.cos(up * DEG) * far
	});
	const aimed = (target: AimPose['target'], more: Partial<AimPose> = {}): AimPose => ({
		amount: 1,
		feet: 0,
		kick: 0,
		target,
		dtMs: 5000,
		...more
	});
	const pose = (
		aim: AimPose | null,
		{ rest = 0, gait = STILL, reach = null as ArmReach | null } = {}
	) => {
		view.pose(1, gait, 1, 0, 0, reach, rest, 0, aim);
		fresh();
	};
	const node = (re: RegExp) => rig.transformNodes.find((n) => re.test(n.name))!;
	const cloud = (re: RegExp) =>
		verts
			.filter((p) => re.test(p.owner))
			.map((p) => Vector3.TransformCoordinates(p.at, p.node.getWorldMatrix()));
	const gap = (a: Vector3[], b: Vector3[]) => {
		let best = Infinity;
		for (const p of a) for (const q of b) best = Math.min(best, Vector3.DistanceSquared(p, q));
		return Math.sqrt(best);
	};
	/** Degrees between the barrel and the line from the gun to `at`. */
	const off = (at: AimPose['target']) => {
		const gun = node(GUN);
		const to = new Vector3(at.x, at.y, at.z).subtract(gun.getAbsolutePosition()).normalize();
		return Math.acos(Math.min(1, Vector3.Dot(barrelOf(gun, new Vector3()), to))) / DEG;
	};
	const places = () =>
		new Map(
			rig.transformNodes
				.filter((n) => n.name.startsWith('Transform:'))
				.map((n) => [n.name, n.getAbsolutePosition().clone()])
		);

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
		for (const n of (await io.read(`${dir}scene.gltf`)).getRoot().listNodes()) {
			const owner = n.getParentNode()?.getName() ?? '';
			if (!n.getMesh() || ![GUN, LEFT_HAND, FOREARMS, BODY].some((re) => re.test(owner))) continue;
			const on = rig.transformNodes.find((t) => t.name === n.getName())!;
			for (const p of n.getMesh()!.listPrimitives()) {
				const pos = p.getAttribute('POSITION')!;
				// Every fourth is plenty for a gap in tens of centimetres.
				for (let i = 0; i < pos.getCount(); i += 4)
					verts.push({ owner, node: on, at: Vector3.FromArray(pos.getElement(i, [])) });
			}
		}
	});
	afterAll(() => engine.dispose());
	beforeEach(() => pose(null));

	it.each([
		['level', 0, 0],
		['high above', 0, 55],
		['up and right', 25, 35],
		['far left', -40, 0],
		['far right', 40, 0],
		['down the street', 5, -25]
	])(
		'points the barrel at something %s, clear of the chest and head, the left hand on it',
		(_, right, up) => {
			const at = point(right, up);
			pose(aimed(at));
			expect(off(at)).toBeLessThan(1);
			const gun = cloud(GUN);
			const hand = cloud(LEFT_HAND);
			const body = cloud(BODY);
			expect(gun.length).toBeGreaterThan(20);
			expect(gap(gun, hand), 'hand on the gun').toBeLessThan(0.2);
			expect(gap(gun, body), 'gun off the body').toBeGreaterThan(0.1);
			expect(gap(cloud(FOREARMS), body), 'arms off the body').toBeGreaterThan(0.1);
			expect(gap(hand, body), 'hand off the body').toBeGreaterThan(0.3);
		}
	);

	it('has the left hand under the barrel, ahead of the right', () => {
		pose(aimed(point(0, 0)));
		const left = node(LEFT_HAND).getAbsolutePosition();
		const mid = cloud(LEFT_HAND).reduce((a, b) => a.add(b));
		const hand = mid.scale(1 / cloud(LEFT_HAND).length);
		const gun = node(GUN).getAbsolutePosition();
		expect(hand.y).toBeLessThan(gun.y - 0.2);
		expect(hand.z).toBeLessThan(gun.z - 0.5);
		expect(Math.abs(hand.x - gun.x)).toBeLessThan(0.3);
		expect(left.y).toBeLessThan(gun.y);
	});

	it('comes in and goes out with no pop, from the clip’s pose and from at ease', () => {
		const at = point(20, 20);
		for (const rested of [0, 1]) {
			pose(null, { rest: rested });
			let was = places();
			let most = 0;
			for (let i = 1; i <= 100; i++) {
				const k = i / 100;
				pose(aimed(at, { amount: k, feet: k }), { rest: rested * (1 - k) });
				const now = places();
				for (const [name, p] of now) most = Math.max(most, Vector3.Distance(p, was.get(name)!));
				was = now;
			}
			// The hands go some 6 m in all: a hundredth of the way is centimetres.
			expect(most, `at ease ${rested}`).toBeLessThan(0.25);
		}
		pose(null);
		const before = places();
		pose(aimed(at));
		pose(null);
		for (const [name, p] of places())
			expect(Vector3.Distance(p, before.get(name)!), name).toBeLessThan(1e-4);
	});

	it('leaves the walking legs to the walk, and plants wide only when told to', () => {
		const walk: Gait = { left: 0.3, right: -0.3, bob: 0 };
		const legs = () => [...places()].filter(([name]) => legOf(name));
		pose(null, { gait: walk });
		const before = legs();
		pose(aimed(point(30, 20)), { gait: walk });
		for (const [i, [name, p]] of legs().entries())
			expect(Vector3.Distance(p, before[i]![1]), name).toBeLessThan(1e-4);
		expect(view.sink()).toBe(0);
		const width = () =>
			Math.abs(
				node(/Exhaust\.LOWER\.R_/).getAbsolutePosition().x -
					node(/Exhaust\.LOWERx\.L_/).getAbsolutePosition().x
			);
		pose(null);
		const narrow = width();
		pose(aimed(point(0, 0), { feet: 1 }));
		expect(width()).toBeGreaterThan(narrow + 1.5);
		expect(view.sink()).toBeGreaterThan(0);
	});

	it('keeps the head facing ahead with nothing to look at, as another player’s has (#2603)', () => {
		const head = node(/Bone\.Head_\d+$/);
		const turnOf = () => head.getWorldMatrix().getRotationMatrix();
		pose(null);
		const before = Matrix.Invert(turnOf());
		for (const aim of [
			aimed(point(0, 0)),
			aimed(point(30, 40), { kick: 0.7 }),
			aimed(point(-30, 0), { amount: 0.4 })
		]) {
			pose(aim);
			const turned = Vector3.TransformNormal(new Vector3(0, 0, -1), before.multiply(turnOf()));
			expect(Math.acos(Math.min(1, -turned.z)) / DEG).toBeLessThan(0.5);
		}
	});

	it('turns the head to what it looks at all the same, however the torso stands', () => {
		const head = node(/Bone\.Head_\d+$/);
		pose(null);
		const before = Matrix.Invert(head.getWorldMatrix().getRotationMatrix());
		const at = point(20, 5);
		pose(aimed(at));
		view.look({ target: at, dtMs: 5000 }, 1);
		fresh();
		const faces = Vector3.TransformNormal(
			new Vector3(0, 0, -1),
			before.multiply(head.getWorldMatrix().getRotationMatrix())
		);
		const to = new Vector3(at.x, at.y, at.z).subtract(head.getAbsolutePosition()).normalize();
		expect(Math.acos(Math.min(1, Vector3.Dot(faces, to))) / DEG).toBeLessThan(0.5);
	});

	it('gives the left hand to a reach', () => {
		const target = { x: -1, y: 0, z: -4.5 };
		const reach = { amount: 1, target, lean: 0 };
		pose(null, { reach });
		const alone = places();
		pose(aimed(point(0, 0)), { reach });
		for (const [name, p] of places())
			expect(Vector3.Distance(p, alone.get(name)!), name).toBeLessThan(1e-4);
	});

	it('moves only the pivots as the aim and the kick move: what the merges hang on holds still', () => {
		const { torso, arms } = view.turning!;
		// But the head: it is never merged (`keepHeadLive`), and keeps its own facing.
		const parts = rig.transformNodes.filter(
			(n) => /^Object_/.test(n.name) && !HEAD_PART.test(n.parent!.name)
		);
		const m = new Matrix();
		const under = () =>
			parts.map((n) => {
				const on = n.isDescendantOf(arms) ? arms : n.isDescendantOf(torso) ? torso : null;
				placeUnder(n, on ?? rig.rootNodes[0]!, m);
				return [...m.m];
			});
		expect(parts.filter((n) => n.isDescendantOf(arms)).length).toBeGreaterThan(10);
		pose(aimed(point(0, 0)));
		const before = under();
		const barrel = barrelOf(node(GUN), new Vector3());
		pose(aimed(point(30, 40), { kick: 0.8 }));
		expect(under()).toEqual(before);
		expect(Vector3.Dot(barrelOf(node(GUN), new Vector3()), barrel)).toBeLessThan(0.8);
	});
});
