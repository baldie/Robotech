import { describe, expect, it } from 'vitest';
import { chaseCamera } from '../camera/chase';
import type { FlightState } from '../flight/model';
import type { Vec3 } from '../math';
import { defaultGuardianTuning } from './guardian';
import {
	footfallThud,
	footfallThudAt,
	gunAim,
	gunLineAim,
	landingThud,
	orbit,
	pickSeat,
	streetView
} from './view';

const east = { x: 0, y: Math.SQRT1_2, z: 0, w: Math.SQRT1_2 };
const pose: FlightState = { position: { x: 100, y: 4, z: 50 }, orientation: east, speed: 0 };
const chase = chaseCamera(pose, null, 16, 0.12);

describe('streetView (#218)', () => {
	it('is the chase seat while it is a fighter', () => {
		expect(streetView(chase, pose, 0)).toEqual(chase);
	});

	it('in Guardian sits closer, looks over the machine down the street ahead', () => {
		const view = streetView(chase, pose, 1);
		const behind = (v: typeof chase) => pose.position.x - v.eye.x;
		expect(behind(view)).toBeLessThan(behind(chase));
		expect(behind(view)).toBeGreaterThan(12);
		// Its eye above the cockpit; the aim down the street, past the machine.
		expect(view.eye.y).toBeGreaterThan(pose.position.y + 4);
		expect(view.target.x).toBeGreaterThan(pose.position.x + 10);
		expect(view.up).toEqual(chase.up);
	});

	it('eases between the two through the transform', () => {
		const half = streetView(chase, pose, 0.5);
		const full = streetView(chase, pose, 1);
		expect(half.eye.x).toBeGreaterThan(chase.eye.x);
		expect(half.eye.x).toBeLessThan(full.eye.x);
	});
});

describe('the thuds (#218)', () => {
	it('lands harder the faster it comes down; a step off a kerb is no thud', () => {
		const t = defaultGuardianTuning;
		expect(landingThud(t.thudSpeed - 0.1, t)).toBeNull();
		const soft = landingThud(8, t)!;
		const hard = landingThud(30, t)!;
		expect(hard.shake).toBeGreaterThan(soft.shake);
		expect(hard.sound).toBeGreaterThan(soft.sound);
		expect(hard.sound).toBeLessThanOrEqual(1);
		expect(landingThud(500, t)!.sound).toBe(1);
	});

	it('stomps smaller than any landing', () => {
		const t = defaultGuardianTuning;
		expect(footfallThud.shake).toBeLessThan(landingThud(t.thudSpeed, t)!.shake);
		expect(footfallThud.sound).toBeLessThan(landingThud(t.thudSpeed, t)!.sound);
		expect(footfallThud.sound).toBeLessThan(1);
	});
});

describe('the debug seat (?seat=, #218)', () => {
	it('reads degrees, and nothing without it', () => {
		expect(pickSeat('')).toBeNull();
		expect(pickSeat('?seat=90')).toBe(90);
		expect(pickSeat('?seat=side')).toBeNull();
	});

	it('swings the eye round the craft, keeping its distance and height', () => {
		const side = orbit(chase, pose.position, 90);
		const flat = (v: { x: number; z: number }) => Math.hypot(v.x - 100, v.z - 50);
		expect(flat(side.eye)).toBeCloseTo(flat(chase.eye), 6);
		expect(side.eye.y).toBeCloseTo(chase.eye.y, 6);
		// Chase sits west of an east-facing craft; a quarter turn puts it to one side.
		expect(Math.abs(side.eye.x - 100)).toBeLessThan(1e-6);
		expect(orbit(chase, pose.position, 0)).toEqual(chase);
	});
});

