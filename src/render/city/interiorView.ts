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
import { buildInterior, LIGHT_VERTICES, type InteriorGeometry } from './interior';
import { P } from './geometry';
import type { LightState } from '../../core/city/ceilingLights';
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

/** One building's ceiling lights (#626, core/city/ceilingLights), bound to it. */
export interface InteriorLights {
	/** Brings them up to date with the harm: the version changes when what shows does. */
	update(): number;
	state(floor: number, index: number): LightState;
	phase(floor: number, index: number): number;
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
		/** Its ceiling lights as its harm leaves them (#626). Absent, all lit. */
		readonly lights?: InteriorLights;
	} = {}
): InteriorMeshes {
	const geometry =
		options.geometry ??
		buildInterior(inside, building, {
			palette: look.palette,
			leaves: options.leaves ?? true
		});
	const material = cityMaterial(scene, `Interior ${inside.id}`, look);
	const lights = options.lights && geometry.lights.length ? options.lights : null;
	const solid = toMesh(geometry.solid, `Interior ${inside.id}`, scene, false, !!lights);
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
	// The lights' panels as last drawn (#626): rewritten in place when the harm changes them.
	// Version 0 is every light on, as they were built.
	let shown = 0;
	const runs = geometry.lights;
	const most = runs.reduce((n, r) => Math.max(n, r.count), 0);
	const patch = new Float32Array(most * LIGHT_VERTICES * 4);
	const lightsNow = () => {
		if (!lights) return;
		const v = lights.update();
		if (v === shown) return;
		shown = v;
		const buffer = solid.getVertexBuffer('face');
		if (!buffer) return;
		for (const run of runs) {
			for (let j = 0; j < run.count; j++) {
				const state = lights.state(run.floor, j);
				const pattern =
					state === 'out' ? P.lightOut : state === 'flicker' ? P.lightFlicker : P.light;
				const phase = state === 'flicker' ? lights.phase(run.floor, j) : 0;
				for (let v4 = 0; v4 < LIGHT_VERTICES; v4++) {
					const o = (j * LIGHT_VERTICES + v4) * 4;
					// A flat face: no size for the ink, no ink (flag 2).
					patch[o] = phase;
					patch[o + 1] = 0;
					patch[o + 2] = pattern;
					patch[o + 3] = 2;
				}
			}
			buffer.updateDirectly(patch.subarray(0, run.count * LIGHT_VERTICES * 4), run.start * 4);
		}
	};
	lightsNow();
	const follow = scene.onBeforeRenderObservable.add(() => {
		lightsNow();
		if (lights) material.setFloat('clock', (performance.now() / 1000) % 600);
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
