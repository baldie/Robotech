/**
 * The reach-in (#701) on the real Battloid rig (#2048). David: "lets use the
 * left hand because it is not holding the gun". The left arm always did go to
 * the opening, but the right arm held the gun pod straight out ahead, so as
 * the body leaned in after the hand, the gun arm and its pod went through the
 * facade first and read as the reaching arm. These pin it on the asset the
 * game loads (public/assets/vermillion/battloid, not LFS): the free hand is
 * the one that goes in, ahead of the gun hand and the pod's muzzle, and the
 * pod stays in the other hand throughout.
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
import type { Gait } from '../core/guardian/guardian';
import {
	CAR_THROW,
	followArm,
	holdArm,
	LEFT_ARM,
	releaseMs,
	WAIST,
	type ThrowArm
} from '../core/guardian/carThrow';
import { STEP_MS } from '../core/loop';
import { createTransformView, type TransformView } from './transform';

const DIR = 'public/assets/vermillion/battloid/';
const AT_REST = { left: 0, right: 0 } as unknown as Gait;

/** Each mesh node's local bounds, read before the meshes are dropped (the rig is all a pose needs). */
const bounds = new Map<string, { min: number[]; max: number[] }>();

/** The battloid glTF with its nodes and clip but no meshes: no Draco, no textures, so NullEngine loads it. */
function rigOnly(): string {
	const g = JSON.parse(readFileSync(`${DIR}scene.gltf`, 'utf8'));
	for (const n of g.nodes) {
		if (n.mesh !== undefined) {
			const a = g.accessors[g.meshes[n.mesh].primitives[0].attributes.POSITION];
			bounds.set(n.name, { min: a.min, max: a.max });
		}
		delete n.mesh;
	}
	for (const k of ['meshes', 'materials', 'textures', 'images', 'samplers']) delete g[k];
	g.extensionsRequired = [];
	g.extensionsUsed = [];
	const bin = readFileSync(`${DIR}scene.bin`).toString('base64');
	g.buffers[0].uri = `data:application/octet-stream;base64,${bin}`;
	return `data:${JSON.stringify(g)}`;
}

let engine: NullEngine;
let rig: AssetContainer;
let view: TransformView;

beforeAll(async () => {
	engine = new NullEngine();
	const scene = new Scene(engine);
	rig = await LoadAssetContainerAsync(rigOnly(), scene, { pluginExtension: '.gltf' });
	rig.addAllToScene();
	view = createTransformView(rig.animationGroups)!;
});

afterAll(() => engine.dispose());

const node = (re: RegExp): TransformNode => {
	const n = rig.transformNodes.find((t) => re.test(t.name));
	if (!n) throw new Error(`no node ${re}`);
	return n;
};
const at = (re: RegExp): Vector3 => {
	const n = node(re);
	n.computeWorldMatrix(true);
	return n.getAbsolutePosition().clone();
};
/** How far along the nose (the rig's glTF -z: the arms point it at rest), world units. */
const ahead = (p: Vector3): number => {
	const parent = node(/Left Shoulder_\d+$/).parent as TransformNode;
	const local = Vector3.TransformCoordinates(p, Matrix.Invert(parent.getWorldMatrix()));
	return -local.z;
};
/** The gun pod's muzzle: the foremost corner of the meshes on its bone. */
const muzzle = (): number => {
	let best = -Infinity;
	for (const kid of node(/GUN_Bone/).getChildren() as TransformNode[]) {
		const b = bounds.get(kid.name);
		if (!b) continue;
		kid.computeWorldMatrix(true);
		for (let i = 0; i < 8; i++) {
			const corner = new Vector3(
				(i & 1 ? b.max : b.min)[0]!,
				(i & 2 ? b.max : b.min)[1]!,
				(i & 4 ? b.max : b.min)[2]!
			);
			best = Math.max(best, ahead(Vector3.TransformCoordinates(corner, kid.getWorldMatrix())));
		}
	}
	return best;
};

