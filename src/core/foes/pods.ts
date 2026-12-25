/**
 * The battle pods (#448, decision #489 A; standard since #619, `?pods=off`
 * the kill switch): the intruder you chase in space and follow into Macross
 * City is a Zentraedi tactical battlepod (the Regult, Canon.md), the wave
 * fodder with it; the officer's battlepod (the Glaug) leads wave two; and the
 * Female Power Armor the game used before is wave three's boss.
 *
 * - **Models by role.** Which model a foe wears is `FOE_MODELS[role]`, a
 *   table: David's own pod model replaces the SD figure (#436's kit) by
 *   changing one row, with nothing else to touch.
 * - **Walkers.** A pod flies on its thrusters in space and on the way in
 *   (the database: "maneuver in space combat"), and once loose in the city it
 *   walks the streets and jumps on them (guide/roam's `walker`): its body
 *   rides `stand` metres over the street on its legs.
 *
 * Off (today), every foe is the Female Power Armor and none walks.
 * Engine-free. Taste calls (taste:silhouettes, taste:pacing): the stand
 * heights and the gait are guesses, not yet seen by David.
 */
import { BOSS_GAIT, bossGait } from './bossGait';
import type { KitId } from '../city/kits';
import { STEP_MS } from '../loop';
import { length, sub } from '../math';
import { unit, type Nozzle } from '../exhaust/nozzles';
import type { Lead, Walker } from '../guide/lead';
import { GLAUG_BOOSTERS, type Boosters } from '../mind/boosters';
import type { Role } from '../waves/waves';
import { stompAt } from './footStompPose';
import { gazeAt } from './lookAround';
import { mienAt } from './mien';
import { RAU_MOTION, rauLook, type RauLook } from './rauRig';
import {
	createPodPose,
	GLAUG_RIG,
	GLAUG_WALK,
	BATTLESUIT_RIG,
	MIRIYA_RIG,
	MIRIYA_WALK,
	podPose,
	REGULT_RIG,
	strideAt,
	TORRAK_RIG,
	TORRAK_WALK,
	type LegMien,
	type PodPose,
	type PodRig,
	type PodWalk
} from './podGait';

/**
 * A foe's look: the Female Power Armor (craft `queadluun`), an SD kit figure
 * (#436), Miriya's Queadluun-Rau (#1289, kit `queadluun`), the final boss,
 * the Torrak siege walker (#1836, kit `torrak`), invented, or the Male Power
 * Armor (#2047, the SD kit's `battlesuit`), a look some battle pods wear.
 */
export type FoeModelId = 'queadluun' | 'regult' | 'glaug' | 'miriya' | 'torrak' | 'battlesuit';

/**
 * A look a foe wears over its role's (#2047, core/waves `waveFoes`): the
 * Zentraedi Male Power Armor (Canon.md), on a tactical pod's slot, its role,
 * hits and mind kept, so a wave is more varied and no harder.
 */
export type ExtraLook = 'battlesuit';

export interface FoeModel {
	/** Where it comes from: the craft's own model, or an item of the `sd_macross` kit. */
	readonly source:
		| { readonly kind: 'craft' }
		| { readonly kind: 'kit'; readonly item: string; readonly kit?: KitId };
	/** It keeps its own colour map under the cel bands (#1836, the Torrak); absent, vertex colours. */
	readonly textured?: boolean;
	/**
	 * A flyer's hang (#1289): its soles this far under its pivot, metres, so
	 * the pivot is its body (the marker, the lock, the guns). Walkers hang by
	 * `stand`; a craft's model is centred on its own.
	 */
	readonly hang?: number;
	/**
	 * Its own thrusters (#1289), in its flight frame about the pivot as the
	 * game draws it (x mirrored, as Babylon loads glTF), where the craft's
	 * nozzles do not fit it. Absent: the craft's.
	 */
	readonly nozzles?: readonly Nozzle[];
	/**
	 * Walkers only: its body's centre over its soles, metres. The model is
	 * hung this far below the foe's position, so the position is its body
	 * (what the marker, the lock and the guns aim at).
	 */
	readonly stand: number | null;
	/** Its legs, if they walk (#653, core/foes/podGait); null, it floats on its bob. */
	readonly rig: PodRig | null;
	/** How it walks on them, if not as the Regult does (core/foes/podGait POD_WALK). */
	readonly walk?: PodWalk;
	/** Its own boosters (#770, core/mind/boosters), if it hops further or hovers; else a Regult's hop. */
	readonly boosters?: Boosters;
	/** False (#1836, the Torrak): it never jumps on the street. Absent: it hops. */
	readonly hops?: false;
	/** Its walking speed as a share of a walker's (#1836); absent, 1. Taste call (pacing). */
	readonly pace?: number;
	/**
	 * How heavy it is on its feet (#971 S4), the Regult 1: its footfalls' and
	 * landings' loudness, how far they shake the view, whether a landing
	 * cracks the street (core/body/stomp). Taste call (pacing): a guess.
	 */
	readonly weight: number;
	/** Its burners glow when it flies (render/mission): the power armour's; the pods' kits have none. */
	readonly thrusters: boolean;
	/**
	 * Its engine's loop (#147, ui/engineAudio `intruder`): its gain, and how
	 * much of it is left on its feet, thrusters at rest. Taste call (audio).
	 */
	readonly voice: { readonly engine: number; readonly walking: number };
	/** The alert that plays the sting (#449), heard from any foe of this model; null, none. */
	readonly sting: 'heard' | 'spotted' | null;
	/**
	 * Wounded to half (#971 S4): it trails smoke from this high over its
	 * body's centre, metres, as the space intruder does (#390); null, none.
	 */
	readonly woundSmoke: number | null;
}

