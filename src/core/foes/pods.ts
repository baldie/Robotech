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
import type { Lead, Walker } from '../guide/lead';
import { GLAUG_BOOSTERS, type Boosters } from '../mind/boosters';
import type { Role } from '../waves/waves';
import { gazeAt } from './lookAround';
import {
	createPodPose,
	GLAUG_RIG,
	GLAUG_WALK,
	podPose,
	REGULT_RIG,
	strideAt,
	type PodPose,
	type PodRig,
	type PodWalk
} from './podGait';

/** A foe's look: the Female Power Armor (craft `queadluun`), or an SD kit figure (#436). */
export type FoeModelId = 'queadluun' | 'regult' | 'glaug';

export interface FoeModel {
	/** Where it comes from: the craft's own model, or an item of the `sd_macross` kit. */
	readonly source: { readonly kind: 'craft' } | { readonly kind: 'kit'; readonly item: string };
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
}

export const FOE_LOOKS: Readonly<Record<FoeModelId, FoeModel>> = {
	queadluun: { source: { kind: 'craft' }, stand: null, rig: null },
	// 18.67 m to the top of its launchers (Canon.md): the egg rides about 13 m up.
	regult: { source: { kind: 'kit', item: 'regult' }, stand: 13, rig: REGULT_RIG },
	// 16.55 m: its hull sits lower on the same legs, walked heavier (#663).
	// Its boosters (#770): a longer hop than a Regult's, and a hover over cars and low walls.
	glaug: {
		source: { kind: 'kit', item: 'glaug' },
		stand: 10.5,
		rig: GLAUG_RIG,
		walk: GLAUG_WALK,
		boosters: GLAUG_BOOSTERS
	}
};

/** The model each wave role wears with the pods on (#448). David's own pod model replaces a row. */
export const FOE_MODELS: Readonly<Record<Role, FoeModelId>> = {
	tactical: 'regult',
	officer: 'glaug',
	boss: 'queadluun'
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
 * power armour everywhere. `?glaughop=off` keeps the Glaug to a Regult's hop (#770).
 */
export function pickPods(search: string): PodTuning | null {
	const q = new URLSearchParams(search);
	if (off(q.get('pods')?.trim().toLowerCase())) return null;
	return off(q.get('glaughop')?.trim().toLowerCase()) ? { ...PODS, boosters: false } : PODS;
}

/** The model a foe wears: by its role with the pods on, else the power armour. */
export function foeModel(role: Role | undefined, pods: PodTuning | null | undefined): FoeModelId {
	if (!pods) return 'queadluun';
	return pods.models[role ?? INTRUDER_ROLE];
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
	const { stand, boosters } = FOE_LOOKS[foeModel(lead.role, pods)];
	if (stand === null) return lead;
	return {
		...lead,
		role: lead.role ?? INTRUDER_ROLE,
		walker: {
			stand,
			grounded: false,
			stride: 0,
			hopMs: 0,
			...(boosters && pods.boosters ? { boosters, fuel: 1 } : {})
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

/**
 * A walker's foot came down between `was` and `now` (#960): a whole stride
 * crossed on its feet (`'step'`), or its soles back on the street after a hop
 * or a drop (`'land'`). Read off its legs' own state, so it holds for every
 * walker, whatever its kind or whatever mind moved it; `null` for none, or for
 * a foe that does not walk.
 */
export function footfall(
	was: Walker | null | undefined,
	now: Walker | null | undefined
): 'step' | 'land' | null {
	if (!was || !now?.grounded) return null;
	if (!was.grounded) return 'land';
	return Math.floor(now.stride / GAIT.stride) > Math.floor(was.stride / GAIT.stride)
		? 'step'
		: null;
}

/** Its body's lift (m) and roll (rad) at `stride` metres walked; still in the air. */
export function gaitPose(walker: Walker | null | undefined): { lift: number; roll: number } {
	if (!walker || !walker.grounded) return { lift: 0, roll: 0 };
	const k = (walker.stride / GAIT.stride) * Math.PI;
	return { lift: Math.abs(Math.sin(k)) * GAIT.bob, roll: Math.cos(k) * GAIT.sway };
}

/** A walker on its feet has its thrusters at rest: its flight loop this much as loud (#147). */
export const WALKING_VOICE = 0.2;

/**
 * A foe's model and its stride, as drawn (#448): which it wears, and a
 * walker's bob (m) and sway (rad) this frame. A walker on its legs in the
 * city stays upright whatever its flight said, and burns no thrusters.
 */
export interface FoeLook {
	readonly model: FoeModelId;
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
	alpha = 1
): FoeLook {
	const model = foeModel(foe.role, pods);
	const walking = !!foe.walker?.grounded;
	const { rig, walk: own } = FOE_LOOKS[model];
	if (walk && rig && foe.walker) {
		const v = foe.roam?.velocity;
		const legs = podPose(
			rig,
			own ?? walk,
			foe.walker.grounded,
			strideAt(foe.walker, foe.before, foe.position, alpha),
			v ? Math.hypot(v.x, v.z) : 0,
			GAIT.stride,
			createPodPose()
		);
		const gaze = gazeAt(foe.gaze, alpha);
		return { model, lift: legs.lift, roll: legs.roll, walking, legs, ...(gaze ? { gaze } : {}) };
	}
	const { lift, roll } = gaitPose(foe.walker);
	return { model, lift, roll, walking };
}

/** The intruder's flight loop (#147) for a walker: hushed on its feet, full in a jump or a drop. */
export function podVoice<V extends { readonly gain: number }>(
	voice: V,
	walker: Walker | null | undefined
): V {
	return walker?.grounded ? { ...voice, gain: voice.gain * WALKING_VOICE } : voice;
}
