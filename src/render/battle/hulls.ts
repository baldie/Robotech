// Lit 3D warships for the backdrop battle (#155), replacing the flat
// silhouettes when `?hulls=` asks for the model (fleet.ts). Each ship is a
// clone of one of the flagship's two levels of detail, under the scene's own
// lights, environment and tone mapping (Decisions/0013), with a material
// plugin that squeezes its depth into a slice of the backdrop shell and hazes
// the far ones into the sky.
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { MaterialPluginBase } from '@babylonjs/core/Materials/materialPluginBase';
import { MaterialDefines } from '@babylonjs/core/Materials/materialDefines';
import type { Material } from '@babylonjs/core/Materials/material';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { ShaderLanguage } from '@babylonjs/core/Materials/shaderLanguage';
import type { UniformBuffer } from '@babylonjs/core/Materials/uniformBuffer';
import { BACKDROP_GROUP } from '../groups';
import type { Vec3 } from '../vec3';
import {
	attitudeOf,
	depthSlices,
	HERO_ATTITUDE,
	radialRange,
	shipPose,
	type HullsLook
} from './fleet';
import type { BattlePlan } from './plan';

/** Mirrors fleet.ts remapRadius: slide the vertex along its ray from the eye into the ship's slice. */
const VERTEX_END = /* glsl */ `
#ifdef FLEETSLICE
{
	vec3 fleetRel = worldPos.xyz - vEyePosition.xyz;
	float fleetR = max(length(fleetRel), 1e-3);
	float fleetK = clamp((fleetR - fleetSlice.x) / max(fleetSlice.y - fleetSlice.x, 1e-3), 0.0, 1.0);
	float fleetTo = mix(fleetSlice.z, fleetSlice.w, fleetK);
	gl_Position = viewProjection * vec4(vEyePosition.xyz + fleetRel * (fleetTo / fleetR), 1.0);
}
#endif
`;

/** After tone mapping, so the haze colour is the display colour the silhouettes used. */
const FRAGMENT_END = /* glsl */ `
#ifdef FLEETSLICE
	finalColor.rgb = mix(finalColor.rgb, fleetHaze.rgb, fleetHaze.a);
#endif
`;

class FleetDefines extends MaterialDefines {
	FLEETSLICE = false;
}

export class FleetPlugin extends MaterialPluginBase {
	/** Ship range from the eye, then its slice: x..y squeezed into z..w. */
	readonly slice = [0, 1, 0, 1];
	/** Haze colour and amount. */
	readonly haze = [0, 0, 0, 0];

	constructor(material: Material) {
		super(material, 'FleetSlice', 310, { FLEETSLICE: false });
		this._enable(true);
	}

	override isCompatible(language: ShaderLanguage): boolean {
		return language === ShaderLanguage.GLSL;
	}

	override prepareDefines(defines: FleetDefines): void {
		defines.FLEETSLICE = true;
	}

	override getClassName(): string {
		return 'FleetPlugin';
	}

	override getUniforms() {
		return {
			ubo: [
				{ name: 'fleetSlice', size: 4, type: 'vec4' },
				{ name: 'fleetHaze', size: 4, type: 'vec4' }
			],
			vertex: '#ifdef FLEETSLICE\nuniform vec4 fleetSlice;\n#endif',
			fragment: '#ifdef FLEETSLICE\nuniform vec4 fleetHaze;\n#endif'
		};
	}

	override bindForSubMesh(uniformBuffer: UniformBuffer): void {
		const [a, b, c, d] = this.slice;
		uniformBuffer.updateFloat4('fleetSlice', a!, b!, c!, d!);
		const [r, g, bl, k] = this.haze;
		uniformBuffer.updateFloat4('fleetHaze', r!, g!, bl!, k!);
	}

	override getCustomCode(shaderType: string): { [point: string]: string } | null {
		return shaderType === 'vertex'
			? { CUSTOM_VERTEX_MAIN_END: VERTEX_END }
			: { CUSTOM_FRAGMENT_BEFORE_FRAGCOLOR: FRAGMENT_END };
	}
}

/** The two levels of detail, as the pipeline names them (tools/flagship/generate.ts). */
export const LOD_NAMES = ['flagship lod0', 'flagship lod1'] as const;