/** A walker on its feet has its thrusters at rest: no flight loop at all (#147, #1865). */
export const WALKING_VOICE = 0;

export const FOE_LOOKS: Readonly<Record<FoeModelId, FoeModel>> = {
	// Taste calls (#971 S4; pacing, audio): every weight, voice and smoke height is a guess.
	queadluun: {
		source: { kind: 'craft' },
		stand: null,
		rig: null,
		weight: 0.6,
		thrusters: true,
		voice: { engine: 1, walking: WALKING_VOICE },
		sting: 'spotted',
		woundSmoke: 1.5
	},
	// 18.67 m to the top of its launchers (Canon.md): the egg rides about 13 m up.
	regult: {
		source: { kind: 'kit', item: 'regult' },
		stand: 13,
		rig: REGULT_RIG,
		weight: 1,
		thrusters: false,
		voice: { engine: 1, walking: WALKING_VOICE },
		sting: 'spotted',
		woundSmoke: 3
	},
	// 16.55 m: its hull sits lower on the same legs, walked heavier (#663).
	// Its boosters (#770): a longer hop than a Regult's, and a hover over cars and low walls.
	glaug: {
		source: { kind: 'kit', item: 'glaug' },
		stand: 10.5,
		rig: GLAUG_RIG,
		walk: GLAUG_WALK,
		boosters: GLAUG_BOOSTERS,
		// Heavier on the same legs (#663): louder, felt further, and its landings crack the street.
		weight: 1.3,
		thrusters: false,
		voice: { engine: 1.1, walking: WALKING_VOICE },
		sting: 'spotted',
		woundSmoke: 2.5
	},
	// The Torrak siege walker (#1836): an invented Zentraedi heavy walker
	// (Canon.md), 18.67 m to its antennae, its torso about 11.1 m up. It walks,
	// never flies (David): no boosters, so its hop is a Regult's. Heavier than
	// the Glaug on its feet: louder, felt further, and its landings crack the street.
	torrak: {
		source: { kind: 'kit', kit: 'torrak', item: 'torrak' },
		textured: true,
		stand: 11.1,
		rig: TORRAK_RIG,
		walk: TORRAK_WALK,
		// It walks, never flies (David): no hop, and a plod at about half a pod's pace.
		hops: false,
		pace: 0.55,
		weight: 1.5,
		thrusters: false,
		voice: { engine: 1.2, walking: WALKING_VOICE },
		sting: 'spotted',
		woundSmoke: 3
	},
	// The Male Power Armor (#2047, Canon.md: the Nousjadeul-Ger), 16.4 m, in
	// a tactical pod's slot: it walks and hops as the pod does, on a man's
	// legs (core/foes/podGait BATTLESUIT_RIG), its torso about 10.5 m up.
	// Its hop is the pod's (its backpack thrusters); lighter on its feet than
	// a pod. Taste calls (pacing, audio): the weight, voice and smoke are guesses.
	battlesuit: {
		source: { kind: 'kit', item: 'battlesuit' },
		stand: 10.5,
		rig: BATTLESUIT_RIG,
		walk: MIRIYA_WALK,
		weight: 0.8,
		thrusters: false,
		voice: { engine: 1, walking: WALKING_VOICE },
		sting: 'spotted',
		woundSmoke: 3
	},
	// Miriya's Queadluun-Rau (#1289): the final boss, red (Canon.md). She flies
	// as the armour did (no `stand`: never a pod walker), hung so her soles
	// meet the street at the boss's stand height (core/foes/bossMoves), and
	// walks on her own legs when she lands. Her burners: the backpack's vents
	// and her boots, tucked under her as she flies.
	miriya: {
		source: { kind: 'kit', kit: 'queadluun', item: 'miriya' },
		hang: BOSS_GAIT.stand,
		stand: null,
		rig: MIRIYA_RIG,
		walk: MIRIYA_WALK,
		weight: 0.6,
		thrusters: true,
		nozzles: [
			{
				position: { x: 1.4, y: 1.2, z: -4.9 },
				direction: unit(0, -1, -0.6),
				radius: 0.55,
				group: 'main'
			},
			{
				position: { x: -0.2, y: 1.2, z: -4.9 },
				direction: unit(0, -1, -0.6),
				radius: 0.55,
				group: 'main'
			},
			{
				position: { x: -3.3, y: -6.9, z: 0.6 },
				direction: unit(0, -1, 0),
				radius: 0.6,
				group: 'foot'
			},
			{
				position: { x: 2.05, y: -7.1, z: 1.4 },
				direction: unit(0, -1, 0),
				radius: 0.6,
				group: 'foot'
			}
		],
		voice: { engine: 1, walking: WALKING_VOICE },
		sting: 'spotted',
		woundSmoke: 3
	}
};

