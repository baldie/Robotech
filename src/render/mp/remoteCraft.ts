/**
 * Other seats' craft (#1556): the low-power Veritech, one copy per player,
 * posed each frame from the room's snapshots (core/net/mp/client `remotes`),
 * with a flat tint by join order. Render only reads: it draws what the client
 * hands it and changes nothing.
 */
import { Color3 } from '@babylonjs/core/Maths/math.color';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { RemotePlayer } from '../../core/net/mp/client';

/** One player's copy of the model: its pivot (posed in the flight frame) and the meshes to tint. */
export interface CraftCopy {
	readonly root: TransformNode;
	readonly meshes: readonly AbstractMesh[];
	dispose(): void;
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
	// Stub (#1556, test first).
	void make;
	void Color3;
	return { update() {}, count: 0, dispose() {} };
}
