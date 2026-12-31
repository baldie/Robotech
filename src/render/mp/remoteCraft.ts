/**
 * Other seats' bodies (#1556, #1607): one copy per player of the body they are
 * in right now, posed each frame from the room's snapshots
 * (core/net/mp/client `remotes`): the low-power Veritech, its yellow painted
 * accents recoloured to the seat's colour (#3649) while they fly, the pilot on
 * foot once they are out of it, with their Veritech parked where they left it
 * (#1737). The Veritech takes the form its seat is in, partway through a
 * transform too (#1644). Every copy draws in the world's rendering group: left in
 * Babylon's default group 0 (the backdrop's), the city drawn after it, its
 * depth cleared, painted over it (#1607). Render only reads: it draws what the
 * client hands it and changes nothing.
 */
import type { Material } from '@babylonjs/core/Materials/material';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Quaternion } from '@babylonjs/core/Maths/math.vector';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';
import { gearPose, type GearPose, type GearState } from '../../core/gear/gear';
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
import { accentCraft } from '../craftAccent';
import type { Climbing } from '../climb';
import { celCraft } from '../craftCel';
import { tagWorld } from '../groups';
import { HELD_ALPHA } from '../heldAlpha';
import type { CarriedGait } from '../weight';
import { stepWingSweep, sweepAngle, wingsBack } from '../wingSweep';
import { createRemoteClimber, type RemoteClimber } from './remoteClimb';
import { AT_EASE, createRemoteArms, type ArmPose, type RemoteArms } from './remoteArms';
import { createRemoteCraftGait, type RemoteCraftGait } from './remoteCraftGait';
import { createRemoteStrafe, type RemoteStrafe } from './remoteStrafe';

/** Another player's hand on the targeting beacon (#4083). */
export interface Planting {
	readonly grip: Vec3;
	readonly facing: number;
	/** How long it has been set down for; under 0, it is still in their hand (./remoteHeld draws it). */
	readonly ms: number;
}

