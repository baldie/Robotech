// How the Alpha Fighter changes between its three forms (#4361). `form` runs from 0, the
// fighter, by 1, the Guardian, to 2, the Battloid, and all of it is a function of that alone,
// so a change runs back, or turns round halfway, the same as it runs on.
//
// Into the Guardian its legs and arms swing down off its back, the arms out to the sides,
// each turning a quarter about its own length, while the head goes up through its chest. Into
// the Battloid the nose swings down and goes back between the intakes, the wings fold down
// behind, and the hips come round under it as it stands up. A joint's two parts change over as
// it swings fastest, both drawn to one size between theirs as they do (as ../partSwap has it
// for the New Veritech). Every number is a guess (taste: pacing, silhouettes), not yet seen
// by David.
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import {
	ALPHA_JOINTS,
	FIGHTER_PARTS,
	FOLDED,
	FOLDED_PITCH,
	GUARDIAN,
	type AlphaJoint,
	type Spot
} from './alphaForms';
import { createAlphaLegs } from './alphaLegs';
import type { AlphaVeritechModel } from './alphaVeritechModel';
import { alphaGear } from './fighterGear';
import { mix, spun, step, type BodyMove, type FootPlace } from './jointedMoves';

export type Side = 'L' | 'R';
/** A limb, radians: back (above 0) or ahead, rolled about its own length, and out to its side (above 0). */
export type Limb = readonly [back: number, roll: number, out: number];
export interface ArmHold {
	readonly arm: Limb;
	readonly fore: Limb;
	readonly hand: Limb;
}
/** A leg off the ground, radians. */
export interface LegHang {
	readonly thigh: number;
	readonly out: number;
	readonly shin: number;
	readonly foot: number;
}
/** How it is held in whatever form it is in. */
export interface AlphaHold {
	readonly form: number;
	readonly body: BodyMove;
	readonly feet: Readonly<Record<Side, FootPlace>>;
	/** How far its legs are let go of the ground (0 to 1), and how they hang then. Changing from or to the fighter they always are. */
	readonly aloft: number;
	readonly legs: Readonly<Record<Side, LegHang>>;
	readonly arms: Readonly<Record<Side, ArmHold>>;
	readonly head: readonly [down: number, left: number];
	/** How far out its landing gear is (0 to 1); only the fighter has any. */
	readonly gear: number;
}

/** When each joint's two parts change over, on `form`'s scale, and how long either side they are drawn out or in. */
export const SWAPS = {
	Body: 1.5,
	Waist: 0.5,
	Head: 0.5,
	Nose: 1.55,
	Wing: 1.5,
	Arm: 0.5,
	Fore: 0.5,
	Thigh: 0.45,
	Shin: 0.45,
	Toe: 0.45
} as const;
export const SWAP_EASE = 0.28;
/** What is packed away in the fighter, and when it has come out. */
const OUT = {
	Hand: [0.5, 0.8],
	Heel: [0.4, 0.7],
	Sensor: [0.6, 0.95],
	Gun: [0.55, 0.9]
} as const;
/**
 * The Guardian's back: with the limbs off it the fighter's hull is open there, so the
 * Battloid's stands close in behind it, this big and this far up and back (m).
 */
const HULL = { size: 0.92, by: [0, 0.06, -0.3], out: [0.5, 0.85], gone: [1.05, 1.5] } as const;
/** How far the pod on its shoulder is let down onto it (m): the print's floats. */
const POD_DOWN = 0.14;
/** The head goes in under the nose by the first, and comes up out of the chest from the second on. */
const HEAD = { in: [0.12, 0.45], up: [0.55, 0.95] } as const;

/** Over which stretch of `form` each part goes from one place to the next. */
const WHEN = {
	rise: [0.1, 0.95],
	stand: [1.05, 1.95],
	arms: [0.06, 0.92],
	armRoll: [0.3, 0.95],
	legs: [0.03, 0.88],
	legRoll: [0.3, 0.9],
	hips: [1.05, 1.85],
	nose: [1.04, 1.8],
	wings: [1.1, 1.9],
	waist: [1.05, 1.75]
} as const;
/** How far out the arms swing on their way down, past the wings' roots, radians. */
const SWING = 0.55;
/** And the legs, past each other. */
const SPREAD = 0.3;

const DEG = Math.PI / 180;
const own = (joint: string) => joint.replace(/\.[LR]$/, '');
const sideOf = (joint: string): Side | null =>
	joint.endsWith('.L') ? 'L' : joint.endsWith('.R') ? 'R' : null;
