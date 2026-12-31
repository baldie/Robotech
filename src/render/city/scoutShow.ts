// The Invid Scout's model on show (#3119, Experimental `?scoutshow=on`): a few
// steps from where an Earth run starts it stands, looks about, treads on the
// spot, reaches with a claw and settles, for as long as you watch. For looking
// at only: nothing in the rules knows it is there, so you walk through it. The
// Scouts that hunt you move by ./scoutMoves (#2909), which a capture can hold
// here too, in any state (`BODIES`).
import type { AssetContainer } from '@babylonjs/core/assetContainer';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { Scene } from '@babylonjs/core/scene';
import { createAlert } from '../../core/guide/alert';
import { createHealth } from '../../core/combat/damage';
import { BLEED } from '../../core/earth/bleed';
import { SCOUT, type Scout } from '../../core/earth/scout';
import { createThrustView } from './thrustView';
import { createScoutLegs, type FootPlace } from './scoutLegs';
import { FALL, moveScout, settledOn, stand, type Motion } from './scoutMoves';
import {
	createScoutModel,
	loadScout,
	SCOUT_JOINTS,
	type ScoutJoint,
	type ScoutModel
} from './scoutModel';

// `view`: it only draws; off unless asked for.
export function pickScoutShow(search: string): boolean {
	return new URLSearchParams(search).get('scoutshow')?.trim().toLowerCase() === 'on';
}

type Turn = readonly [x: number, y?: number, z?: number];
export interface ScoutPose {
	readonly turns: Partial<Record<ScoutJoint, Turn>>;
	/** The body's place from where it stands (m), and the eye's light. */
	readonly shift?: readonly [number, number, number];
	/** Its feet, where they are not standing: the legs follow from them and the body. */
	readonly feet?: Partial<Record<'L' | 'R', FootPlace>>;
	readonly glow?: number;
}

/** Each act and how long it lasts (s), in the order the show plays them. */
export const ACTS = { stand: 1.5, look: 4, walk: 5, reach: 3.5 } as const;
export type Act = keyof typeof ACTS;
const ROUND = Object.values(ACTS).reduce((sum, s) => sum + s, 0);

/** Up from 0 to 1 and back to 0, still at both ends. */
const swell = (k: number) => (1 - Math.cos(2 * Math.PI * k)) / 2;

/** An act `k` of the way through; every one starts and ends as it stands. */
export function poseAt(act: Act, k: number): ScoutPose {
	const up = swell(k);
	switch (act) {
		case 'stand':
			return { turns: {} };
		case 'look': {
			const side = Math.sin(2 * Math.PI * k);
			return {
				turns: {
					Eye: [0, 0.45 * side],
					Body: [0, 0.12 * side],
					'Thumb.L': [-0.35 * up],
					'Thumb.R': [-0.35 * up]
				},
				glow: 1 - 0.7 * up
			};
		}
		case 'walk': {
			const turns: Partial<Record<ScoutJoint, Turn>> = {};
			const feet: Partial<Record<'L' | 'R', FootPlace>> = {};
			for (const [side, late] of [
				['L', 0],
				['R', Math.PI]
			] as const) {
				const step = Math.max(0, Math.sin(6 * Math.PI * k + late));
				const lift = step * step * Math.min(1, 4 * up);
				feet[side] = { ahead: 0, up: 0.2 * lift, heel: 0.25 * lift, toe: 0.2 * lift };
				// Out of the way of the feet.
				const clear = Math.min(1, 4 * up);
				turns[`Arm.${side}`] = [0.35 * clear, -0.2 * clear, 0.35 * clear + 0.1 * lift];
				turns[`Claw.${side}`] = [0, 0.45 * clear, -0.75 * clear - 0.12 * lift];
			}
			return { turns, feet };
		}
		case 'reach':
			return {
				turns: {
					Body: [0.1 * up, 0.12 * up],
					'Arm.L': [0.2 * up, -0.45 * up, 0.1 * up],
					'Claw.L': [0, 0.4 * up, -1.2 * up],
					'Thumb.L': [-0.45 * up],
					'Arm.R': [0.2 * up, -0.1 * up, 0.15 * up],
					'Claw.R': [0, 0.25 * up, -0.4 * up]
				}
			};
	}
}

/** Which act the show is in, `seconds` into it. */
export function showing(seconds: number): { act: Act; k: number } {
	let at = ((seconds % ROUND) + ROUND) % ROUND;
	for (const act of Object.keys(ACTS) as Act[]) {
		if (at < ACTS[act]) return { act, k: at / ACTS[act] };
		at -= ACTS[act];
	}
	return { act: 'stand', k: 0 };
}

/** The states of a Scout that hunts you (#2909) a capture can hold it in, for a look at its body. */
export const BODIES = [
	'rounds',
	'notice',
	'search',
	'chase',
	'tend',
	'raise',
	'strike',
	'flinch',
	'hurt',
	'limp',
	'down',
	'fly'
] as const;
export type BodyState = (typeof BODIES)[number];