/** The model each wave role wears with the pods on (#448). David's own pod model replaces a row. */
export const FOE_MODELS: Readonly<Record<Role, FoeModelId>> = {
	tactical: 'regult',
	officer: 'glaug',
	// The green Queadluun-Rau (#1834): the first intruder's armour, the craft's model.
	armour: 'queadluun',
	boss: 'miriya',
	siege: 'torrak'
};

/** The role of the intruder you chase in space and follow in: the first wave's lead. */
export const INTRUDER_ROLE: Role = 'tactical';

/** What the pods are, when on. */
export interface PodTuning {
	readonly models: Readonly<Record<Role, FoeModelId>>;
	/**
	 * The Glaug's boosters (#770, decision #696 A): its longer hop and its
	 * boost-hover. False (`?glaughop=off`, the kill switch): it hops as a Regult does.
	 */
	readonly boosters: boolean;
}

export const PODS: PodTuning = { models: FOE_MODELS, boosters: true };

const off = (raw: string | undefined) => raw === 'off' || raw === '0' || raw === 'false';

/**
 * The battle pods (#448, standard since #619); null with `?pods=off`, the
 * power armour everywhere. `?glaughop=off` keeps the Glaug to a Regult's hop
 * (#770). The boss is Miriya's Queadluun-Rau (#1289, decided #1485).
 */
export function pickPods(search: string): PodTuning | null {
	const q = new URLSearchParams(search);
	if (off(q.get('pods')?.trim().toLowerCase())) return null;
	return off(q.get('glaughop')?.trim().toLowerCase()) ? { ...PODS, boosters: false } : PODS;
}

/** What says a foe's model: its role, and any look it wears over it (#2047). */
export interface Wears {
	readonly role?: Role;
	readonly look?: ExtraLook;
}

/**
 * The model a foe wears: its extra look (#2047) if it has one, else by its
 * role, with the pods on; else the power armour. Given a bare role, by it.
 */
export function foeModel(
	of: Role | Wears | undefined,
	pods: PodTuning | null | undefined
): FoeModelId {
	if (!pods) return 'queadluun';
	const wears: Wears = typeof of === 'string' ? { role: of } : (of ?? {});
	return wears.look ?? pods.models[wears.role ?? INTRUDER_ROLE];
}

/** The model the space chase's intruder wears: the one you then follow in. */
export function intruderModel(pods: PodTuning | null | undefined): FoeModelId {
	return foeModel(INTRUDER_ROLE, pods);
}

/**
 * A foe turned loose in the city (guide/roam startRoam): a walker if its
 * model walks. Already one, or flying, it is returned as it is.
 */
