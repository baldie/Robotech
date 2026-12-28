// The Cyclone in the Earth town (#2894, #2910): danyelon's model, drawn where
// core says the bike is, ridden or standing (driveView.ts). Its wheels turn as
// far as it goes, its front turns with the bars, its rider is on it only while
// somebody rides, and its lamps burn only while its engine runs: a parked one is
// dark from down the street. Blown, it is burnt out on its side, its screen and
// a launcher gone.
//
// Where the model cannot load, #2894's stand-in is drawn in its place. Render
// only reads.
import { Quaternion } from '@babylonjs/core/Maths/math';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';
import { reared, type CarTilt } from '../../core/drive';
import { multiply, type Vec3 } from '../../core/math';
import { pilotCaster, setCarCaster } from '../casters';
import { BIKE_REACH } from './carSquare';
import type { Waist } from './cellView';
import { stanceIn, type ArmourLook } from './cycloneArmour';
import { fitCyclone } from './cycloneFittings';
import { createCycloneJet, JET } from './cycloneJet';
import { barsIn, createCycloneModel, type CycloneModels } from './cycloneModel';
import { coarseCaster } from './cycloneShadow';
import { createStandIn } from './cycloneStandIn';
import type { CityLook } from './looks';

/** Standing with nobody on it, it leans this far onto its stand, to its left (radians). */
export const PARKED_LEAN = 0.14;

/**
 * Burnt out (#2902, #2910), a guess (Taste.md): over on its left side, its bars
 * hard round, and these parts gone or knocked askew (radians about the bike's x).
 */
export const WRECK = {
	fallen: { roll: 1.2, lift: 0.1 },
	steer: 0.9,
	gone: ['Part.Parabrisas002', 'Part.Gengon008', 'Part.HombLuces005'],
	bent: { 'Part.tapa008': 0.7, 'Part.RLuzfrontal005': 0.35, 'Part.Turbina002': -0.12 }
} as const;

/** Where the Cyclone is this frame, and how it stands. */
export interface CyclonePose {
	readonly at: Vec3;
	readonly heading: number;
	/** The front wheel's turn: -1 left .. 1 right. */
	readonly steer: number;
	readonly stance: CarTilt;
	/** Somebody rides it. Absent: parked. */
	readonly ridden?: boolean;
	/** Its engine runs (core/drive engineOn). */
	readonly running?: boolean;
	/** What is left of one that blew (#2902). */
	readonly wreck?: boolean;
	/** Folded round its rider, or on the way there or back (#2915). Null or absent: a motorcycle. */
	readonly armour?: ArmourLook | null;
}

/** What a body is told each frame. */
export interface BodyPose {
	readonly at: Vec3;
	readonly steer: number;
	/** How far the wheels have rolled (m). */
	readonly rolled: number;
	readonly ridden: boolean;
	readonly running: boolean;
	readonly wreck: boolean;
	/** Seconds since a cell was put to its tank; NaN for none. */
	readonly filled: number;
	readonly armour: ArmourLook | null;
}

/** What stands on the view's root: the model, or its stand-in. */
export interface CycloneBody {
	readonly meshes: readonly AbstractMesh[];
	/** How it lies, burnt out. */
	readonly fallen: { readonly roll: number; readonly lift: number };
	/** It has a rider of its own to draw. */
	readonly rides: boolean;
	frame(pose: BodyPose, eye: Vec3): void;
	/** The tip of its gun in the world, in armour. */
	muzzle?(): Vec3 | null;
	hips?(): { readonly at: Vec3; readonly wide: number } | null;
	dispose(): void;
}

export interface CycloneView {
	/** Every mesh of it there is now. */
	readonly meshes: () => readonly AbstractMesh[];
	/** `clock`: the run's (ms), for a cell going in. */
	frame(pose: CyclonePose, eye: Vec3, clock: number): void;
	/** Drawn at all: a spare (#2902) is nowhere until it is called up. */
	show(on: boolean): void;
	/** A cell put in its tank (#2897) at `clock` (ms). */
	fill(clock: number): void;
	/** The tip of its gun in the world, in armour (#2915), as last drawn; null for a motorcycle. */
	muzzle(): Vec3 | null;
	/** Its rider's hips in the world as last drawn, and how the machine is turned (#3436); null with nobody on it. */
	hips(): Waist | null;
	/** Whether it draws its own rider, so no one else should. */
	readonly rides: boolean;
	dispose(): void;
}