/** One player's copy of a body: its pivot (posed in the flight frame) and the meshes to tint. */
export interface CraftCopy {
	readonly root: TransformNode;
	readonly meshes: readonly AbstractMesh[];
	/** Puts the copy at a pose, where posing its `root` is not enough (the pilot's own view), or part way through `climb` (#4084). */
	place?(pose: Pose, climb?: Climbing | null): void;
	/** Whether its model is in, for a copy that loads its own (#4084); absent, it is. */
	ready?(): boolean;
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
		gait?: CarriedGait,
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
	/** The beacon in their hand, or on its way to the roof (#4083): the fist, the way they face and how long it has been set down for (ms). Null: neither. */
	planting?(): Planting | null;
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

export { HELD_ALPHA };

export interface RemoteCraft {
	/**
	 * This frame's other players: copies made, posed and accent-recoloured; gone players'
	 * copies removed. `height`, the clearance over this page's surfaces, works
	 * out their landing gear (#2501); without it the gear stays as modelled.
	 */
	update(remotes: readonly RemotePlayer[], height?: HeightOver | null): void;
	/** Seat `id`'s gun pod as last drawn (#3007); null while its Veritech is not drawn with one. */
	pod(id: number): Pod | null;
	/** Seat `id`'s right fist as last drawn (#3037); null while no pilot of theirs is. */
	grip(id: number): Vec3 | null;
	/** Whoever of them has the targeting beacon in hand, or is setting it down (#4083), as last drawn. */
	planting(): Planting | null;
	readonly count: number;
	dispose(): void;
}

/**
 * A copy in the world group, its yellow painted accents recoloured to the seat's
 * colour (#3649) while keeping the rest of its paint scheme and markings intact:
 * its own clones of the paints it shares with every other copy, in the cel
 * bands every Veritech wears (#2839), with the screen door it fades by (#3049),
 * there from the start so that a stall compiles nothing, and let go with it.
 */
export function dressedCopy(make: (colour: string) => CraftCopy, colour: string): CraftCopy {
	const copy = make(colour);
	tagWorld(copy.meshes);
	const worn = new Map<Material, Material>();
	const doors: BodyFadePlugin[] = [];
	for (const mesh of copy.meshes) {
		const paint = mesh.material;
		if (!(paint instanceof PBRMaterial || paint instanceof StandardMaterial)) continue;
		let own = worn.get(paint);
		if (!own) {
			own = paint.clone(`${paint.name} ${colour}`);
			worn.set(paint, own);
			doors.push(new BodyFadePlugin(own));
		}
		mesh.material = own;
	}
	// Replace only the yellow painted accents (#3649), then band in the same cel bands (#2839).
	accentCraft(copy.meshes, colour);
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
	gait: CarriedGait | null = null,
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
	const moving =
		!!gait &&
		(gait.right !== 0 || gait.left !== 0 || gait.bob !== 0 || !!gait.lean || !!gait.trail);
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
export function createRemoteSeats(
	makers: SeatMakers,
	takesAim = true,
	weighs = true,
	answers = true,
	/** Their pilots climb out of the Veritech and in (#4084): `?climbout=on`. */
	climbs = false
): RemoteCraft {
	interface Held {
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
	const copies = new Map<number, Held>();
	const climbers = new Map<number, RemoteClimber<Held>>();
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
	const climberOf = (id: number) => {
		const up = climbers.get(id) ?? createRemoteClimber<Held>();
		climbers.set(id, up);
		return up;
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
				const up = climbs ? climberOf(id) : null;
				if (held && (held.body !== pose.body || held.colour !== colour)) {
					// Getting in (#4084), the pilot's copy is kept until they are up; out again, it is theirs.
					const kept = held.colour === colour ? up?.turn(held, pose) : undefined;
					if (up?.ghost === held) copies.delete(id);
					else drop(id);
					held = kept ?? undefined;
					if (held) copies.set(id, held);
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
					if (!make) {
						// Nothing to climb into (#4084): the pilot goes, as ever.
						up?.dispose();
						continue;
					}
					held = {
						copy: dressedCopy(make, colour),
						body: pose.body,
						colour,
						gear: createRemoteGear(),
						arms: createRemoteArms(takesAim),
						gait: createRemoteCraftGait(weighs, answers),
						strafe: createRemoteStrafe(),
						sweep: 0,
						sweepTick: null
					};
					copies.set(id, held);
				}
				held.copy.fade?.(alpha);
				const climb = up?.step(held, pose, alpha) ?? null;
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
						{ open: canopyOpen, seated: !climb },
						held.strafe.step(pose, height)
					);
				} else {
					const root = held.copy.root;
					root.position.set(pose.x, pose.y, pose.z);
					root.rotationQuaternion ??= new Quaternion();
					root.rotationQuaternion.set(pose.qx, pose.qy, pose.qz, pose.qw);
				}
				held.copy.place?.(pose, climb);
			}
			for (const id of [...copies.keys()]) if (!seen.has(id)) drop(id);
			for (const [id, up] of climbers)
				if (!seen.has(id)) {
					up.dispose();
					climbers.delete(id);
				}
			for (const id of [...parkedCopies.keys()]) if (!seen.has(id)) dropParked(id);
			for (const id of [...canopies.keys()]) if (!seen.has(id)) canopies.delete(id);
		},
		pod: (id) => copies.get(id)?.copy.pod?.() ?? null,
		grip: (id) => copies.get(id)?.copy.grip?.() ?? null,
		planting() {
			for (const { copy } of copies.values()) {
				const by = copy.planting?.();
				if (by) return by;
			}
			return null;
		},
		get count() {
			return copies.size;
		},
		dispose() {
			for (const held of copies.values()) held.copy.dispose();
			for (const left of parkedCopies.values()) left.copy.dispose();
			for (const up of climbers.values()) up.dispose();
			climbers.clear();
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