describe('the Battloid seat (#219)', () => {
	const standingPose: FlightState = { ...pose, position: { x: 100, y: 11.37, z: 50 } };
	it('is the Guardian seat until it stands', () => {
		expect(streetView(chase, pose, 1, 0)).toEqual(streetView(chase, pose, 1));
	});

	it('stands behind the robot at its head, looking down the street ahead', () => {
		const view = streetView(chase, standingPose, 1, 1);
		const behind = pose.position.x - view.eye.x;
		expect(behind).toBeGreaterThan(12);
		// About the robot's head height, a little over it.
		expect(view.eye.y - standingPose.position.y).toBeGreaterThan(0);
		expect(view.eye.y - standingPose.position.y).toBeLessThan(5);
		// Aimed ahead and level-ish: the street at eye level, not the robot's back.
		expect(view.target.x).toBeGreaterThan(standingPose.position.x + 15);
		expect(Math.abs(view.target.y - view.eye.y)).toBeLessThan(6);
	});

	it('stomps harder as it stands', () => {
		expect(footfallThudAt(0)).toEqual(footfallThud);
		expect(footfallThudAt(1).shake).toBeGreaterThan(footfallThud.shake);
		expect(footfallThudAt(1).sound).toBeGreaterThan(footfallThud.sound);
	});
});

describe('the Battloid shoulder (#219)', () => {
	it('sits to the right of the robot, looking parallel to its heading', () => {
		const standingPose: FlightState = { ...pose, position: { x: 100, y: 11.37, z: 50 } };
		const view = streetView(chase, standingPose, 1, 1);
		// Facing +X, the right hand is -Z.
		expect(view.eye.z).toBeLessThan(standingPose.position.z - 3);
		expect(view.target.z).toBeCloseTo(view.eye.z, 6);
		// Guardian stays centred.
		expect(streetView(chase, pose, 1).eye.z).toBeCloseTo(pose.position.z, 6);
	});
});

describe('the gun’s line (#220)', () => {
	it('starts at the street seat’s eye and runs level down the street, through the screen’s middle', () => {
		for (const stand of [0, 1]) {
			const view = streetView(chase, pose, 1, stand);
			const aim = gunAim(pose, stand);
			expect(aim.origin).toEqual(view.eye);
			// Level, along the heading (east is +x).
			expect(aim.direction.y).toBe(0);
			expect(aim.direction.x).toBeCloseTo(1);
			// The camera's own line, flattened, is the same: the middle of the screen.
			const look = { x: view.target.x - view.eye.x, z: view.target.z - view.eye.z };
			expect(Math.atan2(look.z, look.x)).toBeCloseTo(Math.atan2(aim.direction.z, aim.direction.x));
		}
	});
});