/** A Scout's record as it is in `state`, `k` of the way through it: a stride, a sweep, a blow, a fall, or its legs going out behind it as it flies. */
export function scoutIn(state: BodyState, k: number): { scout: Scout; motion: Motion } {
	const { rounds, search, chase } = SCOUT.speed;
	const aware = ['rounds', 'notice', 'tend'].includes(state) ? 'unaware' : 'spotted';
	const speed =
		{ rounds, search, chase, hurt: rounds, limp: rounds * BLEED.limp }[state as string] ?? 0;
	const health = createHealth('grunt');
	const left = { hurt: health.max / 2, limp: health.max / 2, flinch: health.max - 2, down: 0 }[
		state as string
	];
	const claw = {
		raise: { phase: 'raise', ms: k * SCOUT.claw.raiseMs },
		strike: { phase: 'swipe', ms: k * SCOUT.claw.swipeMs }
	} as const;
	const position = { x: 0, y: 0, z: 0 };
	const scout: Scout = {
		id: 1,
		position,
		heading: 0,
		before: { position, heading: 0 },
		speed,
		walked: k * 2 * SCOUT.stride,
		health: { max: health.max, left: left ?? health.max },
		alert: {
			...createAlert(),
			state: state === 'search' ? 'heard' : aware,
			sees: state === 'notice'
		},
		...(state === 'limp' ? { bleed: { left: health.max / 2, restMs: 0 } } : {}),
		...(state === 'fly'
			? { flight: { phase: 'air', ms: 1000, to: { x: 0, z: 40 }, vy: 0, legs: k } }
			: {}),
		claw: state === 'raise' || state === 'strike' ? claw[state] : null,
		mind: {
			fled: null,
			looked: [],
			place: null,
			been: [],
			next: 0,
			dwellMs: 0,
			ms: k * 1800,
			...(state === 'tend' ? { tends: true as const } : {}),
			way: [],
			thinkMs: 0
		}
	};
	const motion = settledOn(scout);
	if (state === 'flinch') motion.health = health.max;
	if (state === 'down') motion.fallen = k * (FALL.dropMs + FALL.flatMs);
	return { scout, motion };
}

/**
 * `?scoutat=<act or state>,<k>` (capture only; `view`) holds it at one moment, and
 * `?scouts=<n>` stands that many of them in rows, to measure a crowd.
 */
export function pickScoutAt(search: string): { act: Act | BodyState; k: number } | null {
	const [act = '', k = '0.5'] = (new URLSearchParams(search).get('scoutat') ?? '').split(',');
	return (Object.hasOwn(ACTS, act) || isBody(act)) && Number.isFinite(Number(k))
		? { act: act as Act | BodyState, k: Number(k) }
		: null;
}
const isBody = (act: string): act is BodyState => (BODIES as readonly string[]).includes(act);
export function pickScouts(search: string): number {
	const n = Number(new URLSearchParams(search).get('scouts') ?? 1);
	return Number.isInteger(n) ? Math.min(24, Math.max(0, n)) : 1;
}

export function strike(model: ScoutModel, pose: ScoutPose): void {
	for (const joint of SCOUT_JOINTS) model.turn(joint, ...(pose.turns[joint] ?? [0]));
	const [x, up, ahead] = pose.shift ?? [0, 0, 0];
	model.shift(x, up, ahead);
	const [pitch = 0, yaw = 0, roll = 0] = pose.turns.Body ?? [];
	const legs = createScoutLegs(model);
	for (const side of ['L', 'R'] as const)
		stand(
			model,
			side,
			legs.reach(side, { up, ahead, pitch, yaw, roll }, pose.feet?.[side] ?? { ahead: 0, up: 0 })
		);
	model.glow(pose.glow ?? 1);
}

export interface ScoutShow {
	/** `clock`: the frame's own clock (ms), which stands still when the game does. */
	frame(clock: number): void;
	readonly meshes: () => readonly AbstractMesh[];
	/** Settles once they are drawn. */
	readonly ready: Promise<void>;
	dispose(): void;
}

/** Where they stand from `start` (m): ahead of it, to its left, four to a row. */
/** How far up one that flies is held (m). */
const HIGH = 1.5;
const PLACE = { ahead: 11, right: -1, apart: 4.5, row: 4 } as const;

export function createScoutShow(
	scene: Scene,
	start: { readonly x: number; readonly z: number; readonly heading: number },
	search: string
): ScoutShow {
	const held = pickScoutAt(search);
	const count = pickScouts(search);
	const models: ScoutModel[] = [];
	const thrust = createThrustView(scene);
	let file: AssetContainer | null = null;
	let disposed = false;
	const ready = loadScout(scene)
		.then((loaded) => {
			if (disposed) return loaded.dispose();
			file = loaded;
			const [s, c] = [Math.sin(start.heading), Math.cos(start.heading)];
			for (let n = 0; n < count; n++) {
				const inRow = Math.min(count, PLACE.row);
				const ahead = PLACE.ahead + PLACE.apart * Math.floor(n / PLACE.row);
				const right = PLACE.right + PLACE.apart * ((n % PLACE.row) - (inRow - 1) / 2);
				const model = createScoutModel(scene, loaded);
				model.root.position.set(
					start.x + s * ahead + c * right,
					0,
					start.z + c * ahead - s * right
				);
				model.root.rotation.y = start.heading + Math.PI;
				models.push(model);
			}
		})
		.catch((error: unknown) => console.error('The Invid Scout could not load', error));
	return {
		ready,
		meshes: () => models.flatMap((m) => m.meshes),
		frame(clock) {
			const flying: Scout[] = [];
			models.forEach((model, n) => {
				// Each a little behind the last, so a crowd is not in step.
				const { act, k } = held ?? showing(clock / 1000 - n * 1.7);
				if (isBody(act)) {
					const { scout, motion } = scoutIn(act, k);
					moveScout(model, createScoutLegs(model), scout, motion, 1);
					if (act !== 'fly') return;
					const { root } = model;
					root.position.y = HIGH;
					const { x, y, z } = root.position;
					const [position, heading] = [{ x, y, z }, root.rotation.y];
					flying.push({ ...scout, position, heading, before: { position, heading } });
				} else strike(model, poseAt(act, k));
			});
			thrust.frame(flying, 1, () => 0);
		},
		dispose() {
			disposed = true;
			for (const model of models) model.dispose();
			thrust.dispose();
			file?.dispose();
		}
	};
}
