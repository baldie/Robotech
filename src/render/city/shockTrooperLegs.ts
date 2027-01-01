// Where a Shock Trooper's legs go (#3246): given how its body is held and a place for a
// foot, how the thigh, the shin, the toe and the heel spur turn to stand there. A foot
// stands on two points, the toe's tip and the spur's, so those are what is put on the
// ground, and the toe's never slides. All it knows of the leg it reads off the model.
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { across, between, least, spun, type BodyMove, type FootPlace } from './jointedMoves';
import type { Side, TrooperJoint, TrooperModel } from './shockTrooperModel';

/** A leg is never pulled quite straight. */
const TAUT = 0.99;
/** The furthest a toe or a spur turns from how it stands (radians): past it, its root would show. */
const TOE = 1.1;

export interface TrooperLegs {
	/** Puts a leg there; false if it is too far to reach and the foot came off its mark. */
	stand(side: Side, body: BodyMove, foot: FootPlace): boolean;
}

/** The turn about `axis` that puts the tip of `arm` (square to it) `down` from its root, and on the `ahead` side of it: of the two there are, never the one that would swing it through under itself. */
function planted(arm: Vector3, axis: Vector3, down: number, ahead: Vector3): number {
	const over = Vector3.Cross(axis, arm);
	const middle = Math.atan2(over.y, arm.y);
	const off = Math.acos(Math.min(1, Math.max(-1, down / (Math.hypot(arm.y, over.y) || 1))));
	const goes = (by: number) =>
		Vector3.Dot(arm, ahead) * Math.cos(by) + Vector3.Dot(over, ahead) * Math.sin(by);
	const [p, q] = [middle + off, middle - off];
	const by = goes(p) > goes(q) ? p : q;
	return Math.atan2(Math.sin(by), Math.cos(by));
}

/** The legs of `model`: its left is worked out, its right is that in a mirror. */
export function createTrooperLegs(model: TrooperModel): TrooperLegs {
	const at = (joint: TrooperJoint) => model.stands(joint).at;
	const [body, hip, knee] = [at('Body'), at('Thigh.L'), at('Shin.L')];
	const held = model.stands('Shin.L').turned;
	const pin = spun(new Vector3(1, 0, 0), held);
	const ends = (['Toe', 'Heel'] as const).map((n) => ({
		joint: n,
		root: at(`${n}.L`),
		tip: model.lowest(`${n}.L`),
		turned: model.stands(`${n}.L`).turned
	}));
	const ankle = Vector3.Center(ends[0]!.root, ends[1]!.root);
	const upper = knee.subtract(hip);
	const lower = ankle.subtract(knee);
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
			const put = (p: Vector3) =>
				spun(p, facing).addInPlaceFromFloats((place.x ?? 0) * mirror, place.up ?? 0, place.z ?? 0);
			const pin1 = spun(pin, facing);
			const front = spun(new Vector3(0, 0, 1), facing);
			const back = front.negate();
			const marks = ends.map((e) => put(e.tip));
			const aim = put(ankle);

			let reached = true;
			let thigh = Quaternion.Identity();
			let shin = Quaternion.Identity();
			const toes = [0, 0];
			let axis = pin1;
			// Each time round, the ankle moves by what the toe's tip is off its mark.
			for (let round = 0; round < 16; round++) {
				const to = aim.subtract(from);
				// The knee's pin tips sideways until the foot is as far beside the hip as the leg has it.
				const along = front.scale(Vector3.Dot(pin1, front));
				const flat = pin1.subtract(along);
				const splay = least(
					Vector3.Dot(to, flat),
					Vector3.Dot(to, Vector3.Cross(front, pin1)),
					beside - Vector3.Dot(to, along)
				);
				const tipped = Quaternion.RotationAxis(front, splay).multiply(facing);
				axis = spun(pin, tipped);
				const line = across(to, axis);
				const far = line.length();
				const most = TAUT * (long1 + long2);
				reached = far <= most;
				const span = Math.min(far, most);
				const bend =
					bends *
					Math.acos(
						Math.min(1, Math.max(-1, (long1 ** 2 + span ** 2 - long2 ** 2) / (2 * long1 * span)))
					);
				const first = spun(line.normalizeToNew(), Quaternion.RotationAxis(axis, bend));
				const second = line.normalizeToNew().scale(span).subtract(first.scale(long1));
				const spin = (rest: Vector3, now: Vector3) =>
					Quaternion.RotationAxis(axis, between(axis, spun(rest, tipped), now)).multiply(tipped);
				thigh = spin(upperIn, first);
				shin = spin(lowerIn, second);
				const joint = from.add(spun(upper, thigh)).addInPlace(spun(lower, shin));
				let off = Vector3.Zero();
				ends.forEach((e, n) => {
					const root = joint.add(spun(e.root.subtract(ankle), shin));
					const arm = spun(e.tip.subtract(e.root), shin);
					// Turned until its tip is as high as its mark.
					const level = across(arm, axis);
					const down = marks[n]!.y - root.y - (arm.y - level.y);
					const by = planted(level, axis, down, n === 0 ? front : back);
					toes[n] = Math.min(TOE, Math.max(-TOE, by));
					const tip = root.add(spun(arm, Quaternion.RotationAxis(axis, toes[n]!)));
					if (n === 0) off = marks[0]!.subtract(tip);
				});
				const slip = Math.hypot(off.x, off.z);
				reached &&= slip < 2e-3;
				if (slip < 1e-4) break;
				aim.addInPlaceFromFloats(off.x, 0, off.z);
			}

			/** As the joint that carries it has it, for a left joint; a right one is that in a mirror. */
			const give = (joint: string, carried: Quaternion, now: Quaternion) => {
				const q = carried.conjugate().multiply(now);
				if (side === 'R') q.copyFromFloats(q.x, -q.y, -q.z, q.w);
				model.set(`${joint}.${side}` as TrooperJoint, q);
			};
			const shinTo = shin.multiply(held);
			give('Thigh', lean, thigh);
			give('Shin', thigh, shinTo);
			ends.forEach((e, n) => {
				const hang = (place.hang ?? 0) * (n === 0 ? 1 : -1);
				const by = Quaternion.RotationAxis(axis, toes[n]! + hang);
				give(e.joint, shinTo, by.multiply(shin).multiply(e.turned));
			});
			return reached;
		}
	};
}
