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
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Gait } from '../core/guardian/guardian';

import { BATTLOID_CLIP, BATTLOID_MARKS, GUARDIAN_CLIP, KNEEL, STANCE } from './transformMarks';

export { BATTLOID_CLIP, BATTLOID_MARKS, GUARDIAN_CLIP, KNEEL, STANCE };

export interface TransformView {
	/**
	 * Poses the model at `progress` (0 Fighter .. 1 Guardian) and `stand` (0
	 * Guardian .. 1 Battloid, #219; held at Guardian on the `guardian` asset,
	 * which has no Battloid), legs swung by `gait`. It writes every part the
	 * clip holds, the main gear doors included, so call it after the gear view
	 * (render/scene.ts does). `park`, 0..1 (#398), eases the legs into the
	 * standing pose: feet down under the body, as a parked Guardian stands.
	 * `crouch`, 0..1 (#689), takes a Battloid down onto one knee (KNEEL).
	 */
	pose(progress: number, gait: Gait, stand?: number, park?: number, crouch?: number): void;
}

interface Track {
	readonly node: TransformNode;
	readonly rotation?: { evaluate(frame: number): Quaternion } | undefined;
	readonly position?: { evaluate(frame: number): Vector3 } | undefined;
	/** Which leg the part belongs to, for the walk. */
	readonly leg: 'R' | 'L' | null;
}

/**
 * The leg a part hangs from, by its source bone's name: the right leg's bones
 * end `.R_<n>`, the left's `.L_<n>` or `x.L_<n>`; the main gear doors ride on
 * the lower legs.
 */
export function legOf(name: string): 'R' | 'L' | null {
	if (name === 'GearDoor.MainR') return 'R';
	if (name === 'GearDoor.MainL') return 'L';
	if (!/LEG|Exhaust|twig|BrakeFlaps/.test(name)) return null;
	if (/\.R_\d+$/.test(name)) return 'R';
	if (/\.L_\d+$/.test(name)) return 'L';
	return null;
}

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
	const tracks: Track[] = [...byNode].map(([node, a]) => ({ node, ...a, leg: legOf(node.name) }));
	for (const { node } of tracks) node.rotationQuaternion ??= Quaternion.Identity();
	const hip = (leg: 'R' | 'L') => tracks.find((t) => HIPS[leg].test(t.node.name));
	const hips = { R: hip('R'), L: hip('L') };
	const knee = (leg: 'R' | 'L') => tracks.find((t) => KNEES[leg].test(t.node.name));
	const knees = { R: knee('R'), L: knee('L') };
	const kneeAt = { R: new Vector3(), L: new Vector3() };
	const hipTurn = new Quaternion();
	const kneeTurn = new Quaternion();
	const last = group.to;
	const swing = new Quaternion();
	const offset = new Vector3();
	const centre = { R: new Vector3(), L: new Vector3() };
	const ankleTurn = new Quaternion();
	/**
	 * Turns a leg part on top of the clip: the foot about itself (`ankle`),
	 * the shin about the knee, then the whole leg about the hip, each a turn of
	 * -value about the wing axis.
	 */
	const bend = (track: Track, leg: 'R' | 'L', hip: number, kneeBy: number, ankle = 0) => {
		const { node } = track;
		if (ankle !== 0 && isFoot(node.name)) {
			Quaternion.RotationAxisToRef(Vector3.Right(), -ankle, ankleTurn);
			ankleTurn.multiplyToRef(node.rotationQuaternion!, node.rotationQuaternion!);
		}
		Quaternion.RotationAxisToRef(Vector3.Right(), -hip, hipTurn);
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
	return {
		pose(progress, gait, stand = 0, park = 0, crouch = 0) {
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
			}
			// Stood on its feet (#398): eased, and only on the Guardian pose.
			const eased = stanceAmount(stand, park);
			// Down on one knee in cover (#689): only on the Battloid pose.
			const kneel = kneelAmount(stand, crouch);
			for (const track of tracks) {
				const { node } = track;
				const q = track.rotation?.evaluate(frame);
				const p = track.position?.evaluate(frame);
				if (q) node.rotationQuaternion!.copyFrom(q);
				if (p) node.position.copyFrom(p);
				if (eased > 0 && track.leg && hips[track.leg])
					bend(track, track.leg, STANCE.hip * eased, STANCE.knee * eased);
				if (kneel > 0 && track.leg && hips[track.leg]) {
					const k = KNEEL[track.leg];
					bend(track, track.leg, k.hip * kneel, k.knee * kneel, k.ankle * kneel);
				}
				const angle = track.leg ? (track.leg === 'R' ? gait.right : gait.left) : 0;
				if (angle === 0 || !hips[track.leg!]) continue;
				// About the wing axis (glTF x) through the hip. The nose is glTF -z, so
				// a foot carried forward turns about -x.
				Quaternion.RotationAxisToRef(Vector3.Right(), -angle, swing);
				const c = centre[track.leg!];
				node.position.subtractToRef(c, offset);
				offset.rotateByQuaternionToRef(swing, offset);
				c.addToRef(offset, node.position);
				swing.multiplyToRef(node.rotationQuaternion!, node.rotationQuaternion!);
			}
		}
	};
}
