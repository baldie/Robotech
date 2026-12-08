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

/** The clip's name in the asset (tools/assets/config.ts VF1_GUARDIAN). */
export const GUARDIAN_CLIP = 'Guardian';

export interface TransformView {
	/** Poses the model at `progress` (0 Fighter .. 1 Guardian), legs swung by `gait`. */
	pose(progress: number, gait: Gait): void;
	/** The clip's parts: the gear view must leave these alone while the clip holds them. */
	readonly parts: ReadonlySet<TransformNode>;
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

/** The hip each leg swings about: the upper leg's pivot. */
const HIPS = { R: /LEG\.UPPER\.R_/, L: /LEG\.UPPER\.L_/ } as const;

/** Null, with a warning, when the model has no transform clip: it stays a fighter on screen. */
export function createTransformView(groups: readonly AnimationGroup[]): TransformView | null {
	const group = groups.find((g) => g.name === GUARDIAN_CLIP);
	if (!group) {
		console.warn(
			`transform: the hero has no '${GUARDIAN_CLIP}' clip; it stays a fighter on screen`
		);
		return null;
	}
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
	const last = group.to;
	const swing = new Quaternion();
	const offset = new Vector3();
	const centre = { R: new Vector3(), L: new Vector3() };
	return {
		parts: new Set(tracks.map((t) => t.node)),
		pose(progress, gait) {
			const frame = Math.max(0, Math.min(1, progress)) * last;
			for (const leg of ['R', 'L'] as const) {
				const h = hips[leg]?.position?.evaluate(frame);
				if (h) centre[leg].copyFrom(h);
			}
			for (const track of tracks) {
				const { node } = track;
				const q = track.rotation?.evaluate(frame);
				const p = track.position?.evaluate(frame);
				if (q) node.rotationQuaternion!.copyFrom(q);
				if (p) node.position.copyFrom(p);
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
