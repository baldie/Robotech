/**
 * Multiplayer remote Battloid airborne sideways leg pose (#3657): another
 * player's Battloid on this page's screen mirrors the local Battloid's
 * airborne strafe pose while hopping and strafing left, right, reversing
 * direction and landing, without affecting grounded strafing.
 */
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { AssetContainer } from '@babylonjs/core/assetContainer';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Scene } from '@babylonjs/core/scene';
import '@babylonjs/loaders/glTF/2.0';
import { defaultGrazeTuning } from '../../core/collision/graze';
import { box } from '../../core/collision/proxy';
import { CRAFTS, PLAYER_CRAFT } from '../../core/craft';
import {
	createMode,
	defaultGuardianTuning as tuning,
	holdForm,
	stepGuardian,
	tapForm,
	type GuardianWorld
} from '../../core/guardian/guardian';
import { STEP_MS } from '../../core/loop';
import type { Pose } from '../../core/net/mp/messages';
import { seatPose } from '../../core/net/mp/seat';
import { createRemoteSeats, type RemoteCraft } from './remoteCraft';
import { createRemoteStrafe } from './remoteStrafe';
import { veritechCopy } from './veritechCopy';

const DIR = 'public/assets/vermillion/battloid-lite/';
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

const WORLD: GuardianWorld = {
	graze: (_, after) => ({ state: after, contact: null }),
	grazeRadius: defaultGrazeTuning.radius,
	ground: [box({ x: 0, y: -30, z: 0 }, { x: 2000, y: 30, z: 2000 })],
	minSpeed: 40
};
const STILL = { pitch: 0, yaw: 0, roll: 0, throttle: 0, boost: false };
const HEIGHT = (p: { readonly y: number }) => p.y;

/** Runs a real Battloid on the street, returning every tick's `Pose` and `mode`. */
function simulate(
	segments: readonly {
		readonly ticks: number;
		readonly strafe: number;
		readonly hop?: boolean;
	}[]
): { readonly pose: Pose; readonly grounded: boolean }[] {
	let mode = holdForm({ ...tapForm(createMode()), progress: 1, stand: 1, grounded: true });
	let craft = {
		position: { x: 0, y: tuning.battloid.footHeight, z: 0 },
		orientation: { x: 0, y: 0, z: 0, w: 1 },
		speed: 0
	};
	const out: { pose: Pose; grounded: boolean }[] = [];
	let tick = 1;
	for (const seg of segments) {
		for (let i = 0; i < seg.ticks; i++) {
			const intent = {
				...STILL,
				ground: { turn: 0, strafe: seg.strafe },
				hop: !!seg.hop && i === 0
			};
			({ mode, craft } = stepGuardian(mode, craft, intent, STEP_MS, tuning, WORLD));
			out.push({
				pose: seatPose({ craft, foot: null, mode }, tick++),
				grounded: mode.grounded
			});
		}
	}
	return out;
}

describe('remote Battloid airborne strafe detection (#3657)', () => {
	it('stays 0 while walking sideways on the ground', () => {
		const frames = simulate([{ ticks: 60, strafe: 1 }]);
		const strafe = createRemoteStrafe();
		for (const f of frames) {
			expect(f.grounded).toBe(true);
			expect(strafe.step(f.pose, HEIGHT)).toBe(0);
		}
	});

	it('blends right, reverses to left mid-air, and returns to 0 on landing (with and without height)', () => {
		const frames = simulate([
			{ ticks: 35, strafe: 1, hop: true },
			{ ticks: 55, strafe: -1 },
			{ ticks: 35, strafe: 0 }
		]);
		for (const h of [HEIGHT, null]) {
			const strafe = createRemoteStrafe();
			const values = frames.map((f) => strafe.step(f.pose, h));
			expect(Math.max(...values.slice(0, 40))).toBeGreaterThan(0.8);
			expect(Math.min(...values.slice(40, 95))).toBeLessThan(-0.5);
			// Settled back to 0 after landing.
			expect(values.at(-1)).toBe(0);
		}
	});

	it('picks up the pose for a player joining while another is already mid-air strafing', () => {
		const frames = simulate([{ ticks: 50, strafe: -1, hop: true }]);
		const late = createRemoteStrafe();
		let val = 0;
		for (const f of frames.slice(15, 40)) val = late.step(f.pose, HEIGHT);
		expect(val).toBeLessThan(-0.8);
	});
});

describe("another player's Battloid rig poses airborne strafing (#3657)", () => {
	const engine = new NullEngine();
	const scene = new Scene(engine);
	let seats: RemoteCraft;

	beforeAll(async () => {
		const container: AssetContainer = await LoadAssetContainerAsync(rigOnly(), scene, {
			pluginExtension: '.gltf'
		});
		const { alignment } = CRAFTS[PLAYER_CRAFT];
		seats = createRemoteSeats({
			craft: () => veritechCopy(scene, container, alignment),
			pilot: null
		});
	});
	afterAll(() => engine.dispose());

	/** Local position of a leg pivot relative to `mp-craft` (+x right, +y up, +z nose). */
	const localAt = (re: RegExp): Vector3 => {
		const root = scene.transformNodes.find((n) => n.name === 'mp-craft' && !n.parent)!;
		const node = root.getChildTransformNodes().find((n) => re.test(n.name))!;
		const chain: TransformNode[] = [];
		for (let n: TransformNode | null = node; n; n = n.parent as TransformNode | null)
			chain.unshift(n);
		for (const n of chain) n.computeWorldMatrix(true);
		const inv = root.getWorldMatrix().clone().invert();
		return Vector3.TransformCoordinates(node.getAbsolutePosition(), inv);
	};

	it('extends the trailing leg out and pulls the leading leg under the torso on remote seats', () => {
		// Grounded rest pose first.
		const grounded = simulate([{ ticks: 5, strafe: 0 }]);
		for (const f of grounded)
			seats.update([{ id: 1, name: 'Rick', colour: '#ff0000', pose: f.pose }], HEIGHT);
		const restL = localAt(/Exhaust\.LOWERx?\.L_/);
		const restR = localAt(/Exhaust\.LOWER\.R_/);

		// Hop and strafe right.
		const hopRight = simulate([{ ticks: 35, strafe: 1, hop: true }]);
		for (const f of hopRight)
			seats.update([{ id: 1, name: 'Rick', colour: '#ff0000', pose: f.pose }], HEIGHT);
		const rightL = localAt(/Exhaust\.LOWERx?\.L_/);
		const rightR = localAt(/Exhaust\.LOWER\.R_/);
		expect(rightL.x).toBeLessThan(restL.x - 1.5);
		expect(Math.abs(rightR.x)).toBeLessThan(Math.abs(restR.x) - 0.3);
	});
});