/** Further than this (m) in a frame is no ride but a jump (a new run): the wheels do not turn for it. */
const JUMP = 5;
/** The ball round it and its rider (m): its middle over the road, and its reach. */
const BALL = { up: 0.8, armoured: 1.05, radius: 1.55 } as const;

/** The real Cyclone on `root`, which stands at the origin. */
function realBody(scene: Scene, from: CycloneModels, root: TransformNode): CycloneBody {
	const model = createCycloneModel(scene, from, { ofItsOwn: true });
	const fittings = fitCyclone(scene, model);
	model.root.parent = root;
	// Its jets go with its back, which leans with it (#3393): placed on it stood up.
	model.change(1);
	const jet = createCycloneJet(scene, root, model.joint(JET.on) ?? root);
	model.change(0);
	const coarse = coarseCaster(scene, root, model.bike);
	model.seat(false);
	/** Its parts' own size and turn, to put a wreck right again. */
	const parts = [...WRECK.gone, ...Object.keys(WRECK.bent)].flatMap((name) => {
		const node = model.joint(name);
		if (!node) return [];
		const turn = node.rotationQuaternion?.clone() ?? node.rotation.toQuaternion();
		return [{ name, node, size: node.scaling.clone(), turn }];
	});
	const casters = [...model.meshes, ...fittings.meshes.filter((m) => m.name === 'Cyclone stand')];
	let waist: TransformNode | null = null;
	let burnt = false;
	let turned = 0;
	let seated = false;
	let pose = 0;
	let mine = false;
	let changed = 0;
	const wreck = (on: boolean) => {
		burnt = on;
		model.burn(on ? 1 : 0);
		for (const { name, node, size, turn } of parts) {
			const bent = (WRECK.bent as Record<string, number>)[name];
			if (bent === undefined) node.scaling.copyFrom(on ? size.scale(0) : size);
			else if (!on) node.rotationQuaternion = turn.clone();
			else
				node.rotationQuaternion = Quaternion.RotationYawPitchRoll(0, bent, bent / 2).multiply(turn);
		}
	};
	return {
		meshes: [...model.meshes, ...fittings.meshes, coarse, jet.mesh],
		fallen: WRECK.fallen,
		rides: true,
		muzzle: () => model.muzzle(),
		hips() {
			// The rider's own: `joint` knows the machine's alone.
			waist ??= model.root.getChildTransformNodes(false, (n) => n.name === 'hips')[0] ?? null;
			if (!waist || !seated) return null;
			// Posed since it was last drawn: every joint over it first.
			const chain: TransformNode[] = [];
			for (let n: TransformNode | null = waist; n; n = n.parent as TransformNode | null)
				chain.push(n);
			for (const n of chain.reverse()) n.computeWorldMatrix(true);
			const { x, y, z } = waist.absolutePosition;
			return { at: { x, y, z }, wide: changed };
		},
		frame({ at, steer, rolled, ridden, running, wreck: blown, filled, armour }) {
			if (blown !== burnt) {
				wreck(blown);
				pose++;
			}
			const on = ridden && !blown;
			if (on !== seated) {
				model.seat((seated = on));
				pose++;
			}
			const k = armour?.k ?? 0;
			const bars = blown ? WRECK.steer : steer * barsIn(k);
			if (Math.abs(bars - turned) > 1e-4) {
				model.steer((turned = bars));
				pose++;
			}
			if (armour?.stance) model.stand(armour.stance, k, stanceIn(k));
			else if (k !== changed || k > 0) model.change(k);
			model.roll(rolled);
			jet.frame(armour?.burn ?? 0, armour?.glide ?? 0);
			if (k > 0 || changed > 0) pose++;
			changed = k;
			fittings.stand(!ridden && !blown);
			fittings.lights(running && !blown);
			// Its lamps go with their parts; the light round them stays where a motorcycle's are.
			fittings.halo(k === 0);
			if (!blown) fittings.fill(filled);
			// The fine shadow (#2766): ridden, or with its pilot on foot near by; the coarse one else.
			const near = pilotCaster(scene);
			const fine = ridden || (!!near && Math.hypot(near.x - at.x, near.z - at.z) < BIKE_REACH);
			if (fine)
				setCarCaster(scene, {
					meshes: casters,
					x: at.x,
					y: at.y + (k > 0 ? BALL.armoured : BALL.up),
					z: at.z,
					radius: BALL.radius,
					bike: { pose, coarse: [coarse] }
				});
			else if (mine) setCarCaster(scene, null);
			mine = fine;
		},
		dispose() {
			if (mine) setCarCaster(scene, null);
			fittings.dispose();
			jet.dispose();
			coarse.dispose();
			model.dispose();
		}
	};
}

