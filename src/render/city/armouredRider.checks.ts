// The armoured rider for its tests (#3248): loaded with no window, and held to what must be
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
	strike,
	type RiderAct,
	type RiderPose
} from './armouredRiderMoves';
import { clashes, gaps, partsOf, type Meeting, type Part } from './modelParts.checks';

const FILE = `public${ARMOURED_RIDER_URL}`;

export interface Rider {
	readonly scene: Scene;
	readonly model: ArmouredRiderModel;
	/** Stands it there; `short` is how far a foot fell short of its mark (m). */
	hold(act: RiderAct, k: number): RiderPose & { readonly short: number };
	settle(): void;
	parts(): Map<string, Part>;
}

/** The light in its launchers is no piece of the armour. */
const armour = (model: ArmouredRiderModel) => model.meshes.filter((m) => !m.name.endsWith('flash'));

export async function rider(): Promise<Rider> {
	// The pipeline's loader sets the decoders to the local ones: no network.
	await loadInBabylon(FILE);
	const scene = new Scene(new NullEngine());
	const url = `data:;base64,${readFileSync(FILE).toString('base64')}`;
	const model = createArmouredRiderModel(scene, await loadArmouredRider(scene, url));
	const rig = createRiderRig(model);
	const settle = () => {
		model.root.computeWorldMatrix(true);
		for (const node of model.root.getChildTransformNodes(false)) node.computeWorldMatrix(true);
	};
	return {
		scene,
		model,
		settle,
		hold(act, k) {
			const pose = poseAt(act, k);
			const short = strike(model, pose, rig);
			settle();
			return { ...pose, short };
		},
		parts: () => partsOf(armour(model))
	};
}

/**
 * `[a, b, joint, gap, socket]` for a left side; the right is the same. Each plate covers the
 * next one's end, so two that meet at a joint overlap as far as the outer one reaches past it.
 */
const PAIRS: readonly (readonly [string, string, string, number, number])[] = [
	['upper_arm', 'chest', 'upper_arm', 0.02, 0.34],
	['lower_arm', 'upper_arm', 'lower_arm', 0.02, 0.2],
	['upper_leg', 'hips', 'upper_leg', 0.02, 0.3],
	['lower_leg', 'upper_leg', 'lower_leg', 0.02, 0.24],
	['kneecap', 'upper_leg', 'lower_leg', 0.02, 0.24],
	['kneecap', 'lower_leg', 'lower_leg', 0.02, 0.24],
	['foot', 'lower_leg', 'foot', 0.02, 0.26]
];
const MEETINGS: readonly Meeting[] = [
	...PAIRS.flatMap(([a, b, joint, gap, socket]) =>
		(['L', 'R'] as const).map((side) => ({
			pieces: [`${a}_${side}`, b === 'chest' || b === 'hips' ? b : `${b}_${side}`] as const,
			joint: `${joint}_${side}`,
			gap,
			socket
		}))
	),
	// Its belly goes down into its hips, where the tops of its legs are: nobody sees them meet.
	...(['L', 'R'] as const).map((side) => ({
		pieces: ['chest', `upper_leg_${side}`] as const,
		joint: `upper_leg_${side}`,
		gap: Infinity,
		socket: 0.2
	})),
	{ pieces: ['chest', 'hips'], joint: 'spine', gap: 0.02, socket: 0.36 },
	{ pieces: ['head', 'chest'], joint: 'head', gap: 0.02, socket: 0.16 }
];

/** The most a piece may be under the ground, m. */
const SUNK = 0.02;

/** What is wrong with it as it stands now: pieces through each other, apart, or under the ground. */
export function amiss(t: Rider): string[] {
	const meshes = armour(t.model);
	return [
		...clashes(meshes, MEETINGS).map((pair) => `${pair} through`),
		...gaps(meshes, MEETINGS).map((pair) => `${pair} apart`),
		...[...t.parts()].flatMap(([name, { box }]) =>
			box[1] < -SUNK ? [`${name} ${(-box[1]).toFixed(3)} m under`] : []
		)
	];
}

/** The same, at `moments` even steps through `act`. */
export const wrongs = (t: Rider, act: RiderAct, moments: number): string[] =>
	Array.from({ length: moments + 1 }, (_, n) => n / moments).flatMap((k) => {
		const { short } = t.hold(act, k);
		return [...amiss(t), ...(short > 0.01 ? [`a foot ${short.toFixed(3)} m short`] : [])].map(
			(what) => `${act} ${k.toFixed(3)}: ${what}`
		);
	});
