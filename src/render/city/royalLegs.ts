// Where a Royal Command Battloid's legs go (#3427): given how its body is held and a place
// for a foot, how the thigh, the shin and the foot turn to stand there. Its shin is a wide
// skirt that comes down almost to the ground, so when the leg leans the foot slides out of
// its hollow, flat on the ground, just as far as keeps the skirt's edge off it. All it
// knows of the leg it reads off the model.
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { across, between, least, spun, type BodyMove, type FootPlace } from './jointedMoves';
import type { RoyalJoint, RoyalModel } from './royalModel';

/** A leg is never pulled quite straight. */
const TAUT = 0.9995;
/** How far the skirt's edge keeps off the ground (m), and the furthest the foot slides out for it. */
const CLEAR = 0.04;
const SLIDE = 0.75;
/** Ways to look for the corners of the skirt's edge that stick out furthest. */
const ROUND = Array.from({ length: 24 }, (_, n) => (n * Math.PI) / 12);

export interface RoyalLegs {
	/** Puts a leg there; false if it is too far to reach and the foot came off its mark. */
	stand(side: 'L' | 'R', body: BodyMove, foot: FootPlace): boolean;
}

/** The legs of `model`: its left is worked out, its right is that in a mirror. */
export function createRoyalLegs(model: RoyalModel): RoyalLegs {
	const at = (joint: RoyalJoint) => model.stands(joint).at;
	const [body, hip, knee, ankle] = [at('Body'), at('Thigh.L'), at('Shin.L'), at('Foot.L')];
	const pin = new Vector3(1, 0, 0);
	const upper = knee.subtract(hip);
	const lower = ankle.subtract(knee);
	const [upperIn, lowerIn] = [across(upper, pin), across(lower, pin)];
	const [long1, long2] = [upperIn.length(), lowerIn.length()];
	const beside = Vector3.Dot(upper.add(lower), pin);
	/** Which way the knee bends: as it does standing. */
	const bends = Math.sign(between(pin, upperIn.add(lowerIn), upperIn));
	// The skirt's edge, a few dozen corners of it, from the ankle.
	const low = model.lowest('Shin.L').y;
	const hem = model
		.corners('Shin.L')
		.filter((p) => p.y < low + 0.35)
		.map((p) => p.subtract(ankle));
	const edge = [
		...new Set(
			ROUND.flatMap((a) =>
				[0.6, 2].map((down) => {
					const way = new Vector3(Math.cos(a), -down, Math.sin(a));
					return hem.reduce((p, q) => (Vector3.Dot(q, way) > Vector3.Dot(p, way) ? q : p));
				})
			)
		)
	];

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
			const seat = spun(ankle, facing).addInPlaceFromFloats(
				(place.x ?? 0) * mirror,
				place.up ?? 0,
				place.z ?? 0
			);
			const pin1 = spun(pin, facing);
			const front = spun(new Vector3(0, 0, 1), facing);
			const most = TAUT * (long1 + long2);

			let thigh = facing;
			let shin = facing;
			let reached = true;
			/** The leg, its ankle `out` over where a foot not slid out has it. */
			const reach = (out: number) => {
				const to = seat.subtract(from).addInPlaceFromFloats(0, out, 0);
				// The knee's pin tips sideways until the foot is as far beside the hip as the leg has it.
				const splay = least(
					Vector3.Dot(to, pin1),
					Vector3.Dot(to, Vector3.Cross(front, pin1)),
					beside
				);
				const tipped = Quaternion.RotationAxis(front, splay).multiply(facing);
				const axis = spun(pin, tipped);
				const line = across(to, axis);
				reached = line.length() <= most;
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
				thigh = spin(upperIn, first);
				shin = spin(lowerIn, second);
			};
			// Slid out, the ankle stands higher and the leg leans a little less: found from both sides.
			let [short, far] = [0, SLIDE];
			const clear = (out: number) => {
				reach(out);
				const lowest = Math.min(...edge.map((p) => spun(p, shin).y));
				return ankle.y + out + lowest >= CLEAR;
			};
			if (clear(0)) far = 0;
			else
				for (let n = 0; n < 9; n++) {
					const out = (short + far) / 2;
					if (clear(out)) far = out;
					else short = out;
				}
			reach(far);

			/** As the joint that carries it has it, for a left joint; a right one is that in a mirror. */
			const give = (joint: string, carried: Quaternion, now: Quaternion) => {
				const q = carried.conjugate().multiply(now);
				if (side === 'R') q.copyFromFloats(q.x, -q.y, -q.z, q.w);
				model.set(`${joint}.${side}` as RoyalJoint, q);
			};
			const flat = facing.multiply(Quaternion.RotationYawPitchRoll(0, place.hang ?? 0, 0));
			give('Thigh', lean, thigh);
			give('Shin', thigh, shin);
			give('Foot', shin, flat);
			const slid = spun(new Vector3(0, -far, 0), shin.conjugate());
			if (side === 'R') slid.x *= -1;
			model.slide(`Foot.${side}`, slid);
			return reached;
		}
	};
}
