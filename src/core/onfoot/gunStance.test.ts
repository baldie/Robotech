// The rider's shooting stance (#4081). Firing "brings the other hand up to
// steady the blaster, turns the shoulders side-on and bends the knees".
import { describe, expect, it } from 'vitest';
import { add, length, rotateVector, scale, sub, type Quat, type Vec3 } from '../math';
import {
	contactPoints,
	GUN_STANCE,
	jointFrames,
	pickGunStance,
	pilotBody,
	SLIDE_ARM,
	type PilotBodyInput,
	type PilotBodyPose
} from './pilotRig';

const STILL: PilotBodyInput = { stride: 0, gait: 0, crouch: 0, air: 0, vy: 0, moving: 0, pace: 0 };
const RUN: PilotBodyInput = { ...STILL, gait: 1, moving: 1, pace: 8.5 };
const BODIES: Record<string, PilotBodyInput> = {
	standing: STILL,
	kneeling: { ...STILL, crouch: 1 },
	'crouch-walking': { ...STILL, crouch: 1, moving: 1, gait: 0.3, stride: 0.4 },
	running: { ...RUN, stride: 0.5 },
	strafing: { ...RUN, pace: 5, travel: Math.PI / 2, stride: 1.2 },
	jumping: { ...STILL, air: 1, vy: 3 }
};
const PITCHES = [-1.38, -0.6, 0, 0.6, 1.38];
const other = { L: 'R', R: 'L' } as const;
type Side = 'L' | 'R';

const firing = (body: PilotBodyInput, side: Side, pitch = 0, brace = 1): PilotBodyInput => ({
	...body,
	aim: { k: 1, pitch, side },
	...(brace > 0 ? { brace: { k: brace, pitch, side } } : {})
});

/** `side`'s arm on the Earth pilot, whose arms are its own: shoulder, elbow, wrist, the fist's middle and the way it points. */
function armOf(body: PilotBodyPose, side: Side) {
	const { at, turn } = jointFrames(body);
	const s = side === 'L' ? 1 : -1;
	const out = (q: Quat, m: number) => rotateVector(q, { x: s * m, y: 0, z: 0 });
	const { shoulder: rest, upper, wrist: fore } = SLIDE_ARM;
	const shoulder = add(at.chest, rotateVector(turn.chest, { ...rest, x: s * rest.x }));
	const elbow = add(shoulder, out(turn[`upper_arm_${side}`], upper));
	const wrist = add(elbow, out(turn[`lower_arm_${side}`], fore));
	const points = out(turn[`hand_${side}`], 1);
	return { shoulder, elbow, wrist, points, fist: add(wrist, scale(points, GUN_STANCE.fist)) };
}

/** The point `v` in the frame of the joint at `o`, turned `q`. */
const inFrame = (v: Vec3, o: Vec3, q: Quat) =>
	rotateVector({ x: -q.x, y: -q.y, z: -q.z, w: q.w }, sub(v, o));

