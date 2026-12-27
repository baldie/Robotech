// The Invid Soldier for its tests (#3255): loaded with no window, and held to what must be
// true at any moment of any act.
import { readFileSync } from 'node:fs';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { loadInBabylon } from '../../../tools/assets/babylon';
import { clashes, gaps, partsOf, type Meeting, type Part } from './modelParts.checks';
import { createSoldierModel, loadSoldier, SOLDIER_URL, type SoldierModel } from './soldierModel';
import {
	createSoldierRig,
	poseAt,
	strike,
	type SoldierAct,
	type SoldierPose
} from './soldierMoves';

const FILE = `public${SOLDIER_URL}`;

export interface Soldier {
	readonly scene: Scene;
	readonly model: SoldierModel;
	/** Stands it there; `short` is how far a foot fell short of its mark (m). */
	hold(act: SoldierAct, k: number): SoldierPose & { readonly short: number };
	settle(): void;
	parts(): Map<string, Part>;
}

/** The light at the end of an arm is no piece of it. */
const solid = (model: SoldierModel) => model.meshes.filter((m) => !/flash.$/.test(m.name));

export async function soldier(): Promise<Soldier> {
	// The pipeline's loader sets the decoders to the local ones: no network.
	await loadInBabylon(FILE);
	const scene = new Scene(new NullEngine());
	const url = `data:;base64,${readFileSync(FILE).toString('base64')}`;
	const model = createSoldierModel(scene, await loadSoldier(scene, url));
	const rig = createSoldierRig(model);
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
		parts: () => partsOf(solid(model))
	};
}

/**
 * `[a, b, joint, gap, socket]` for a left side; the right is the same. Each piece's end is
 * inside the next one's, so two that meet at a joint overlap as far as the seat goes.
 */
const PAIRS: readonly (readonly [string, string, string, number, number])[] = [
	['Arm', 'Body', 'Arm', 0.015, 0.19],
	['Fore', 'Arm', 'Fore', 0.015, 0.15],
	['Thigh', 'Body', 'Thigh', 0.015, 0.2],
	['Shin', 'Thigh', 'Shin', 0.015, 0.22],
	['Foot', 'Shin', 'Foot', 0.015, 0.36]
];
const MEETINGS: readonly Meeting[] = [
	...PAIRS.flatMap(([a, b, joint, gap, socket]) =>
		(['L', 'R'] as const).map((side) => ({
			pieces: [`${a}.${side}`, b === 'Body' ? b : `${b}.${side}`] as const,
			joint: `${joint}.${side}`,
			gap,
			socket
		}))
	),
	{ pieces: ['Head', 'Body'], joint: 'Head', gap: 0.015, socket: 0.2 },
	// It never leaves its seat.
	{ pieces: ['Eye', 'Head'], joint: 'Eye', gap: 0.015, socket: 9 }
];

/** The most a piece may be under the ground, m. */
const SUNK = 0.02;

/** What is wrong with it as it stands now: pieces through each other, apart, or under the ground. */
export function amiss(t: Soldier): string[] {
	const meshes = solid(t.model);
	return [
		...clashes(meshes, MEETINGS).map((pair) => `${pair} through`),
		...gaps(meshes, MEETINGS).map((pair) => `${pair} apart`),
		...[...t.parts()].flatMap(([name, { box }]) =>
			box[1] < -SUNK ? [`${name} ${(-box[1]).toFixed(3)} m under`] : []
		)
	];
}

/** The same, at `moments` even steps through `act`. */
export const wrongs = (t: Soldier, act: SoldierAct, moments: number): string[] =>
	Array.from({ length: moments + 1 }, (_, n) => n / moments).flatMap((k) => {
		const { short } = t.hold(act, k);
		return [...amiss(t), ...(short > 0.01 ? [`a foot ${short.toFixed(3)} m short`] : [])].map(
			(what) => `${act} ${k.toFixed(3)}: ${what}`
		);
	});
