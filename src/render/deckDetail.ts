// The SDF-1's hull plating (#907, core/hullPlating.ts; #636 before it,
// core/deckDetail.ts): a tiled detail map on the new SDF-1's carrier material,
// so the deck the game starts on, and the flanks the fighter flies along, read
// as armour at the fighter's scale instead of a smear.
import { Constants } from '@babylonjs/core/Engines/constants';
import type { Material } from '@babylonjs/core/Materials/material';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import type { Scene } from '@babylonjs/core/scene';
import { deckDetailScale, takesDeckDetail } from '../core/deckDetail';
import type { HullDetail } from '../core/hullPlating';

/** The most anisotropic filtering asked of the carriers' map: the runway is seen at a graze. */
const DECK_ANISOTROPY = 16;

/** Lays `look`, the hull's plating, over the carriers' map among `materials`. */
export function applyDeckDetail(
	scene: Scene,
	materials: readonly Material[],
	look: HullDetail
): void {
	const carrier = materials.find(
		(m): m is PBRMaterial => m instanceof PBRMaterial && takesDeckDetail(m.name)
	);
	if (!carrier) return;
	const { size } = look;
	const detail = new RawTexture(
		look.pixels,
		size,
		size,
		Constants.TEXTUREFORMAT_RGBA,
		scene,
		true,
		false,
		Texture.TRILINEAR_SAMPLINGMODE
	);
	detail.name = 'deck detail';
	detail.wrapU = detail.wrapV = Texture.WRAP_ADDRESSMODE;
	detail.anisotropicFilteringLevel = DECK_ANISOTROPY;
	const scale = deckDetailScale(look.tileMetres);
	detail.uScale = scale.u;
	detail.vScale = scale.v;
	carrier.detailMap.texture = detail;
	carrier.detailMap.isEnabled = true;
	carrier.detailMap.diffuseBlendLevel = look.diffuseBlend;
	carrier.detailMap.roughnessBlendLevel = look.roughnessBlend;
	carrier.detailMap.bumpLevel = look.bumpLevel;
	// The paint itself, sharper at a graze: less smear down the runway.
	if (carrier.albedoTexture instanceof Texture) {
		carrier.albedoTexture.anisotropicFilteringLevel = DECK_ANISOTROPY;
	}
}
