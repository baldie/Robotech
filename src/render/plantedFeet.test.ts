/**
 * The feet planted through a change between Guardian and Battloid on the street (#4347), on
 * the rigs the game loads (public/assets, not LFS), today's Veritech and the New one (#4282),
 * the desktop's and the phone's. Core makes the change; the view poses it as the game does,
 * the player's own and another player's. Each sole is found from the feet's own vertices.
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
import { defaultGrazeTuning } from '../core/collision/graze';
import { box } from '../core/collision/proxy';
import {
	createMode,
	defaultGuardianTuning as tuning,
	gait,
	holdForm,
	stepGuardian,
	tapForm,
	type GuardianWorld
} from '../core/guardian/guardian';
import type { ModeState } from '../core/guardian/mode';
import { STEP_MS } from '../core/loop';
import type { Pose } from '../core/net/mp/messages';
import { createRemoteCraftGait } from './mp/remoteCraftGait';
import { plantedAmount, stepPlanted } from './plantedFeet';
import { createTransformView, type TransformView } from './transform';
import type { CarriedGait } from './weight';

/** How far (m) a sole may stand off the street or press into it, and a foot wander on it. */
const REST = 0.06;
const SLIDE = 0.1;
/** The furthest (m) a foot's middle may go in a tick: more is a snap. */
const SNAP = 0.02;

const world: GuardianWorld = {
	graze: (_, after) => ({ state: after, contact: null }),
	grazeRadius: defaultGrazeTuning.radius,
	// The street: its top at y = 0.
	ground: [box({ x: 0, y: -30, z: 0 }, { x: 2000, y: 30, z: 2000 })],
	minSpeed: 40
};
const still = { pitch: 0, yaw: 0, roll: 0, throttle: 0, boost: false };

interface Frame {
	readonly mode: ModeState;
	readonly y: number;
	readonly z: number;
}

/** A Guardian parked on the street, the change `press`ed, and every tick of it after. */
function change(way: 'up' | 'down', intent = still): Frame[] {
	let mode: ModeState = { ...tapForm(createMode()), progress: 1, grounded: true, park: 1 };
	let craft = {
		position: { x: 0, y: tuning.parkFootHeight, z: 0 },
		orientation: { x: 0, y: 0, z: 0, w: 1 },
		speed: 0
	};
	const frames: Frame[] = [];
	const go = (seconds: number, keep: boolean) => {
		for (let t = 0; t < seconds * 1000; t += STEP_MS) {
			if (keep) frames.push({ mode, y: craft.position.y, z: craft.position.z });
			({ mode, craft } = stepGuardian(mode, craft, intent, STEP_MS, tuning, world, false));
		}
	};
	mode = holdForm(mode);
	go(2.5, way === 'up');
	if (way === 'up') return frames;
	mode = tapForm(mode);
	go(3, true);
	return frames;
}

/** Each frame's legs as the player's own machine has them (main.ts). */
function own(frames: readonly Frame[]): CarriedGait[] {
	let found: number | null = null;
	return frames.map(({ mode }) => {
		const { grounded, progress, stand } = mode;
		found = stepPlanted(found, { grounded, progress, stand, boost: false, dtMs: STEP_MS });
		const planted = plantedAmount(found, mode.gait * (1 - mode.park), stand);
		return { ...gait(mode, tuning), planted };
	});
}

/** The same as another player's page works them out from the poses it is sent. */
function theirs(frames: readonly Frame[], weighs = true): CarriedGait[] {
	const legs = createRemoteCraftGait(weighs);
	return frames.map(({ mode, y, z }, tick) => {
		const { form, progress, stand, park, grounded } = mode;
		const at = { x: 0, y, z, qx: 0, qy: 0, qz: 0, qw: 1 };
		const pose = { tick, body: 'craft', form, progress, stand, park, ...at };
		return legs.step({ ...pose, ...(!grounded && { air: true }) } as Pose);
	});
}