const LEFT = /Wrist_STATIC\.L_/;
const RIGHT = /Wrist_STATIC\.R_/;
const GUN = /GUN_Bone/;

describe('the reach-in on the Battloid rig (#2048): the free left hand goes in, not the gun hand', () => {
	/** Stood as a Battloid, the left hand `amount` of the way to a doorway ahead of its left shoulder. */
	function reach(amount: number) {
		view.pose(1, AT_REST, 1);
		const shoulder = at(/Left Shoulder_\d+$/);
		const fist = view.fist() ?? at(LEFT);
		const parent = node(/Left Shoulder_\d+$/).parent as TransformNode;
		const nose = Vector3.TransformNormal(
			new Vector3(0, 0, -1),
			parent.getWorldMatrix()
		).normalize();
		const arm = Vector3.Distance(shoulder, at(LEFT));
		// Out along the nose most of the arm's length, and down past where the fist rests: into a door.
		const target = shoulder
			.add(nose.scale(arm * 0.95))
			.add(new Vector3(0, fist.y - shoulder.y - 1, 0));
		view.pose(1, AT_REST, 1, 0, 0, { amount, target, lean: 0 });
		return target;
	}

	it('carries the left fist to the opening', () => {
		const target = reach(1);
		expect(Vector3.Distance(view.fist()!, target)).toBeLessThan(0.05);
	});

	it('keeps the gun pod in the right hand, at rest and reaching', () => {
		view.pose(1, AT_REST, 1);
		expect(Vector3.Distance(at(GUN), at(RIGHT))).toBeLessThan(1.5);
		expect(Vector3.Distance(at(GUN), at(LEFT))).toBeGreaterThan(4);
		reach(1);
		expect(Vector3.Distance(at(GUN), at(RIGHT))).toBeLessThan(1.5);
		expect(Vector3.Distance(at(GUN), at(LEFT))).toBeGreaterThan(4);
	});

	it('goes in with the free hand first: the reaching fist is ahead of the gun hand and the muzzle', () => {
		reach(1);
		const fist = ahead(view.fist()!);
		expect(fist).toBeGreaterThan(ahead(at(RIGHT)) + 1);
		expect(fist).toBeGreaterThan(muzzle());
	});

	it('brings the left hand with the arm: its fingers stay on the wrist', () => {
		view.pose(1, AT_REST, 1);
		const rest = Vector3.Distance(at(/GUN\.L_/), at(LEFT));
		reach(1);
		expect(Vector3.Distance(at(/GUN\.L_/), at(LEFT))).toBeCloseTo(rest, 2);
	});

	it('leaves the clip alone with no reach', () => {
		view.pose(1, AT_REST, 1);
		const gun = at(GUN);
		view.pose(1, AT_REST, 1, 0, 0, null);
		expect(Vector3.Distance(at(GUN), gun)).toBeLessThan(1e-6);
	});
});

