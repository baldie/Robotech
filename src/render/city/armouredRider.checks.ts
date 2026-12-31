// The armoured riders for their tests (#3248, #3249, #3250): loaded with no window, and held to what must be
// true at any moment of any act.
import { readFileSync } from 'node:fs';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { loadInBabylon } from '../../../tools/assets/babylon';
import {
	ARMOURED_RIDER_URL,
	createArmouredRiderModel,
	loadArmouredRider,
	type ArmouredRiderModel
} from './armouredRiderModel';
import {
	createRiderRig,
	poseAt,
	RAND,
	RIDER,
	ROOK,
	strike,
	type RiderAct,
	type RiderBuild,
	type RiderPose
} from './armouredRiderMoves';
import { GALLANT_URL, loadGallant } from './blasterModel';
import { clashes, gaps, partsOf, type Meeting, type Part } from './modelParts.checks';
import { createRandModel, loadRand, RAND_URL } from './randModel';
import { createRookModel, loadRook, ROOK_URL } from './rookModel';

export interface Rider {
	readonly build: RiderBuild;
	readonly meetings: readonly Meeting[];
	readonly scene: Scene;
	readonly model: ArmouredRiderModel;
	/** Stands it there; `short` is how far a foot fell short of its mark (m). */
	hold(act: RiderAct, k: number): RiderPose & { readonly short: number };
	settle(): void;
	parts(): Map<string, Part>;
}

/** The light in its launchers is no piece of the armour. */
const armour = (model: ArmouredRiderModel) => model.meshes.filter((m) => !m.name.endsWith('flash'));

/** What Rand's has on its back (#3428, tools/assets/backPack.ts), its exhaust pipes (#4276) too, is one piece with its chest. */
const piece = (joint: string): string =>
	joint === 'pack' || joint.startsWith('pipe_') ? 'chest' : joint;

/** A file under public/, as a link the loader takes with no server. */
async function local(url: string): Promise<string> {
	const file = `public${url}`;
	// The pipeline's loader sets the decoders to the local ones: no network.
	await loadInBabylon(file);
	return `data:;base64,${readFileSync(file).toString('base64')}`;
}

export type Who = 'the armoured rider' | 'Rook' | 'Rand';
export const WHO: readonly Who[] = ['the armoured rider', 'Rook', 'Rand'];

export async function rider(who: Who): Promise<Rider> {
	const scene = new Scene(new NullEngine());
	const rook = who === 'Rook';
	const rand = who === 'Rand';
	const model = rand
		? createRandModel(scene, await loadRand(scene, await local(RAND_URL)))
		: rook
			? createRookModel(
					scene,
					await loadRook(scene, await local(ROOK_URL)),
					await loadGallant(scene, await local(GALLANT_URL))
				)
			: createArmouredRiderModel(
					scene,
					await loadArmouredRider(scene, await local(ARMOURED_RIDER_URL))
				);
	const build = rand ? RAND : rook ? ROOK : RIDER;
	const meetings = rand ? RANDS : rook ? HERS : HIS;
	const rig = createRiderRig(model, build);
	const settle = () => {
		model.root.computeWorldMatrix(true);
		for (const node of model.root.getChildTransformNodes(false)) node.computeWorldMatrix(true);
	};
	return {
		build,
		meetings,
		scene,
		model,
		settle,
		hold(act, k) {
			const pose = poseAt(act, k, build);
			const short = strike(model, pose, rig);
			settle();
			return { ...pose, short };
		},
		parts: () => partsOf(armour(model), piece)
	};
}

/**
 * `[a, b, joint, gap, socket]` for a left side; the right is the same. Each plate covers the
 * next one's end, so two that meet at a joint overlap as far as the outer one reaches past it.
 */
type Pair = readonly [string, string, string, number, number];
const CENTRE = new Set(['chest', 'hips', 'head']);
const meetingsOf = (pairs: readonly Pair[]): Meeting[] =>
	pairs.flatMap(([a, b, joint, gap, socket]) =>
		(['L', 'R'] as const).map((side) => ({
			pieces: [CENTRE.has(a) ? a : `${a}_${side}`, CENTRE.has(b) ? b : `${b}_${side}`] as const,
			joint: `${joint}_${side}`,
			gap,
			socket
		}))
	);