describe('the shooting stance (#4081)', () => {
	it.each(Object.entries(BODIES))(
		'%s: both hands on the gun, which points along the look, up, down and level',
		(_, body) => {
			for (const side of ['R', 'L'] as const)
				for (const pitch of PITCHES) {
					const pose = pilotBody(firing(body, side, pitch));
					const gun = armOf(pose, side);
					expect(gun.points.x).toBeCloseTo(0, 5);
					expect(Math.asin(gun.points.y)).toBeCloseTo(pitch, 5);
					expect(length(sub(gun.fist, armOf(pose, other[side]).fist)), `${pitch}`).toBeLessThan(
						0.1
					);
				}
		}
	);

	it.each(Object.entries(BODIES))('%s: no arm through the body or the helmet', (_, body) => {
		for (const side of ['R', 'L'] as const)
			for (const pitch of PITCHES)
				for (const brace of [0.25, 0.5, 0.75, 1]) {
					const pose = pilotBody(firing(body, side, pitch, brace));
					const { at, turn } = jointFrames(pose);
					for (const arm of [armOf(pose, 'L'), armOf(pose, 'R')])
						for (const t of [0, 0.25, 0.5, 0.75, 1]) {
							const p = add(arm.elbow, scale(sub(arm.fist, arm.elbow), t));
							const c = inFrame(p, at.chest, turn.chest);
							// The chest plate, an oval 0.14 by 0.11 m from the waist to the neck.
							if (c.y > -0.15 && c.y < 0.22)
								expect(
									Math.hypot(c.x / 0.14, c.z / 0.11),
									`${side} ${pitch} ${brace}`
								).toBeGreaterThan(1);
							const h = sub(p, add(at.head, rotateVector(turn.head, { x: 0, y: 0.1, z: 0 })));
							expect(length(h), `helmet, ${side} ${pitch} ${brace}`).toBeGreaterThan(0.16);
						}
				}
	});

	it('turns the shoulders side-on, the gun’s back, and bends the knees with both feet down', () => {
		const plain = jointFrames(pilotBody(firing(STILL, 'R', 0, 0)));
		for (const side of ['R', 'L'] as const) {
			const pose = pilotBody(firing(STILL, side));
			const [gun, free] = [armOf(pose, side), armOf(pose, other[side])];
			expect(free.shoulder.z - gun.shoulder.z).toBeGreaterThan(0.15);
			const { at } = jointFrames(pose);
			expect(plain.at.hips.y - at.hips.y).toBeGreaterThan(0.05);
			expect(at[`foot_${other[side]}`].z - at[`foot_${side}`].z).toBeGreaterThan(0.25);
			const points = contactPoints(pose).map((p) => p.y);
			// Heel and toe of each boot (contactPoints: heel, toe, knee, left then right).
			for (const i of [0, 1, 3, 4]) expect(points[i]).toBeCloseTo(0, 2);
		}
	});

	it('leaves the legs running, and crouching', () => {
		for (const body of [
			RUN,
			{ ...RUN, stride: 0.7 },
			BODIES['crouch-walking']!,
			BODIES['kneeling']!
		]) {
			const [off, on] = [0, 1].map((k) => pilotBody(firing(body, 'R', 0, k)).joints);
			for (const j of ['hips', 'upper_leg_L', 'lower_leg_L', 'upper_leg_R', 'foot_R'] as const)
				expect(on![j], j).toEqual(off![j]);
		}
	});

	it('is one-handed as ever with something in the other hand, on the cuff or on the ground', () => {
		const same = (body: PilotBodyInput) =>
			expect(pilotBody(firing(body, 'L', 0.2))).toEqual(pilotBody(firing(body, 'L', 0.2, 0)));
		same({ ...STILL, carry: 1 });
		same({ ...STILL, press: 1 });
		same({ ...STILL, guard: 1 });
		same({ ...STILL, crouch: 1, slide: 1 });
		same({ ...STILL, lying: { k: 1, side: 'back' } });
	});

	it('eases out when the gun changes hands or is put away at once: the body never snaps', () => {
		// Something picked up, or the radar pressed, in the moment after a shot.
		const full = jointFrames(pilotBody(firing(STILL, 'R'))).at;
		const picked = { ...firing(STILL, 'R'), aim: { k: 1, pitch: 0, side: 'L' as const } };
		const away = { ...STILL, brace: { k: 1, pitch: 0, side: 'R' as const } };
		for (const input of [picked, away]) {
			const { at } = jointFrames(pilotBody(input));
			for (const j of ['chest', 'upper_arm_L', 'head', 'foot_L', 'foot_R'] as const)
				expect(length(sub(at[j], full[j])), j).toBeLessThan(1e-6);
		}
	});

	it('comes in without a jump: no joint moves far for a little more of it', () => {
		for (const body of Object.values(BODIES))
			for (const pitch of PITCHES) {
				let last = jointFrames(pilotBody(firing(body, 'R', pitch, 0))).at;
				for (let k = 0.02; k <= 1.001; k += 0.02) {
					const at = jointFrames(pilotBody(firing(body, 'R', pitch, k))).at;
					for (const j of ['hand_L', 'hand_R', 'foot_L', 'foot_R', 'head'] as const)
						expect(length(sub(at[j], last[j])), `${j} at ${k}`).toBeLessThan(0.05);
					last = at;
				}
			}
	});

	it('is standard; `?gunstance=off` puts it away', () => {
		expect(pickGunStance('')).toBe(true);
		expect(pickGunStance('?gunstance=off')).toBe(false);
		expect(pickGunStance('?gunstance=0')).toBe(false);
	});
});
