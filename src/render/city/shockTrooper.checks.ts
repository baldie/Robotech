// The Shock Trooper for its tests (#3246): loaded with no window, and held to what must be
// true at any moment of any act.
import { readFileSync } from 'node:fs';
import type { AssetContainer } from '@babylonjs/core/assetContainer';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { loadInBabylon } from '../../../tools/assets/babylon';
import { clashes, gaps, partsOf, type Part } from './modelParts.checks';
import { createTrooperLegs, type TrooperLegs } from './shockTrooperLegs';
import {
	createTrooperModel,
	loadShockTrooper,
	SHOCK_TROOPER_URL,
	type TrooperModel
} from './shockTrooperModel';
import { poseAt, strike, type TrooperAct, type TrooperPose } from './shockTrooperMoves';
import { trooperMeetings, trooperPiece } from './shockTrooperParts.checks';

const FILE = `public${SHOCK_TROOPER_URL}`;

export interface Trooper {
	readonly scene: Scene;
	readonly model: TrooperModel;
	readonly legs: TrooperLegs;
	readonly guns: boolean;
	hold(act: TrooperAct, k: number): TrooperPose;
	parts(): Map<string, Part>;
}

export async function trooperFile(): Promise<{ scene: Scene; file: AssetContainer }> {
	// The pipeline's loader sets the decoders to the local ones: no network.
	await loadInBabylon(FILE);
	const scene = new Scene(new NullEngine());
	const url = `data:;base64,${readFileSync(FILE).toString('base64')}`;
	return { scene, file: await loadShockTrooper(scene, url) };
}

export function trooper(scene: Scene, file: AssetContainer, guns: boolean): Trooper {
	const model = createTrooperModel(scene, file, guns);
	const legs = createTrooperLegs(model);
	const settle = () => {
		model.root.computeWorldMatrix(true);
		for (const node of model.root.getChildTransformNodes(false)) node.computeWorldMatrix(true);
	};
	return {
		scene,
		model,
		legs,
		guns,
		hold(act, k) {
			const pose = poseAt(act, k);
			strike(model, pose, legs);
			settle();
			return pose;
		},
		parts: () => partsOf(model.meshes, trooperPiece)
	};
}

/** The most a piece may be under the ground, m. */
const SUNK = 0.02;

/** What is wrong with it at `moments` even steps through `act`: pieces through each other, apart, or under the ground. */
export function wrongs(t: Trooper, act: TrooperAct, moments: number): string[] {
	const meetings = trooperMeetings(t.guns);
	const out: string[] = [];
	for (let n = 0; n <= moments; n++) {
		const k = n / moments;
		t.hold(act, k);
		const parts = t.parts();
		const say = (what: string) => out.push(`${act} ${k.toFixed(3)}: ${what}`);
		for (const pair of clashes(t.model.meshes, meetings, trooperPiece, parts))
			say(`${pair} through`);
		for (const pair of gaps(t.model.meshes, meetings, trooperPiece, parts)) say(`${pair} apart`);
		for (const [name, { box }] of parts)
			if (box[1] < -SUNK) say(`${name} ${(-box[1]).toFixed(3)} m under`);
	}
	return out;
}
