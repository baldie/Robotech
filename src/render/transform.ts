/**
 * Plays the hero's transformation (#218). The `guardian` variant of the VF-1
 * keeps the source rig's Fighter-to-Guardian clip on its own pivot nodes
 * (tools/assets/transform.ts); this scrubs it to the run's transform progress
 * instead of letting it play: 0 is the authored Fighter, 1 the Guardian pose.
 *
 * On top of the clip, the walk (core/guardian `gait`): each leg's parts swing
 * together about that leg's hip. The pivots are flat (children of the model's
 * root, in the glTF's own frame), so the swing is applied to each part's
 * position and rotation directly rather than through a hierarchy.
 */
import type { AnimationGroup } from '@babylonjs/core/Animations/animationGroup';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Node } from '@babylonjs/core/node';
import { defaultGuardianTuning, tuningAt } from '../core/guardian/mode';
import { smoothstep } from '../core/math';
import { ARMS_AT_EASE, GU11_AT_EASE } from './armRest';
import { HEAD_PART, legOf, WING_PART } from './craftPose';
import {
	AIM_KICK,
	AIM_REACH,
	GU11_HOLD,
	GUN_HOLD,
	solveHold,
	WIDE_FEET,
	type GunHold,
	type Joints
} from './gunHold';
import { AHEAD, easeHead, headTurnTo, type HeadLook, type HeadTurn } from './headLook';

import { BOOT_FLAT, BOOTS, NEW_KNEEL } from './newVeritech';
import { createPartSwap } from './partSwap';
import type { AimPose } from './takeAim';
import { WEIGHT, type CarriedGait } from './weight';
import {
	AIR_STRAFE,
	BATTLOID_CLIP,
	BATTLOID_MARKS,
	FIST,
	GUARDIAN_CLIP,
	KNEEL,
	PARKED_SOLE,
	PLANT_SWING,
	SOLES,
	STANCE
} from './transformMarks';

export { AIR_STRAFE, BATTLOID_CLIP, BATTLOID_MARKS, FIST, GUARDIAN_CLIP, KNEEL, STANCE };

/** The left hand's reach (#701): how far out (0..1) toward a point in the world. */
export interface ArmReach {
	readonly amount: number;
	readonly target: { readonly x: number; readonly y: number; readonly z: number };
	/** Metres the body leans in along the nose after the hand (render/scene moves the model). */
	readonly lean: number;
	/** How far (0..1) the gun arm is down at its side; absent: as far as the hand is out. */
	readonly gun?: number;
	/** The torso's turn over the hips (#2843), radians, + to the right: a throw's windup and drive. Absent: none. */
	readonly twist?: number;
	/** The body's bend forward at the waist (#2886), radians: the throw's drive and follow-through. Absent: none. */
	readonly bend?: number;
}

export interface TransformView {
	/**
	 * Poses the model at `progress` (0 Fighter .. 1 Guardian) and `stand` (0
	 * Guardian .. 1 Battloid, #219; held at Guardian on the `guardian` asset,
	 * which has no Battloid), legs swung by `gait`. It writes every part the
	 * clip holds, the main gear doors included, so call it after the gear view
	 * (render/scene.ts does). `park`, 0..1 (#398), eases the legs into the
	 * standing pose: feet down under the body, as a parked Guardian stands.
	 * `crouch`, 0..1 (#689), takes a Battloid down onto one knee (KNEEL).
	 * `reach` (#701) carries a Battloid's free left hand out toward a point in
	 * `rest`, 0..1 (#2885), takes a Battloid's arms from the clip's pose to
	 * standing at ease. `airStrafe`, -1..1 (#3657, + right, - left), poses a
	 * Battloid's legs asymmetrically while strafing in the air. `aim` (#4077)
	 * puts both a Battloid's hands on the gun, the barrel at a point in the
	 * world: call it once the craft is placed. A `gait` turned the way the
	 * machine goes (#4078, ./weight) also steps the legs out, lifts the foot that
	 * travels and trails a Guardian's; one that answers a landing, a slide, a blow
	 * or its end (#4079, ./battloidMoves) bends its knees over its feet, takes it
	 * down onto its knee whatever `crouch` says, and drops its head.
	 */
	pose(
		progress: number,
		gait: CarriedGait,
		stand?: number,
		park?: number,
		crouch?: number,
		reach?: ArmReach | null,
		rest?: number,
		airStrafe?: number,
		aim?: AimPose | null
	): void;
	/**
	 * Turns a Battloid's head toward a point in the world (#2603), eased, on top
	 * of the `pose` just set: call it after that, once the craft is placed. Off
	 * the Battloid pose, or with no point, it eases back to the clip's own.
	 */
	look(at: HeadLook, stand: number): void;
	/**
	 * Swings the wings back `angle` radians about their hinges (#2978), on top of
	 * the last `pose`: call it after that. It moves nothing else, so a Fighter
	 * needs no `pose` for it (the clip also holds the main gear's doors).
	 */
	sweep(angle: number): void;
	/** The head's turn as last looked (#2603): for a headless check. */
	head(): HeadTurn;
	/** What turns whole as a Battloid takes aim (#4077), for the merges (craftPose `letBodyTurn`); null without its clip. */
	readonly turning: BodyTurn | null;
	/** How far the feet standing wide (#4077) take the soles off the street, metres: the model comes down by it. */
	sink(): number;
	/** Where the left fist is in the world, this pose (#701): for a headless check. */
	fist(): Vector3 | null;
}

/**
 * Two-bone reach (#701): the shoulder at `s`, the elbow at `e`, the fist at
 * `f` (all in one frame), carried toward `t`. The elbow bends in the plane it
 * already bends in, and the fist stops at the arm's length. Writes the upper
 * arm's turn about the shoulder into `upper`, the forearm's (about the elbow,
 * the upper arm's turn included) into `fore`, and the new elbow into `elbow`.
 */
export function solveReach(
	s: Vector3,
	e: Vector3,
	f: Vector3,
	t: Vector3,
	upper: Quaternion,
	fore: Quaternion,
	elbow: Vector3
): void {
	const a = Vector3.Distance(s, e);
	const b = Vector3.Distance(e, f);
	const to = t.subtract(s);
	const far = to.length();
	if (far < 1e-6 || a < 1e-6 || b < 1e-6) {
		upper.copyFrom(Quaternion.Identity());
		fore.copyFrom(Quaternion.Identity());
		elbow.copyFrom(e);
		return;
	}
	const u = to.scale(1 / far);
	const d = Math.min(Math.max(far, Math.abs(a - b) + 1e-3), a + b - 1e-3);
	// The elbow's bend: where it points off the line to the target now.
	const se = e.subtract(s);
	let pole = se.subtract(u.scale(Vector3.Dot(se, u)));
	if (pole.lengthSquared() < 1e-8) {
		pole = Vector3.Down().subtract(u.scale(Vector3.Dot(Vector3.Down(), u)));
		if (pole.lengthSquared() < 1e-8) pole = Vector3.Forward();
	}
	const v = pole.normalize();
	const cosA = Math.min(1, Math.max(-1, (a * a + d * d - b * b) / (2 * a * d)));
	const sinA = Math.sqrt(1 - cosA * cosA);
	elbow.copyFrom(s.add(u.scale(cosA * a).add(v.scale(sinA * a))));
	const fist = s.add(u.scale(d));
	Quaternion.FromUnitVectorsToRef(se.normalize(), elbow.subtract(s).normalize(), upper);
	const turned = f.subtract(e).rotateByQuaternionToRef(upper, new Vector3());
	const bend = new Quaternion();
	Quaternion.FromUnitVectorsToRef(turned.normalize(), fist.subtract(elbow).normalize(), bend);
	bend.multiplyToRef(upper, fore);
}

