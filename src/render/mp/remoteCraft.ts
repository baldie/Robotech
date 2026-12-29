/**
 * Other seats' bodies (#1556, #1607): one copy per player of the body they are
 * in right now, posed each frame from the room's snapshots
 * (core/net/mp/client `remotes`): the low-power Veritech, its paint tinted by
 * join order (#2237: lit, not painted over) while they fly, the pilot on foot once they are out of it, with
 * their Veritech parked where they left it (#1737). The Veritech takes the form its seat is in, partway through a
 * transform too (#1644). Every copy draws in the world's rendering group: left in
 * Babylon's default group 0 (the backdrop's), the city drawn after it, its
 * depth cleared, painted over it (#1607). Render only reads: it draws what the
 * client hands it and changes nothing.
 */
import type { Material } from '@babylonjs/core/Materials/material';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Quaternion } from '@babylonjs/core/Maths/math.vector';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';
import { gearPose, type GearPose, type GearState } from '../../core/gear/gear';
import type { Gait } from '../../core/guardian/guardian';
import { defaultGuardianTuning } from '../../core/guardian/mode';
import type { Pod } from '../../core/gun/casings';
import { STEP_MS } from '../../core/loop';
import { clamp, type Vec3 } from '../../core/math';
import type { RemotePlayer } from '../../core/net/mp/client';
import { drawnFaded, type ParkedCraft, type Pose, type SeatBody } from '../../core/net/mp/messages';
import {
	createRemoteGear,
	parkedGear,
	type HeightOver,
	type RemoteGear
} from '../../core/net/mp/remoteGear';
import { BodyFadePlugin } from '../bodyFadePlugin';
import { addRemoteCaster } from '../casters';
import { celCraft } from '../craftCel';
import { tagWorld } from '../groups';
import { HELD_ALPHA } from '../heldAlpha';
import { stepWingSweep, sweepAngle, wingsBack } from '../wingSweep';
import { AT_EASE, createRemoteArms, type ArmPose, type RemoteArms } from './remoteArms';
import { createRemoteCraftGait, type RemoteCraftGait } from './remoteCraftGait';
import { createRemoteStrafe, type RemoteStrafe } from './remoteStrafe';

