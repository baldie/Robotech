// The Royal Command Battloid for its tests (#3427): loaded with no window, and held to what must be true
// at any moment of any act.
import { readFileSync } from 'node:fs';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import type { AssetContainer } from '@babylonjs/core/assetContainer';
import { Scene } from '@babylonjs/core/scene';
import { loadInBabylon } from '../../../tools/assets/babylon';
import {
	createRoyalModel,
	ROYAL_URL,
	loadRoyal,
	type RoyalModel,
	type RoyalPaint
} from './royalModel';
import { createRoyalRig, poseAt, strike, type RoyalAct, type RoyalPose } from './royalMoves';
import { ROYAL_MEETINGS, royalPiece } from './royalParts.checks';
import { clashes, gaps, partsOf, type Part } from './modelParts.checks';

const FILE = `public${ROYAL_URL}`;

export interface Royal {
	readonly scene: Scene;
	readonly file: AssetContainer;
	readonly model: RoyalModel;
	hold(act: RoyalAct, k: number): RoyalPose;
	settle(): void;
	parts(): Map<string, Part>;
}

export async function royal(paint: RoyalPaint = 'Sera'): Promise<Royal> {
	// The pipeline's loader sets the decoders to the local ones: no network.
	await loadInBabylon(FILE);
	const scene = new Scene(new NullEngine());
	const url = `data:;base64,${readFileSync(FILE).toString('base64')}`;
	const file = await loadRoyal(scene, paint, url);
	const model = createRoyalModel(scene, file);
	const rig = createRoyalRig(model);
	const settle = () => {
		model.root.computeWorldMatrix(true);
		for (const node of model.root.getChildTransformNodes(false)) node.computeWorldMatrix(true);
	};
	return {
		scene,
		file,
		model,
		settle,
		hold(act, k) {
			const pose = poseAt(act, k);
			strike(model, pose, rig);
			settle();
			return pose;
		},
		parts: () => partsOf(model.meshes, royalPiece)
	};
}

/** The most a piece may be under the ground, m. */
const SUNK = 0.03;

/** What is wrong with it as it stands now: pieces through each other, apart, or under the ground. */
export function amiss(t: Royal): string[] {
	const { meshes } = t.model;
	return [
		...clashes(meshes, ROYAL_MEETINGS, royalPiece).map((pair) => `${pair} through`),
		...gaps(meshes, ROYAL_MEETINGS, royalPiece).map((pair) => `${pair} apart`),
		...[...t.parts()].flatMap(([name, { box }]) =>
			box[1] < -SUNK ? [`${name} ${(-box[1]).toFixed(3)} m under`] : []
		)
	];
}

/** The same, at `moments` even steps through `act`. */
export const wrongs = (t: Royal, act: RoyalAct, moments: number): string[] =>
	Array.from({ length: moments + 1 }, (_, n) => n / moments).flatMap((k) => {
		t.hold(act, k);
		return amiss(t).map((what) => `${act} ${k.toFixed(3)}: ${what}`);
	});
