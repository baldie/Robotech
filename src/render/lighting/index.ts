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
import { isKeptLive, splitLimbs, splitWings } from '../craftPose';
import { bakeCube } from '../cube';
import { cascadesSampled } from './cascadeCull';
import { createCasterStandIn, type CasterStandIn } from './standIn';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { neutralEnvironment } from '../environment';
import { paintBackdrop } from '../sky/backdrop';
import type { Vec3 } from '../vec3';
import {
	shadowBudget,
	shadowSplits,
	SUN_DIRECTION,
	type LightingLook,
	type ShadowBudget,
	type ShadowLevel
} from './looks';

export { SUN_DIRECTION } from './looks';

export interface Lighting {
	readonly look: LightingLook;
	/** The shadow budget in use, or null when this look or device draws none. */
	readonly shadows: ShadowBudget | null;
	/** Lets these meshes cast shadows and receive them. */
	shade(meshes: readonly AbstractMesh[]): void;
	/** Takes meshes `shade` gave the sun back out of its cascades, and restores how they received. */
	unshade(meshes: readonly AbstractMesh[]): void;
	/**
	 * The craft's parts, hung under `root`, cast through one stand-in while
	 * they hold a pose (#795, standIn.ts); replaces the last craft's. Shade them first.
	 */
	standIn(meshes: readonly AbstractMesh[], root: TransformNode, splitLegs?: boolean): void;
	/**
	 * Adds another craft's shadow stand-in under `root` alongside existing ones
	 * (#2171: remote Veritechs in multiplayer), until `dispose` runs. Shade them first.
	 */
	addStandIn(meshes: readonly AbstractMesh[], root: TransformNode): { dispose(): void };
}

/** Texels a face of the sky environment cube: it only has to carry broad colour. */
const ENVIRONMENT_TEXELS = 16;
/**
 * Where the rim light comes from (toward the light): ahead of the spawn heading,
 * low and to the left, so it outlines what the sun leaves dark.
 */
const RIM_FROM: Vec3 = [-0.45, -0.25, 1];

const color = (c: Vec3) => new Color3(c[0], c[1], c[2]);
const toward = (v: Vec3) => new Vector3(-v[0], -v[1], -v[2]).normalize();

/**
 * `device.lowPower` gets the smaller shadow budget; `device.shadows` (`?shadows=`)
 * overrides that guess.
 */
export function createLighting(
	scene: Scene,
	look: LightingLook,
	device: { readonly lowPower?: boolean; readonly shadows?: ShadowLevel | null } = {}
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
			: bakeCube(
					scene,
					paintBackdrop(ENVIRONMENT_TEXELS, environment.gain),
					ENVIRONMENT_TEXELS,
					true
				);
	scene.environmentIntensity = environment.intensity;

	if (!look.sun) {
		// The setup before #77, kept exactly for comparison.
		const key = new HemisphericLight('key', new Vector3(0.7, 1, -0.45), scene);
		key.intensity = 1.1;
		key.groundColor = new Color3(0.28, 0.31, 0.4);
		return {
			look,
			shadows: null,
			shade: () => undefined,
			unshade: () => undefined,
			standIn: () => undefined,
			addStandIn: () => ({ dispose: () => undefined })
		};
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
				{ cascades: CascadedShadowGenerator.IsSupported, lowPower: !!device.lowPower },
				device.shadows ?? null
			)
		: null;
	if (!budget || !look.shadows)
		return {
			look,
			shadows: null,
			shade: () => undefined,
			unshade: () => undefined,
			standIn: () => undefined,
			addStandIn: () => ({ dispose: () => undefined })
		};

	const shadows = new CascadedShadowGenerator(budget.mapSize, sun);
	shadows.numCascades = budget.cascades;
	// Shadows reach past the far end of the SDF-1 from spawn, and the first
	// cascade stays as tight on the fighter as at canon size (shadowSplits).
	const split = shadowSplits(budget.cascades);
	shadows.shadowMaxZ = split.range;
	shadows.lambda = split.lambda;
	shadows.stabilizeCascades = true;
	shadows.cascadeBlendPercentage = 0.08;
	shadows.usePercentageCloserFiltering = true;
	shadows.filteringQuality =
		budget.cascades > 2 ? ShadowGenerator.QUALITY_MEDIUM : ShadowGenerator.QUALITY_LOW;
	shadows.bias = 0.006;
	shadows.normalBias = 0.05;
	shadows.setDarkness(look.shadows.darkness);
	const casters = cullUnsampledCascades(scene, shadows);
	// How each shaded mesh received before `shade`, for `unshade` to put back.
	const received = new WeakMap<AbstractMesh, boolean>();
	let heroStandIn: { dispose(): void } | null = null;
	const addStandIn = (
		meshes: readonly AbstractMesh[],
		root: TransformNode
	): { dispose(): void } => {
		const entry = createCasterStandIn(scene, root, meshes, (mesh) =>
			mesh.subMeshes.every((sub) => shadows.isReady(sub, false, false))
		);
		casters.standIns.add(entry);
		return {
			dispose() {
				casters.standIns.delete(entry);
				entry.dispose();
			}
		};
	};
	return {
		look,
		shadows: budget,
		shade(meshes) {
			for (const mesh of meshes) {
				if (!received.has(mesh)) received.set(mesh, mesh.receiveShadows);
				shadows.addShadowCaster(mesh, false);
				mesh.receiveShadows = true;
			}
		},
		unshade(meshes) {
			for (const mesh of meshes) {
				shadows.removeShadowCaster(mesh, false);
				mesh.receiveShadows = received.get(mesh) ?? false;
				received.delete(mesh);
			}
		},
		standIn(meshes, root, splitLegs = true) {
			heroStandIn?.dispose();
			// Each wing that can sweep casts by a stand-in of its own, hung on its hinge (#3021).
			const { rest, wings } = splitWings(meshes);
			const still = rest.filter((m) => !isKeptLive(m));
			// The legs walk; a torso and arms that take aim turn on pivots of their own (#4077).
			const limbs = splitLegs ? splitLimbs(still, root) : [{ on: null, meshes: still }];
			const limbsHeld = limbs
				.filter(({ meshes: parts }) => parts.length >= 2)
				.map(({ on, meshes: parts }) => addStandIn(parts, on ?? root));
			const wingsHeld = [...wings].map(([hinge, parts]) => addStandIn(parts, hinge));
			heroStandIn = {
				dispose() {
					for (const held of [...limbsHeld, ...wingsHeld]) held.dispose();
				}
			};
		},
		addStandIn
	};
}

