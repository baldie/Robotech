/**
 * Other seats' bodies (#1556, #1607): one copy per player of the body they are
 * in right now, posed each frame from the room's snapshots
 * (core/net/mp/client `remotes`): the low-power Veritech with a flat tint by
 * join order while they fly, the pilot on foot once they are out of it, with
 * their Veritech parked where they left it (#1737). The Veritech takes the form its seat is in, partway through a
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
	 * Guardian, `stand` 0 Guardian .. 1 Battloid, `park` 0 .. 1 a stopped
	 * Guardian's legs down into the planted stance (#2244). Absent on a copy
	 * whose model has no transform clip: it can draw the Fighter only.
	 */
	form?(progress: number, stand: number, park: number): void;
	dispose(): void;
}

/**
 * A copy of each body a seat can be in, made in the seat's colour (`#rrggbb`,
 * #1737: the pilot's stripe); null for one not loaded (yet).
 */
export type SeatMakers = Readonly<Record<SeatBody, ((colour: string) => CraftCopy) | null>>;

/** How high over a body's pose its name tag floats, metres: over a Veritech, or just over a helmet (1.80 m). */
const TAG_LIFT: Readonly<Record<SeatBody, number>> = { craft: 9, pilot: 2.3 };

export function tagLift(body: SeatBody): number {
	return TAG_LIFT[body];
}

/** How much of the tint lies over the model's own paint. */
export const TINT_ALPHA = 0.55;
/** Visibility for a held seat's craft/pilot after a dropped connection (#2216). */
export const HELD_ALPHA = 0.35;

export interface RemoteCraft {
	/** This frame's other players: copies made, posed and tinted; gone players' copies removed. */
	update(remotes: readonly RemotePlayer[]): void;
	readonly count: number;
	dispose(): void;
}

/** A copy in the world group, tinted by the seat's colour over its own paint. */
function made(make: (colour: string) => CraftCopy, colour: string): CraftCopy {
	const copy = make(colour);
	tagWorld(copy.meshes);
	const tint = Color3.FromHexString(colour);
	for (const mesh of copy.meshes) {
		mesh.renderOverlay = true;
		mesh.overlayAlpha = TINT_ALPHA;
		mesh.overlayColor = tint;
	}
	return copy;
}

/** Puts a Veritech copy at a place in its form (#1644): hidden in a form its model cannot show. */
function poseCraft(copy: CraftCopy, at: Omit<Pose, 'tick' | 'body' | 'parked'>): void {
	const root = copy.root;
	root.position.set(at.x, at.y, at.z);
	root.rotationQuaternion ??= new Quaternion();
	root.rotationQuaternion.set(at.qx, at.qy, at.qz, at.qw);
	// Its form (#1644): scrubbed to the transform, or, on a model that can show
	// only the Fighter, nothing at all rather than the wrong form.
	const shape = copy.form;
	if (shape) shape(at.progress, at.stand, at.park);
	root.setEnabled(!!shape || (at.progress === 0 && at.stand === 0));
}

/**
 * Each other seat drawn as the body it is in (#1607), and a pilot's parked
 * Veritech where they left it (#1737); a body whose maker is null draws nothing yet.
 */
export function createRemoteSeats(makers: SeatMakers): RemoteCraft {
	const copies = new Map<number, { copy: CraftCopy; body: SeatBody; colour: string }>();
	/** The Veritech each seat on foot left parked (#1737). */
	const parkedCopies = new Map<number, { copy: CraftCopy; colour: string }>();
	const drop = (id: number) => {
		copies.get(id)?.copy.dispose();
		copies.delete(id);
	};
	const dropParked = (id: number) => {
		parkedCopies.get(id)?.copy.dispose();
		parkedCopies.delete(id);
	};
	return {
		update(remotes) {
			const seen = new Set<number>();
			for (const { id, colour, pose, held: isHeld } of remotes) {
				seen.add(id);
				let held = copies.get(id);
				// Out of the craft or back in it: the other body's copy. A new colour: a new
				// copy, since the pilot's colour is in its materials (#1737).
				if (held && (held.body !== pose.body || held.colour !== colour)) {
					drop(id);
					held = undefined;
				}
				const alpha = isHeld ? HELD_ALPHA : 1;
				// The parked Veritech (#1737), while on foot with one to draw.
				const parked = pose.body === 'pilot' ? pose.parked : undefined;
				let left = parkedCopies.get(id);
				if (left && (!parked || left.colour !== colour)) {
					dropParked(id);
					left = undefined;
				}
				if (parked && !left && makers.craft) {
					left = { copy: made(makers.craft, colour), colour };
					parkedCopies.set(id, left);
				}
				if (parked && left) {
					poseCraft(left.copy, parked);
					for (const m of left.copy.meshes) m.visibility = alpha;
				}
				if (!held) {
					const make = makers[pose.body];
					if (!make) continue;
					held = { copy: made(make, colour), body: pose.body, colour };
					copies.set(id, held);
				}
				for (const m of held.copy.meshes) m.visibility = alpha;
				if (held.body === 'craft') poseCraft(held.copy, pose);
				else {
					const root = held.copy.root;
					root.position.set(pose.x, pose.y, pose.z);
					root.rotationQuaternion ??= new Quaternion();
					root.rotationQuaternion.set(pose.qx, pose.qy, pose.qz, pose.qw);
				}
				held.copy.place?.(pose);
			}
			for (const id of [...copies.keys()]) if (!seen.has(id)) drop(id);
			for (const id of [...parkedCopies.keys()]) if (!seen.has(id)) dropParked(id);
		},
		get count() {
			return copies.size;
		},
		dispose() {
			for (const held of copies.values()) held.copy.dispose();
			for (const left of parkedCopies.values()) left.copy.dispose();
			copies.clear();
			parkedCopies.clear();
		}
	};
}

/** The Veritech for every seat, whatever body it is in (#1556's first draw; tests and callers with one body). */
export function createRemoteCraft(make: (colour: string) => CraftCopy): RemoteCraft {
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
	shade?: (meshes: readonly AbstractMesh[]) => void,
	standIn?: (meshes: readonly AbstractMesh[], root: TransformNode) => () => void
): CraftCopy {
	shade?.(copy.meshes);
	const dropStandIn = standIn?.(copy.meshes, copy.root);
	const caster = addRemoteCaster(scene, copy.meshes);
	return {
		...copy,
		dispose() {
			dropStandIn?.();
			caster.remove();
			copy.dispose();
		}
	};
}
