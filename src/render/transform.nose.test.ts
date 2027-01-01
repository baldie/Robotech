/**
 * The nose's landing gear goes with the nose (#2884), on the rigs the game
 * loads (public/assets/vermillion, not LFS), the desktop's and the phone's.
 * Standing up into Battloid folds the cockpit and nose down, and the clip moves
 * only the main gear's doors: the nose's three stayed out ahead of the chest.
 */
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader';
import { Matrix, Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { AssetContainer } from '@babylonjs/core/assetContainer';
import { Scene } from '@babylonjs/core/scene';
import '@babylonjs/loaders/glTF/2.0';
import { gearPose } from '../core/gear/gear';
import type { Gait } from '../core/guardian/guardian';
import { createGearView, type GearView } from './gear';
import { createTransformView, type TransformView } from './transform';

const AT_REST: Gait = { left: 0, right: 0, bob: 0 };
const NOSE = /Bone\.CockPit-Nose_/;
const PARTS = ['Gear.Nose', 'GearDoor.NoseFront', 'GearDoor.NoseL', 'GearDoor.NoseR'] as const;
/** [progress, stand] a transform passes through: the hold goes from Fighter through Guardian. */
const UP_FROM_GUARDIAN = [0, 0.25, 0.5, 0.75, 1].map((stand) => [1, stand] as const);
const UP_FROM_FIGHTER = [
	...[0, 0.1, 0.3, 0.6].map((progress) => [progress, 0] as const),
	...UP_FROM_GUARDIAN
];

describe.each([
	'vermillion/battloid',
	'vermillion/battloid-lite',
	'new-veritech/battloid',
	'new-veritech/battloid-lite'
])('the nose gear on the nose (#2884), %s', (v) => {
	const dir = `public/assets/${v}/`;
	const engine = new NullEngine();
	let rig: AssetContainer;
	let view: TransformView;
	let gear: GearView;
	/** Each part's place as modelled, before any view touches the rig. */
	const modelled = new Map<string, Vector3[]>();

	const node = (name: string | RegExp) =>
		rig.transformNodes.find((n) =>
			typeof name === 'string' ? n.name === name : name.test(n.name)
		)!;
	const world = (n: TransformNode): Matrix => {
		const chain: TransformNode[] = [];
		for (let p: TransformNode | null = n; p; p = p.parent as TransformNode | null) chain.unshift(p);
		for (const p of chain) p.computeWorldMatrix(true);
		return n.getWorldMatrix();
	};
	/** Where `n`'s pivot, a point ahead of it and one beside it are, in `frame`. */
	const place = (n: TransformNode, frame = Matrix.Identity()) => {
		const m = world(n).multiply(Matrix.Invert(frame));
		return [Vector3.Zero(), new Vector3(0, 0, -1), new Vector3(1, 0, 0)].map((p) =>
			Vector3.TransformCoordinates(p, m)
		);
	};
	const far = (a: readonly Vector3[], b: readonly Vector3[]) =>
		Math.max(...a.map((p, i) => Vector3.Distance(p, b[i]!)));
	/** As render/scene draws a frame: the gear, then the clip over it. */
	const draw = (progress: number, stand: number, extension: number) => {
		gear.pose(gearPose(extension));
		view.pose(progress, AT_REST, stand);
	};
	const onNose = () => PARTS.map((p) => place(node(p), world(node(NOSE))));

	beforeAll(async () => {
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
		for (const p of PARTS) modelled.set(p, place(node(p)));
		// The loader may have played the clip by the time the views are made (#332).
		const clip = rig.animationGroups[0]!;
		for (const { target, animation } of clip.targetedAnimations)
			target[animation.targetProperty] = animation.evaluate(clip.to).clone();
		gear = createGearView(rig.transformNodes)!;
		view = createTransformView(rig.animationGroups)!;
	});
	afterAll(() => engine.dispose());

	it.each([
		['Fighter', UP_FROM_FIGHTER],
		['Guardian', UP_FROM_GUARDIAN]
	])('keeps its place on the nose up into Battloid from %s', (_, route) => {
		draw(0, 0, 0);
		const shut = onNose();
		for (const [progress, stand] of route) {
			draw(progress, stand, 0);
			onNose().forEach((at, i) =>
				expect(far(at, shut[i]!), `${PARTS[i]} at ${progress}, ${stand}`).toBeLessThan(1e-3)
			);
		}
		// The nose did fold, so its doors went somewhere.
		expect(
			far(place(node('GearDoor.NoseFront')), modelled.get('GearDoor.NoseFront')!)
		).toBeGreaterThan(1);
	});

	it('still swings the Fighter’s doors and leg about their hinges, before and after a Battloid', () => {
		for (let round = 0; round < 2; round++) {
			draw(0, 0, 1);
			// Down: the leg is as modelled, and every door is a quarter turn open on its hinge.
			expect(far(place(node('Gear.Nose')), modelled.get('Gear.Nose')!)).toBeLessThan(1e-3);
			for (const door of PARTS.slice(1)) {
				const [hinge, ...rest] = place(node(door));
				const [was, ...shut] = modelled.get(door)!;
				expect(Vector3.Distance(hinge!, was!), door).toBeLessThan(1e-3);
				expect(far(rest, shut), door).toBeGreaterThan(1);
			}
			// Stowed: every door shut as modelled, the leg folded and out of sight.
			draw(0, 0, 0);
			for (const door of PARTS.slice(1))
				expect(far(place(node(door)), modelled.get(door)!), door).toBeLessThan(1e-3);
			expect(node('Gear.Nose').isEnabled()).toBe(false);
			draw(1, 1, 0);
		}
	});
});
