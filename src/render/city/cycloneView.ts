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
import type { AssetContainer } from '@babylonjs/core/assetContainer';
import type { Scene } from '@babylonjs/core/scene';
import { reared, type CarTilt } from '../../core/drive';
import { multiply, type Vec3 } from '../../core/math';
import { pilotCaster, setCarCaster } from '../casters';
import { BIKE_REACH } from './carSquare';
import type { Waist } from './cellView';
import { stanceIn, type ArmourLook } from './cycloneArmour';
import { FILL, fitCyclone } from './cycloneFittings';
import { createCycloneJet, JET, PACK_JET, type CycloneJet } from './cycloneJet';
import { barsIn, createCycloneModel, type CycloneModel, type CycloneModels } from './cycloneModel';
import { coarseCaster } from './cycloneShadow';
import { createCycloneSwapModel } from './cycloneSwapModel';
import { createStandIn } from './cycloneStandIn';
import { STANDING } from './cycloneStance';
import type { CityLook } from './looks';
import { leantBy, roadUnder, STAND_LEAN, type RideLook } from './rideLook';
import { LEVEL_ROAD, RIDE, type RidePose, type Road } from './ridePose';

export const PARKED_LEAN = STAND_LEAN;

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
	/** Somebody is drawn getting off it (#4086), though nobody rides it. */
	readonly leaving?: boolean;
	/** It rolls on with nobody on it (#3816): its stand is up. */
	readonly loose?: boolean;
	/** Its engine runs (core/drive engineOn). */
	readonly running?: boolean;
	/** What is left of one that blew (#2902). */
	readonly wreck?: boolean;
	/** How hurt whoever rides it is (#4072, core pilotHarm), 0 .. 1. Absent: not at all. */
	readonly harm?: number;
	/** Folded round its rider, or on the way there or back (#2915). Null or absent: a motorcycle. */
	readonly armour?: ArmourLook | null;
	/** How its rider works it (#4085): `stance` is leant by it already. Null or absent: sat still. */
	readonly ride?: RideLook | null;
}

/** What a body is told each frame. */
export interface BodyPose {
	readonly at: Vec3;
	readonly steer: number;
	/** How far the wheels have rolled (m). */
	readonly rolled: number;
	readonly ridden: boolean;
	readonly leaving: boolean;
	readonly loose: boolean;
	readonly running: boolean;
	readonly wreck: boolean;
	readonly harm: number;
	/** Seconds since a cell was put to its tank; NaN for none. */
	readonly filled: number;
	/** ...from a hand drawn holding it over the tank (#4083). */
	readonly byHand: boolean;
	readonly armour: ArmourLook | null;
	readonly ride: { readonly pose: RidePose; readonly road: Road } | null;
}

/** What stands on the view's root: the model, or its stand-in. */
export interface CycloneBody {
	readonly meshes: readonly AbstractMesh[];
	/** How it lies, burnt out. */
	readonly fallen: { readonly roll: number; readonly lift: number };
	/** It has a rider of its own to draw. */
	readonly rides: boolean;
	frame(pose: BodyPose, eye: Vec3): void;
	/** How far behind the bike's middle its armour stands (m, #3428). Absent: over it. */
	readonly behind?: number;
	/** The tip of its gun in the world, in armour. */
	muzzle?(): Vec3 | null;
	hips?(): { readonly at: Vec3; readonly wide: number } | null;
	/** Where its rider's knee is on the road (#4085). */
	knee?(): Vec3 | null;
	dispose(): void;
}

export interface CycloneView {
	/** Every mesh of it there is now. */
	readonly meshes: () => readonly AbstractMesh[];
	/** `clock`: the run's (ms), for a cell going in. */
	frame(pose: CyclonePose, eye: Vec3, clock: number): void;
	/** Drawn at all: a spare (#2902) is nowhere until it is called up. */
	show(on: boolean): void;
	/** A cell put in its tank (#2897) at `clock` (ms), `byHand` by one drawn holding it (#4083). */
	fill(clock: number, byHand?: boolean): void;
	/** The tip of its gun in the world, in armour (#2915), as last drawn; null for a motorcycle. */
	muzzle(): Vec3 | null;
	/** Its rider's hips in the world as last drawn, and how the machine is turned (#3436); null with nobody on it. */
	hips(): Waist | null;
	/** Where its rider's knee is on the road, in the world as last drawn (#4085); null with it up. */
	knee(): Vec3 | null;
	/** Whether it draws its own rider, so no one else should. */
	readonly rides: boolean;
	dispose(): void;
}

