/** The MIA camera never swings into a building as it turns to the killer (#3090). */
import { describe, expect, it } from 'vitest';
import type { Box } from '../collision/proxy';
import type { Mia } from '../death/death';
import { length, sub, type Vec3 } from '../math';
import { footCamera } from '../onfoot/camera';
import { createPilot, PILOT } from '../onfoot/pilot';
import { clearTurn, killerAngle, MIA_CLEAR, turnToKiller, wallReach, type Reach } from './miaTurn';
import { boxAt, checkSwings, miaCity, miaEyes, STEPS, type Kill } from './miaClear.checks';

/** The issue's kill: a Battloid by building 493 of city 1, shot from its side over a clear line. */
const KILL: Kill = {
	at: { x: 412.39, y: 11.37, z: 202.36 },
	yaw: 2.6113,
	from: { x: 323.43, y: 9, z: 63.75 },
	form: 'battloid'
};

describe('the MIA swing beside a building (#3090)', () => {
	const city = miaCity(1);

	it('starts in the open and ends in the open', () => {
		const { before, drawn } = miaEyes(city, KILL, [1]);
		expect(boxAt(city.solid, before.eye)).toBeNull();
		expect(boxAt(city.solid, drawn[0]!.eye)).toBeNull();
	});

	it('is in no building at any moment of the swing', () => {
		const { drawn } = miaEyes(city, KILL, STEPS);
		expect(drawn.filter((v) => boxAt(city.solid, v.eye))).toEqual([]);
	});

	it('still faces the killer from a seat a wall had already pulled in to 7 m', () => {
		const kill: Kill = {
			at: { x: -516.1110646887682, y: 6, z: -334.52522647567093 },
			yaw: 1.728003594501177,
			from: { x: -391.7597054930412, y: 9, z: -400.46073012198474 },
			form: 'guardian'
		};
		const v = miaEyes(city, kill, [1]).drawn[0]!;
		expect(Math.abs(killerAngle(v, kill.at, kill.from))).toBeLessThan(0.02);
		expect(boxAt(city.solid, v.eye)).toBeNull();
	});

	it('keeps out from other spots and in every form, and mostly still faces the killer', () => {
		expect(checkSwings(city, 45, 3)).toBeGreaterThan(30);
	});
});

const UP: Vec3 = { x: 0, y: 1, z: 0 };
const at: Vec3 = { x: 0, y: 10, z: 0 };
const chase = { eye: { x: 0, y: 14, z: -30 }, target: at, up: UP };
const mia: Mia = { atMs: 0, afoot: false, at, from: { x: 100, y: 10, z: 0 } };
const open: Reach = (from, to) => length(sub(to, from));
const off = (v: { eye: Vec3 }) => length(sub(v.eye, at));

describe('the swing round what is solid (#3090)', () => {
	it('is the plain turn in the open', () => {
		const v = clearTurn(chase, mia, 0.6, open, MIA_CLEAR.craft);
		const plain = turnToKiller(chase, mia, 0.6);
		expect(length(sub(v.eye, plain.eye))).toBeLessThan(1e-9);
		expect(length(sub(v.target, plain.target))).toBeLessThan(1e-9);
	});

	it('comes in past a wall that leaves room, with no jump, and still ends facing the killer', () => {
		// 20 m of room in the middle of the way round only.
		const tight: Reach = (from, to) => {
			const a = Math.atan2(-to.x, -to.z);
			return a > 0.5 && a < 0.8 ? 20 : open(from, to);
		};
		const views = Array.from({ length: 101 }, (_, i) =>
			clearTurn(chase, mia, i / 100, tight, MIA_CLEAR.craft)
		);
		expect(Math.min(...views.map(off))).toBeLessThanOrEqual(20 + 1e-9);
		views.forEach((v, i) => {
			if (i) expect(Math.abs(off(v) - off(views[i - 1]!))).toBeLessThan(1);
		});
		expect(off(views[100]!)).toBeCloseTo(off(chase), 6);
		expect(Math.abs(killerAngle(views[100]!, at, mia.from!))).toBeLessThan(1e-6);
	});

	it('turns all the way in the open from a seat a wall had already pulled in close', () => {
		for (const boom of [3, 6.7, 9.1, 13.9])
			for (let k = 0; k < 12; k++) {
				const b = 0.3 + k * 0.47;
				const eye = { x: -Math.sin(b) * boom, y: 11.3, z: -Math.cos(b) * boom };
				const v = clearTurn({ eye, target: at, up: UP }, mia, 1, open, MIA_CLEAR.craft);
				expect(Math.abs(killerAngle(v, at, mia.from!)), `boom ${boom}, ${b}`).toBeLessThan(1e-6);
			}
	});

	it('on foot, back to a wall, turns to a killer at either side', () => {
		const feet: Vec3 = { x: 0, y: 0, z: 0 };
		const pilot = { ...createPilot(feet, 0), yaw: 0, pitch: 0 };
		const wall: Box = {
			center: { x: 0, y: 2, z: -4 },
			half: { x: 20, y: 2, z: 3 },
			orientation: { x: 0, y: 0, z: 0, w: 1 }
		};
		const shoulder = footCamera(pilot, null, 16, PILOT, [wall]);
		for (const deg of [-90, -60, -30, 30, 60, 90]) {
			const a = (deg * Math.PI) / 180;
			const from = { x: Math.sin(a) * 50, y: 0, z: Math.cos(a) * 50 };
			const dead: Mia = { atMs: 0, afoot: true, at: feet, from };
			const v = clearTurn(shoulder, dead, 1, wallReach([wall]), MIA_CLEAR.foot);
			expect(Math.abs(killerAngle(v, feet, from)), `${deg}`).toBeLessThan(1e-6);
			expect(boxAt([wall], v.eye)).toBeNull();
		}
	});

	it('stops short of a wall that would bring it onto the wreck', () => {
		const shut: Reach = (from, to) => (Math.atan2(-to.x, -to.z) > 0.6 ? 5 : open(from, to));
		const v = clearTurn(chase, mia, 1, shut, MIA_CLEAR.craft);
		expect(off(v)).toBeCloseTo(off(chase), 6);
		const left = Math.abs(killerAngle(v, at, mia.from!));
		expect(left).toBeGreaterThan(Math.PI / 2 - 0.6);
		expect(left).toBeLessThan(Math.PI / 2 - 0.5);
	});

	it('on foot, keeps the shoulder camera out of the wall beside the pilot', () => {
		const feet: Vec3 = { x: 0, y: 0, z: 0 };
		const pilot = { ...createPilot(feet, 0), yaw: 0, pitch: 0 };
		// A wall 1 m off the pilot's left: the swing to a killer on the right takes the eye there.
		const wall: Box = {
			center: { x: -4, y: 2, z: 0 },
			half: { x: 3, y: 2, z: 20 },
			orientation: { x: 0, y: 0, z: 0, w: 1 }
		};
		const shoulder = footCamera(pilot, null, 16, PILOT, [wall]);
		const dead: Mia = { atMs: 0, afoot: true, at: feet, from: { x: 50, y: 0, z: 0 } };
		expect(boxAt([wall], turnToKiller(shoulder, dead, 1).eye)).not.toBeNull();
		for (const k of STEPS) {
			const v = clearTurn(shoulder, dead, k, wallReach([wall]), MIA_CLEAR.foot);
			expect(boxAt([wall], v.eye)).toBeNull();
			expect(length(sub(v.eye, shoulder.pivot))).toBeGreaterThan(MIA_CLEAR.foot.nearest - 1e-6);
		}
	});
});