/** `models`: the baked files on their way, one load for every bike; null, or a load that fails, draws the stand-in. */
export function createCycloneView(
	scene: Scene,
	look: CityLook,
	models: Promise<CycloneModels> | null = null
): CycloneView {
	const root = new TransformNode('Cyclone', scene);
	root.rotationQuaternion = new Quaternion();
	let body: CycloneBody | null = models ? null : createStandIn(scene, look, root);
	let disposed = false;
	void models?.then(
		(from) => {
			if (disposed) return;
			// Fitted at the origin, whatever frame it comes in on.
			const [at, turn] = [root.position.clone(), root.rotationQuaternion!.clone()];
			root.position.setAll(0);
			root.rotationQuaternion!.copyFromFloats(0, 0, 0, 1);
			root.computeWorldMatrix(true);
			body = realBody(scene, from, root);
			root.position.copyFrom(at);
			root.rotationQuaternion!.copyFrom(turn);
		},
		(error: unknown) => {
			console.error('The Cyclone could not load: its stand-in is drawn', error);
			if (!disposed) body = createStandIn(scene, look, root);
		}
	);
	let last: Vec3 | null = null;
	let rolled = 0;
	let filledAt = Number.NaN;
	return {
		meshes: () => body?.meshes ?? [],
		get rides() {
			return body?.rides ?? false;
		},
		muzzle: () => body?.muzzle?.() ?? null,
		hips() {
			const on = body?.hips?.();
			const { x, y, z, w } = root.rotationQuaternion!;
			return on ? { ...on, turn: { x, y, z, w } } : null;
		},
		show(on) {
			root.setEnabled(on);
		},
		fill(clock) {
			filledAt = clock;
		},
		frame(
			{ at, heading, steer, stance, ridden = false, running = false, wreck = false, armour = null },
			eye,
			clock
		) {
			// Burnt out, it lies over on the ground it stood on.
			const down = wreck ? (body?.fallen ?? WRECK.fallen) : { roll: 0, lift: 0 };
			const pitch = stance.pitch;
			const roll = stance.roll + down.roll;
			// As kitFrame instanceMatrix turns a car: rolled, then pitched, then to its heading.
			const level = multiply(
				{ x: 0, y: Math.sin(heading / 2), z: 0, w: Math.cos(heading / 2) },
				multiply(
					{ x: Math.sin(pitch / 2), y: 0, z: 0, w: Math.cos(pitch / 2) },
					{ x: 0, y: 0, z: Math.sin(roll / 2), w: Math.cos(roll / 2) }
				)
			);
			// A wheel up (#3235), it goes up about the axle of the other.
			const { turn: q, shift } = reared(level, wreck ? 0 : (stance.wheelie ?? 0));
			root.position.set(at.x + shift.x, at.y + stance.lift + down.lift + shift.y, at.z + shift.z);
			root.rotationQuaternion!.set(q.x, q.y, q.z, q.w);
			root.computeWorldMatrix(true);
			const run = last
				? (at.x - last.x) * Math.sin(heading) + (at.z - last.z) * Math.cos(heading)
				: 0;
			last = { x: at.x, y: at.y, z: at.z };
			if (Math.abs(run) < JUMP && !(armour && armour.k >= 1)) rolled += run;
			const filled = (clock - filledAt) / 1000;
			body?.frame({ at, steer, rolled, ridden, running, wreck, filled, armour }, eye);
		},
		dispose() {
			disposed = true;
			body?.dispose();
			root.dispose();
		}
	};
}
