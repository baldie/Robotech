// The Enforcer for its tests (#3247): loaded with no window, and held to what must be true
// at any moment of any act.
import { readFileSync } from 'node:fs';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { loadInBabylon } from '../../../tools/assets/babylon';
import {
	createEnforcerModel,
	ENFORCER_URL,
	loadEnforcer,
	type EnforcerModel
} from './enforcerModel';
import {
	createEnforcerRig,
	poseAt,
	strike,
	type EnforcerAct,
	type EnforcerPose
} from './enforcerMoves';
import { ENFORCER_MEETINGS, enforcerPiece } from './enforcerParts.checks';
import { clashes, gaps, partsOf, type Part } from './modelParts.checks';

const FILE = `public${ENFORCER_URL}`;

export interface Enforcer {
	readonly scene: Scene;
	readonly model: EnforcerModel;
	hold(act: EnforcerAct, k: number): EnforcerPose;
	settle(): void;
	parts(): Map<string, Part>;
}

export async function enforcer(): Promise<Enforcer> {
	// The pipeline's loader sets the decoders to the local ones: no network.
	await loadInBabylon(FILE);
	const scene = new Scene(new NullEngine());
	const url = `data:;base64,${readFileSync(FILE).toString('base64')}`;
	const model = createEnforcerModel(scene, await loadEnforcer(scene, url));
	const rig = createEnforcerRig(model);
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
			strike(model, pose, rig);
			settle();
			return pose;
		},
		parts: () => partsOf(model.meshes, enforcerPiece)
	};
}

/** The most a piece may be under the ground, m. */
const SUNK = 0.03;

/** What is wrong with it as it stands now: pieces through each other, apart, or under the ground. */
export function amiss(t: Enforcer): string[] {
	const { meshes } = t.model;
	const parts = t.parts();
	return [
		...clashes(meshes, ENFORCER_MEETINGS, enforcerPiece, parts).map((pair) => `${pair} through`),
		...gaps(meshes, ENFORCER_MEETINGS, enforcerPiece, parts).map((pair) => `${pair} apart`),
		...[...parts].flatMap(([name, { box }]) =>
			box[1] < -SUNK ? [`${name} ${(-box[1]).toFixed(3)} m under`] : []
		)
	];
}

/** The same, at `moments` even steps through `act`. */
export const wrongs = (t: Enforcer, act: EnforcerAct, moments: number): string[] =>
	Array.from({ length: moments + 1 }, (_, n) => n / moments).flatMap((k) => {
		t.hold(act, k);
		return amiss(t).map((what) => `${act} ${k.toFixed(3)}: ${what}`);
	});