const HIS: readonly Meeting[] = [
	...meetingsOf([
		['upper_arm', 'chest', 'upper_arm', 0.02, 0.34],
		['lower_arm', 'upper_arm', 'lower_arm', 0.02, 0.2],
		['upper_leg', 'hips', 'upper_leg', 0.02, 0.3],
		['lower_leg', 'upper_leg', 'lower_leg', 0.02, 0.24],
		['kneecap', 'upper_leg', 'lower_leg', 0.02, 0.24],
		['kneecap', 'lower_leg', 'lower_leg', 0.02, 0.24],
		['foot', 'lower_leg', 'foot', 0.02, 0.26],
		// Its belly goes down into its hips, where the tops of its legs are: nobody sees them meet.
		['chest', 'upper_leg', 'upper_leg', Infinity, 0.2]
	]),
	{ pieces: ['chest', 'hips'], joint: 'spine', gap: 0.02, socket: 0.36 },
	{ pieces: ['head', 'chest'], joint: 'head', gap: 0.02, socket: 0.16 }
];
const HERS: readonly Meeting[] = [
	...meetingsOf([
		['upper_arm', 'chest', 'upper_arm', 0.02, 0.2],
		['lower_arm', 'upper_arm', 'lower_arm', 0.02, 0.16],
		['hand', 'lower_arm', 'hand', 0.02, 0.12],
		['upper_leg', 'hips', 'upper_leg', 0.02, 0.22],
		['lower_leg', 'upper_leg', 'lower_leg', 0.02, 0.18],
		['kneecap', 'upper_leg', 'lower_leg', 0.02, 0.18],
		['kneecap', 'lower_leg', 'lower_leg', 0.02, 0.18],
		['foot', 'lower_leg', 'foot', 0.02, 0.2]
	]),
	{ pieces: ['chest', 'hips'], joint: 'spine', gap: 0.02, socket: 0.25 },
	// Her chin turns down inside her collar.
	{ pieces: ['head', 'chest'], joint: 'head', gap: 0.02, socket: 0.15 },
	// Her fist is round its grip.
	{ pieces: ['gun', 'hand_R'], joint: 'gun', gap: 0.005, socket: 0.12 }
];
const RANDS: readonly Meeting[] = [
	...meetingsOf([
		['upper_arm', 'chest', 'upper_arm', 0.02, 0.3],
		['lower_arm', 'upper_arm', 'lower_arm', 0.02, 0.2],
		['hand', 'lower_arm', 'hand', 0.02, 0.22],
		['upper_leg', 'hips', 'upper_leg', 0.02, 0.3],
		['lower_leg', 'upper_leg', 'lower_leg', 0.02, 0.24],
		['kneecap', 'upper_leg', 'lower_leg', 0.02, 0.24],
		['kneecap', 'lower_leg', 'lower_leg', 0.02, 0.24],
		['foot', 'lower_leg', 'foot', 0.02, 0.26],
		// The tops of his legs, up inside his waist, as the first rider's.
		['chest', 'upper_leg', 'upper_leg', Infinity, 0.2]
	]),
	{ pieces: ['chest', 'hips'], joint: 'spine', gap: 0.02, socket: 0.3 },
	{ pieces: ['head', 'chest'], joint: 'head', gap: 0.02, socket: 0.21 }
];

/** The most a piece may be under the ground, m. */
const SUNK = 0.02;

/** What is wrong with it as it stands now: pieces through each other, apart, or under the ground. */
export function amiss(t: Rider): string[] {
	const meshes = armour(t.model);
	const parts = t.parts();
	return [
		...clashes(meshes, t.meetings, piece, parts).map((pair) => `${pair} through`),
		...gaps(meshes, t.meetings, piece, parts).map((pair) => `${pair} apart`),
		...[...parts].flatMap(([name, { box }]) =>
			box[1] < -SUNK ? [`${name} ${(-box[1]).toFixed(3)} m under`] : []
		)
	];
}

/** The same, `k` of the way through `act`. */
export function wrongsAt(t: Rider, act: RiderAct, k: number): string[] {
	const { short } = t.hold(act, k);
	return [...amiss(t), ...(short > 0.01 ? [`a foot ${short.toFixed(3)} m short`] : [])].map(
		(what) => `${act} ${k.toFixed(3)}: ${what}`
	);
}

/** The same, at `moments` even steps through `act`. */
export const wrongs = (t: Rider, act: RiderAct, moments: number): string[] =>
	Array.from({ length: moments + 1 }, (_, n) => wrongsAt(t, act, n / moments)).flat();
