// Where the Alpha Fighter's legs go when it stands on them (#4361): given where a hip is and
// a place for the foot, how the thigh and the shin turn to reach it with the knee bent ahead,
// as ./royalLegs does for a Royal Command Battloid. Its toes and its heel are one foot, flat
// on the ground. All it knows of the leg it reads off the model.
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { AlphaVeritechModel } from './alphaVeritechModel';
import { across, between, least, spun, type FootPlace } from './jointedMoves';

/** A leg is never pulled quite straight. */
const TAUT = 0.9995;

/** A left leg, each turn as the joint that carries it has it; a right one is that in a mirror. */
export interface LegTurns {
	readonly thigh: Quaternion;
	readonly shin: Quaternion;
	readonly toe: Quaternion;
	readonly heel: Quaternion;
	/** How far the heel is from its seat in the shin, to stay with the toes. */
	readonly heelBy: Vector3;
	/** False if the foot is too far to reach and came off its mark. */
	readonly reached: boolean;
}

/**
 * Turns for a left leg whose hip is at `hip`, on a body turned `lean`, for a foot at `place`
 * from where it stands; for a right one, give all of it in a mirror.
 */
export type AlphaLegs = (hip: Vector3, lean: Quaternion, place: FootPlace) => LegTurns;

export function createAlphaLegs(model: AlphaVeritechModel): AlphaLegs {
	const [hip0, knee0, toe0, heel0] = (['Thigh.L', 'Shin.L', 'Toe.L', 'Heel.L'] as const).map((j) =>
		model.stands(j)
	) as [Stood, Stood, Stood, Stood];
	const pin = new Vector3(1, 0, 0);
	const upper = knee0.at.subtract(hip0.at);
	const lower = toe0.at.subtract(knee0.at);
	const [upperIn, lowerIn] = [across(upper, pin), across(lower, pin)];
	const [long1, long2] = [upperIn.length(), lowerIn.length()];
	const beside = Vector3.Dot(upper.add(lower), pin);
	const heelOff = heel0.at.subtract(toe0.at);
	const heelSeat = spun(heel0.at.subtract(knee0.at), knee0.turned.conjugate());

	return (from, lean, place) => {
		const facing = Quaternion.RotationYawPitchRoll(place.yaw ?? 0, 0, 0);
		const seat = spun(toe0.at, facing).addInPlaceFromFloats(
			place.x ?? 0,
			place.up ?? 0,
			place.z ?? 0
		);
		const front = spun(new Vector3(0, 0, 1), facing);
		const pin1 = spun(pin, facing);
		const to = seat.subtract(from);
		// The knee's pin tips sideways until the foot is as far beside the hip as the leg has it.
		const splay = least(Vector3.Dot(to, pin1), Vector3.Dot(to, Vector3.Cross(front, pin1)), beside);
		const tipped = Quaternion.RotationAxis(front, splay).multiply(facing);
		const axis = spun(pin, tipped);
		const line = across(to, axis);
		const most = TAUT * (long1 + long2);
		const span = Math.min(line.length(), most);
		const bend = -Math.acos(
			Math.min(1, Math.max(-1, (long1 ** 2 + span ** 2 - long2 ** 2) / (2 * long1 * span)))
		);
		const way = line.normalizeToNew();
		const first = spun(way, Quaternion.RotationAxis(axis, bend));
		const second = way.scale(span).subtract(first.scale(long1));
		const spin = (rest: Vector3, now: Vector3) =>
			Quaternion.RotationAxis(axis, between(axis, spun(rest, tipped), now)).multiply(tipped);
		const thigh = spin(upperIn, first).multiply(hip0.turned);
		const shin = spin(lowerIn, second).multiply(knee0.turned);
		const flat = facing.multiply(Quaternion.RotationYawPitchRoll(0, place.hang ?? 0, 0));
		const inShin = shin.conjugate();
		const ankle = spun(lower, knee0.turned.conjugate());
		return {
			thigh: lean.conjugate().multiply(thigh),
			shin: thigh.conjugate().multiply(shin),
			toe: inShin.multiply(flat).multiply(toe0.turned),
			heel: inShin.multiply(flat).multiply(heel0.turned),
			heelBy: ankle.add(spun(spun(heelOff, flat), inShin)).subtract(heelSeat),
			reached: line.length() <= most
		};
	};
}
type Stood = ReturnType<AlphaVeritechModel['stands']>;