const turnOf = ([back, roll, out]: Limb) =>
	Quaternion.RotationAxis(new Vector3(0, 0, 1), out)
		.multiply(Quaternion.RotationAxis(new Vector3(1, 0, 0), back))
		.multiply(Quaternion.RotationAxis(new Vector3(0, 1, 0), roll));
const spot = (s: Spot) => new Vector3(s[0], s[1], s[2]);
const part = (joint: keyof typeof FOLDED) => spot(FOLDED[joint]).subtract(spot(FOLDED.Body));

/** How a part drawn `k` of the way to the size its two halves change over at is sized and moved. */
interface Draw {
	readonly size: Vector3;
	readonly by: Vector3;
}
/** A joint's two parts, as their joint has them. */
interface Pair {
	readonly at: number;
	readonly fighter: Draw;
	readonly battloid: Draw;
	/** Which of the joint's axes each of the fighter's part's own is. */
	readonly axes: readonly [number, number, number];
}

const ONE = Vector3.One();
const axis = (v: Vector3, n: number) => (n === 0 ? v.x : n === 1 ? v.y : v.z);

/** What holds `model` in a pose; the boxes its parts change over at are read off it once. */
export function createAlphaChange(model: AlphaVeritechModel): (hold: AlphaHold) => void {
	const rest = new Map(
		ALPHA_JOINTS.map((j) => {
			const stood = model.stands(j);
			return [j, { ...stood, local: model.joint(j).clone() }] as const;
		})
	);
	const body0 = rest.get('Body')!.at;
	/** Where a left or middle joint that the body carries stands from it, as the Battloid. */
	const stood = (j: AlphaJoint) => rest.get(j)!.at.subtract(body0);
	const legs = createAlphaLegs(model);
	const LEAN = { Arm: lean('Arm.L'), Thigh: lean('Thigh.L') };
	function lean(j: AlphaJoint) {
		const q = rest.get(j)!.turned;
		return 2 * Math.atan2(q.z, q.w);
	}

	const boxOf = (leaf: `F.${string}` | `B.${string}`, j: AlphaJoint) => {
		const { at, turned } = rest.get(j)!;
		const back = turned.conjugate();
		const lo = new Vector3(Infinity, Infinity, Infinity);
		const hi = lo.negate();
		for (const p of model.corners(leaf as 'B.Body', ['engines'])) {
			const q = spun(p.subtract(at), back);
			lo.minimizeInPlace(q);
			hi.maximizeInPlace(q);
		}
		return { mid: lo.add(hi).scale(0.5), size: hi.subtract(lo) };
	};
	const pairs = new Map<AlphaJoint, Pair>();
	for (const j of FIGHTER_PARTS) {
		const [f, b] = [boxOf(`F.${j}`, j), boxOf(`B.${j}`, j)];
		// The blue and the green have no head of the Battloid's: theirs is the same one all through.
		if (j === 'Head') continue;
		const mid = f.mid.add(b.mid).scale(0.5);
		const size = f.size.multiply(b.size);
		size.set(Math.sqrt(size.x), Math.sqrt(size.y), Math.sqrt(size.z));
		const draw = (box: typeof f): Draw => {
			const by = size.divide(box.size);
			return { size: by, by: mid.subtract(box.mid.multiply(by)) };
		};
		const turned = model.joint(`F.${j}`);
		const axes = [new Vector3(1, 0, 0), new Vector3(0, 1, 0), new Vector3(0, 0, 1)].map((a) => {
			const v = spun(a, turned);
			const all = [Math.abs(v.x), Math.abs(v.y), Math.abs(v.z)];
			return all.indexOf(Math.max(...all));
		}) as [number, number, number];
		pairs.set(j, {
			at: SWAPS[own(j) as keyof typeof SWAPS],
			fighter: draw(f),
			battloid: draw(b),
			axes
		});
	}
	const visor = model.meshes.some((m) => m.name.endsWith('visor'));

	/** Turns a joint and moves it from where it stands; what is given for a right one is its left's. */
	const put = (joint: AlphaJoint, at: Vector3 | null, turned: Quaternion) => {
		const mirror = sideOf(joint) === 'R';
		if (mirror) turned.copyFromFloats(turned.x, -turned.y, -turned.z, turned.w);
		model.set(joint, turned);
		if (!at) return;
		if (mirror) at.x *= -1;
		model.slide(joint, at);
	};
	const swap = (form: number) => {
		const [size, by] = [new Vector3(), new Vector3()];
		for (const [j, { at, fighter, battloid, axes }] of pairs) {
			const k = step(1 - Math.abs(form - at) / SWAP_EASE, 0, 1);
			const isFighter = form < at;
			model.size(isFighter ? `B.${j}` : `F.${j as 'Body'}`, 0, 0, 0);
			const draw = isFighter ? fighter : battloid;
			Vector3.LerpToRef(ONE, draw.size, k, size);
			Vector3.LerpToRef(Vector3.ZeroReadOnly, draw.by, k, by);
			if (isFighter) {
				model.size(
					`F.${j as 'Body'}`,
					axis(size, axes[0]),
					axis(size, axes[1]),
					axis(size, axes[2])
				);
				model.slide(`F.${j as 'Body'}`, by);
			} else {
				model.size(`B.${j}`, size.x, size.y, size.z);
				model.slide(`B.${j}`, by);
			}
		}
		if (form < SWAPS.Body) {
			const { size: big, out, gone } = HULL;
			const { size: last, by: lastBy } = pairs.get('Body')!.battloid;
			const [grown, k] = [big * step(form, ...out), step(form, ...gone)];
			model.size('B.Body', mix(grown, last.x, k), mix(grown, last.y, k), mix(grown, last.z, k));
			model.slide('B.Body', Vector3.LerpToRef(spot(HULL.by), lastBy, k, by));
		}
		const whole = (joint: Parameters<typeof model.size>[0], k: number) =>
			model.size(joint, k, k, k);
		for (const s of ['L', 'R'] as const) {
			whole(`B.Hand.${s}`, step(form, ...OUT.Hand));
			whole(`B.Heel.${s}`, step(form, ...OUT.Heel));
		}
		whole('B.Sensor', step(form, ...OUT.Sensor));
		whole('Gun', step(form, ...OUT.Gun));
		const head = form < SWAPS.Head ? 1 - step(form, ...HEAD.in) : step(form, ...HEAD.up);
		whole('F.Head', visor && form >= SWAPS.Head ? 0 : head);
		whole('B.Head', visor && form >= SWAPS.Head ? head : 0);
	};

	return ({ form, body, feet, aloft, legs: hang, arms, head, gear }) => {
		const k = (w: readonly [number, number]) => step(form, w[0], w[1]);
		const three = (a: Vector3, b: Vector3, c: Vector3, one: number, two: number) =>
			Vector3.Lerp(Vector3.Lerp(a, b, one), c, two);
		swap(form);
		alphaGear(model as Parameters<typeof alphaGear>[0], gear);

		const up = three(
			spot(FOLDED.Body),
			spot(GUARDIAN.body),
			body0,
			k(WHEN.rise),
			k(WHEN.stand)
		).addInPlaceFromFloats(body.side ?? 0, body.up ?? 0, body.ahead ?? 0);
		const tilt = Quaternion.RotationYawPitchRoll(body.yaw ?? 0, body.pitch ?? 0, body.roll ?? 0);
		put('Body', up.subtract(body0), tilt.clone());

		/** A joint the body carries: where it is from the body, and how far it is turned about x and z. */
		const carried = (j: AlphaJoint, at: Vector3, pitch: number, droop = 0) =>
			put(
				j,
				at.subtract(stood((sideOf(j) ? `${own(j)}.L` : j) as AlphaJoint)),
				turnOf([pitch * DEG, 0, droop * DEG])
			);
		const nose = k(WHEN.nose);
		carried(
			'Nose',
			three(part('Nose'), spot(GUARDIAN.nose.at), stood('Nose'), k(WHEN.rise), nose),
			mix(mix(FOLDED_PITCH.Nose, GUARDIAN.nose.pitch, k(WHEN.rise)), 0, nose)
		);
		const waist = k(WHEN.waist);
		carried(
			'Waist',
			Vector3.Lerp(part('Waist'), stood('Waist'), waist),
			mix(FOLDED_PITCH.Waist, 0, waist)
		);
		const wings = k(WHEN.wings);
		for (const s of ['L', 'R'] as const)
			carried(
				`Wing.${s}`,
				three(part('Wing'), spot(GUARDIAN.wing.at), stood('Wing.L'), k(WHEN.rise), wings),
				mix(mix(FOLDED_PITCH.Wing, GUARDIAN.wing.pitch, k(WHEN.rise)), 0, wings),
				-GUARDIAN.wing.droop * k(WHEN.rise) * (1 - wings)
			);

		// The head: into the hull where it was, then up out of the chest.
		const risen = step(form, ...HEAD.up);
		if (form < SWAPS.Head) {
			const into = step(form, ...HEAD.in);
			carried('Head', part('Head').addInPlaceFromFloats(0, 0.3 * into, 0), FOLDED_PITCH.Head);
		} else {
			const neck = Vector3.Lerp(spot(GUARDIAN.head), stood('Head'), k(WHEN.stand));
			put(
				'Head',
				neck.addInPlaceFromFloats(0, -0.9 * (1 - risen), 0).subtract(stood('Head')),
				Quaternion.RotationYawPitchRoll(head[1] * risen, head[0] * risen, 0)
			);
		}
		put(
			'Sensor',
			new Vector3(0, -0.9 * (1 - step(form, ...OUT.Sensor)) - POD_DOWN, 0),
			Quaternion.Identity()
		);

		const [armed, armRoll] = [k(WHEN.arms), k(WHEN.armRoll)];
		const [down, legRoll] = [k(WHEN.legs), k(WHEN.legRoll)];
		for (const s of ['L', 'R'] as const) {
			const held = arms[s];
			const limb = (by: Limb, more: Limb = [0, 0, 0]) =>
				turnOf([by[0] * armed + more[0], by[1] * armed + more[1], by[2] * armed + more[2]]);
			put(
				`Arm.${s}`,
				Vector3.Lerp(part('Arm'), stood('Arm.L'), armed).subtract(stood('Arm.L')),
				limb(held.arm, [
					FOLDED_PITCH.limb * DEG * (1 - armed),
					FOLDED_PITCH.twist * DEG * (1 - armRoll),
					LEAN.Arm * armed + SWING * Math.sin(Math.PI * armed)
				])
			);
			put(`Fore.${s}`, seat('Arm', 'Fore', armed), limb(held.fore));
			put(`Hand.${s}`, seat('Fore', 'Hand', armed), limb(held.hand));

			const hip = three(part('Thigh'), spot(GUARDIAN.hip), stood('Thigh.L'), down, k(WHEN.hips));
			const loose = {
				thigh: turnOf([
					mix(FOLDED_PITCH.limb * DEG, hang[s].thigh, down),
					FOLDED_PITCH.twist * DEG * (1 - legRoll),
					(LEAN.Thigh + hang[s].out) * down + SPREAD * Math.sin(Math.PI * down)
				]),
				shin: turnOf([hang[s].shin * down, 0, 0]),
				toe: turnOf([mix(FOLDED_PITCH.Toe * DEG, hang[s].foot, down), 0, -LEAN.Thigh * down]),
				heel: turnOf([hang[s].foot * down, 0, -LEAN.Thigh * down])
			};
			const free = form < 1 ? 1 : aloft;
			put(`Thigh.${s}`, hip.subtract(stood('Thigh.L')), loose.thigh);
			put(`Shin.${s}`, seat('Thigh', 'Shin', down), loose.shin);
			put(`Toe.${s}`, seat('Shin', 'Toe', down), loose.toe);
			put(`Heel.${s}`, seat('Shin', 'Heel', down), loose.heel);
			if (free >= 1) continue;
			const mirror = s === 'R' ? -1 : 1;
			const tilted = new Quaternion(tilt.x, tilt.y * mirror, tilt.z * mirror, tilt.w);
			const from = spun(hip, tilted).addInPlaceFromFloats(up.x * mirror, up.y, up.z);
			const place = { ...feet[s], x: (feet[s].x ?? 0) * mirror, yaw: (feet[s].yaw ?? 0) * mirror };
			const stand = legs(from, tilted, place);
			const turn = (to: Quaternion, was: Quaternion) =>
				s === 'R'
					? Quaternion.Slerp(to, new Quaternion(was.x, -was.y, -was.z, was.w), free)
					: Quaternion.Slerp(to, was, free);
			put(`Thigh.${s}`, null, turn(stand.thigh, loose.thigh));
			put(`Shin.${s}`, null, turn(stand.shin, loose.shin));
			put(`Toe.${s}`, null, turn(stand.toe, loose.toe));
			put(`Heel.${s}`, stand.heelBy.scale(1 - free), turn(stand.heel, loose.heel));
		}
	};

	/** How far a limb's joint is from its seat in the one that carries it, `k` of the way out of the fighter. */
	function seat(by: 'Arm' | 'Fore' | 'Thigh' | 'Shin', j: keyof typeof FOLDED, k: number): Vector3 {
		const folded = spun(
			spot(FOLDED[j]).subtract(spot(FOLDED[by])),
			turnOf([FOLDED_PITCH.limb * DEG, FOLDED_PITCH.twist * DEG, 0]).conjugate()
		);
		const carrier = rest.get(`${by}.L`)!;
		const standing = spun(
			rest.get(`${j}.L` as AlphaJoint)!.at.subtract(carrier.at),
			carrier.turned.conjugate()
		);
		return folded.subtractInPlace(standing).scaleInPlace(1 - k);
	}
}