describe('the car pitched on the Battloid rig (#2843): the left arm and the torso', () => {
	/** The rig as the test loads it faces -z, its left +x: core's frame turned half round. */
	const pose = (arm: ThrowArm | null) => {
		const p = arm && new Vector3(-arm.hand.right, arm.hand.up, -arm.hand.ahead);
		view.pose(1, AT_REST, 1, 0, 0, arm && p ? { ...arm, target: p, lean: 0 } : null);
		return p;
	};
	const held = (throwMs: number) => holdArm({ car: 0, ms: CAR_THROW.liftMs, armed: true, throwMs });
	const SHOULDER = /Left Shoulder_\d+$/;

	it("core's shoulder and arm are the asset's", () => {
		pose(null);
		const s = at(SHOULDER);
		expect(s.x).toBeCloseTo(-LEFT_ARM.shoulder.right, 1);
		expect(s.y).toBeCloseTo(LEFT_ARM.shoulder.up, 1);
		expect(s.z).toBeCloseTo(-LEFT_ARM.shoulder.ahead, 1);
	});

	it('the palm is under the car every step to the release', () => {
		for (let ms = 0; ms <= releaseMs(); ms += STEP_MS) {
			const p = pose(held(ms))!;
			expect(Vector3.Distance(view.fist()!, p)).toBeLessThan(0.05);
		}
	});

	it('the torso turns over still feet: the left shoulder back, then through', () => {
		pose(null);
		const foot = at(/Exhaust\.LOWERx\.L_/);
		const rest = ahead(at(SHOULDER));
		pose(held(CAR_THROW.windMs));
		expect(ahead(at(SHOULDER))).toBeLessThan(rest - 1);
		expect(Vector3.Distance(at(/Exhaust\.LOWERx\.L_/), foot)).toBeLessThan(1e-6);
		pose(held(releaseMs()));
		expect(ahead(at(SHOULDER))).toBeGreaterThan(rest + 1);
		expect(Vector3.Distance(at(GUN), at(RIGHT))).toBeLessThan(1.5);
	});

	/** The torso's lean forward from the hips to the chest, radians. */
	const lean = () => {
		const hips = at(/LEG\.UPPER\.R_/)
			.add(at(/LEG\.UPPER\.L_/))
			.scale(0.5);
		const chest = at(/Bone\.Chest\.001_/).subtract(hips);
		return Math.atan2(-chest.z, chest.y);
	};

	it("core's waist is the asset's hip joints (#2886)", () => {
		pose(null);
		const hips = at(/LEG\.UPPER\.R_/)
			.add(at(/LEG\.UPPER\.L_/))
			.scale(0.5);
		expect(hips.y).toBeCloseTo(WAIST.up, 1);
		expect(hips.z).toBeCloseTo(-WAIST.ahead, 1);
	});

	it('bends forward at the waist as the arm comes through, over still legs, and straightens (#2886)', () => {
		pose(null);
		const legs = [
			/LEG\.UPPER\.R_/,
			/LEG\.UPPER\.L_/,
			/LEG\.LOWER/,
			/Exhaust\.LOWER\.R_/,
			/Exhaust\.LOWERx\.L_/,
			/GearDoor\.MainL/
		];
		const stood = legs.map(at);
		const upright = lean();
		const leans: number[] = [];
		const seen = (arm: ThrowArm) => {
			pose(arm);
			leans.push(lean() - upright);
			legs.forEach((re, i) => expect(Vector3.Distance(at(re), stood[i]!)).toBeLessThan(1e-6));
		};
		for (let ms = 0; ms < releaseMs(); ms += STEP_MS) seen(held(ms));
		const gone = leans.length;
		for (let ms = 0; ms <= CAR_THROW.followMs + CAR_THROW.homeMs + STEP_MS; ms += STEP_MS)
			seen(followArm(ms));
		expect(leans[gone]).toBeGreaterThan(0.25);
		expect(Math.max(...leans)).toBeGreaterThan(0.5);
		expect(leans.indexOf(Math.max(...leans))).toBeGreaterThan(gone + 5);
		expect(leans.at(-1)).toBeCloseTo(0, 6);
		// No jolt anywhere: under 5 degrees a tick.
		for (let i = 1; i < leans.length; i++)
			expect(Math.abs(leans[i]! - leans[i - 1]!)).toBeLessThan(0.087);
	});

	it('is back in its own stance once the arm is home', () => {
		pose(null);
		const rest = [at(LEFT), at(GUN), at(SHOULDER)];
		pose(followArm(CAR_THROW.followMs + CAR_THROW.homeMs));
		[at(LEFT), at(GUN), at(SHOULDER)].forEach((p, i) =>
			expect(Vector3.Distance(p, rest[i]!)).toBeLessThan(1e-3)
		);
	});
});
