/**
 * Another player's Battloid on this page's screen, against the same Battloid on
 * its own (#3006): at ease (#2885), the car over its head (#2843), the pitch,
 * the bend and the follow-through (#2886). Both on the rig the copies are made
 * of (public/assets/vermillion/battloid-lite, not LFS): the copy posed from
 * the room's poses, the other as render/scene poses the player's own.
 */
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { AssetContainer } from '@babylonjs/core/assetContainer';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Scene } from '@babylonjs/core/scene';
import '@babylonjs/loaders/glTF/2.0';
import { CRAFTS, PLAYER_CRAFT } from '../../core/craft';
import { CAR_THROW, shownThrow, throwReach } from '../../core/guardian/carThrow';
import { standsIdle } from '../../core/guardian/arms';
import { gait as craftGait } from '../../core/guardian/guardian';
import { defaultGuardianTuning } from '../../core/guardian/mode';
import { STEP_MS } from '../../core/loop';
import { ROOMS, watched, type Frame } from '../../core/net/mp/carThrower.checks';
import { headingOf } from '../../core/onfoot/shape';
import { ARM_REST } from '../armRest';
import { createTransformView, type TransformView } from '../transform';
import { createRemoteSeats, type RemoteCraft } from './remoteCraft';
import { veritechCopy } from './veritechCopy';

const DIR = 'public/assets/vermillion/battloid-lite/';
/** The rig's nodes and clip, no meshes. */
function rigOnly(): string {
	const g = JSON.parse(readFileSync(`${DIR}scene.gltf`, 'utf8'));
	for (const n of g.nodes) delete n.mesh;
	for (const k of ['meshes', 'materials', 'textures', 'images', 'samplers']) delete g[k];
	g.extensionsRequired = [];
	g.extensionsUsed = [];
	const bin = readFileSync(`${DIR}scene.bin`).toString('base64');
	g.buffers[0].uri = `data:application/octet-stream;base64,${bin}`;
	return `data:${JSON.stringify(g)}`;
}

/** What shows: the left hand, the gun and its elbow, the head, and the torso by the left shoulder. */
const PARTS = {
	'left hand': /Wrist_STATIC\.L_/,
	'gun pod': /GUN_Bone/,
	'gun elbow': /Right Shoulder\.001_/,
	'left shoulder': /Left Shoulder_\d+$/,
	head: /Bone\.Head_\d+$/
};

const engine = new NullEngine();
const scene = new Scene(engine);
const local = new TransformNode('local', scene);
let mine: TransformView;
let seats: RemoteCraft;
let frames: readonly Frame[];

const at = (root: TransformNode, re: RegExp): Vector3 => {
	const chain: TransformNode[] = [];
	const node = root.getChildTransformNodes().find((n) => re.test(n.name))!;
	for (let n: TransformNode | null = node; n; n = n.parent as TransformNode | null)
		chain.unshift(n);
	for (const n of chain) n.computeWorldMatrix(true);
	return node.getAbsolutePosition().clone();
};

beforeAll(async () => {
	frames = watched(...([ROOMS[1]![0], ROOMS[1]![2]] as const));
	const container: AssetContainer = await LoadAssetContainerAsync(rigOnly(), scene, {
		pluginExtension: '.gltf'
	});
	const { alignment } = CRAFTS[PLAYER_CRAFT];
	// The player's own: the same rig, posed below as render/scene poses it.
	const own = veritechCopy(scene, container, alignment);
	own.root.parent = local;
	mine = createTransformView(
		scene.animationGroups.filter((g) =>
			g.targetedAnimations.some((t) => (t.target as TransformNode).isDescendantOf(local))
		)
	)!;
	seats = createRemoteSeats({
		craft: () => veritechCopy(scene, container, alignment),
		pilot: null
	});
});
afterAll(() => engine.dispose());

describe("another player's Battloid's arms on this screen (#3006)", () => {
	/** Draws every frame up to those that pass, and how far each part of those is from its own page's. */
	const worst = (is: (f: Frame) => boolean, rest: number) => {
		const off: Record<string, number> = {};
		let seen = 0;
		for (const f of frames) {
			const { pose, own, k } = f;
			seats.update([{ id: 1, name: 'Rick', colour: '#ff0000', pose }]);
			if (!is(f)) continue;
			seen++;
			const o = own[1];
			const back = (1 - (k || 1)) * STEP_MS;
			local.position.set(pose.x, pose.y, pose.z);
			local.rotationQuaternion = null;
			const heading = headingOf({ position: o.at, orientation: o.orientation, speed: 0 });
			local.rotation.y = heading;
			const localAlign = local.getChildTransformNodes().find((n) => n.name === 'mp-align')!;
			localAlign.position.set(0, 0, 0);
			for (const n of [local, localAlign]) n.computeWorldMatrix(true);
			const localGait = craftGait(o.mode, defaultGuardianTuning);
			mine.pose(
				1,
				localGait,
				1,
				0,
				0,
				throwReach(shownThrow(o.mode, back), local.position, heading),
				rest
			);
			localAlign.position.y = localGait.bob;
			const theirs = scene.transformNodes.find((n) => n.name === 'mp-craft' && !n.parent)!;
			for (const [part, re] of Object.entries(PARTS))
				off[part] = Math.max(off[part] ?? 0, Vector3.Distance(at(theirs, re), at(local, re)));
		}
		expect(seen).toBeGreaterThan(20);
		return off;
	};
	const close = (off: Record<string, number>, most: number) => {
		for (const [part, d] of Object.entries(off)) expect(d, part).toBeLessThan(most);
	};
	const settled = ARM_REST.restMs / STEP_MS + 10;

	it('stands at ease, the gun angled up and the free hand by the hip', () => {
		let still = 0;
		close(
			worst((f) => {
				still = f.own.every((o) => standsIdle(o.mode)) ? still + 1 : 0;
				return still > settled;
			}, 1),
			0.05
		);
	});

	it('holds the car up on the left hand, and winds up', () => {
		const up = CAR_THROW.liftMs + ARM_REST.leaveMs;
		close(
			worst((f) => f.own.every((o) => (o.mode.carry?.ms ?? 0) > up), 0),
			0.25
		);
	});

	it('throws: over the shoulder, bent at the waist, and follows through', () => {
		close(
			worst((f) => f.own.every((o) => !!o.mode.threw), 0),
			0.25
		);
	});
});
