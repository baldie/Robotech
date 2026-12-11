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
import { defaultGrappleTuning, gripLegs, gripPose } from '../guardian/grapple';
import type { Lead, Walker } from '../guide/lead';
import type { Role } from '../waves/waves';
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
}

export const FOE_LOOKS: Readonly<Record<FoeModelId, FoeModel>> = {
	queadluun: { source: { kind: 'craft' }, stand: null, rig: null },
	// 18.67 m to the top of its launchers (Canon.md): the egg rides about 13 m up.
	regult: { source: { kind: 'kit', item: 'regult' }, stand: 13, rig: REGULT_RIG },
	// 16.55 m: its hull sits lower on the same legs, walked heavier (#663).
	glaug: { source: { kind: 'kit', item: 'glaug' }, stand: 10.5, rig: GLAUG_RIG, walk: GLAUG_WALK }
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
}

export const PODS: PodTuning = { models: FOE_MODELS };

/** The battle pods (#448, standard since #619); null with `?pods=off`, the power armour everywhere. */
export function pickPods(search: string): PodTuning | null {
	const raw = new URLSearchParams(search).get('pods')?.trim().toLowerCase();
	return raw === 'off' || raw === '0' || raw === 'false' ? null : PODS;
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
	const stand = FOE_LOOKS[foeModel(lead.role, pods)].stand;
	if (stand === null) return lead;
	return {
		...lead,
		role: lead.role ?? INTRUDER_ROLE,
		walker: { stand, grounded: false, stride: 0, hopMs: 0 }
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
	 * Tipped back this far (rad) about its body's centre (#703): rocked by a
	 * Battloid's shove, or on its back. Absent: upright.
	 */
	readonly tilt?: number;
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
	if (walk && rig && foe.walker && foe.grip) {
		// In a Battloid's hands or on its back (#703): standing still, its legs knocked out.
		const legs = podPose(
			rig,
			own ?? walk,
			true,
			foe.walker.stride,
			0,
			GAIT.stride,
			createPodPose()
		);
		gripLegs(legs.turns, foe.grip, defaultGrappleTuning);
		const tilt = gripPose(foe.grip, defaultGrappleTuning).tilt;
		return { model, lift: 0, roll: 0, walking, legs, tilt };
	}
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
		return { model, lift: legs.lift, roll: legs.roll, walking, legs };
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