/**
 * A leg bent at the knee (#4079): the hip at `h` stays, the ankle goes from `a`
 * to `to` (in the rig's frame, nose -z), and the knee, `k` now, comes forward.
 * `to` is brought in to the leg's length. Writes the thigh's and the shin's
 * turns and where the knee goes.
 */
export function solveLeg(
	h: Vector3,
	k: Vector3,
	a: Vector3,
	to: Vector3,
	thigh: Quaternion,
	shin: Quaternion,
	knee: Vector3
): void {
	const upper = Vector3.Distance(h, k);
	const lower = Vector3.Distance(k, a);
	const line = to.subtract(h);
	const far = Math.min(line.length(), upper + lower - 1e-3);
	line.normalize();
	to.copyFrom(h).addInPlace(line.scale(far));
	const along = (upper * upper + far * far - lower * lower) / (2 * upper * far);
	const out = upper * Math.sqrt(Math.max(0, 1 - along * along));
	// Ahead of the line from hip to ankle, square to it.
	const fore = new Vector3(0, 0, -1);
	fore.subtractInPlace(line.scale(Vector3.Dot(fore, line))).normalize();
	// The clip's own knee is a little behind that line: it comes through straight in the first few centimetres.
	const was = k.subtract(h);
	const rest = a.subtract(h).normalize();
	const behind = was.subtract(rest.scale(Vector3.Dot(was, rest)));
	const through = Math.min(1, Vector3.Distance(a, to) / KNEE_THROUGH);
	const ease = through * through * (3 - 2 * through);
	knee
		.copyFrom(h)
		.addInPlace(line.scale(along * upper))
		.addInPlace(fore.scale(out * ease))
		.addInPlace(behind.scale(1 - ease));
	Quaternion.FromUnitVectorsToRef(was.normalize(), knee.subtract(h).normalize(), thigh);
	Quaternion.FromUnitVectorsToRef(a.subtract(k).normalize(), to.subtract(knee).normalize(), shin);
}

/** How far (rig units) a foot goes before its knee is all the way forward. */
const KNEE_THROUGH = 0.5;

interface Track {
	readonly node: TransformNode;
	readonly rotation?: { evaluate(frame: number): Quaternion } | undefined;
	readonly position?: { evaluate(frame: number): Vector3 } | undefined;
	/** Which leg the part belongs to, for the walk. */
	readonly leg: 'R' | 'L' | null;
	/** A foot's flap (#2573): the turn that levels its sole, and how far it then comes down. */
	readonly plant: { readonly turn: Quaternion; readonly drop: number } | null;
	/** The New Veritech's whole boot (#4282): the way its sole faces, in the part's own frame. */
	readonly boot: Vector3 | null;
}

export { legOf };

/**
 * Whether a leg part hangs below the knee (#398): the shin, the nozzles that
 * are Guardian's feet, the flaps and the gear doors on it. The thigh is the
 * upper leg alone.
 */
export function belowKnee(name: string): boolean {
	return legOf(name) !== null && !/LEG\.UPPER/.test(name);
}

/** Whether a part is a foot (#689): the lower leg's nozzle, Battloid's foot, turned at the ankle. */
export function isFoot(name: string): boolean {
	return /Exhaust\.LOWERx?\./.test(name);
}

/** How far down onto its knee (#689), eased 0..1: only on the Battloid pose. */
export function kneelAmount(stand: number, crouch: number): number {
	if (stand < 1) return 0;
	const k = Math.max(0, Math.min(1, crouch));
	return k * k * (3 - 2 * k);
}

/**
 * How far a foot is planted flat (#2573), 0..1: in as it stands up into
 * Battloid, out as its leg swings `angle` radians off the stance in the walk,
 * as it kneels (KNEEL), and as it strafes in the air (#3657).
 */
export function plantAmount(stand: number, crouch: number, angle: number, strafe = 0): number {
	const ease = (x: number) => {
		const k = Math.max(0, Math.min(1, x));
		return k * k * (3 - 2 * k);
	};
	return (
		ease(stand) *
		(1 - kneelAmount(stand, crouch)) *
		ease(1 - Math.abs(angle) / PLANT_SWING) *
		ease(1 - Math.abs(strafe) / 0.25)
	);
}

/** How much of the airborne strafe leg pose applies at `stand` and `crouch` (#3657), 0..1. */
export function strafeAmount(stand: number, crouch: number): number {
	const s = Math.max(0, Math.min(1, (stand - 0.5) * 2));
	return s * s * (3 - 2 * s) * (1 - kneelAmount(stand, crouch));
}

/** A leg part's flap of the foot (SOLES), or null for anything else. */
function plantOf(name: string): Track['plant'] {
	const flap = SOLES.find((f) => f.foot.test(name));
	if (!flap) return null;
	const turn = new Quaternion();
	Quaternion.FromUnitVectorsToRef(Vector3.FromArray(flap.sole).normalize(), Vector3.Down(), turn);
	return { turn, drop: flap.drop };
}

/** The New Veritech's boot on this pivot (#4282), by the way its sole faces. */
function bootOf(name: string): Vector3 | null {
	const boot = BOOTS.find((b) => b.pivot.test(name));
	return boot ? new Vector3(boot.sole.x, boot.sole.y, boot.sole.z).normalize() : null;
}

/**
 * How flat (0..1) a New Veritech's boots are turned as a Guardian (#4282). Today's feet are
 * nozzles, which the clip points ahead; a boot stands on its sole. The Battloid's own pose has
 * it flat already.
 */
export function bootLevel(progress: number, stand: number): number {
	const ease = (x: number) => {
		const k = Math.max(0, Math.min(1, x));
		return k * k * (3 - 2 * k);
	};
	return ease((progress - 0.5) * 2) * (1 - ease(stand));
}

/**
 * The free left arm (#701): the upper arm, the forearm and the hand, flat like
 * the legs, and what rides the forearm with them: the hand's fingers (`GUN.L`,
 * #2048: left behind, they floated at the hip while the fist went in).
 */
const ARM = {
	upper: /Left Shoulder_\d+$/,
	fore: /Left Shoulder\.001_/,
	hand: /Wrist_STATIC\.L_/,
	rides: [/GUN\.L_/]
} as const;

/**
 * The gun arm (#2048): the right, with the GU-11 pod (`GUN_Bone`) in its
 * fingers (`GUN.R.001`). The clip holds it straight out ahead, so as the body
 * leaned in after the left hand the pod went through the facade first and
 * read as the reaching arm (David: "use the left hand because it is not
 * holding the gun"). During the reach it comes down to the Battloid's side,
 * the pod still in its hand, eased with the left arm.
 */
const GUN_POD = /GUN_Bone/;
const GUN_ARM = {
	upper: /Right Shoulder_\d+$/,
	fore: /Right Shoulder\.001_/,
	hand: /Wrist_STATIC\.R_/,
	rides: [/GUN\.R\.001_/, GUN_POD]
} as const;

/**
 * Where the gun arm's fist goes during the reach (#2048), in arm lengths
 * (shoulder to fist) from the shoulder: this far down and this far along the
 * nose. Mostly down, so the pod points at the street beside it and stays out
 * of the opening; a little ahead, so it clears the thigh. A silhouettes guess.
 */
export const GUN_DOWN = { down: 0.85, ahead: 0.35 } as const;

/**
 * The neck (#2603): the source rig's head bone, whose pivot the bake kept. In
 * the Battloid pose it sits at the foot of the head, sunk in the collar. The
 * lasers' two pivots ride on it.
 */
const NECK = /Bone\.Head_\d+$/;

/**
 * What stays with the legs when the torso turns over them (#2843): the hips.
 * The legs themselves are `legOf`'s.
 */
