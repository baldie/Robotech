/**
 * The crouch before the catapult (#2980): when it sinks and springs, that it
 * turns about the rear tyres, and that the craft's merged copy stands through
 * it with only the nose leg drawn live. The tyres themselves are held to the
 * deck in tools/assets/gear-contact.test.ts, on the committed models.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Scene } from '@babylonjs/core/scene';
import { GEAR_PARTS, gearPose } from '../core/gear/gear';
import { createIntro, defaultIntroTuning, stepIntro } from '../core/intro/launch';
import { rotateVector, type Vec3 } from '../core/math';
import {
	CROUCH,
	crouchAngle,
	crouchedPose,
	noseLegLift,
	pickCatapultCrouch,
	WHEELS
} from './catapultCrouch';
import { keepNoseLegLive, POSE_SETTLE_FRAMES } from './craftPose';
import { createCraftSnapshot } from './craftSnapshot';
import { createGearView } from './gear';

const DECK_MS = defaultIntroTuning.deckSeconds * 1000;
const at = (phase: Parameters<typeof crouchAngle>[0], ms: number, calm = false) =>
	crouchAngle(phase, ms, DECK_MS, calm);
const launch = (calm: boolean) => Array.from({ length: 1000 }, (_, ms) => at('launch', ms, calm));

describe('the crouch before the catapult (#2980)', () => {
	it('ships standard, with ?crouch=off the kill switch', () => {
		expect(pickCatapultCrouch('')).toBe(true);
		expect(pickCatapultCrouch('?crouch=on')).toBe(true);
		expect(pickCatapultCrouch('?crouch=off')).toBe(false);
	});

	it('is level at the title, early in the deck move and in flight', () => {
		expect(at('title', 60_000)).toBe(0);
		expect(at('deck', 0)).toBe(0);
		expect(at('deck', DECK_MS - CROUCH.holdMs - CROUCH.sinkMs)).toBe(0);
		expect(at('flight', 0)).toBe(0);
	});

	it('sinks late in the deck move and holds there until the catapult fires', () => {
		let before = 0;
		for (let ms = 0; ms <= DECK_MS; ms += 10) {
			expect(at('deck', ms)).toBeGreaterThanOrEqual(before);
			before = at('deck', ms);
		}
		for (let ms = DECK_MS - CROUCH.holdMs; ms <= DECK_MS; ms += 10)
			expect(at('deck', ms)).toBe(CROUCH.angle);
		// The first frames of the throw may be drawn from just before its first step.
		expect(at('launch', -10)).toBe(CROUCH.angle);
	});

	it('springs up in the first quarter second, past level once and by a little', () => {
		const angles = launch(false);
		expect(angles[0]).toBe(CROUCH.angle);
		expect(angles.slice(CROUCH.springMs).every((a) => a === 0)).toBe(true);
		const past = angles.filter((a, i) => i > 0 && a < 0 !== angles[i - 1]! < 0);
		expect(past).toHaveLength(2);
		const least = Math.min(...angles);
		expect(least).toBeLessThan(-0.05 * CROUCH.angle);
		expect(least).toBeGreaterThan(-0.25 * CROUCH.angle);
	});

	it('has no spring with reduced motion on: it only eases back level', () => {
		const angles = launch(true);
		expect(angles[0]).toBe(CROUCH.angle);
		for (let i = 1; i < angles.length; i++) expect(angles[i]).toBeLessThanOrEqual(angles[i - 1]!);
		expect(Math.min(...angles)).toBe(0);
		// Never a jump: under a tenth of the way in any one 60 Hz frame.
		for (let i = 17; i < angles.length; i++)
			expect(angles[i - 17]! - angles[i]!).toBeLessThan(CROUCH.angle / 10);
	});

	it('tips the nose down about where the rear tyres stand, whichever way the craft faces', () => {
		const pose = { ...createIntro().craft };
		expect(crouchedPose(pose, 0)).toBe(pose);
		const down = crouchedPose(pose, CROUCH.angle);
		const place = (p: typeof pose, v: Vec3) => {
			const r = rotateVector(p.orientation, v);
			return new Vector3(p.position.x + r.x, p.position.y + r.y, p.position.z + r.z);
		};
		const rear = { x: 0, y: WHEELS.y, z: WHEELS.rear };
		expect(Vector3.Distance(place(down, rear), place(pose, rear))).toBeLessThan(1e-9);
		const nose = { x: 0, y: 0, z: 8 };
		expect(place(down, nose).y).toBeLessThan(place(pose, nose).y - 0.5);
		expect(down.speed).toBe(pose.speed);
	});
});

describe("the craft's merged copy through the crouch (#2980)", () => {
	const engine = new NullEngine();
	let scene: Scene;
	afterEach(() => scene.dispose());

	/** A craft of a few boxes with the gear's pivots, scaled and mirrored as the loaded models are. */
	function rig(keep: boolean) {
		scene = new Scene(engine);
		new FreeCamera('camera', new Vector3(0, 0, -20), scene);
		const fighter = new TransformNode('fighter', scene);
		fighter.rotationQuaternion = Quaternion.Identity();
		const body = new TransformNode('Aircraft alignment', scene);
		body.parent = fighter;
		body.rotationQuaternion = new Quaternion(0, 1, 0, 0);
		const root = new TransformNode('__root__', scene);
		root.parent = body;
		root.scaling.set(1, 1, -1);
		const asset = new TransformNode('AssetRoot', scene);
		asset.parent = root;
		asset.scaling.setAll(0.7276);
		const paint = new StandardMaterial('paint', scene);
		const box = (name: string, parent: TransformNode) => {
			const mesh = CreateBox(name, { size: 1 }, scene);
			mesh.material = paint;
			mesh.parent = parent;
			return mesh;
		};
		const pivots = GEAR_PARTS.map((name, i) => {
			const pivot = new TransformNode(name, scene);
			pivot.parent = asset;
			pivot.position.set(0, 0.9, i - 5);
			return pivot;
		});
		const meshes = [
			box('hull', asset),
			box('fin', asset),
			...pivots.map((p) => box(`${p.name} skin`, p))
		];
		if (keep) keepNoseLegLive(meshes);
		const gear = createGearView(pivots, body)!;
		gear.pose({ ...gearPose(1), noseLift: 0 });
		// Placed under the asset's own root, below the mirror, as the game's snapshot is.
		const snapshot = createCraftSnapshot(scene, body, asset, meshes);
		for (const mesh of snapshot.meshes) mesh.isReady = () => true;
		const leg = pivots[GEAR_PARTS.indexOf('Gear.Nose')]!;
		return { fighter, gear, snapshot, leg };
	}

	/** Every frame from the launch press into flight: how many the copy stood in for. */
	function play(keep: boolean) {
		const { fighter, gear, snapshot, leg } = rig(keep);
		for (let i = 0; i < POSE_SETTLE_FRAMES + 20; i++) scene.render();
		const stood = snapshot.standing;
		const home = leg.position.asArray();
		let intro = createIntro('deck');
		let frames = 0;
		let standing = 0;
		let lifted = 0;
		while (intro.phase !== 'flight') {
			intro = stepIntro(intro, 1000 / 60, false, defaultIntroTuning, 5);
			const angle = crouchAngle(intro.phase, intro.phaseMs, DECK_MS, false);
			const drawn = crouchedPose(intro.craft, angle);
			const q = drawn.orientation;
			fighter.rotationQuaternion!.set(q.x, q.y, q.z, q.w);
			gear.pose({ ...gearPose(1), noseLift: noseLegLift(angle) });
			lifted = Math.max(lifted, (leg.position.y - home[1]!) * 0.7276);
			scene.render();
			frames++;
			if (snapshot.standing) standing++;
		}
		return { stood, frames, standing, lifted, home, leg };
	}

	it('stands on every frame of it, the nose leg pressed up in metres and put home again', () => {
		const { stood, frames, standing, lifted, home, leg } = play(true);
		expect(stood).toBe(true);
		expect(standing).toBe(frames);
		expect(lifted).toBeCloseTo(noseLegLift(CROUCH.angle), 6);
		expect(leg.position.asArray()).toEqual(home);
	});

	it('would drop out just before the launch were the leg merged with the rest', () => {
		const { stood, frames, standing } = play(false);
		expect(stood).toBe(true);
		expect(standing).toBeLessThan(frames);
	});
});
