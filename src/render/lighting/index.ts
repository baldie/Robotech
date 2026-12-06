// Lights, shadows, environment and tone mapping for the look chosen by
// `?light=` (looks.ts, issue #77).
import { Color3, Vector3 } from '@babylonjs/core/Maths/math';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import { CascadedShadowGenerator } from '@babylonjs/core/Lights/Shadows/cascadedShadowGenerator';
import { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator';
import '@babylonjs/core/Lights/Shadows/shadowGeneratorSceneComponent';
import { ImageProcessingConfiguration } from '@babylonjs/core/Materials/imageProcessingConfiguration';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { Scene } from '@babylonjs/core/scene';
import { shipLength } from '../../core/sdf1';
import { environmentCube, neutralEnvironment } from '../environment';
import type { Backdrop } from '../sky/backdrop';
import { paintSkyEnvironment } from './skyEnvironment';
import {
	pickLighting,
	pickShadows,
	shadowBudget,
	SUN_DIRECTION,
	type LightingLook,
	type ShadowBudget,
	type Vec3
} from './looks';

export { SUN_DIRECTION } from './looks';

export interface Lighting {
	readonly look: LightingLook;
	/** The shadow budget in use, or null when this look or device draws none. */
	readonly shadows: ShadowBudget | null;
	/** Lets these meshes cast shadows and receive them. */
	shade(meshes: readonly AbstractMesh[]): void;
}

/** Texels a face of the sky environment cube: it only has to carry broad colour. */
const ENVIRONMENT_TEXELS = 16;
/**
 * Shadows reach this far from the camera: past it, the far end of the SDF-1
 * from spawn. 2,600 m at canon size, scaled with the ship (#96).
 */
const SHADOW_RANGE = shipLength(2600);
/**
 * Where the rim light comes from (toward the light): ahead of the spawn heading,
 * low and to the left, so it outlines what the sun leaves dark.
 */
const RIM_FROM: Vec3 = [-0.45, -0.25, 1];

function currentSearch(): string {
	return (globalThis as { location?: { search?: string } }).location?.search ?? '';
}

function coarsePointer(): boolean {
	return (
		(globalThis as { matchMedia?: (q: string) => { matches: boolean } }).matchMedia?.(
			'(pointer: coarse)'
		).matches ?? false
	);
}

const color = (c: Vec3) => new Color3(c[0], c[1], c[2]);
const toward = (v: Vec3) => new Vector3(-v[0], -v[1], -v[2]).normalize();

export function createLighting(
	scene: Scene,
	backdrop: Backdrop | 'none',
	look: LightingLook = pickLighting(currentSearch())
): Lighting {
	const processing = scene.imageProcessingConfiguration;
	processing.toneMappingEnabled = look.toneMapping;
	processing.toneMappingType = ImageProcessingConfiguration.TONEMAPPING_ACES;
	processing.exposure = look.exposure;
	processing.contrast = look.contrast;

	const { environment } = look;
	scene.environmentTexture =
		environment.source === 'grey'
			? neutralEnvironment(scene)
			: environmentCube(
					scene,
					paintSkyEnvironment(backdrop, ENVIRONMENT_TEXELS, environment.gain),
					ENVIRONMENT_TEXELS
				);
	scene.environmentIntensity = environment.intensity;

	if (!look.sun) {
		// The setup before #77, kept exactly for comparison.
		const key = new HemisphericLight('key', new Vector3(0.7, 1, -0.45), scene);
		key.intensity = 1.1;
		key.groundColor = new Color3(0.28, 0.31, 0.4);
		return { look, shadows: null, shade: () => undefined };
	}

	const sun = new DirectionalLight('sun', toward(SUN_DIRECTION), scene);
	sun.intensity = look.sun.intensity;
	sun.diffuse = color(look.sun.color);
	sun.specular = color(look.sun.color);

	if (look.fill) {
		// A hemisphere whose bright pole faces away from the sun: it lifts the
		// shadow side and leaves the sunlit side alone.
		const fill = new HemisphericLight('fill', toward(SUN_DIRECTION), scene);
		fill.intensity = look.fill.intensity;
		fill.diffuse = color(look.fill.color);
		fill.specular = Color3.Black();
		fill.groundColor = Color3.Black();
	}
	if (look.rim) {
		const rim = new DirectionalLight('rim', toward(RIM_FROM), scene);
		rim.intensity = look.rim.intensity;
		rim.diffuse = color(look.rim.color);
		rim.specular = color(look.rim.color);
	}

	const budget = look.shadows
		? shadowBudget(
				{ cascades: CascadedShadowGenerator.IsSupported, coarsePointer: coarsePointer() },
				pickShadows(currentSearch())
			)
		: null;
	if (!budget || !look.shadows) return { look, shadows: null, shade: () => undefined };

	const shadows = new CascadedShadowGenerator(budget.mapSize, sun);
	shadows.numCascades = budget.cascades;
	shadows.shadowMaxZ = SHADOW_RANGE;
	shadows.lambda = 0.9;
	shadows.stabilizeCascades = true;
	shadows.cascadeBlendPercentage = 0.08;
	shadows.usePercentageCloserFiltering = true;
	shadows.filteringQuality =
		budget.cascades > 2 ? ShadowGenerator.QUALITY_MEDIUM : ShadowGenerator.QUALITY_LOW;
	shadows.bias = 0.006;
	shadows.normalBias = 0.05;
	shadows.setDarkness(look.shadows.darkness);
	return {
		look,
		shadows: budget,
		shade(meshes) {
			for (const mesh of meshes) {
				shadows.addShadowCaster(mesh, false);
				mesh.receiveShadows = true;
			}
		}
	};
}