const PELVIS = /Bone\.Pelvis_/;

/**
 * The cockpit and nose (#2884), and what hangs off it in the source rig but not
 * in the clip: the nose gear's leg and its three doors.
 */
const NOSE = /Bone\.CockPit-Nose_/;
const NOSE_GEAR = /Gear(Door)?\.Nose/;

/**
 * Hangs the nose gear on the nose's pivot (#2884). The clip folds the nose down
 * for Battloid and leaves the gear's flat pivots behind, so its doors stood out
 * ahead of the chest. As children of the nose they go where it goes, and the
 * gear view (./gear) still turns them about their own hinges. The offset is off
 * the clip's first key, the Fighter, not off where the nose is now: the loader
 * may have played the clip already (#332).
 */
function hangNoseGear(tracks: readonly Track[]): void {
	const nose = tracks.find((t) => NOSE.test(t.node.name));
	const home = nose?.position?.evaluate(0);
	if (!nose || !home) return;
	const at = home.clone();
	for (const part of nose.node.parent?.getChildren() ?? []) {
		if (!NOSE_GEAR.test(part.name)) continue;
		part.parent = nose.node;
		(part as TransformNode).position.subtractInPlace(at);
	}
}

/** The pivots a Battloid's upper body turns on (#4077), and what of the craft stays with the hips. */
export interface BodyTurn {
	readonly torso: TransformNode;
	/** Under the torso: both arms and the gun. */
	readonly arms: TransformNode;
}

/** The wrists (#4077), off the hands' own pivots: where each forearm ends, in the clip's Battloid pose. */
const WRISTS = { gun: [5.05, -1.35, -5.95], free: [-4.24, -1.5, -5.95] } as const;
/** The middle of the left palm there. */
/** The street under its feet there. */
const SOLE_Y = -14.4;
const PALM = [-4.24, -1.5, -6.4] as const;
/** The spine the torso turns and leans about: over the hips, ahead of the backpack. */
const SPINE = [0, -3.3, -1.9] as const;

/** The ankle each foot turns on: its lower nozzle's pivot. */
const ANKLES = { R: /Exhaust\.LOWERx?\.R_/, L: /Exhaust\.LOWERx?\.L_/ } as const;

/** No turn: what the feet's levelling eases from (#2573). */
const LEVEL = Quaternion.Identity();

/** The hip each leg swings about: the upper leg's pivot. */
const HIPS = { R: /LEG\.UPPER\.R_/, L: /LEG\.UPPER\.L_/ } as const;
/** And the knee: the lower leg's pivot. */
const KNEES = { R: /LEG\.LOWER\.R_/, L: /LEG\.LOWERx?\.L_/ } as const;

/**
 * The clip's time (seconds) for a form: the Guardian half of the Battloid
 * clip runs 0..`guardian`, and standing runs `stand`..`battloid` (the hold
 * between is skipped). On the Guardian clip, progress is the whole clip.
 */
export function clipSeconds(battloid: boolean, progress: number, stand: number): number | null {
	if (!battloid) return null;
	const m = BATTLOID_MARKS;
	const s = Math.max(0, Math.min(1, stand));
	if (s > 0) return m.stand + (m.battloid - m.stand) * s;
	return Math.max(0, Math.min(1, progress)) * m.guardian;
}

/**
 * How far into the standing pose the legs are (#398), eased 0..1: only on the
 * Guardian pose (`stand` 0), so Battloid's own stance is the clip's alone.
 */
export function stanceAmount(stand: number, park: number): number {
	if (stand !== 0) return 0;
	const k = Math.max(0, Math.min(1, park));
	return k * k * (3 - 2 * k);
}

