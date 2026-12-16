/**
 * Other seats' bodies (#1556, #1607): one copy per player of the body they are
 * in right now, posed each frame from the room's snapshots
 * (core/net/mp/client `remotes`): the low-power Veritech with a flat tint by
 * join order while they fly or it is parked, the pilot on foot once they are
 * out of it. The Veritech takes the form its seat is in, partway through a
 * transform too (#1644). Every copy draws in the world's rendering group: left in
 * Babylon's default group 0 (the backdrop's), the city drawn after it, its
 * depth cleared, painted over it (#1607). Render only reads: it draws what the
 * client hands it and changes nothing.
 */
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Quaternion } from '@babylonjs/core/Maths/math.vector';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';
import type { RemotePlayer } from '../../core/net/mp/client';
import type { Pose, SeatBody } from '../../core/net/mp/messages';
import { addRemoteCaster } from '../casters';
import { tagWorld } from '../groups';

/** One player's copy of a body: its pivot (posed in the flight frame) and the meshes to tint. */
export interface CraftCopy {
	readonly root: TransformNode;
	readonly meshes: readonly AbstractMesh[];
	/** Puts the copy at a pose, where posing its `root` is not enough (the pilot's own view). */
	place?(pose: Pose): void;
	/**
	 * Scrubs the craft's transform to a form (#1644): `progress` 0 Fighter .. 1
	 * Guardian, `stand` 0 Guardian .. 1 Battloid. Absent on a copy whose model
	 * has no transform clip: it can draw the Fighter only.
	 */
	form?(progress: number, stand: number): void;
	dispose(): void;
}

/** A copy of each body a seat can be in; null for one not loaded (yet). */
export type SeatMakers = Readonly<Record<SeatBody, (() => CraftCopy) | null>>;

/** How high over a body's pose its name tag floats, metres: over a Veritech, or just over a helmet (1.80 m). */
const TAG_LIFT: Readonly<Record<SeatBody, number>> = { craft: 9, pilot: 2.3 };

export function tagLift(body: SeatBody): number {
	return TAG_LIFT[body];
}

/** How much of the tint lies over the model's own paint. */
export const TINT_ALPHA = 0.55;

export interface RemoteCraft {
	/** This frame's other players: copies made, posed and tinted; gone players' copies removed. */
	update(remotes: readonly RemotePlayer[]): void;
	readonly count: number;
	dispose(): void;
}

/** Each other seat drawn as the body it is in (#1607); a body whose maker is null draws nothing yet. */
export function createRemoteSeats(makers: SeatMakers): RemoteCraft {
	const copies = new Map<number, { copy: CraftCopy; body: SeatBody; colour: string }>();
	const drop = (id: number) => {
		copies.get(id)?.copy.dispose();
		copies.delete(id);
	};
	return {
		update(remotes) {
			const seen = new Set<number>();
			for (const { id, colour, pose } of remotes) {
				seen.add(id);
				let held = copies.get(id);
				// Out of the craft or back in it: the other body's copy.
				if (held && held.body !== pose.body) {
					drop(id);
					held = undefined;
				}
				if (!held) {
					const make = makers[pose.body];
					if (!make) continue;
					const copy = make();
					tagWorld(copy.meshes);
					copies.set(id, (held = { copy, body: pose.body, colour: '' }));
				}
				if (held.colour !== colour) {
					held.colour = colour;
					const tint = Color3.FromHexString(colour);
					for (const mesh of held.copy.meshes) {
						mesh.renderOverlay = true;
						mesh.overlayAlpha = TINT_ALPHA;
						mesh.overlayColor = tint;
					}
				}
				const root = held.copy.root;
				root.position.set(pose.x, pose.y, pose.z);
				root.rotationQuaternion ??= new Quaternion();
				root.rotationQuaternion.set(pose.qx, pose.qy, pose.qz, pose.qw);
				held.copy.place?.(pose);
				if (held.body === 'craft') {
					// Its form (#1644): scrubbed to the pose's transform, or, on a model that
					// can show only the Fighter, nothing at all rather than the wrong form.
					const shape = held.copy.form;
					if (shape) shape(pose.progress, pose.stand);
					root.setEnabled(!!shape || (pose.progress === 0 && pose.stand === 0));
				}
			}
			for (const id of [...copies.keys()]) if (!seen.has(id)) drop(id);
		},
		get count() {
			return copies.size;
		},
		dispose() {
			for (const held of copies.values()) held.copy.dispose();
			copies.clear();
		}
	};
}

/** The Veritech for every seat, whatever body it is in (#1556's first draw; tests and callers with one body). */
export function createRemoteCraft(make: () => CraftCopy): RemoteCraft {
	return createRemoteSeats({ craft: make, pilot: make });
}

/**
 * A copy that casts (#1645): its meshes in the sun's cascades (`shade`, as
 * scene.ts shades the player's craft) and the city's own pass (casters.ts
 * remote casters), until it is disposed.
 */
export function castingCopy(
	scene: Scene,
	copy: CraftCopy,
	shade?: (meshes: readonly AbstractMesh[]) => void
): CraftCopy {
	shade?.(copy.meshes);
	const caster = addRemoteCaster(scene, copy.meshes);
	return {
		...copy,
		dispose() {
			caster.remove();
			copy.dispose();
		}
	};
}