/**
 * Replaces each held craft's live parts in `renderList` with its merged
 * stand-in mesh (#795, #2171). A craft whose pose is moving (`mesh === null`)
 * keeps its live parts without disturbing any other held craft; a stand-in
 * disabled with its root draws nothing. Null when no stand-in is ready, so
 * Babylon uses its own list untouched.
 */
export function swapStandIns(
	renderList: readonly AbstractMesh[],
	standIns: Iterable<CasterStandIn>,
	out: AbstractMesh[]
): AbstractMesh[] | null {
	const active: CasterStandIn[] = [];
	for (const s of standIns) if (s.mesh) active.push(s);
	if (!active.length) return null;
	out.length = 0;
	outer: for (const m of renderList) {
		for (const s of active) if (s.parts.has(m)) continue outer;
		out.push(m);
	}
	for (const s of active) if (s.mesh!.isEnabled()) out.push(s.mesh!);
	return out;
}

/**
 * Draws no casters into a cascade no receiver in view can sample (#795,
 * cascadeCull.ts): the same pixels, without the passes nothing reads. The
 * receivers are this frame's active meshes that take shadows (render targets
 * draw after the active meshes are chosen), each by its world box's deepest
 * corner in view space.
 */
function cullUnsampledCascades(
	scene: Scene,
	shadows: CascadedShadowGenerator
): { standIns: Set<CasterStandIn> } {
	const casters = { standIns: new Set<CasterStandIn>() };
	const map = shadows.getShadowMap();
	if (!map) return casters;
	// Babylon's own split, as its shaders read it (cascadedShadowGenerator _splitFrustum).
	const csm = shadows as unknown as {
		_viewSpaceFrustumsZ: number[];
		_frustumLengths: number[];
	};
	const corner = new Vector3();
	let frame = -1;
	let sampled = shadows.numCascades;
	const none: AbstractMesh[] = [];
	// The casters with each held craft's parts swapped for its stand-in, built once a frame.
	const scratch: AbstractMesh[] = [];
	let swapped: AbstractMesh[] | null = null;
	let swappedAt = -1;
	const casterList = (): AbstractMesh[] | null => {
		if (swappedAt !== scene.getRenderId()) {
			swappedAt = scene.getRenderId();
			swapped = swapStandIns(map.renderList ?? [], casters.standIns, scratch);
		}
		return swapped;
	};
	map.getCustomRenderList = (layer) => {
		const camera = scene.activeCamera;
		if (layer === 0 || !camera || !csm._viewSpaceFrustumsZ || !csm._frustumLengths)
			return casterList();
		if (scene.getRenderId() !== frame) {
			frame = scene.getRenderId();
			const view = camera.getViewMatrix();
			let farthest = -Infinity;
			const active = scene.getActiveMeshes();
			for (let i = 0; i < active.length; i++) {
				const mesh = active.data[i]!;
				if (!mesh.receiveShadows) continue;
				for (const v of mesh.getBoundingInfo().boundingBox.vectorsWorld) {
					Vector3.TransformCoordinatesToRef(v, view, corner);
					if (corner.z > farthest) farthest = corner.z;
				}
			}
			sampled = cascadesSampled(
				csm._viewSpaceFrustumsZ,
				csm._frustumLengths,
				shadows.cascadeBlendPercentage,
				farthest
			);
		}
		return layer < sampled ? casterList() : none;
	};
	return casters;
}
