/**
 * Battloid's feet flat on the street (#2573), on the models the game loads
 * (public/assets/vermillion, not LFS). Each foot is a toe and a heel flap,
 * and the clip leaves all four tilted with the splayed legs: one corner of
 * one toe on the street, the rest off it. The core stands the machine up,
 * walks it and lets its pilot out; the view poses it as the game does.
 */
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import draco3d from 'draco3dgltf';
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { AssetContainer } from '@babylonjs/core/assetContainer';
import { Scene } from '@babylonjs/core/scene';
import '@babylonjs/loaders/glTF/2.0';
import { box } from '../core/collision/proxy';
import { defaultGrazeTuning } from '../core/collision/graze';
import {
	createMode,
	defaultGuardianTuning as tuning,
	gait,
	holdForm,
	stepGuardian,
	tapForm,
	tuningAt,
	type GuardianWorld
} from '../core/guardian/guardian';
import { STEP_MS } from '../core/loop';
import { createTransformView, type TransformView } from './transform';

/** How far (m) a sole may stand off the street or press into it. */
const REST = 0.02;
/** Each flap's sole is 0.37 m^2 or more; the biggest triangle on it is half that. */
const SOLE = 0.15;
const FLAPS = {
	'right heel': /Exhaust\.UPPER\.R_/,
	'right toe': /Exhaust\.LOWER\.R_/,
	'left heel': /Exhaust\.UPPERx\.L_/,
	'left toe': /Exhaust\.LOWERx\.L_/
} as const;
type Flap = keyof typeof FLAPS;
const NAMES = Object.keys(FLAPS) as Flap[];

const world: GuardianWorld = {
	graze: (_, after) => ({ state: after, contact: null }),
	grazeRadius: defaultGrazeTuning.radius,
	// The street: its top at y = 0.
	ground: [box({ x: 0, y: -30, z: 0 }, { x: 2000, y: 30, z: 2000 })],
	minSpeed: 40
};
const still = { pitch: 0, yaw: 0, roll: 0, throttle: 0, boost: false };
const forward = { ...still, pitch: -1 };

/** A Guardian stood up into Battloid and left still for a second. */
const STOOD = [{ intent: still, seconds: 2.5, out: false }];
const POSES = {
	'stood up out of Guardian': STOOD,
	'stood still after a walk': [
		...STOOD,
		{ intent: forward, seconds: 1.7, out: false },
		// It coasts 2.5 s, and the legs ease home after it: at rest by 4 s.
		{ intent: still, seconds: 4, out: false }
	],
	'parked, the pilot out': [...STOOD, { intent: still, seconds: 2, out: true }]
};

function settle(legs: (typeof POSES)[keyof typeof POSES]) {
	let mode = holdForm({ ...tapForm(createMode()), progress: 1, grounded: true });
	let craft = {
		position: { x: 0, y: tuning.footHeight, z: 0 },
		orientation: { x: 0, y: 0, z: 0, w: 1 },
		speed: 0
	};
	for (const { intent, seconds, out } of legs)
		for (let t = 0; t < seconds * 1000; t += STEP_MS)
			({ mode, craft } = stepGuardian(mode, craft, intent, STEP_MS, tuning, world, out));
	expect(mode).toMatchObject({ form: 'battloid', stand: 1, grounded: true });
	expect(craft.position.y).toBeCloseTo(tuningAt(tuning, 1).footHeight, 6);
	return { mode, craft };
}

describe.each(['battloid', 'battloid-lite'])("Battloid's feet on the street (#2573), %s", (v) => {
	const dir = `public/assets/vermillion/${v}/`;
	const engine = new NullEngine();
	/** Each flap's mesh node, and its vertices in that node's own frame. */
	const points = new Map<Flap, { node: string; at: Vector3[] }>();
	let rig: AssetContainer;
	let view: TransformView;

	beforeAll(async () => {
		const io = new NodeIO()
			.registerExtensions(ALL_EXTENSIONS)
			.registerDependencies({ 'draco3d.decoder': await draco3d.createDecoderModule() });
		for (const node of (await io.read(`${dir}scene.gltf`)).getRoot().listNodes()) {
			const flap = NAMES.find((n) => FLAPS[n].test(node.getParentNode()?.getName() ?? ''));
			if (!flap || !node.getMesh()) continue;
			const at = node
				.getMesh()!
				.listPrimitives()
				.flatMap((p) => {
					const pos = p.getAttribute('POSITION')!;
					return Array.from({ length: pos.getCount() }, (_, i) =>
						Vector3.FromArray(pos.getElement(i, []))
					);
				});
			points.set(flap, { node: node.getName(), at });
		}
		// The rig and its clip alone: no Draco or textures, so NullEngine loads it.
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
	});
	afterAll(() => engine.dispose());

	/** Where a flap's vertices are over the street, as posed, the pivot `y` up. */
	function placed(flap: Flap, y: number): Vector3[] {
		const { node, at } = points.get(flap)!;
		const n = rig.transformNodes.find((t) => t.name === node)!;
		for (let p = n.parent; p; p = p.parent) p.computeWorldMatrix(true);
		const m = n.computeWorldMatrix(true);
		return at.map((p) => Vector3.TransformCoordinates(p, m).addInPlaceFromFloats(0, y, 0));
	}

	describe.each(Object.entries(POSES))('%s', (_, legs) => {
		it.each(NAMES)('%s: its whole sole rests on the street, none of it under', (flap) => {
			const { mode, craft } = settle(legs);
			view.pose(mode.progress, gait(mode, tuning), mode.stand, mode.park, mode.crouch ?? 0);
			const all = placed(flap, craft.position.y);
			expect(Math.min(...all.map((p) => p.y))).toBeGreaterThan(-REST);
			const down = all.filter((p) => p.y < REST);
			let area = 0;
			for (const a of down)
				for (const b of down)
					for (const c of down)
						area = Math.max(area, Vector3.Cross(b.subtract(a), c.subtract(a)).length() / 2);
			expect(area).toBeGreaterThan(SOLE);
		});
	});

	it('walks no deeper into the street than the clip alone took it (half a metre)', () => {
		const { mode } = settle(STOOD);
		let low = 0;
		for (let stride = 0; stride < 2; stride += 0.05) {
			const g = gait({ ...mode, gait: 1, stride }, tuning);
			view.pose(1, g, 1);
			for (const flap of NAMES)
				for (const p of placed(flap, tuning.battloid.footHeight + g.bob)) low = Math.min(low, p.y);
		}
		expect(low).toBeGreaterThan(-0.5);
	});
});