export function asWalker(lead: Lead, pods: PodTuning | null | undefined): Lead {
	if (!pods || lead.walker) return lead;
	const { stand, boosters, hops, pace } = FOE_LOOKS[foeModel(lead, pods)];
	if (stand === null) return lead;
	return {
		...lead,
		role: lead.role ?? INTRUDER_ROLE,
		walker: {
			stand,
			grounded: false,
			stride: 0,
			hopMs: 0,
			...(boosters && pods.boosters ? { boosters, hover: 1 } : {}),
			...(hops === false ? { earthbound: true as const } : {}),
			...(pace !== undefined ? { pace } : {})
		}
	};
}

/**
 * A walker's stride: a footfall (and its sound) every `stride` metres walked;
 * the pods' legs step on it (#653, #663, core/foes/podGait). A model without
 * legs, or the walk off (`?podwalk=off`), shows it as this bob and sway.
 */
export const GAIT = {
	/** Metres a stride: one foot down each. */
	stride: 9,
	/** Its body lifts this much between footfalls, metres. */
	bob: 0.9,
	/** ...and rocks this far side to side, radians. */
	sway: 0.05
} as const;

/** Its body's lift (m) and roll (rad) at `stride` metres walked; still in the air. */
export function gaitPose(walker: Walker | null | undefined): { lift: number; roll: number } {
	if (!walker || !walker.grounded) return { lift: 0, roll: 0 };
	const k = (walker.stride / GAIT.stride) * Math.PI;
	return { lift: Math.abs(Math.sin(k)) * GAIT.bob, roll: Math.cos(k) * GAIT.sway };
}

/**
 * A foe's model and its stride, as drawn (#448): which it wears, and a
 * walker's bob (m) and sway (rad) this frame. A walker on its legs in the
 * city stays upright whatever its flight said, and burns no thrusters.
 */
export interface FoeLook {
	readonly model: FoeModelId;
	/** Painted in the Quadrono battalion's blue (#1831): the endless boss, from the foe's `ace`. */
	readonly ace?: true;
	readonly lift: number;
	readonly roll: number;
	/** On its legs: upright, thrusters out. */
	readonly walking: boolean;
	/**
	 * Its legs' turns (#653, core/foes/podGait), for a model with a rig and the
	 * walk on; absent, its legs stay as modelled (flying, or `?podwalk=off`).
	 */
	readonly legs?: PodPose;
	/**
	 * Its body's turn on its hips off its facing, rad (#805, core/foes/lookAround),
	 * on legs that walk; its legs stand where they are. Absent: in line.
	 */
	readonly gaze?: number;
	/**
	 * The boss on its feet (#1395, core/foes/bossMoves `bossGait`): how far it
	 * stands up out of its flying pose, 0-1; `lift` and `roll` are then its
	 * stride's dip and sway. Absent: its flying pose.
	 */
	readonly upright?: number;
	/**
	 * Its body's tilt on its hips, rad, nose up (#1394, core/foes/mien): a look
	 * to the sky, a nod, eyes down on a car. Absent: level.
	 */
	readonly pitch?: number;
	/** Roll about the body’s local forward axis only (#2116), independent of stride. */
	readonly tilt?: number;
	/**
	 * The green Queadluun-Rau's attitude and limbs (#2045, core/foes/rauRig),
	 * following its thrust. Absent: its rigid flying pose (another model, not
	 * stepped yet, or `?raurig=off`).
	 */
	readonly rau?: RauLook;
}

/**
 * How to draw `foe` (render/mission): its role's model, and its stride if it
 * walks. With `walk` (#653) a model with legs walks on them (as its own
 * walk says, if it has one: the Glaug's, #663), `alpha` of the
 * way through the sim step so a planted foot holds still at any frame rate.
 */
export function foeLook(
	foe: Lead,
	pods: PodTuning | null | undefined,
	walk: PodWalk | null = null,
	alpha = 1,
	rau = true
): FoeLook {
	const posed = poseLook(foe, pods, walk, alpha);
	// The green Rau (#2045): its body and limbs as its push has them; `rau` false (`?raurig=off`), rigid.
	const look =
		rau && foe.rau && posed.model === 'queadluun'
			? { ...posed, rau: rauLook(foe.rau, alpha, RAU_MOTION, STEP_MS) }
			: posed;
	return foe.ace ? { ...look, ace: true } : look;
}

/** What its mien and its stomp (#3017) ask of its legs this frame; null, nothing. */
function legsAsked(foe: Lead, alpha: number): LegMien | null {
	const stomp = stompAt(foe.stomp, alpha);
	const mien = foe.mien ? mienAt(foe.mien, alpha) : null;
	return stomp ? { ...(mien ?? NO_MIEN), stomp } : mien;
}
const NO_MIEN: LegMien = { crouch: 0, prod: 0, limp: null };