describe('looking up and down (#546)', () => {
	const pitchOf = (v: { x: number; y: number; z: number }) => Math.atan2(v.y, Math.hypot(v.x, v.z));
	const lookOf = (view: { eye: Vec3; target: Vec3 }) => ({
		x: view.target.x - view.eye.x,
		y: view.target.y - view.eye.y,
		z: view.target.z - view.eye.z
	});

	it('tilts the camera about its eye: the eye never moves', () => {
		for (const stand of [0, 1]) {
			const level = streetView(chase, pose, 1, stand);
			const up = streetView(chase, pose, 1, stand, 0.5);
			expect(up.eye).toEqual(level.eye);
			expect(pitchOf(lookOf(up))).toBeCloseTo(pitchOf(lookOf(level)) + 0.5, 9);
		}
	});

	it('leaves the fighter’s chase alone', () => {
		expect(streetView(chase, pose, 0, 0, 0.5)).toEqual(chase);
	});

	it('tilts the gun’s level line by the same angle, still down the heading', () => {
		const aim = gunAim(pose, 0, null, 0.4);
		expect(pitchOf(aim.direction)).toBeCloseTo(0.4, 9);
		expect(aim.direction.z).toBeCloseTo(0, 9);
		expect(Math.hypot(aim.direction.x, aim.direction.y, aim.direction.z)).toBeCloseTo(1, 9);
		expect(gunAim(pose, 0, null, -0.3).direction.y).toBeLessThan(0);
	});

	it('sends the reticle’s ray out of the tilted camera: the middle of the screen is its line', () => {
		for (const stand of [0, 1]) {
			const view = streetView(chase, pose, 1, stand, 0.6);
			const aim = gunAim(pose, stand, { x: 0, y: 0 }, 0.6);
			expect(aim.origin).toEqual(view.eye);
			expect(pitchOf(aim.direction)).toBeCloseTo(pitchOf(lookOf(view)), 9);
			// A reticle above the middle aims higher still: up at the roofs.
			const high = gunAim(pose, stand, { x: 0, y: 0.3 }, 0.6);
			expect(pitchOf(high.direction)).toBeGreaterThan(pitchOf(aim.direction));
		}
	});

	it('scales Guardian and Battloid camera distance and switches to first person with matching gun aim (#3396)', () => {
		for (const stand of [0, 1]) {
			const def = streetView(chase, pose, 1, stand, 0);
			const near = streetView(chase, pose, 1, stand, 0, { scale: 0.5, firstPerson: false });
			const far = streetView(chase, pose, 1, stand, 0, { scale: 1.5, firstPerson: false });
			const dist = (v: typeof def) =>
				Math.hypot(v.eye.x - pose.position.x, v.eye.z - pose.position.z);
			expect(dist(near)).toBeLessThan(dist(def));
			expect(dist(near)).toBeGreaterThanOrEqual(stand === 0 ? 16.4 : 14.4);
			expect(dist(far)).toBeGreaterThan(dist(def));

			const fp = streetView(chase, pose, 1, stand, 0.25, { scale: 0.5, firstPerson: true });
			expect(fp.eye.x).toBeCloseTo(pose.position.x, 6);
			expect(fp.eye.z).toBeCloseTo(pose.position.z, 6);
			expect(fp.eye.y).toBeGreaterThan(pose.position.y);
			const aim = gunAim(pose, stand, { x: 0, y: 0 }, 0.25, { scale: 0.5, firstPerson: true });
			expect(aim.origin).toEqual(fp.eye);
			expect(pitchOf(aim.direction)).toBeCloseTo(0.25, 6);
		}
	});

	it('gunLineAim puts the reticle on the exact gunAim line at every stand, tilt, heading and zoom (#4580)', () => {
		const headings = [
			pose.orientation,
			{ x: 0, y: 0, z: 0, w: 1 },
			{ x: 0, y: Math.sin(0.6), z: 0, w: Math.cos(0.6) },
			{ x: 0, y: -Math.sin(1.1), z: 0, w: Math.cos(1.1) }
		];
		const zooms = [
			undefined,
			{ scale: 0.5, firstPerson: false },
			{ scale: 1.5, firstPerson: false },
			{ scale: 0.5, firstPerson: true }
		];
		for (const orientation of headings) {
			const turned = { ...pose, orientation };
			for (const stand of [0, 0.5, 1])
				for (const tilt of [-0.43, 0, 0.3, 0.69])
					for (const zoom of zooms) {
						const pt = gunLineAim(turned, stand, tilt, zoom);
						expect(pt.x).toBeCloseTo(0, 9);
						if (zoom?.firstPerson) expect(pt.y).toBeCloseTo(0, 9);
						else expect(pt.y).toBeGreaterThan(0.04);
						const viaReticle = gunAim(turned, stand, pt, tilt, zoom);
						const raw = gunAim(turned, stand, null, tilt, zoom);
						expect(viaReticle.origin).toEqual(raw.origin);
						expect(viaReticle.direction.x).toBeCloseTo(raw.direction.x, 9);
						expect(viaReticle.direction.y).toBeCloseTo(raw.direction.y, 9);
						expect(viaReticle.direction.z).toBeCloseTo(raw.direction.z, 9);
					}
		}
	});
});
