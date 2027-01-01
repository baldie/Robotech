// Loads a sealed model (#280, core/sealed.ts): fetches its blob, opens it in
// memory, and hands the bytes straight to Babylon's glTF loader. No .glb url,
// blob url or file is ever made of the model, so there is nothing for a
// player to save as a glTF. The new SDF-1 (#282) is one, the standard ship
// since #595.
import type { AssetContainer } from '@babylonjs/core/assetContainer';
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader';
import type { Scene } from '@babylonjs/core/scene';
import './gltf';
import { unseal } from '../core/sealed';

/** The blob's url, as `npm run assets` writes it (tools/assets/sealed.ts). */
export function sealedUrl(id: string): string {
	return `/assets/sealed/${id}/model.bin`;
}

/**
 * What each sealed blob weighs, for the load bar (public/assets/sealed/
 * sealed.json `bytes`, which sealedModel.test.ts holds this to): the blob is
 * the largest file of the first load, so the bar counts it.
 */
export const SEALED_BYTES: Readonly<Record<string, number>> = {
	grove: 48_408,
	sdf1b: 756_540,
	acunit: 1_596,
	megaprops: 18_928,
	jsprops: 33_276,
	rcprops: 17_276,
	relief: 21512,
	shopgoods: 8_492,
	bunkerdress: 39_600,
	marketprops: 7_396,
	checkposts: 30_032,
	depotstores: 24_180,
	holdjoin: 9_392,
	deckgear: 19_552,
	breakprops: 18_464,
	roofplant: 14_800,
	alleyprops: 15_740,
	shopfit: 20_344,
	rooms: 37_580,
	venue: 27_752,
	prefabs: 122_100,
	towers: 135_920,
	openprefabs: 186_272,
	storeconsole: 1_716,
	homes: 454_916,
	yards: 28_404,
	ruins: 70_200,
	nature: 143_404,
	salvage: 46_316
};

/** The model's GLB bytes, opened from its blob. Throws when it is missing or will not open. */
export async function openSealedModel(
	id: string,
	fetcher: (url: string) => Promise<Response> = (url) => fetch(url)
): Promise<Uint8Array> {
	const response = await fetcher(sealedUrl(id));
	if (!response.ok) throw new Error(`${id}: ${sealedUrl(id)} answered ${response.status}`);
	return unseal(new Uint8Array(await response.arrayBuffer()), id);
}

/** The model, loaded into an asset container (not yet added to the scene). */
export async function loadSealedModel(scene: Scene, id: string): Promise<AssetContainer> {
	const glb = await openSealedModel(id);
	return LoadAssetContainerAsync(glb, scene, { pluginExtension: '.glb', name: id });
}