/** Null, with a warning, when the model has no transform clip: it stays a fighter on screen. */
export function createTransformView(groups: readonly AnimationGroup[]): TransformView | null {
	// The battloid asset carries the whole transform (#219); the guardian one its first half.
	const group =
		groups.find((g) => g.name === BATTLOID_CLIP) ?? groups.find((g) => g.name === GUARDIAN_CLIP);
	if (!group) {
		console.warn(
			`transform: the hero has no '${GUARDIAN_CLIP}' clip; it stays a fighter on screen`
		);
		return null;
	}
	const battloid = group.name === BATTLOID_CLIP;
	group.stop();
	const byNode = new Map<
		TransformNode,
		{ rotation?: Track['rotation']; position?: Track['position'] }
	>();
	for (const { target, animation } of group.targetedAnimations) {
		const node = target as TransformNode;
		const entry = byNode.get(node) ?? {};
		if (animation.targetProperty === 'rotationQuaternion') entry.rotation = animation;
		else if (animation.targetProperty === 'position') entry.position = animation;
		byNode.set(node, entry);
	}
	const swap = createPartSwap([...byNode.keys()].flatMap((n) => n.getChildren()));
	const atEase = swap ? GU11_AT_EASE : ARMS_AT_EASE;
	const tracks: Track[] = [...byNode].map(([node, a]) => ({
		node,
		...a,
		leg: legOf(node.name),
		plant: battloid && !swap ? plantOf(node.name) : null,
		boot: swap && bootOf(node.name)
	}));
	for (const { node } of tracks) node.rotationQuaternion ??= Quaternion.Identity();
	hangNoseGear(tracks);
	const hip = (leg: 'R' | 'L') => tracks.find((t) => HIPS[leg].test(t.node.name));
	const hips = { R: hip('R'), L: hip('L') };
	const knee = (leg: 'R' | 'L') => tracks.find((t) => KNEES[leg].test(t.node.name));
	const knees = { R: knee('R'), L: knee('L') };
	const kneeAt = { R: new Vector3(), L: new Vector3() };
	const ankle = (leg: 'R' | 'L') => tracks.find((t) => ANKLES[leg].test(t.node.name));
	const ankles = { R: ankle('R'), L: ankle('L') };
	/** Each leg bent at the knee (#4079), this pose: its turns, where its knee was, and what its foot moves by. */
	const bentLegs = [0, 1].map(() => ({
		on: false,
		thigh: new Quaternion(),
		shin: new Quaternion(),
		from: new Vector3(),
		foot: new Vector3()
	}));
	const legBent = { R: bentLegs[0]!, L: bentLegs[1]! };
	const ankleTo = new Vector3();
	/** Works out `leg` bent as `gait` has it, off the clip's hip, knee and ankle; its knee's place is the new one after. */
	const bendLeg = (leg: 'R' | 'L', gait: CarriedGait, frame: number) => {
		const b = legBent[leg];
		const at = ankles[leg]?.position?.evaluate(frame);
		b.on = !!gait.bend && !!at && !!hips[leg] && !!knees[leg] && !!rigRoot;
		if (!b.on) return;
		const { sink } = gait.bend!;
		const [right, up, ahead] = gait.bend![leg === 'R' ? 'right' : 'left'];
		b.foot.copyFromFloats(right, up + sink, -ahead).scaleInPlace(1 / rigRoot!.scaling.y);
		b.on = b.foot.lengthSquared() > 1e-10;
		if (!b.on) return;
		at!.addToRef(b.foot, ankleTo);
		b.from.copyFrom(kneeAt[leg]);
		solveLeg(centre[leg], b.from, at!, ankleTo, b.thigh, b.shin, kneeAt[leg]);
		ankleTo.subtractToRef(at!, b.foot);
	};
	/** One part of a leg so bent: the foot carried level, the shin and the thigh turned. */
	const bentPart = ({ node }: Track, leg: 'R' | 'L') => {
		const b = legBent[leg];
		if (/Exhaust/.test(node.name)) {
			node.position.addInPlace(b.foot);
			return;
		}
		const [turn, from, to] = belowKnee(node.name)
			? [b.shin, b.from, kneeAt[leg]]
			: [b.thigh, centre[leg], centre[leg]];
		node.position.subtractToRef(from, offset);
		offset.rotateByQuaternionToRef(turn, offset);
		to.addToRef(offset, node.position);
		turn.multiplyToRef(node.rotationQuaternion!, node.rotationQuaternion!);
	};
	/** A New Veritech's boot `level` (0..1) of the way to flat, once its leg has turned `under` radians more. */
	const levelBoot = ({ node, boot }: Track, under: number, level: number) => {
		if (!boot || level <= 0) return;
		down.copyFromFloats(0, -Math.cos(under), -Math.sin(under));
		boot.rotateByQuaternionToRef(node.rotationQuaternion!, offset);
		Quaternion.FromUnitVectorsToRef(offset, down, plantTurn);
		Quaternion.SlerpToRef(LEVEL, plantTurn, level, plantTurn);
		plantTurn.multiplyToRef(node.rotationQuaternion!, node.rotationQuaternion!);
	};
	/** A foot's flap `k` (0..1) of the way down flat (#2573). */
	const levelFlap = ({ node, plant }: Track, k: number) => {
		if (!plant || k <= 0) return;
		Quaternion.SlerpToRef(LEVEL, plant.turn, k, plantTurn);
		plantTurn.multiplyToRef(node.rotationQuaternion!, node.rotationQuaternion!);
		node.position.y -= plant.drop * k;
	};
	const hipTurn = new Quaternion();
	const rollTurn = new Quaternion();
	const kneeTurn = new Quaternion();
	const last = group.to;
	const swing = new Quaternion();
	const offset = new Vector3();
	const centre = { R: new Vector3(), L: new Vector3() };
	const ankleTurn = new Quaternion();
	const plantTurn = new Quaternion();
	/**
	 * Turns a leg part on top of the clip: the foot about itself (`ankle`),
	 * the shin about the knee, then the whole leg about the hip, each a turn of
	 * -value about the wing axis, plus optional sideways abduction (`roll` about +Z).
	 */
	const bend = (track: Track, leg: 'R' | 'L', hip: number, kneeBy: number, ankle = 0, roll = 0) => {
		const { node } = track;
		if (ankle !== 0 && isFoot(node.name)) {
			Quaternion.RotationAxisToRef(Vector3.Right(), -ankle, ankleTurn);
			ankleTurn.multiplyToRef(node.rotationQuaternion!, node.rotationQuaternion!);
		}
		Quaternion.RotationAxisToRef(Vector3.Right(), -hip, hipTurn);
		if (roll !== 0) {
			Quaternion.RotationAxisToRef(Vector3.Forward(), roll, rollTurn);
			rollTurn.multiplyToRef(hipTurn, hipTurn);
		}
		const c = centre[leg];
		if (belowKnee(node.name)) {
			// The shin turns about the knee first, then goes with the thigh.
			Quaternion.RotationAxisToRef(Vector3.Right(), -kneeBy, kneeTurn);
			const kn = kneeAt[leg];
			node.position.subtractToRef(kn, offset);
			offset.rotateByQuaternionToRef(kneeTurn, offset);
			kn.addToRef(offset, node.position);
			kneeTurn.multiplyToRef(node.rotationQuaternion!, node.rotationQuaternion!);
		}
		node.position.subtractToRef(c, offset);
		offset.rotateByQuaternionToRef(hipTurn, offset);
		c.addToRef(offset, node.position);
		hipTurn.multiplyToRef(node.rotationQuaternion!, node.rotationQuaternion!);
	};
	/** One part of a leg out to its own side by `angle` about the hip (#4077), the foot turned back flat. */
	const spread = (track: Track, leg: 'R' | 'L', angle: number) => {
		const { node } = track;
		Quaternion.RotationAxisToRef(Vector3.Forward(), leg === 'R' ? angle : -angle, rollTurn);
		const c = centre[leg];
		node.position.subtractToRef(c, offset);
		offset.rotateByQuaternionToRef(rollTurn, offset);
		c.addToRef(offset, node.position);
		// The flaps of the foot are carried out, not tilted: their soles stay on the street.
		if (!track.plant && !track.boot)
			rollTurn.multiplyToRef(node.rotationQuaternion!, node.rotationQuaternion!);
	};
	const armTrack = (re: RegExp) => tracks.find((t) => re.test(t.node.name));
	/** One arm's chain off the clip: two bones and the hand, and what rides the forearm. */
	const chainOf = (bones: typeof ARM | typeof GUN_ARM) => ({
		upper: armTrack(bones.upper),
		fore: armTrack(bones.fore),
		hand: armTrack(bones.hand),
		rides: bones.rides.map(armTrack).filter((t): t is Track => !!t)
	});
	type Chain = ReturnType<typeof chainOf>;
	const arm = chainOf(ARM);
	const gunArm = chainOf(GUN_ARM);
	// The head and its lasers (#2603): flat like the rest, all turned about the neck.
	const headParts = tracks.filter((t) => HEAD_PART.test(t.node.name));
	const neck = headParts.find((t) => NECK.test(t.node.name))?.node;
	let headTurn: HeadTurn = AHEAD;
	// The wings (#2978), each turned about its own pivot from where the clip has it.
	const wings = tracks
		.filter((t) => WING_PART.test(t.node.name))
		.map(({ node, rotation }) => ({
			node,
			side: /Wing\.L\./.test(node.name) ? 1 : -1,
			clip: (rotation?.evaluate(0) ?? node.rotationQuaternion!).clone()
		}));
	const wingTurn = new Quaternion();
	let swept = 0;
	const headQ = new Quaternion();
	const headPitch = new Quaternion();
	const neckAt = new Vector3();
	const inv = new Matrix();
	const goal = new Vector3();
	const s = new Vector3();
	const e = new Vector3();
	const f = new Vector3();
	const upperTurn = new Quaternion();
	const foreTurn = new Quaternion();
	const elbow = new Vector3();
	const down = new Vector3();
	const nose = new Vector3();
	// The torso (#2843): everything over the hips, the head and the arms with it.
	const torso = tracks.filter((t) => t.leg === null && !PELVIS.test(t.node.name));
	const twistQ = new Quaternion();
	const twistAt = new Vector3();
	/** Turns `node` by `twistQ` about `twistAt`. */
	const twistPart = (node: TransformNode, turn: boolean) => {
		node.position.subtractToRef(twistAt, offset);
		offset.rotateByQuaternionToRef(twistQ, offset);
		twistAt.addToRef(offset, node.position);
		if (turn) twistQ.multiplyToRef(node.rotationQuaternion!, node.rotationQuaternion!);
	};
	/** The torso by `twistQ` about `twistAt`: the head is carried along, not turned. */
	const moveTorso = () => {
		const was = neck?.position.clone();
		for (const { node } of torso) if (!HEAD_PART.test(node.name)) twistPart(node, true);
		if (!neck || !was) return;
		twistPart(neck, false);
		const moved = neck.position.subtract(was);
		for (const { node } of headParts) if (node !== neck) node.position.addInPlace(moved);
	};
	/** The torso turned `angle` over the hips (#2843), + to the right. The head goes with it but keeps facing ahead. */
	const twistTorso = (angle: number) => {
		if (!rigRoot) return;
		// The craft's pivot in the parts' own frame: the model's root sits off it.
		const { position: p, scaling: k } = rigRoot;
		twistAt.copyFromFloats(-p.x / k.x, 0, -p.z / k.z);
		Quaternion.RotationAxisToRef(Vector3.Up(), -angle, twistQ);
		moveTorso();
	};
	/** The torso bent `angle` forward at the hip joints (#2886), over legs that stay put. The head goes with it, level. */
	const bendTorso = (angle: number) => {
		Vector3.CenterToRef(centre.R, centre.L, twistAt);
		Quaternion.RotationAxisToRef(Vector3.Right(), -angle, twistQ);
		moveTorso();
	};
	// Taking aim (#4077): the torso, the arms and each piece of an arm hung on pivots of
	// their own, so a turn moves a pivot and never the parts under it.
	const rigRoot = (() => {
		// A second view of the same rig finds the pivots the first hung it on.
		let node = arm.upper?.node.parent ?? null;
		while (node?.name.startsWith('Aim.')) node = node.parent;
		return node as TransformNode | null;
	})();
	const pivot = (name: string, parent: TransformNode) => {
		const there = parent.getChildren((n) => n.name === name)[0] as TransformNode | undefined;
		if (there) return there;
		const node = new TransformNode(name, parent.getScene());
		node.parent = parent;
		node.rotationQuaternion = Quaternion.Identity();
		return node;
	};
	const hang = (parts: readonly (Track | undefined)[], on: TransformNode) => {
		for (const part of parts) if (part && part.node !== on) part.node.parent = on;
		return on;
	};
	const hung = (() => {
		const whole = [arm, gunArm].every((a) => a.upper && a.fore && a.hand);
		if (!battloid || !rigRoot || !whole) return null;
		const body = pivot('Aim.Torso', rigRoot);
		hang(torso, body);
		const arms = pivot('Aim.Arms', body);
		const limb = (chain: Chain, side: string) => {
			const held = chain.rides.filter((t) => GUN_POD.test(t.node.name));
			const worn = chain.rides.filter((t) => !held.includes(t));
			return {
				chain,
				upper: hang([chain.upper], pivot(`Aim.Upper.${side}`, arms)),
				fore: hang([chain.fore, ...worn], pivot(`Aim.Fore.${side}`, arms)),
				hand: hang([chain.hand, ...held], pivot(`Aim.Hand.${side}`, arms))
			};
		};
		const gun = limb(gunArm, 'R');
		const free = limb(arm, 'L');
		const at = (t: Track) => t.position?.evaluate(last).clone() ?? t.node.position.clone();
		const joints = (chain: Chain, wrist: readonly [number, number, number]): Joints => ({
			shoulder: at(chain.upper!),
			elbow: at(chain.fore!),
			wrist: Vector3.FromArray(wrist)
		});
		const pod = gunArm.rides.find((t) => GUN_POD.test(t.node.name));
		const stood = { gun: joints(gunArm, WRISTS.gun), free: joints(arm, WRISTS.free) };
		const hold: GunHold = solveHold(
			stood.gun,
			stood.free,
			pod ? at(pod) : stood.gun.wrist,
			Vector3.FromArray(PALM),
			swap ? GU11_HOLD : GUN_HOLD
		);
		const shoulders = Vector3.Center(stood.gun.shoulder, stood.free.shoulder);
		return { body, arms, gun, free, hold, stood, shoulders };
	})();
	/** The torso's turn and lean and the arms' tilt after the aim, eased; and whether it is aiming at all. */
	const swung = { on: false, turn: 0, tilt: 0 };
	/** The torso's turn this pose and at the last look: the head keeps its own facing through it. */
	let turned = 0;
	let looked = 0;
	let sunk = 0;
	const jointQ = new Quaternion();
	const jointAt = new Vector3();
	const wristAt = new Vector3();
	/** Hangs `node` so what is under it turns by `q` about `from`, and `from` ends at `to`. */
	const hinge = (node: TransformNode, q: Quaternion, from: Vector3, to: Vector3) => {
		node.rotationQuaternion!.copyFrom(q);
		from.rotateByQuaternionToRef(q, offset);
		to.subtractToRef(offset, node.position);
	};
	/** One arm `k` of the way from wherever its parts are to its place in the hold. */
	const reachHold = (
		{ chain, upper, fore, hand }: NonNullable<typeof hung>['gun'],
		turns: GunHold['gun'],
		stood: Joints,
		k: number
	) => {
		s.copyFrom(chain.upper!.node.position);
		e.copyFrom(chain.fore!.node.position);
		// The wrist rides the forearm, wherever the arms at ease or a reach has it.
		const bone = chain.fore!;
		const was = bone.rotation?.evaluate(last) ?? bone.node.rotationQuaternion!;
		stood.wrist.subtractToRef(stood.elbow, f);
		f.rotateByQuaternionToRef(Quaternion.InverseToRef(was, jointQ), f);
		f.rotateByQuaternionToRef(bone.node.rotationQuaternion!, f);
		e.addToRef(f, f);
		hinge(upper, Quaternion.SlerpToRef(LEVEL, turns.upper, k, jointQ), s, s);
		e.subtractToRef(s, jointAt);
		jointAt.rotateByQuaternionToRef(jointQ, jointAt).addInPlace(s);
		hinge(fore, Quaternion.SlerpToRef(LEVEL, turns.fore, k, jointQ), e, jointAt);
		f.subtractToRef(e, wristAt);
		wristAt.rotateByQuaternionToRef(jointQ, wristAt).addInPlace(jointAt);
		hinge(hand, Quaternion.SlerpToRef(LEVEL, turns.hand, k, jointQ), f, wristAt);
	};
	/** The torso's turn as it aims, and that turn undone for the head: only while it aims (`headHeld`). */
	const torsoQ = new Quaternion();
	const headBack = new Quaternion();
	let headHeld = false;
	/** The head and its lasers turned by `q` about the neck. */
	const turnHead = (q: Quaternion) => {
		if (!neck) return;
		neckAt.copyFrom(neck.position);
		for (const { node } of headParts) {
			node.position.subtractToRef(neckAt, offset);
			offset.rotateByQuaternionToRef(q, offset);
			neckAt.addToRef(offset, node.position);
			q.multiplyToRef(node.rotationQuaternion!, node.rotationQuaternion!);
		}
	};
	const spine = Vector3.FromArray(SPINE);
	const turnQ = new Quaternion();
	const leanQ = new Quaternion();
	const tiltQ = new Quaternion();
	const muzzleAt = new Vector3();
	const barrel = new Vector3();
	/** The torso's turn and lean into `twistQ`: it turns over the hips, then leans the way the hips face. */
	const poise = (turn: number, lean: number) => {
		Quaternion.RotationAxisToRef(Vector3.Up(), -turn, turnQ);
		Quaternion.RotationAxisToRef(Vector3.Right(), lean, leanQ);
		leanQ.multiplyToRef(turnQ, twistQ);
	};
	/** The lean that goes with an aim `up` radians over level. */
	const leanFor = (up: number) =>
		Math.min(AIM_REACH.back, Math.max(-AIM_REACH.fore, up * AIM_REACH.lean));
	/** Both hands on the gun, its barrel at `target` (#4077). */
	const takeAim = (aim: AimPose | null, freeHand: number) => {
		turned = 0;
		headHeld = false;
		if (!hung || !rigRoot) return;
		const { body, arms, gun, free, hold, stood, shoulders } = hung;
		const k = aim ? aim.amount * freeHand : 0;
		if (!aim || k <= 0) {
			if (!swung.on) return;
			swung.on = false;
			for (const n of [
				body,
				arms,
				gun.upper,
				gun.fore,
				gun.hand,
				free.upper,
				free.fore,
				free.hand
			]) {
				n.position.setAll(0);
				n.rotationQuaternion!.copyFrom(LEVEL);
			}
			return;
		}
		invertAfresh(rigRoot);
		const { x, y, z } = aim.target;
		Vector3.TransformCoordinatesFromFloatsToRef(x, y, z, inv, goal);
		// Turned and tilted till the barrel's own line runs through the point: a few rounds settle it.
		let turn = hold.across;
		let tilt = 0;
		const { min, max } = Math;
		for (let i = 0; i < 6; i++) {
			const up = Math.atan2(goal.y - shoulders.y, Math.hypot(goal.x, goal.z - shoulders.z));
			poise(turn, leanFor(up));
			Quaternion.RotationAxisToRef(Vector3.Right(), tilt, tiltQ);
			hold.from.subtractToRef(shoulders, muzzleAt);
			muzzleAt
				.rotateByQuaternionToRef(tiltQ, muzzleAt)
				.addInPlace(shoulders)
				.subtractInPlace(spine);
			muzzleAt.rotateByQuaternionToRef(twistQ, muzzleAt).addInPlace(spine);
			hold.along.rotateByQuaternionToRef(tiltQ, barrel).rotateByQuaternionToRef(twistQ, barrel);
			goal.subtractToRef(muzzleAt, down);
			const far = down.length();
			if (far < AIM_REACH.nearest / rigRoot.scaling.x) {
				// Too near to swing to: along the line from the shoulders instead.
				goal.subtractToRef(shoulders, down);
			}
			const over = Math.atan2(down.y, Math.hypot(down.x, down.z));
			const has = Math.atan2(barrel.y, Math.hypot(barrel.x, barrel.z));
			let round = Math.atan2(down.x, -down.z) - Math.atan2(barrel.x, -barrel.z);
			if (round > Math.PI) round -= 2 * Math.PI;
			if (round < -Math.PI) round += 2 * Math.PI;
			tilt = min(AIM_REACH.up, max(-AIM_REACH.down, tilt + (over - has) / Math.cos(hold.across)));
			turn = min(hold.across + AIM_REACH.turn, max(hold.across - AIM_REACH.turn, turn + round));
		}
		// After an aim that jumps, quickly, and there exactly once close: the merges wait on a pose that holds.
		const by = swung.on ? -Math.expm1(-max(0, aim.dtMs) / 1000 / AIM_REACH.tau) : 1;
		const near = (now: number, to: number) => {
			const next = now + (to - now) * by;
			return Math.abs(to - next) < AIM_REACH.there ? to : next;
		};
		swung.turn = near(swung.turn, turn);
		swung.tilt = near(swung.tilt, tilt);
		swung.on = true;
		const rise = swung.tilt * Math.cos(hold.across);
		const lean = leanFor(rise / (1 - AIM_REACH.lean));
		turned = (swung.turn + aim.kick * AIM_KICK.turn) * k;
		poise(turned, (lean + aim.kick * AIM_KICK.lean) * k);
		hinge(body, twistQ, spine, spine);
		// The head is carried round, not turned: with nothing to look at (another player's) it faces on ahead.
		torsoQ.copyFrom(twistQ);
		Quaternion.InverseToRef(torsoQ, headBack);
		turnHead(headBack);
		headHeld = true;
		Quaternion.RotationAxisToRef(Vector3.Right(), swung.tilt * k, tiltQ);
		hold.along.rotateByQuaternionToRef(tiltQ, barrel).scaleInPlace(-AIM_KICK.back * aim.kick * k);
		hinge(arms, tiltQ, shoulders, barrel.addInPlace(shoulders));
		reachHold(gun, hold.gun, stood.gun, k);
		reachHold(free, hold.free, stood.free, k);
	};
	/**
	 * Where each part of each foot stands on the street (#4347), as a parked Guardian and as a
	 * Battloid, in the rig's frame with the pivot as high as a Battloid's. The Battloid's place
	 * is both forms': the ground under a foot is the same all the way, there and back.
	 */
	const feet = (() => {
		const ready = (['R', 'L'] as const).every((leg) => hips[leg] && knees[leg] && ankles[leg]);
		if (!battloid || !rigRoot || !ready) return null;
		const parts = tracks.filter((t) => t.leg && /Exhaust/.test(t.node.name));
		const was = parts.map(({ node }) => [node.position.clone(), node.rotationQuaternion!.clone()]);
		const frameAt = (stand: number) =>
			(clipSeconds(true, 1, stand)! / BATTLOID_MARKS.battloid) * last;
		const stood = (stand: 0 | 1) => {
			const frame = frameAt(stand);
			return parts.map((track) => {
				const { node, leg } = track;
				node.position.copyFrom(track.position?.evaluate(frame) ?? node.position);
				node.rotationQuaternion!.copyFrom(
					track.rotation?.evaluate(frame) ?? node.rotationQuaternion!
				);
				centre[leg!].copyFrom(hips[leg!]!.position!.evaluate(frame));
				kneeAt[leg!].copyFrom(knees[leg!]!.position!.evaluate(frame));
				if (stand) levelFlap(track, 1);
				else {
					levelBoot(track, STANCE.hip + STANCE.knee, 1);
					bend(track, leg!, STANCE.hip, STANCE.knee);
				}
				return { at: node.position.clone(), turn: node.rotationQuaternion!.clone() };
			});
		};
		const parked = stood(0);
		const up = stood(1);
		const t = defaultGuardianTuning;
		const rise = (t.parkFootHeight - t.battloid.footHeight + PARKED_SOLE) / rigRoot.scaling.y;
		const middle = (of: typeof up, leg: 'R' | 'L') => {
			const own = of.filter((_, i) => parts[i]!.leg === leg);
			return own
				.reduce((sum, p) => sum.addInPlace(p.at), new Vector3())
				.scaleInPlace(1 / own.length);
		};
		for (const leg of ['R', 'L'] as const) {
			const move = middle(up, leg).subtractInPlace(middle(parked, leg));
			move.y = rise;
			parked.forEach((p, i) => parts[i]!.leg === leg && p.at.addInPlace(move));
		}
		parts.forEach(({ node }, i) => {
			node.position.copyFrom(was[i]![0] as Vector3);
			node.rotationQuaternion!.copyFrom(was[i]![1] as Quaternion);
		});
		return new Map(
			parts.map((track, i) => [
				track,
				{
					parked: parked[i]!,
					up: up[i]!,
					/** As the clip and the standing pose have it this pose, before it walks. */
					now: { at: new Vector3(), turn: new Quaternion() }
				}
			])
		);
	})();
	const keptAt = new Vector3();
	const keptTurn = new Quaternion();
	/** Notes where the clip and the standing pose (`eased`) would have a part of a foot, were nothing else to move it. */
	const noteFoot = (track: Track, stand: number, eased: number, level: number) => {
		const foot = feet?.get(track);
		if (!foot) return;
		const { position, rotationQuaternion } = track.node;
		keptAt.copyFrom(position);
		keptTurn.copyFrom(rotationQuaternion!);
		levelFlap(track, plantAmount(stand, 0, 0));
		levelBoot(track, (STANCE.hip + STANCE.knee) * eased, level);
		if (eased > 0) bend(track, track.leg!, STANCE.hip * eased, STANCE.knee * eased);
		foot.now.at.copyFrom(position);
		foot.now.turn.copyFrom(rotationQuaternion!);
		position.copyFrom(keptAt);
		rotationQuaternion!.copyFrom(keptTurn);
	};
	/** Carries each foot `k` (0..1) of the way from there to its place on the street (#4347), and bends its leg to it. */
	const keepFeet = (k: number, stand: number, park: number) => {
		const t = defaultGuardianTuning;
		const over = (t.battloid.footHeight - tuningAt(t, stand, park).footHeight) / rigRoot!.scaling.y;
		const e = smoothstep(0, 1, stand);
		for (const leg of ['R', 'L'] as const) ankleWas[leg].copyFrom(ankles[leg]!.node.position);
		for (const [{ node }, { parked, up, now }] of feet!) {
			Vector3.LerpToRef(parked.at, up.at, e, keptAt);
			keptAt.y += over;
			node.position.addInPlace(keptAt.subtractInPlace(now.at).scaleInPlace(k));
			Quaternion.SlerpToRef(parked.turn, up.turn, e, keptTurn);
			keptTurn.multiplyInPlace(Quaternion.InverseToRef(now.turn, plantTurn));
			Quaternion.SlerpToRef(LEVEL, keptTurn, k, keptTurn);
			keptTurn.multiplyToRef(node.rotationQuaternion!, node.rotationQuaternion!);
		}
		for (const leg of ['R', 'L'] as const) {
			const b = legBent[leg];
			b.from.copyFrom(knees[leg]!.node.position);
			ankleTo.copyFrom(ankles[leg]!.node.position);
			if (Vector3.DistanceSquared(ankleTo, ankleWas[leg]) < 1e-10) continue;
			solveLeg(centre[leg], b.from, ankleWas[leg], ankleTo, b.thigh, b.shin, kneeAt[leg]);
			for (const track of tracks) if (track.leg === leg && !feet!.has(track)) bentPart(track, leg);
		}
	};
	const ankleWas = { R: new Vector3(), L: new Vector3() };
	let fistAt: Vector3 | null = null;
	/** The fist's point: past the wrist along the forearm, FIST of the model's units. */
	const fistOf = (wrist: Vector3, from: Vector3, out: Vector3) => {
		wrist.subtractToRef(from, out);
		const l = out.length();
		if (l > 1e-6) out.scaleInPlace(FIST / l);
		return out.addInPlace(wrist);
	};
	/** Turns `chain` by `upperTurn` about its shoulder, and what is past the elbow (at `e`) by `foreTurn` about `elbow`. */
	const turnArm = ({ upper, fore, hand, rides }: Chain) => {
		upperTurn.multiplyToRef(upper!.node.rotationQuaternion!, upper!.node.rotationQuaternion!);
		for (const part of [fore!, hand!, ...rides]) {
			const { node } = part;
			node.position.subtractToRef(e, offset);
			offset.rotateByQuaternionToRef(foreTurn, offset);
			elbow.addToRef(offset, node.position);
			foreTurn.multiplyToRef(node.rotationQuaternion!, node.rotationQuaternion!);
		}
	};
	/**
	 * Carries `chain`'s fist `k` (0..1) of the way from where the clip put it
	 * to `goal` (the arm's parent's frame): the upper arm about the shoulder,
	 * the forearm, hand and what rides it about the new elbow.
	 */
	const carry = (chain: Chain, goalLocal: Vector3, k: number) => {
		const { upper, fore, hand } = chain;
		s.copyFrom(upper!.node.position);
		e.copyFrom(fore!.node.position);
		fistOf(hand!.node.position, e, f);
		goalLocal.subtractInPlace(f).scaleInPlace(k).addInPlace(f);
		solveReach(s, e, f, goalLocal, upperTurn, foreTurn, elbow);
		turnArm(chain);
	};
	const boneIs = new Vector3();
	const boneTo = new Vector3();
	/** The turn that points the bone from `a` to `b` along `to` (right, up, ahead), `k` of the way. */
	const swingBone = (
		a: Vector3,
		b: Vector3,
		[right, up, ahead]: readonly [number, number, number],
		k: number,
		out: Quaternion
	) => {
		b.subtractToRef(a, boneIs);
		// The glTF's frame: the nose is -z and up is y, so its right is +x.
		boneTo.copyFromFloats(right, up, -ahead);
		Quaternion.FromUnitVectorsToRef(boneIs.normalize(), boneTo.normalize(), out);
		Quaternion.SlerpToRef(LEVEL, out, k, out);
	};
	/** One arm `k` of the way from the clip's pose to standing at ease (#2885), turned at its joints. */
	const ease = (chain: Chain, to: (typeof ARMS_AT_EASE)['gun'], k: number) => {
		const { upper, fore, hand } = chain;
		if (!upper || !fore || !hand) return;
		s.copyFrom(upper.node.position);
		e.copyFrom(fore.node.position);
		swingBone(s, e, to.upper, k, upperTurn);
		swingBone(e, hand.node.position, to.fore, k, foreTurn);
		e.subtractToRef(s, elbow);
		elbow.rotateByQuaternionToRef(upperTurn, elbow);
		elbow.addInPlace(s);
		turnArm(chain);
	};
	/** `parent`'s world matrix, inverted into `inv`, with every node above it worked down afresh. */
	const invertAfresh = (parent: TransformNode) => {
		const chain: TransformNode[] = [];
		for (let n: Node | null = parent; n; n = n.parent) chain.unshift(n as TransformNode);
		for (const n of chain) n.computeWorldMatrix(true);
		parent.getWorldMatrix().invertToRef(inv);
	};
	/**
	 * Carries the left hand out toward `reach.target` (#701), on top of
	 * whatever the clip posed, and brings the gun arm down to its side
	 * (#2048) so the free hand is the one that goes in.
	 */
	const reachOut = (reach: ArmReach) => {
		const { upper, fore, hand } = arm;
		// The torso's frame, whatever pivot each part hangs on (#4077).
		const parent = hung?.body ?? rigRoot;
		if (!upper || !fore || !hand || !parent) return;
		// Its lean (render/scene) moved a node above it this frame.
		invertAfresh(parent);
		Vector3.TransformCoordinatesFromFloatsToRef(
			reach.target.x,
			reach.target.y,
			reach.target.z,
			inv,
			goal
		);
		// Eased out from where the fist rests: 0 leaves the clip's arm alone.
		const k = Math.max(0, Math.min(1, reach.amount));
		carry(arm, goal, k);
		const tip = fistOf(hand.node.position, fore.node.position, new Vector3());
		fistAt = Vector3.TransformCoordinates(tip, parent.getWorldMatrix());
		// The gun arm down to its side: the world's down in the arm's frame, and the
		// nose (the glTF's -z, where the clip points both arms) level across it.
		const g = gunArm;
		if (!g.upper || !g.fore || !g.hand) return;
		Vector3.TransformNormalFromFloatsToRef(0, -1, 0, inv, down);
		if (down.lengthSquared() < 1e-12) return;
		down.normalize();
		nose.copyFromFloats(0, 0, -1);
		nose.subtractInPlace(down.scale(Vector3.Dot(nose, down)));
		if (nose.lengthSquared() < 1e-12) return;
		nose.normalize();
		const shoulder = g.upper.node.position;
		fistOf(g.hand.node.position, g.fore.node.position, f);
		const length = Vector3.Distance(shoulder, f);
		goal
			.copyFrom(shoulder)
			.addInPlace(down.scaleInPlace(length * GUN_DOWN.down))
			.addInPlace(nose.scaleInPlace(length * GUN_DOWN.ahead));
		carry(g, goal, Math.max(0, Math.min(1, reach.gun ?? k)));
	};
	return {
		turning: hung && { torso: hung.body, arms: hung.arms },
		sink: () => sunk,
		fist: () => fistAt,
		head: () => headTurn,
		look({ target, dtMs }, stand) {
			const parent = neck?.parent as TransformNode | null | undefined;
			if (!neck || !parent) return;
			// From the torso's own facing, which the neck's limits are off (#4077).
			if (headHeld) turnHead(torsoQ);
			headHeld = false;
			neckAt.copyFrom(neck.position);
			// The torso turned under it (#4077): the head goes on facing where it did.
			if (turned !== looked) headTurn = { ...headTurn, yaw: headTurn.yaw - (turned - looked) };
			looked = turned;
			let to = AHEAD;
			if (target && stand >= 1) {
				invertAfresh(parent);
				Vector3.TransformCoordinatesFromFloatsToRef(target.x, target.y, target.z, inv, goal);
				goal.subtractInPlace(neckAt);
				// The glTF's frame: the nose is -z and up is y, so its right is +x.
				to = headTurnTo(goal.x, goal.y, -goal.z);
			}
			headTurn = easeHead(headTurn, to, dtMs);
			if (headTurn.yaw === 0 && headTurn.pitch === 0) return;
			Quaternion.RotationAxisToRef(Vector3.Up(), -headTurn.yaw, headQ);
			Quaternion.RotationAxisToRef(Vector3.Right(), headTurn.pitch, headPitch);
			headQ.multiplyInPlace(headPitch);
			turnHead(headQ);
		},
		sweep(angle) {
			if (angle === 0 && swept === 0) return;
			swept = angle;
			for (const { node, side, clip } of wings) {
				if (angle === 0) {
					node.rotationQuaternion!.copyFrom(clip);
					continue;
				}
				// The glTF's frame: the nose is -z, so back is +z, on either side.
				Quaternion.RotationAxisToRef(Vector3.Up(), side * angle, wingTurn);
				wingTurn.multiplyToRef(clip, node.rotationQuaternion!);
			}
		},
		pose(
			progress,
			gait,
			stand = 0,
			park = 0,
			crouch = 0,
			reach = null,
			rest = 0,
			airStrafe = 0,
			aim = null
		) {
			fistAt = null;
			crouch = Math.max(crouch, gait.fall?.knee ?? 0);
			// The feet wide as it takes aim (#4077), on a Battloid stood on both.
			const wide =
				aim && aim.feet > 0 && stand >= 1
					? WIDE_FEET * aim.feet * (1 - kneelAmount(stand, crouch))
					: 0;
			const seconds = clipSeconds(battloid, progress, stand);
			const frame =
				seconds === null
					? Math.max(0, Math.min(1, progress)) * last
					: (seconds / BATTLOID_MARKS.battloid) * last;
			for (const leg of ['R', 'L'] as const) {
				const h = hips[leg]?.position?.evaluate(frame);
				if (h) centre[leg].copyFrom(h);
				const k = knees[leg]?.position?.evaluate(frame);
				if (k) kneeAt[leg].copyFrom(k);
				bendLeg(leg, gait, frame);
			}
			// Stood on its feet (#398): eased, and only on the Guardian pose.
			const eased = stanceAmount(stand, park);
			// Down on one knee in cover (#689): only on the Battloid pose.
			const kneel = kneelAmount(stand, crouch);
			// Sideways leg pose while strafing in the air (#3657): Battloid only.
			const strafe =
				airStrafe === 0 ? 0 : Math.max(-1, Math.min(1, airStrafe)) * strafeAmount(stand, crouch);
			// On the ground each foot keeps its place on the street (#4347).
			const keeps = feet && progress >= 1 && stand < 1 ? (gait.planted ?? 0) : 0;
			swap?.at(seconds ?? 0);
			const level = swap ? bootLevel(progress, stand) : 0;
			for (const track of tracks) {
				const { node } = track;
				const q = track.rotation?.evaluate(frame);
				const p = track.position?.evaluate(frame);
				if (q) node.rotationQuaternion!.copyFrom(q);
				if (p) node.position.copyFrom(p);
				const angle = track.leg ? (track.leg === 'R' ? gait.right : gait.left) : 0;
				if (keeps > 0) noteFoot(track, stand, eased, level);
				// Its soles flat on the street (#2573): before the walk swings the legs.
				const planted = track.plant ? plantAmount(stand, crouch, angle, strafe) : 0;
				levelFlap(track, planted);
				// Down as it will be once the leg is in its standing pose, below.
				levelBoot(track, (STANCE.hip + STANCE.knee) * eased, level);
				if (track.leg && legBent[track.leg].on) bentPart(track, track.leg);
				const apart = wide + (gait.out ?? 0);
				if (apart !== 0 && track.leg && hips[track.leg]) spread(track, track.leg, apart);
				if (gait.trail && track.leg && hips[track.leg]) {
					const { hip, knee } = WEIGHT.guardian;
					bend(track, track.leg, hip * gait.trail, knee * gait.trail);
				}
				const lift = (track.leg && gait.lift?.[track.leg === 'R' ? 'right' : 'left']) || 0;
				if (lift > 0 && hips[track.leg!])
					bend(track, track.leg!, -WEIGHT.lift.hip * lift, WEIGHT.lift.knee * lift);
				if (eased > 0 && track.leg && hips[track.leg])
					bend(track, track.leg, STANCE.hip * eased, STANCE.knee * eased);
				if (kneel > 0 && track.leg && hips[track.leg]) {
					const k = (swap ? NEW_KNEEL : KNEEL)[track.leg];
					bend(track, track.leg, k.hip * kneel, k.knee * kneel, k.ankle * kneel);
				}
				if (strafe !== 0 && track.leg && hips[track.leg]) {
					const k = Math.abs(strafe);
					// Strafing right (+): left leg extends diagonally left, right leg bends under torso; mirrored for left (-).
					const extended = strafe > 0 === (track.leg === 'L');
					const legPose = extended ? AIR_STRAFE.extended : AIR_STRAFE.bent;
					const sideSign = track.leg === 'R' ? 1 : -1;
					bend(
						track,
						track.leg,
						legPose.hip * k,
						legPose.knee * k,
						0,
						sideSign * legPose.abduct * k
					);
				}
				if (angle === 0 || !hips[track.leg!]) continue;
				// About the wing axis (glTF x) through the hip. The nose is glTF -z, so
				// a foot carried forward turns about -x.
				Quaternion.RotationAxisToRef(Vector3.Right(), -angle, swing);
				const c = centre[track.leg!];
				node.position.subtractToRef(c, offset);
				offset.rotateByQuaternionToRef(swing, offset);
				c.addToRef(offset, node.position);
				if (track.boot)
					Quaternion.RotationAxisToRef(Vector3.Right(), -angle * (1 - BOOT_FLAT), swing);
				swing.multiplyToRef(node.rotationQuaternion!, node.rotationQuaternion!);
			}
			if (keeps > 0) keepFeet(keeps, stand, park);
			// Its soles come up as the legs go out: what the model comes down by.
			sunk =
				wide > 0 && rigRoot ? (centre.R.y - SOLE_Y) * (1 - Math.cos(wide)) * rigRoot.scaling.y : 0;
			// Standing at ease (#2885), first: a reach starts from wherever the arms are.
			if (rest > 0 && stand >= 1) {
				ease(gunArm, atEase.gun, Math.min(1, rest));
				ease(arm, atEase.free, Math.min(1, rest));
			}
			// A throw's turn (#2843), before the arm goes out from the shoulder it turned.
			if (reach?.twist && stand >= 1) twistTorso(reach.twist);
			if (reach?.bend && stand >= 1) bendTorso(reach.bend);
			// Taking aim (#4077), but for a hand that is wanted elsewhere. As it folds, out with the stand.
			const hands = reach
				? 1 - Math.max(0, Math.min(1, Math.max(reach.amount, reach.gun ?? 0)))
				: 1;
			takeAim(stand > 0 ? aim : null, hands);
			if (gait.fall?.nod && stand >= 1) {
				Quaternion.RotationAxisToRef(Vector3.Right(), -gait.fall.nod, headQ);
				turnHead(headQ);
			}
			// Reaching in (#701): only stood up in the Battloid pose.
			if (reach && reach.amount > 0 && stand >= 1) reachOut(reach);
			for (const { node, clip } of wings) clip.copyFrom(node.rotationQuaternion!);
		}
	};
}
