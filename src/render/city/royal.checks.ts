// The Royal Command Battloid for its tests (#3427): loaded with no window, and held to what must be true
// at any moment of any act.
import { readFileSync } from 'node:fs';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import type { AssetContainer } from '@babylonjs/core/assetContainer';
import { Scene } from '@babylonjs/core/scene';
import sharp from 'sharp';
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
	const model = createRoyalModel(scene, file, paint);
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
	const parts = t.parts();
	return [
		...clashes(meshes, ROYAL_MEETINGS, royalPiece, parts).map((pair) => `${pair} through`),
		...gaps(meshes, ROYAL_MEETINGS, royalPiece, parts).map((pair) => `${pair} apart`),
		...[...parts].flatMap(([name, { box }]) =>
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

/** The purple paint's picture, as the file has it. */
async function purple() {
	const file = readFileSync(FILE);
	const size = file.readUInt32LE(12);
	const doc = JSON.parse(file.toString('utf8', 20, 20 + size)) as {
		images: { name: string; bufferView: number }[];
		bufferViews: { byteOffset?: number; byteLength: number }[];
	};
	const image = doc.images.find((i) => i.name === 'RoyalCommandBattloid')!;
	const { byteOffset = 0, byteLength } = doc.bufferViews[image.bufferView]!;
	const from = 28 + size + byteOffset;
	return sharp(file.subarray(from, from + byteLength))
		.removeAlpha()
		.raw()
		.toBuffer({ resolveWithObject: true });
}

/**
 * How bright the purple paint is on what `joint` carries (both sides of a pair) over `above`
 * metres up as it was made: the middle corner's red, green and blue added up, 0 to 765.
 */
export async function paintOn(t: Royal, joint: string, above: number): Promise<number> {
	const { data, info } = await purple();
	const shell = t.model.meshes.find((m) => m.name.endsWith('shell'))!;
	const [at, uv, held] = [
		VertexBuffer.PositionKind,
		VertexBuffer.UVKind,
		VertexBuffer.MatricesIndicesKind
	].map((kind) => shell.getVerticesData(kind)!);
	const texel = (share: number, size: number) =>
		Math.min(size - 1, Math.max(0, Math.floor(share * size)));
	const seen: number[] = [];
	for (let i = 0; i < at!.length / 3; i++) {
		if (
			shell.skeleton!.bones[held![4 * i]!]!.name.split('.')[0] !== joint ||
			at![3 * i + 1]! < above
		)
			continue;
		const x = texel(uv![2 * i]!, info.width);
		const p = 3 * (texel(uv![2 * i + 1]!, info.height) * info.width + x);
		seen.push(data[p]! + data[p + 1]! + data[p + 2]!);
	}
	if (!seen.length) throw new Error(`nothing on ${joint} over ${above} m`);
	return seen.sort((a, b) => a - b)[seen.length >> 1]!;
}
