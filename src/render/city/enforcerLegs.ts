// Where an Enforcer's legs go (#3247): given how its body is held and a place for a foot,
// how the thigh, the shin, the heel and the front of the foot turn to stand there. The heel
// is a flat block and stands flat; the shin leans over it as the weight goes across, and the
// toes stay down in front, slid in their seat so that they never drag. All it knows of the leg it reads off the model.
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { across, between, least, spun, type BodyMove, type FootPlace } from './jointedMoves';
import type { EnforcerJoint, EnforcerModel } from './enforcerModel';

/** A leg is never pulled quite straight. */
const TAUT = 0.9995;
/** The furthest the front of a foot turns from how it stands (radians): past it, its root would show. */
const TOE = 0.6;
/** The furthest it slides in its seat (m): its root is sunk about as deep. */
const SLIDE = 0.55;

export interface EnforcerLegs {
	/** Puts a leg there; false if it is too far to reach and the foot came off its mark. */
	stand(side: 'L' | 'R', body: BodyMove, foot: FootPlace): boolean;
}

/** The legs of `model`: its left is worked out, its right is that in a mirror. */
export function createEnforcerLegs(model: EnforcerModel): EnforcerLegs {
	const at = (joint: EnforcerJoint) => model.stands(joint).at;
	const [body, hip, knee, heel, toe] = [
		at('Body'),
		at('Thigh.L'),
		at('Shin.L'),
		at('Heel.L'),
		at('Toe.L')
	];
	const held = {
		shin: model.stands('Shin.L').turned,
		heel: model.stands('Heel.L').turned,
		toe: model.stands('Toe.L').turned
	};
	const pin = spun(new Vector3(1, 0, 0), held.shin);
	const flat = across(pin, Vector3.Up()).normalize();
	// The corners the front of the foot can come down on: the lowest at each turn it may have,
	// a few dozen of its thousands, as this is worked out every frame.
	const sole = model
		.corners('Toe.L')
		.filter((p) => p.y < 0.45)
		.map((p) => p.subtract(toe));
	const tips = [
		...new Set(
			Array.from({ length: 61 }, (_, n) => {
				const q = Quaternion.RotationAxis(flat, TOE * (n / 30 - 1));
				const high = sole.map((p) => spun(p, q).y);
				return sole[high.indexOf(Math.min(...high))]!;
			})
		)
	];
	/** The lowest of them, and where it is from the heel, level. */
	const tip = tips.reduce((a, b) => (b.y < a.y ? b : a));
	const mark = toe.add(tip).subtractInPlace(heel).multiplyByFloats(1, 0, 1);
	const upper = knee.subtract(hip);
	const lower = heel.subtract(knee);
	const [upperIn, lowerIn] = [across(upper, pin), across(lower, pin)];
	const [long1, long2] = [upperIn.length(), lowerIn.length()];
	const beside = Vector3.Dot(upper.add(lower), pin);
	/** Which way the knee bends: as it does standing. */
	const bends = Math.sign(between(pin, upperIn.add(lowerIn), upperIn));

	return {
		stand(side, move, place) {
			const mirror = side === 'R' ? -1 : 1;
			const lean = Quaternion.RotationYawPitchRoll(
				(move.yaw ?? 0) * mirror,
				move.pitch ?? 0,
				(move.roll ?? 0) * mirror
			);
			const from = spun(hip.subtract(body), lean)
				.addInPlace(body)
				.addInPlaceFromFloats((move.side ?? 0) * mirror, move.up ?? 0, move.ahead ?? 0);
			const facing = Quaternion.RotationYawPitchRoll((place.yaw ?? 0) * mirror, 0, 0);
			const to = spun(heel, facing)
				.addInPlaceFromFloats((place.x ?? 0) * mirror, place.up ?? 0, place.z ?? 0)
				.subtractInPlace(from);
			const pin1 = spun(pin, facing);
			const front = spun(new Vector3(0, 0, 1), facing);
			// The knee's pin tips sideways until the foot is as far beside the hip as the leg has it.
			const along = front.scale(Vector3.Dot(pin1, front));
			const level = pin1.subtract(along);
			const splay = least(
				Vector3.Dot(to, level),
				Vector3.Dot(to, Vector3.Cross(front, pin1)),
				beside - Vector3.Dot(to, along)
			);
			const tipped = Quaternion.RotationAxis(front, splay).multiply(facing);
			const axis = spun(pin, tipped);
			const line = across(to, axis);
			const most = TAUT * (long1 + long2);
			const span = Math.min(line.length(), most);
			const bend =
				bends *
				Math.acos(
					Math.min(1, Math.max(-1, (long1 ** 2 + span ** 2 - long2 ** 2) / (2 * long1 * span)))
				);
			const way = line.normalizeToNew();
			const first = spun(way, Quaternion.RotationAxis(axis, bend));
			const second = way.scale(span).subtract(first.scale(long1));
			const spin = (rest: Vector3, now: Vector3) =>
				Quaternion.RotationAxis(axis, between(axis, spun(rest, tipped), now)).multiply(tipped);
			const thigh = spin(upperIn, first);
			const shin = spin(lowerIn, second);

			// The front of the foot, level across, turned until its lowest corner is on the ground.
			const seat = from.add(spun(upper, thigh)).addInPlace(spun(toe.subtract(knee), shin));
			const root = seat.y;
			const ground = place.up ?? 0;
			const low = (by: number) => {
				const q = Quaternion.RotationAxis(flat, by);
				return Math.min(...tips.map((p) => spun(p, q).y)) + root - ground;
			};
			let [up, down] = [-TOE, TOE];
			for (let n = 0; n < 14; n++) {
				const by = (up + down) / 2;
				if (low(by) > 0) up = by;
				else down = by;
			}
			const flatly = facing.multiply(Quaternion.RotationAxis(flat, up));
			const drag = spun(mark, facing)
				.addInPlace(from)
				.addInPlace(to)
				.subtractInPlace(seat)
				.subtractInPlace(spun(tip, flatly));
			drag.y = 0;
			drag.scaleInPlace(Math.min(1, SLIDE / Math.max(1e-6, drag.length())));
			const toes = facing.multiply(Quaternion.RotationAxis(flat, up + (place.hang ?? 0)));

			/** As the joint that carries it has it, for a left joint; a right one is that in a mirror. */
			const give = (joint: string, carried: Quaternion, now: Quaternion) => {
				const q = carried.conjugate().multiply(now);
				if (side === 'R') q.copyFromFloats(q.x, -q.y, -q.z, q.w);
				model.set(`${joint}.${side}` as EnforcerJoint, q);
			};
			const shinTo = shin.multiply(held.shin);
			give('Thigh', lean, thigh);
			give('Shin', thigh, shinTo);
			give('Heel', shinTo, facing.multiply(held.heel));
			give('Toe', shinTo, toes.multiply(held.toe));
			const slid = spun(drag, shinTo.conjugate());
			if (side === 'R') slid.x *= -1;
			model.slide(`Toe.${side}`, slid);
			return line.length() <= most;
		}
	};
}
