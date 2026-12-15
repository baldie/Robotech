/**
 * Other seats' craft (#1556): the low-power Veritech, one copy per player,
 * posed each frame from the room's snapshots (core/net/mp/client `remotes`),
 * with a flat tint by join order. Render only reads: it draws what the client
 * hands it and changes nothing.
 */
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Quaternion } from '@babylonjs/core/Maths/math.vector';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { RemotePlayer } from '../../core/net/mp/client';
import type { Pose, SeatBody } from '../../core/net/mp/messages';

/** One player's copy of the model: its pivot (posed in the flight frame) and the meshes to tint. */
export interface CraftCopy {
	readonly root: TransformNode;
	readonly meshes: readonly AbstractMesh[];
	/** Puts the copy at a pose, where posing its `root` is not enough (the pilot's own view). */
	place?(pose: Pose): void;
	dispose(): void;
}

/** A copy of each body a seat can be in; null for one not loaded (yet). */
export type SeatMakers = Readonly<Record<SeatBody, (() => CraftCopy) | null>>;

/** How high over a body's pose its name tag floats, metres. */
export function tagLift(body: SeatBody): number {
	void body;
	return 9;
}

/** Each other seat drawn as the body it is in (#1607). */
export function createRemoteSeats(makers: SeatMakers): RemoteCraft {
	const craft = makers.craft;
	if (craft) return createRemoteCraft(craft);
	return { update() {}, count: 0, dispose() {} };
}

/** How much of the tint lies over the model's own paint. */
export const TINT_ALPHA = 0.55;

export interface RemoteCraft {
	/** This frame's other players: copies made, posed and tinted; gone players' copies removed. */
	update(remotes: readonly RemotePlayer[]): void;
	readonly count: number;
	dispose(): void;
}

export function createRemoteCraft(make: () => CraftCopy): RemoteCraft {
	const copies = new Map<number, { copy: CraftCopy; colour: string }>();
	return {
		update(remotes) {
			const seen = new Set<number>();
			for (const { id, colour, pose } of remotes) {
				seen.add(id);
				let held = copies.get(id);
				if (!held) copies.set(id, (held = { copy: make(), colour: '' }));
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
			}
			for (const [id, held] of copies)
				if (!seen.has(id)) {
					held.copy.dispose();
					copies.delete(id);
				}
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