function poseLook(
	foe: Lead,
	pods: PodTuning | null | undefined,
	walk: PodWalk | null,
	alpha: number
): FoeLook {
	const model = foeModel(foe, pods);
	const walking = !!foe.walker?.grounded;
	const { rig, walk: own } = FOE_LOOKS[model];
	if (walk && rig && foe.walker) {
		const v = (foe.roam ?? foe.tell)?.velocity;
		const mien = foe.mien ? mienAt(foe.mien, alpha) : null;
		const legs = podPose(
			rig,
			own ?? walk,
			foe.walker.grounded,
			strideAt(foe.walker, foe.before, foe.position, alpha),
			v ? Math.hypot(v.x, v.z) : 0,
			GAIT.stride,
			createPodPose(),
			legsAsked(foe, alpha),
			clearOf(foe, foe.walker.stand + (foe.walker.ground ?? 0), alpha)
		);
		const gaze = gazeAt(foe.gaze, alpha);
		const pitch = mien?.pitch ?? 0;
		const c = model === 'regult' && foe.curiosity;
		const tilt = c ? c.previous + (c.tilt - c.previous) * alpha : 0;
		return {
			model,
			lift: legs.lift,
			roll: legs.roll,
			walking,
			legs,
			...(gaze ? { gaze } : {}),
			...(tilt ? { tilt } : {}),
			...(pitch ? { pitch } : {})
		};
	}
	// Miriya (#1289): her own legs, walked on the boss's stride when she has
	// landed, tucked under her in the air; her body turned on her hips by her look.
	if (walk && rig && foe.boss) {
		const afoot = foe.boss.feet === 'afoot';
		const v = (foe.roam ?? foe.tell)?.velocity;
		const legs = podPose(
			rig,
			own ?? walk,
			afoot,
			foe.boss.stride,
			afoot
				? length(sub(foe.position, foe.before)) * (1000 / STEP_MS)
				: v
					? Math.hypot(v.x, v.z)
					: 0,
			BOSS_GAIT.stride,
			createPodPose(),
			legsAsked(foe, alpha),
			// The street under it is at 0 (core/foes/bossMoves): its soles `stand` under its body.
			clearOf(foe, BOSS_GAIT.stand, alpha)
		);
		const gaze = afoot ? gazeAt(foe.gaze, alpha) : 0;
		return {
			model,
			lift: legs.lift,
			roll: legs.roll,
			walking: afoot,
			legs,
			...(gaze ? { gaze } : {})
		};
	}
	// The boss's procedural gait (#1395): its whole body, the scan having no joints.
	const boss = bossGait(foe.boss);
	if (boss)
		return {
			model,
			lift: boss.lift,
			roll: boss.roll,
			walking: foe.boss?.feet === 'afoot',
			upright: boss.upright
		};
	const { lift, roll } = gaitPose(foe.walker);
	return { model, lift, roll, walking };
}

/** How far a foe's soles at rest are off its floor (#2049), drawn `alpha` of the way through the step: its body at `rest` stands on it. */
function clearOf(foe: Lead, rest: number, alpha: number): number {
	return Math.max(0, foe.before.y + (foe.position.y - foe.before.y) * alpha - rest);
}

/**
 * Whether a foe is in the air (#1865), read from its core record: 1 flying,
 * jumping or dropping, landing or lifting on its thrusters; 0 on its feet: a
 * walker `grounded`, or the boss (no walker, #1395) `afoot`. The flight loop
 * follows it; engineAudio fades it over AIRBORNE_FADE_MS (core/audio/intruder).
 */
export function airborne(foe: Pick<Lead, 'walker' | 'boss'>): 0 | 1 {
	return foe.walker?.grounded || foe.boss?.feet === 'afoot' ? 0 : 1;
}

/**
 * A foe's flight loop (#147), as its model's `voice` says: its engine's gain,
 * hushed on its feet to its `walking` share, full in the air (`airborne`).
 */
export function podVoice<V extends { readonly gain: number }>(
	voice: V,
	foe: Pick<Lead, 'walker' | 'boss'>,
	model: FoeModelId = 'regult'
): V {
	const { engine, walking } = FOE_LOOKS[model].voice;
	const gain = voice.gain * engine * (airborne(foe) ? 1 : walking);
	return gain === voice.gain ? voice : { ...voice, gain };
}