/** Further than this (m) in a frame is no ride but a jump (a new run): the wheels do not turn for it. */
const JUMP = 5;
/** The ball round it and its rider (m): its middle over the road, and its reach. */
const BALL = { up: 0.8, armoured: 1.05, radius: 1.55 } as const;

/** How fast it goes back over where core has it (#3428): so much of the way each metre gone, and a motorcycle so much each second too (1/m, 1/s). */
const BACK = { metre: 0.5, second: 1.5 } as const;

/**
 * How far ahead of where core has it a Cyclone is drawn (m, #3428). Its rider sits `behind`
 * its middle, and the armour closes round them there: so neither is ever moved in the
 * change, which leaves the armour standing that far back, and a bike folded round it that
 * far ahead. It walks, or rolls, the rest off as it goes, where no one can see it.
 */
export function settledAt(
	forth: number,
	k: number,
	behind: number,
	metres: number,
	seconds: number
): number {
	if (k > 0 && k < 1) return forth;
	const to = k ? behind : 0;
	// Put down somewhere else, not gone there.
	if (metres > JUMP) return to;
	const left = Math.exp(-metres * BACK.metre - (k ? 0 : seconds * BACK.second));
	const at = to + (forth - to) * left;
	return Math.abs(at - to) < 1e-4 ? to : at;
}

/** `look` with its feet's step as much longer as it is drawn to go: a planted foot stays where it is. */
function paced(look: ArmourLook, more: number): ArmourLook {
	if (!look.stance || Math.abs(more) < 1e-3) return look;
	const pace = look.stance.pace * Math.max(0.5, Math.min(1.5, 1 + more));
	return { ...look, stance: { ...look.stance, pace } };
}

/** Where a joint is in the world, posed since it was last drawn: every joint over it first. */
function placeOf(joint: TransformNode): Vec3 {
	const chain: TransformNode[] = [];
	for (let n: TransformNode | null = joint; n; n = n.parent as TransformNode | null) chain.push(n);
	for (const n of chain.reverse()) n.computeWorldMatrix(true);
	const { x, y, z } = joint.absolutePosition;
	return { x, y, z };
}
/** Whether a rider is posed the same, to well under a millimetre: sat still, their shadow is not drawn again. */
function sameRide(a: BodyPose['ride'], b: BodyPose['ride']): boolean {
	if (!a || !b) return a === b;
	const all = ({ pose, road }: NonNullable<BodyPose['ride']>) => [
		...Object.values(pose),
		...Object.values(road.up),
		road.over
	];
	const was = all(b);
	return all(a).every((v, i) => Math.abs(v - was[i]!) < 1e-5);
}
/** So far off the seat, the knee is down. */
const KNEE_DOWN = 0.8;

