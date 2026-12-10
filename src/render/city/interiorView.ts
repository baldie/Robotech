// One building's inside on screen (#217): the arrays from interior.ts as two
// meshes, the cel shader for the skeleton and a faint pane for the glass.
// Made on demand and disposed when done; nothing in the city's boot calls it.
import { Constants } from '@babylonjs/core/Engines/constants';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { Vector3 } from '@babylonjs/core/Maths/math';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { Scene } from '@babylonjs/core/scene';
import type { Interior } from '../../core/city/interior';
import type { Building } from '../../core/city/layout';
import { cityMaterial, toMesh } from './index';
import { buildInterior, type InteriorGeometry } from './interior';
import type { CityLook } from './looks';
import { SIMPLE_VERTEX } from './shader';
import { furnishInterior } from '../../core/city/furnish';
import { furnishView } from './furnishView';
import { officeView } from './officeView';

export interface InteriorMeshes {
	readonly meshes: readonly Mesh[];
	readonly stats: { readonly triangles: number; readonly meshes: number };
	/** The furniture drawn this frame. */
	furnitureStats(): { drawCalls: number; triangles: number };
	/** In once its kits are loaded (or failed to). */
	readonly furnished: Promise<void>;
	dispose(): void;
}

const PANE_FRAGMENT = /* glsl */ `
precision highp float;
varying vec3 vPos;
varying vec2 vUV;
varying vec3 vColor;
uniform float alpha;
void main() {
	// A faint pane with one cel glint across it.
	float s = fract((vUV.x + vUV.y * 0.8) / 3.0);
	float glint = step(0.1, s) * step(s, 0.18);
	gl_FragColor = vec4(mix(vColor, vec3(1.0), 0.6 * glint), alpha + 0.2 * glint);
}`;

export function createInteriorView(
	scene: Scene,
	inside: Interior,
	building: Building,
	look: CityLook,
	options: {
		readonly offices?: boolean;
		readonly leaves?: boolean;
		/** Laid out already, a slice at a time (#410, buildInteriorSteps). */
		readonly geometry?: InteriorGeometry;
		/** Its furniture: the default. A lobby seen through a door (#410) goes without. */
		readonly furnish?: boolean;
		/** Whether the building is badly hurt now (#531): its offices wrecked. Absent, never. */
		readonly wrecked?: () => boolean;
	} = {}
): InteriorMeshes {
	const geometry =
		options.geometry ??
		buildInterior(inside, building, {
			palette: look.palette,
			leaves: options.leaves ?? true
		});
	const material = cityMaterial(scene, `Interior ${inside.id}`, look);
	const solid = toMesh(geometry.solid, `Interior ${inside.id}`, scene);
	solid.material = material;
	const meshes: Mesh[] = [solid];
	if (geometry.glass.indices.length) {
		const glass = toMesh(geometry.glass, `Interior ${inside.id} glass`, scene);
		const pane = new ShaderMaterial(
			`Interior ${inside.id} glass`,
			scene,
			{ vertexSource: SIMPLE_VERTEX, fragmentSource: PANE_FRAGMENT },
			{
				attributes: ['position', 'uv', 'color'],
				uniforms: ['world', 'viewProjection', 'alpha'],
				needAlphaBlending: true
			}
		);
		pane.setFloat('alpha', 0.16);
		pane.alphaMode = Constants.ALPHA_COMBINE;
		glass.material = pane;
		meshes.push(glass);
	}
	const eye = new Vector3();
	const follow = scene.onBeforeRenderObservable.add(() => {
		const camera = scene.activeCamera;
		if (!camera) return;
		eye.copyFrom(camera.globalPosition);
		material.setVector3('eye', eye);
	});
	// Its furniture: offices from the office pack (#317, Options > Experimental >
	// Office interiors), or the living-room pieces, boxes and vending machines
	// (#318), when the kits are in.
	const furnish = options.furnish ?? true;
	const office =
		furnish && options.offices ? officeView(scene, inside, look, options.wrecked) : null;
	const furniture = furnish
		? (office ?? furnishView(scene, furnishInterior(inside), look))
		: { ready: Promise.resolve(), dispose() {} };
	const triangles = meshes.reduce((n, m) => n + m.getTotalIndices() / 3, 0);
	return {
		meshes,
		stats: { triangles, meshes: meshes.length },
		furnitureStats: () => office?.stats() ?? { drawCalls: 0, triangles: 0 },
		furnished: furniture.ready,
		dispose() {
			scene.onBeforeRenderObservable.remove(follow);
			furniture.dispose();
			for (const m of meshes) {
				m.material?.dispose();
				m.dispose();
			}
		}
	};
}