export interface FleetOptions {
	readonly look: HullsLook;
	readonly lowPower: boolean;
	/** The depth band the ships may draw into: behind the gunfire, in front of the stars. */
	readonly near: number;
	readonly far: number;
	/** Display colour the far ships fade toward, and how far a fully hazed one goes. */
	readonly hazeColor: Vec3;
	readonly hazeMax: number;
}

/** The flagship's levels of detail. A low-power load never decodes the full one. */
export interface Templates {
	readonly full: Mesh | null;
	readonly light: Mesh;
}

/**
 * Takes the loaded flagship apart into its levels of detail, each baked into
 * world space with the loader's handedness flip, and disposes the rest.
 * Returns null when the file has no light model: the caller keeps the silhouettes.
 */
export function prepareTemplates(meshes: readonly AbstractMesh[]): Templates | null {
	const find = (name: string) =>
		meshes.find((m): m is Mesh => m instanceof Mesh && m.name === name && m.getTotalVertices() > 0);
	const [full, light] = LOD_NAMES.map(find);
	if (!light) {
		for (const m of meshes) m.dispose(false, true);
		return null;
	}
	const lods = full ? [full, light] : [light];
	for (const lod of lods) {
		lod.computeWorldMatrix(true);
		lod.setParent(null);
		lod.bakeCurrentTransformIntoVertices();
		lod.name = `battle ${lod.name}`;
		lod.renderingGroupId = BACKDROP_GROUP;
		lod.isPickable = false;
		lod.setEnabled(false);
	}
	for (const m of meshes) if (!lods.includes(m as Mesh)) m.dispose(true);
	return { full: full ?? null, light };
}

/**
 * One clone per planned ship. Heroes get the full model; the rest, and every
 * ship on a low-power device, the light one, and there the full one is freed.
 * The model is bow +X, crown +Y after the bake. Throws if the model has no
 * PBR material; the caller then keeps the silhouettes.
 */
export function buildFleet(plan: BattlePlan, templates: Templates, options: FleetOptions): Mesh[] {
	const { light } = templates;
	const full = options.lowPower ? null : templates.full;
	if (options.lowPower) templates.full?.dispose(false, false);
	// Both levels share one outline; the full one's bounds are the truer.
	const extent = (full ?? light).getBoundingInfo().boundingBox.extendSize;
	const half: Vec3 = [extent.x, extent.y, extent.z];
	const length = extent.x * 2;
	const slices = depthSlices(plan.ships, options.near, options.far);
	const material = light.material;
	if (!(material instanceof PBRMaterial)) throw new Error('the flagship has no PBR material');
	material.albedoColor = new Color3(...options.look.tint);
	if (options.lowPower) {
		// The relief is lost at this size on a phone screen. The load already
		// skips the normal map there (index.ts); this covers a file that has it.
		material.bumpTexture?.dispose();
		material.bumpTexture = null;
	}
	const ships: Mesh[] = [];
	plan.ships.forEach((ship, rank) => {
		const hero = ship.hero === true;
		const pose = shipPose(ship, hero ? HERO_ATTITUDE : attitudeOf(ship.seed), length);
		const template = hero && full ? full : light;
		const mesh = template.clone(`battle hull ${rank}`, null, true, false);
		mesh.setEnabled(true);
		mesh.position.set(...pose.position);
		const m = Matrix.FromValues(...pose.bow, 0, ...pose.crown, 0, ...pose.side, 0, 0, 0, 0, 1);
		mesh.rotationQuaternion = Quaternion.FromRotationMatrix(m);
		mesh.scaling = new Vector3(pose.scale, pose.scale, pose.scale);
		mesh.infiniteDistance = true;
		mesh.alwaysSelectAsActiveMesh = true;
		mesh.renderingGroupId = BACKDROP_GROUP;
		mesh.isPickable = false;
		mesh.receiveShadows = false;
		const own = material.clone(`battle hull ${rank}`) as PBRMaterial;
		const plugin = new FleetPlugin(own);
		const [r0, r1] = radialRange(pose, half);
		const slice = slices[rank]!;
		plugin.slice.splice(0, 4, r0, r1, slice[0], slice[1]);
		plugin.haze.splice(0, 4, ...options.hazeColor, ship.haze * options.hazeMax);
		mesh.material = own;
		ships.push(mesh);
	});
	return ships;
}
