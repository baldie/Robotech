// The rider on foot in the armour's boots (#4277, ./bigBoots): the pose of core/onfoot/pilotRig with
// its feet set apart by as much wider as the boots are, and its legs bent again to them. A sole that
// was on the floor is, and none of a boot is ever under it. Plain maths in the model's frame.
import { jointFrames, PILOT_REST, type PilotBodyPose } from '../../core/onfoot/pilotRig';
import {
	add,
	cross,
	dot,
	length,
	multiply,
	rotateVector,
	scale,
	sub,
	type Quat,
	type Vec3
} from '../../core/math';
import { heldAt, legTo, outOf, pointed, sunk, type Boots, type Side } from './bigBoots';
import { back, turnAbout, unit } from './cycloneRider';

export const BOOT_WALK = {
	/** Each boot this much further out than the pilot's own (m), turned out this far (radians). */
	apart: 0.085,
	toes: 0.12,
	/** The furthest an ankle bends (radians): past that the heel comes up, or the toes. */
	ankle: 0.6
} as const;

/** The pilot's own soles, under their ankles (m, pilotRig `SOLE`). */
const SOLE = 0.08;
const Y: Vec3 = { x: 0, y: 1, z: 0 };
const Z: Vec3 = { x: 0, y: 0, z: 1 };
const SHIN = length(PILOT_REST.foot_L.at);
/** How far down the shin a boot is held, as a share of it. */
export const WALK_HELD = heldAt(SHIN, SOLE);

const least = (a: Vec3, b: Vec3): Quat => {
	const axis = cross(a, b);
	const s = length(axis);
	return s < 1e-7 ? { x: 0, y: 0, z: 0, w: 1 } : turnAbout(unit(axis), Math.atan2(s, dot(a, b)));
};

export type BootedJoint = `${'upper_leg' | 'lower_leg' | 'foot'}_${Side}`;

/** The legs' joints, each turned in the one over it, for the boots: a foot's is `WALK_HELD` of the way down its shin. */
export function bootedLegs(body: PilotBodyPose, boots: Boots): Record<BootedJoint, Quat> {
	const { at, turn } = jointFrames(body);
	const out = {} as Record<BootedJoint, Quat>;
	const across = rotateVector(turn.hips, { x: 1, y: 0, z: 0 });
	const ahead = rotateVector(turn.hips, Z);
	for (const side of ['L', 'R'] as const) {
		const boot = boots[side];
		const [thigh, shin, foot] = [`upper_leg_${side}`, `lower_leg_${side}`, `foot_${side}`] as const;
		const hip = at[thigh];
		const bone = sub(at[shin], hip);
		const lower = sub(at[foot], at[shin]);
		const [la, lb] = [length(bone), length(lower) * WALK_HELD];
		// The knee where it was, or ahead with the leg straight.
		const pole = add(
			sub(bone, scale(unit(sub(at[foot], hip)), dot(bone, unit(sub(at[foot], hip))))),
			scale(ahead, 0.02)
		);
		const apart = scale(across, outOf(side) * BOOT_WALK.apart);
		let held = {
			at: add(add(at[foot], apart), rotateVector(turn[foot], scale(Y, boot.sole.y * -1 - SOLE))),
			turn: multiply(turn[foot], pointed(side, BOOT_WALK.toes))
		};
		let leg = legTo(hip, held.at, la, lb, pole);
		for (let n = 0; n < 4; n++) {
			const up = unit(sub(leg.knee, leg.end));
			const top = rotateVector(held.turn, Y);
			const axis = cross(top, up);
			const over = Math.atan2(length(axis), dot(top, up)) - BOOT_WALK.ankle;
			held = {
				at: leg.end,
				turn: over > 0 ? multiply(turnAbout(unit(axis), over), held.turn) : held.turn
			};
			const short = sunk(boot, held, Y, 0);
			if (short > 0) held = { ...held, at: add(held.at, scale(Y, short)) };
			leg = legTo(hip, held.at, la, lb, pole);
		}
		const upper = multiply(least(unit(bone), unit(sub(leg.knee, hip))), turn[thigh]);
		const calf = multiply(least(unit(lower), unit(sub(leg.end, leg.knee))), turn[shin]);
		out[thigh] = multiply(back(turn.hips), upper);
		out[shin] = multiply(back(upper), calf);
		out[foot] = multiply(back(calf), held.turn);
	}
	return out;
}