/** The real Cyclone on `root`, which stands at the origin; `armour`: the file of what it changes into (#3428), whose exhaust pipes it wears (#4276, `newPipes`). */
function realBody(
	scene: Scene,
	from: CycloneModels,
	root: TransformNode,
	armour: AssetContainer | null,
	newPipes: boolean,
	bigBoots: boolean
): CycloneBody {
	const bare = createCycloneModel(scene, from, { ofItsOwn: true });
	let model: CycloneModel = bare;
	let behind = 0;
	const fittings = fitCyclone(scene, model);
	model.root.parent = root;
	// Its jets go with its back, which leans with it (#3393): placed on it stood up.
	model.change(1);
	let jet: CycloneJet = createCycloneJet(scene, root, model.joint(JET.on) ?? root);
	model.change(0);
	model.seat(false);
	/** Its parts' own size and turn, to put a wreck right again. */
	const parts = [...WRECK.gone, ...Object.keys(WRECK.bent)].flatMap((name) => {
		const node = model.joint(name);
		if (!node) return [];
		const turn = node.rotationQuaternion?.clone() ?? node.rotation.toQuaternion();
		return [{ name, node, size: node.scaling.clone(), turn }];
	});
	let casters = [...model.meshes, ...fittings.meshes.filter((m) => m.name === 'Cyclone stand')];
	let burnt = false;
	/** How burnt its paint is, 0 to 1. */
	let soot = 0;
	let turned = 0;
	let seated = false;
	/** Off its seat to one side, and how its rider was last posed (#4085). */
	let hung = 0;
	let posed: BodyPose['ride'] = null;
	let pose = 0;
	let mine = false;
	let changed = 0;
	if (armour) {
		const suited = createCycloneSwapModel(scene, bare, armour, newPipes, bigBoots);
		suited.seat(false);
		model = suited;
		behind = suited.behind;
		model.stand({ ...STANDING, settle: 0 });
		jet.dispose();
		jet = createCycloneJet(scene, root, model.joint(PACK_JET.on) ?? root, {
			...PACK_JET,
			behind: PACK_JET.behind + behind
		});
		model.change(0);
		casters = [...casters, ...model.meshes.filter((m) => !bare.meshes.includes(m))];
	}
	// Its rider aside, all that is drawn of it: the pipes are the armour's.
	const machine = model.meshes.filter((m) => !bare.rider.includes(m) && m.isEnabled(false));
	const coarse = coarseCaster(
		scene,
		root,
		machine.filter((m) => m.skeleton)
	);
	const wreck = (on: boolean) => {
		burnt = on;
		for (const { name, node, size, turn } of parts) {
			const bent = (WRECK.bent as Record<string, number>)[name];
			if (bent === undefined) node.scaling.copyFrom(on ? size.scale(0) : size);
			else if (!on) node.rotationQuaternion = turn.clone();
			else
				node.rotationQuaternion = Quaternion.RotationYawPitchRoll(0, bent, bent / 2).multiply(turn);
		}
		model.mount?.();
	};
	return {
		get meshes() {
			const arc = model.arc ? [model.arc] : [];
			return [...model.meshes, ...fittings.meshes, coarse, jet.mesh, ...arc];
		},
		get behind() {
			return behind;
		},
		fallen: WRECK.fallen,
		rides: true,
		muzzle: () => model.muzzle(),
		hips() {
			// Changed into armour of its own (#3428), it is that which moves.
			const suited = model !== bare && changed > 0.5;
			const waist = suited ? model.joint('hips') : bare.nodes.rider.get('hips');
			if (!waist || !seated) return null;
			return { at: placeOf(waist), wide: changed };
		},
		knee() {
			if (!seated || changed > 0 || Math.abs(hung) < KNEE_DOWN) return null;
			const joint = bare.nodes.rider.get(`lower_leg_${hung > 0 ? 'R' : 'L'}`);
			if (!joint) return null;
			const at = placeOf(joint);
			return { ...at, y: at.y - RIDE.puck };
		},
		frame({
			at,
			steer,
			rolled,
			ridden,
			leaving,
			loose,
			running,
			wreck: blown,
			harm,
			filled,
			byHand,
			armour,
			ride
		}) {
			const k = armour?.k ?? 0;
			// A bike again before it is burnt out, or that would put its parts back.
			if (k === 0 && changed > 0) {
				model.change((changed = 0));
				pose++;
			}
			if (blown !== burnt) {
				wreck(blown);
				pose++;
			}
			// Lost in the armour, it burns as it goes down (#4089).
			const sooty = blown ? 1 : (armour?.fell ?? 0);
			if (sooty !== soot) model.burn((soot = sooty));
			const on = (ridden || leaving) && !blown;
			if (on !== seated) {
				model.seat((seated = on));
				pose++;
			}
			model.smudge(on ? harm : 0, k);
			const bars = blown ? WRECK.steer : steer * barsIn(k);
			if (Math.abs(bars - turned) > 1e-4) {
				model.steer((turned = bars));
				pose++;
			}
			const rides = on ? ride : null;
			hung = rides?.pose.hang ?? 0;
			if (!sameRide(rides, posed)) {
				model.ride(rides?.pose ?? null, rides?.road ?? LEVEL_ROAD);
				posed = rides;
				pose++;
			}
			if (armour?.stance) model.stand(armour.stance, k, stanceIn(k));
			else if (k > 0) model.change(k);
			model.roll(rolled);
			jet.frame(armour?.burn ?? 0, armour?.glide ?? 0);
			if (k > 0) pose++;
			changed = k;
			fittings.stand(!ridden && !loose && !blown);
			fittings.lights(running && !blown);
			// Its lamps go with their parts; the light round them stays where a motorcycle's are.
			fittings.halo(k === 0);
			if (!blown) fittings.fill(filled, byHand);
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
	models: Promise<CycloneModels> | null = null,
	/** The armour it changes into (#3428), one load for every bike; null, or a load that fails, leaves it the form its maker gave it. */
	armours: Promise<AssetContainer> | null = null,
	/** Whether it wears that armour's exhaust pipes (#4276), or its own slim ones. */
	newPipes = true,
	/** Whether its rider wears that armour's boots on it too (#4277), or their own. */
	bigBoots = false
): CycloneView {
	const root = new TransformNode('Cyclone', scene);
	root.rotationQuaternion = new Quaternion();
	let body: CycloneBody | null = models ? null : createStandIn(scene, look, root);
	let disposed = false;
	// Both before it is drawn, so it never shows in the wrong pipes (#4276).
	const armoured =
		armours?.catch((error: unknown) => {
			if (!disposed)
				console.error('The Cyclone’s armour could not load: its old form is drawn', error);
			return null;
		}) ?? null;
	const build = (from: CycloneModels, armour: AssetContainer | null) => {
		if (disposed) return;
		// Fitted at the origin, whatever frame it comes in on.
		const [at, turn] = [root.position.clone(), root.rotationQuaternion!.clone()];
		root.position.setAll(0);
		root.rotationQuaternion!.copyFromFloats(0, 0, 0, 1);
		root.computeWorldMatrix(true);
		body = realBody(scene, from, root, armour, newPipes, bigBoots);
		root.position.copyFrom(at);
		root.rotationQuaternion!.copyFrom(turn);
	};
	const standIn = (error: unknown) => {
		console.error('The Cyclone could not load: its stand-in is drawn', error);
		if (!disposed) body = createStandIn(scene, look, root);
	};
	if (models && armoured)
		void Promise.all([models, armoured]).then(([from, armour]) => build(from, armour), standIn);
	else void models?.then((from) => build(from, null), standIn);
	let last: Vec3 | null = null;
	let lastClock = Number.NaN;
	/** How far ahead of where core has it it is drawn (m, #3428). */
	let forth = 0;
	let rolled = 0;
	let filledAt = Number.NaN;
	let byHand = false;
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
		knee: () => body?.knee?.() ?? null,
		show(on) {
			root.setEnabled(on);
		},
		fill(clock, hand = false) {
			// One after another from the hand (#4083), the lid stays up between them.
			const open = hand && byHand && (clock - filledAt) / 1000 < FILL.hold;
			filledAt = open ? clock - FILL.lid * 1000 : clock;
			byHand = hand;
		},
		frame(
			{
				at,
				heading,
				steer,
				stance,
				ridden = false,
				leaving = false,
				loose = false,
				running = false,
				wreck: lost = false,
				harm = 0,
				armour = null,
				ride = null
			},
			eye,
			clock
		) {
			// Lost in the armour, it is that which goes down, on its knees (#4089).
			const wreck = lost && !(body?.rides && armour?.fell !== undefined);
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
			const up = wreck ? 0 : (stance.wheelie ?? 0);
			const { turn: q, shift } = reared(level, up);
			const [sin, cos] = [Math.sin(heading), Math.cos(heading)];
			const run = last ? (at.x - last.x) * sin + (at.z - last.z) * cos : 0;
			const gone = last ? Math.hypot(at.x - last.x, at.z - last.z) : Infinity;
			const seconds = Math.min(0.1, Math.max(0, (clock - lastClock) / 1000)) || 0;
			last = { x: at.x, y: at.y, z: at.z };
			lastClock = clock;
			const k = armour?.k ?? 0;
			const was = forth;
			// A wreck lies where it blew.
			if (!wreck || gone > JUMP) forth = settledAt(forth, k, body?.behind ?? 0, gone, seconds);
			if (Math.abs(run) < JUMP && k < 1) rolled += run + (k === 0 ? forth - was : 0);
			const over = { x: at.x + sin * forth, y: at.y, z: at.z + cos * forth };
			root.position.set(
				over.x + shift.x,
				over.y + stance.lift + down.lift + shift.y,
				over.z + shift.z
			);
			root.rotationQuaternion!.set(q.x, q.y, q.z, q.w);
			root.computeWorldMatrix(true);
			const filled = (clock - filledAt) / 1000;
			// The road as the bike has it, down on its springs by the squash.
			const under = () => {
				const on = reared(leantBy({ pitch, roll }), up);
				const { up: off, over: high } = roadUnder(ride!.road, on.turn, stance.lift + on.shift.y);
				return { up: off, over: high - ride!.pose.squash * off.y };
			};
			body?.frame(
				{
					...{
						at: over,
						steer,
						rolled,
						ridden,
						leaving,
						loose,
						running,
						wreck,
						harm,
						filled,
						byHand
					},
					ride: ride && { pose: ride.pose, road: under() },
					armour: armour && paced(armour, k >= 1 && run ? (forth - was) / run : 0)
				},
				eye
			);
		},
		dispose() {
			disposed = true;
			body?.dispose();
			root.dispose();
		}
	};
}