/** One player's copy of a body: its pivot (posed in the flight frame) and the meshes to tint. */
export interface CraftCopy {
	readonly root: TransformNode;
	readonly meshes: readonly AbstractMesh[];
	/** Puts the copy at a pose, where posing its `root` is not enough (the pilot's own view). */
	place?(pose: Pose): void;
	/**
	 * Scrubs the craft's transform to a form (#1644): `progress` 0 Fighter .. 1
	 * Guardian, `stand` 0 Guardian .. 1 Battloid, `park` 0 .. 1 a stopped
	 * Guardian's legs down into the planted stance (#2244), `arms` a Battloid's
	 * at ease or with a car (#3006; without it, as the clip has them), `airStrafe`
	 * a Battloid's airborne sideways leg pose (#3657, -1 left .. +1 right). Absent
	 * on a copy whose model has no transform clip: it can draw the Fighter only.
	 */
	form?(
		progress: number,
		stand: number,
		park: number,
		arms?: ArmPose,
		gait?: Gait,
		crouch?: number,
		airStrafe?: number
	): void;
	/** Swings a Fighter's wings back on boost (#2978, #3646), radians. Absent without transform. */
	sweep?(angle: number): void;
	/** Opens the cockpit canopy (0..1) and hides the seated pilot when out on foot (#398, #3646). */
	cockpit?(open: number, seated: boolean): void;
	/** Turns the craft's landing gear (#2501). Absent on a copy whose model has no gear pivots. */
	gear?(pose: GearPose): void;
	/** Its gun pod as it is posed now (#3007). Absent on a copy whose model has no gun. */
	pod?(): Pod;
	/** The right fist's centre as last posed (#3037), or null; absent on a copy with no hand. */
	grip?(): Vec3 | null;
	/**
	 * Draws this much of it (#3049), 1 all .. 0 none, by a screen door in its own
	 * materials. Never its meshes' `visibility`: the glTF's paints are said to be
	 * opaque, and those draw whole whatever it is.
	 */
	fade?(k: number): void;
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

/**
 * How far the seat's colour tints the armour's own paint (#2237): multiplied
 * into the paint, so the copy is lit, shaded and shadowed as the player's own
 * craft is. It stands in for the recolour (spec section 7.1) until the
 * Veritech's red parts take the colour. Before #2237 it was an unlit overlay
 * at 55%, which drew the other player's Veritech darker in the sun.
 */
export const TINT_STRENGTH = 0.35;
export { HELD_ALPHA };

/** The paint's tint for a seat colour (`#rrggbb`): the colour at full brightness, part of the way from white. */
export function tintOf(colour: string): Color3 {
	const c = Color3.FromHexString(colour);
	const top = Math.max(c.r, c.g, c.b) || 1;
	const toward = (v: number) => 1 + (v / top - 1) * TINT_STRENGTH;
	return new Color3(toward(c.r), toward(c.g), toward(c.b));
}

export interface RemoteCraft {
	/**
	 * This frame's other players: copies made, posed and tinted; gone players'
	 * copies removed. `height`, the clearance over this page's surfaces, works
	 * out their landing gear (#2501); without it the gear stays as modelled.
	 */
	update(remotes: readonly RemotePlayer[], height?: HeightOver | null): void;
	/** Seat `id`'s gun pod as last drawn (#3007); null while its Veritech is not drawn with one. */
	pod(id: number): Pod | null;
	/** Seat `id`'s right fist as last drawn (#3037); null while no pilot of theirs is. */
	grip(id: number): Vec3 | null;
	readonly count: number;
	dispose(): void;
}

/**
 * A copy in the world group, its paint tinted by the seat's colour (#2237):
 * its own clones of the paints it shares with every other copy, in the cel
 * bands every Veritech wears (#2839), with the screen door it fades by (#3049),
 * there from the start so that a stall compiles nothing, and let go with it.
 */
export function dressedCopy(make: (colour: string) => CraftCopy, colour: string): CraftCopy {
	const copy = make(colour);
	tagWorld(copy.meshes);
	const tint = tintOf(colour);
	const worn = new Map<Material, Material>();
	const doors: BodyFadePlugin[] = [];
	for (const mesh of copy.meshes) {
		const paint = mesh.material;
		if (!(paint instanceof PBRMaterial || paint instanceof StandardMaterial)) continue;
		let own = worn.get(paint);
		if (!own) {
			const clone = paint.clone(`${paint.name} ${colour}`);
			if (clone instanceof PBRMaterial) clone.albedoColor.multiplyInPlace(tint);
			else clone.diffuseColor.multiplyInPlace(tint);
			own = clone;
			worn.set(paint, own);
			doors.push(new BodyFadePlugin(own));
		}
		mesh.material = own;
	}
	// The tinted paints, in the same cel bands as the player's own craft (#2839).
	celCraft(copy.meshes);
	if (!worn.size) return copy;
	return {
		...copy,
		fade(k) {
			for (const door of doors) door.fade = k;
			copy.fade?.(k);
		},
		dispose() {
			copy.dispose();
			// The clones only: their textures are the shared paints'.
			for (const own of worn.values()) own.dispose(false, false);
		}
	};
}

/**
 * Puts a Veritech copy at a place in its form (#1644), hidden in a form its
 * model cannot show, with its landing gear as `gear` has it (#2501) and its arms
 * as `arms` has them (#3006); null for either as modelled.
 */
function poseCraft(
	copy: CraftCopy,
	at: ParkedCraft,
	gear: GearState | null,
	arms: ArmPose | null,
	gait: Gait | null = null,
	crouch = 0,
	sweep = 0,
	canopy: { readonly open: number; readonly seated: boolean } | null = null,
	airStrafe = 0
): void {
	const root = copy.root;
	root.position.set(at.x, at.y, at.z);
	root.rotationQuaternion ??= new Quaternion();
	root.rotationQuaternion.set(at.qx, at.qy, at.qz, at.qw);
	// Its form (#1644): scrubbed to the transform, or, on a model that can show
	// only the Fighter, nothing at all rather than the wrong form.
	const shape = copy.form;
	const turned = gear && copy.gear ? gearPose(gear.extension) : null;
	// The clip holds the main gear doors, which ride on the legs: its pose of them wins while
	// it transforms (as render/scene.ts has it), the gear's on a Fighter at rest.
	const atRest = at.progress <= 0 && at.stand <= 0;
	if (turned && !atRest) copy.gear!(turned);
	if (canopy) copy.cockpit?.(canopy.open, canopy.seated);
	const moving = !!gait && (gait.right !== 0 || gait.left !== 0 || gait.bob !== 0);
	if (shape && (arms || moving || crouch > 0 || airStrafe !== 0))
		shape(at.progress, at.stand, at.park, arms ?? undefined, gait ?? undefined, crouch, airStrafe);
	else if (shape) shape(at.progress, at.stand, at.park);
	if (turned && atRest) copy.gear!(turned);
	copy.sweep?.(sweep);
	root.setEnabled(!!shape || (at.progress === 0 && at.stand === 0));
}

/**
 * Each other seat drawn as the body it is in (#1607), and a pilot's parked
 * Veritech where they left it (#1737); a body whose maker is null draws nothing yet.
 */
export function createRemoteSeats(makers: SeatMakers): RemoteCraft {
	const copies = new Map<
		number,
		{
			copy: CraftCopy;
			body: SeatBody;
			colour: string;
			gear: RemoteGear;
			arms: RemoteArms;
			gait: RemoteCraftGait;
			strafe: RemoteStrafe;
			sweep: number;
			sweepTick: number | null;
		}
	>();
	/** The Veritech each seat on foot left parked (#1737). */
	const parkedCopies = new Map<number, { copy: CraftCopy; colour: string }>();
	/** Per-seat cockpit canopy openness (0 shut .. 1 open) across exiting and reboarding (#398, #3646). */
	const canopies = new Map<number, { open: number; tick: number }>();
	const drop = (id: number) => {
		copies.get(id)?.copy.dispose();
		copies.delete(id);
	};
	const dropParked = (id: number) => {
		parkedCopies.get(id)?.copy.dispose();
		parkedCopies.delete(id);
	};
	const stepCanopy = (id: number, tick: number, out: boolean): number => {
		const prev = canopies.get(id);
		if (!prev) {
			// First seen already on foot: canopy is already open; seated, already shut.
			const open = out ? 1 : 0;
			canopies.set(id, { open, tick });
			return open;
		}
		const dt = Math.max(0, (tick - prev.tick) * STEP_MS) / 1000;
		const open = clamp(prev.open + (out ? dt : -dt) / defaultGuardianTuning.canopySeconds, 0, 1);
		prev.open = open;
		prev.tick = tick;
		return open;
	};
	return {
		update(remotes, height = null) {
			const seen = new Set<number>();
			for (const remote of remotes) {
				const { id, colour, pose } = remote;
				seen.add(id);
				let held = copies.get(id);
				// Out of the craft or back in it: the other body's copy. A new colour: a new
				// copy, since the pilot's colour is in its materials (#1737).
				if (held && (held.body !== pose.body || held.colour !== colour)) {
					drop(id);
					held = undefined;
				}
				const alpha = drawnFaded(remote) ? HELD_ALPHA : 1;
				const canopyOpen = stepCanopy(id, pose.tick, pose.body === 'pilot');
				// The parked Veritech (#1737), while on foot with one to draw.
				const parked = pose.body === 'pilot' ? pose.parked : undefined;
				let left = parkedCopies.get(id);
				if (left && (!parked || left.colour !== colour)) {
					dropParked(id);
					left = undefined;
				}
				if (parked && !left && makers.craft) {
					left = { copy: dressedCopy(makers.craft, colour), colour };
					parkedCopies.set(id, left);
				}
				if (parked && left) {
					const arms = parked.stand >= 1 ? AT_EASE : null;
					poseCraft(left.copy, parked, height && parkedGear(parked), arms, null, 0, 0, {
						open: canopyOpen,
						seated: false
					});
					left.copy.fade?.(alpha);
				}
				if (!held) {
					const make = makers[pose.body];
					if (!make) continue;
					held = {
						copy: dressedCopy(make, colour),
						body: pose.body,
						colour,
						gear: createRemoteGear(),
						arms: createRemoteArms(),
						gait: createRemoteCraftGait(),
						strafe: createRemoteStrafe(),
						sweep: 0,
						sweepTick: null
					};
					copies.set(id, held);
				}
				held.copy.fade?.(alpha);
				if (held.body === 'craft') {
					const gearState = height && held.gear.step(pose, height);
					const back = wingsBack({
						inCity: true,
						form: pose.form,
						onWheels: !!gearState?.down,
						boost: !!pose.boost
					});
					if (held.sweepTick === null) held.sweep = back ? 1 : 0;
					else
						held.sweep = stepWingSweep(
							held.sweep,
							back,
							Math.max(0, (pose.tick - held.sweepTick) * STEP_MS)
						);
					held.sweepTick = pose.tick;
					poseCraft(
						held.copy,
						pose,
						gearState,
						held.arms.step(pose),
						held.gait.step(pose),
						pose.crouch ?? 0,
						sweepAngle(held.sweep),
						{ open: canopyOpen, seated: true },
						held.strafe.step(pose, height)
					);
				} else {
					const root = held.copy.root;
					root.position.set(pose.x, pose.y, pose.z);
					root.rotationQuaternion ??= new Quaternion();
					root.rotationQuaternion.set(pose.qx, pose.qy, pose.qz, pose.qw);
				}
				held.copy.place?.(pose);
			}
			for (const id of [...copies.keys()]) if (!seen.has(id)) drop(id);
			for (const id of [...parkedCopies.keys()]) if (!seen.has(id)) dropParked(id);
			for (const id of [...canopies.keys()]) if (!seen.has(id)) canopies.delete(id);
		},
		pod: (id) => copies.get(id)?.copy.pod?.() ?? null,
		grip: (id) => copies.get(id)?.copy.grip?.() ?? null,
		get count() {
			return copies.size;
		},
		dispose() {
			for (const held of copies.values()) held.copy.dispose();
			for (const left of parkedCopies.values()) left.copy.dispose();
			copies.clear();
			parkedCopies.clear();
			canopies.clear();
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