describe('how much of the ground the feet have', () => {
	const on = { grounded: true, progress: 1, stand: 0, boost: false, dtMs: STEP_MS };
	const after = (from: number, cue: typeof on) => {
		let found = from;
		for (let i = 0; i < 60; i++) found = stepPlanted(found, cue);
		return found;
	};
	it('finds the street on it, and leaves it in the air, as a Fighter and skimming', () => {
		expect(stepPlanted(null, on)).toBe(1);
		expect(after(0, on)).toBe(1);
		expect(after(1, { ...on, grounded: false })).toBe(0);
		expect(after(1, { ...on, progress: 0.9 })).toBe(0);
		expect(after(1, { ...on, boost: true })).toBe(0);
	});
	it('leaves a walking Guardian its legs, and a Battloid standing up its feet down', () => {
		expect(plantedAmount(1, 1, 0)).toBe(0);
		expect(plantedAmount(1, 0, 0)).toBe(1);
		expect(plantedAmount(1, 1, 0.5)).toBe(1);
		expect(plantedAmount(0, 0, 0.5)).toBe(0);
	});
});

describe.each([
	'vermillion/battloid',
	'vermillion/battloid-lite',
	'new-veritech/battloid',
	'new-veritech/battloid-lite'
])('the feet planted through the change (#4347), %s', (dir) => {
	const engine = new NullEngine();
	/** The feet's vertices, each in its mesh node's own frame. */
	const parts: { leg: 'R' | 'L'; node: TransformNode; at: Vector3[] }[] = [];
	let rig: AssetContainer;
	let view: TransformView;

	beforeAll(async () => {
		const path = `public/assets/${dir}/`;
		const io = new NodeIO()
			.registerExtensions(ALL_EXTENSIONS)
			.registerDependencies({ 'draco3d.decoder': await draco3d.createDecoderModule() });
		// The rig and its clip alone: no Draco or textures, so NullEngine loads it.
		const g = JSON.parse(readFileSync(`${path}scene.gltf`, 'utf8'));
		for (const n of g.nodes) delete n.mesh;
		for (const k of ['meshes', 'materials', 'textures', 'images', 'samplers']) delete g[k];
		g.extensionsRequired = [];
		g.extensionsUsed = [];
		const bin = readFileSync(`${path}scene.bin`).toString('base64');
		g.buffers[0].uri = `data:application/octet-stream;base64,${bin}`;
		rig = await LoadAssetContainerAsync(`data:${JSON.stringify(g)}`, new Scene(engine), {
			pluginExtension: '.gltf'
		});
		rig.addAllToScene();
		view = createTransformView(rig.animationGroups)!;
		for (const node of (await io.read(`${path}scene.gltf`)).getRoot().listNodes()) {
			if (!node.getMesh()) continue;
			let pivot = node.getParentNode();
			while (pivot && !/Exhaust\./.test(pivot.getName())) pivot = pivot.getParentNode();
			if (!pivot) continue;
			const at = node
				.getMesh()!
				.listPrimitives()
				.flatMap((p) => {
					const pos = p.getAttribute('POSITION')!;
					return Array.from({ length: pos.getCount() }, (_, i) =>
						Vector3.FromArray(pos.getElement(i, []))
					);
				});
			const leg = /\.R_/.test(pivot.getName()) ? 'R' : 'L';
			parts.push({ leg, node: rig.transformNodes.find((t) => t.name === node.getName())!, at });
		}
	});
	afterAll(() => engine.dispose());

	const posed = ({ mode }: Frame, legs: CarriedGait) => {
		view.pose(mode.progress, legs, mode.stand, mode.park);
		for (const n of [...rig.rootNodes, ...rig.transformNodes]) n.computeWorldMatrix(true);
	};
	const pivotOf = (re: RegExp) =>
		rig.transformNodes
			.find((n) => re.test(n.name))!
			.getAbsolutePosition()
			.clone();
	/** The lowest of a foot over the street, and the middle of its pivots on it. */
	const foot = (leg: 'R' | 'L', { y, mode }: Frame, bob: number) => {
		let low = Infinity;
		const v = new Vector3();
		for (const p of parts) {
			if (p.leg !== leg || !p.node.isEnabled()) continue;
			const m = p.node.getWorldMatrix();
			for (const at of p.at) low = Math.min(low, Vector3.TransformCoordinatesToRef(at, m, v).y);
		}
		const side = leg === 'R' ? /Exhaust\.(UPPER|LOWER)\.R_/ : /Exhaust\.(UPPER|LOWER)x\.L_/;
		const pivots = rig.transformNodes.filter((n) => side.test(n.name));
		const middle = pivots.reduce((sum, n) => sum.add(n.getAbsolutePosition()), Vector3.Zero());
		middle.scaleInPlace(1 / pivots.length).y = 0;
		return { low: low + y + bob, middle, stand: mode.stand };
	};
	/** The thigh's and the shin's lengths: bent, never stretched off the foot. */
	const bones = () => {
		const hip = pivotOf(/LEG\.UPPER\.R_/);
		const knee = pivotOf(/LEG\.LOWER\.R_/);
		const ankle = pivotOf(/Exhaust\.LOWER\.R_/);
		return [Vector3.Distance(hip, knee), Vector3.Distance(knee, ankle)];
	};

	describe.each(['up', 'down'] as const)('%s', (way) => {
		it.each([
			['the player’s own', own],
			['another player’s', theirs],
			['another player’s with ?weight=off', (f: readonly Frame[]) => theirs(f, false)]
		] as const)('%s: neither sinks, hovers, slides nor snaps', (_, legsOf) => {
			const frames = change(way);
			const legs = legsOf(frames);
			const end = frames.find((f) => f.mode.stand === 1)!;
			posed(end, { right: 0, left: 0, bob: 0 });
			const place = { R: foot('R', end, 0).middle, L: foot('L', end, 0).middle };
			const worst = { sunk: 0, over: 0, slid: 0, snapped: 0, stretched: 0 };
			const before = { ...place };
			frames.forEach((frame, i) => {
				posed(frame, { right: 0, left: 0, bob: 0 });
				const clip = bones();
				posed(frame, legs[i]!);
				for (const leg of ['R', 'L'] as const) {
					const { middle } = foot(leg, { ...frame, y: 0 }, 0);
					worst.slid = Math.max(worst.slid, Vector3.Distance(middle, place[leg]));
					if (i > 0) worst.snapped = Math.max(worst.snapped, Vector3.Distance(middle, before[leg]));
					before[leg] = middle;
					if (i % 3) continue;
					const { low } = foot(leg, frame, legs[i]!.bob);
					worst.sunk = Math.max(worst.sunk, -low);
					worst.over = Math.max(worst.over, low);
				}
				bones().forEach((length, b) => {
					worst.stretched = Math.max(worst.stretched, Math.abs(length - clip[b]!));
				});
			});
			expect(worst.sunk, 'sunk').toBeLessThan(REST);
			expect(worst.over, 'hovering').toBeLessThan(REST);
			expect(worst.slid, 'slid').toBeLessThan(SLIDE);
			expect(worst.snapped, 'snapped').toBeLessThan(SNAP);
			expect(worst.stretched, 'stretched').toBeLessThan(0.15);
		});

		it('does not sink a walking one deeper than its walk does (half a metre)', () => {
			const frames = change(way, { ...still, pitch: -1 });
			const legs = own(frames);
			let low = 0;
			frames.forEach((frame, i) => {
				if (i % 3) return;
				posed(frame, legs[i]!);
				if (frame.mode.stand > 0.1)
					for (const leg of ['R', 'L'] as const)
						low = Math.min(low, foot(leg, frame, legs[i]!.bob).low);
			});
			expect(low).toBeGreaterThan(-0.6);
		});

		it('in the air is the clip’s alone', () => {
			const frames = change(way).map((f) => ({ ...f, mode: { ...f.mode, grounded: false } }));
			const legs = [own(frames), theirs(frames)];
			const at = () => parts.map((p) => p.node.getAbsolutePosition().asArray());
			frames.forEach((frame, i) => {
				if (i % 10) return;
				posed(frame, { right: 0, left: 0, bob: 0 });
				const clip = at();
				for (const l of legs) {
					posed(frame, l[i]!);
					expect(at()).toEqual(clip);
				}
			});
		});
	});
});
