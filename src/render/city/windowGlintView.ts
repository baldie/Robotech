// Window dolls (#1483), drawn: the glint through each window a doll stands
// behind, and the dolls themselves while the player is in the Veritech (on
// foot the building's own pickups draw them, render/city/footStage).
//
// Render only reads: which glints show is core's (core/guardian/windowCut
// `glintsNow`: the dolls still to take, in any Veritech form, none on foot),
// and the cut's grab is the run's reach. The glint flashes (#1840): a short
// burst in held cel steps about once a second, dark between, round in the
// doll's pale aqua with short rays at its peak step, depth-tested so a
// building in front hides it, and never under `minPx` on screen at the peak
// so it reads from down a street (core/city/windowDolls WINDOW_GLINT, whose
// `flash` gives each step's size share).
import { Constants } from '@babylonjs/core/Engines/constants';
import { Vector3 } from '@babylonjs/core/Maths/math';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import type { Scene } from '@babylonjs/core/scene';
import '@babylonjs/core/Shaders/ShadersInclude/instancesDeclaration';
import '@babylonjs/core/Shaders/ShadersInclude/instancesVertex';
import type { Pickup } from '../../core/city/protoculture';
import { WINDOW_GLINT } from '../../core/city/windowDolls';
import type { Vec3 } from '../../core/math';
import { WORLD_GROUP } from '../groups';
import { cityLookOf } from './haze';
import type { CityLook } from './looks';
import { instanceMatrix } from './kitView';
import { createPickupView, PICKUP_LOOK, PICKUP_SLOTS, type PickupView } from './pickupView';

/**
 * At most this many glints: the window dolls' one or two a run
 * (core/city/windowDolls), and with the Endless economy (#1822) the rooftop
 * dolls and each new doll, nearest first.
 */
const SLOTS = 16;

const VERTEX = /* glsl */ `
precision highp float;
attribute vec3 position;
#include<instancesDeclaration>
uniform mat4 viewProjection;
uniform vec3 right;
uniform vec3 up;
varying vec2 vUv;
void main() {
#include<instancesVertex>
	vec3 o = finalWorld[3].xyz;
	float size = length(finalWorld[0].xyz);
	vUv = position.xy;
	gl_Position = viewProjection * vec4(o + (right * position.x + up * position.y) * size, 1.0);
}`;

const FRAGMENT = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform vec3 rim;
uniform vec3 core;
uniform float rays;
void main() {
	float r = length(vUv);
	if (r > 1.0) discard;
	// A round flash: a halo, a bright core, and at the peak step short rays,
	// up-down and across, fading out before the quad's edge.
	float halo = pow(1.0 - r, 1.4);
	float centre = pow(max(0.0, 1.0 - r * 2.0), 1.1);
	float thin = exp(-abs(vUv.x) * 18.0) + exp(-abs(vUv.y) * 18.0);
	float ray = rays * thin * pow(1.0 - r, 1.2);
	vec3 color = rim * halo * 1.4 + core * (centre * 1.2 + ray);
	gl_FragColor = vec4(color, 1.0);
}`;

export interface WindowGlintView {
	/** Makes the dolls' view before one is near (#3221), so its shaders and model come in with the load. */
	warm(): void;
	/**
	 * This frame: the glints to draw (core `glintsNow`), the window dolls to
	 * draw in their rooms (none on foot), the one in the Battloid's fist if it
	 * has been grabbed (else null), the time step and the camera.
	 */
	frame(
		/** Each glint, `scale` times its size (#1822: a worth-4 doll's is half again as big); absent, 1. */
		glints: readonly (Vec3 & { readonly scale?: number })[],
		dolls: readonly Pickup[],
		held: Vec3 | null,
		dtMs: number,
		eye: Vector3,
		right: Vector3,
		up: Vector3,
		/** Radians a pixel spans at the screen's middle: the glint's least size. */
		pixel: number
	): void;
	/** Draw calls and triangles this frame, for the budget. */
	stats(): { drawCalls: number; triangles: number };
	dispose(): void;
}

export function createWindowGlintView(
	scene: Scene,
	look: CityLook = cityLookOf(scene),
	/** Each doll's height over the plain one's (#1822, render/city/pickupView); absent, all 1. */
	scaleOf: ((p: Pickup) => number) | null = null
): WindowGlintView {
	const mesh = new Mesh('Window glint', scene);
	const data = new VertexData();
	data.positions = [-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0];
	data.indices = [0, 1, 2, 0, 2, 3];
	data.applyToMesh(mesh, false);
	const material = new ShaderMaterial(
		'Window glint',
		scene,
		{ vertexSource: VERTEX, fragmentSource: FRAGMENT },
		{
			attributes: ['position'],
			uniforms: ['world', 'viewProjection', 'right', 'up', 'rim', 'core', 'rays'],
			needAlphaBlending: true
		}
	);
	material.alphaMode = Constants.ALPHA_ADD;
	material.disableDepthWrite = true;
	material.backFaceCulling = false;
	material.setVector3('rim', new Vector3(...WINDOW_GLINT.rim));
	material.setVector3('core', new Vector3(...WINDOW_GLINT.core));
	mesh.material = material;
	mesh.renderingGroupId = WORLD_GROUP;
	mesh.isPickable = false;
	mesh.alwaysSelectAsActiveMesh = true;
	const buffer = new Float32Array(SLOTS * 16);
	mesh.thinInstanceSetBuffer('matrix', buffer, 16, false);
	mesh.thinInstanceCount = 0;
	mesh.setEnabled(false);
	// The dolls in their rooms, David's model as the pickups draw it (#576, #655).
	let dolls: PickupView | null = null;
	let time = 0;
	let disposed = false;
	return {
		warm() {
			dolls ??= createPickupView(scene, look, scaleOf);
		},
		frame(glints, shown, held, dtMs, eye, right, up, pixel) {
			if (disposed) return;
			time += dtMs;
			// This step's size share: dark (none drawn) between bursts.
			const share = WINDOW_GLINT.flash(time);
			const n = share > 0 ? Math.min(glints.length, SLOTS) : 0;
			for (let i = 0; i < n; i++) {
				const g = glints[i]!;
				const d = Math.hypot(g.x - eye.x, g.y - eye.y, g.z - eye.z);
				// Half its peak size across (times its scale), never under `minPx` on screen, then the step's share.
				const k = g.scale ?? 1;
				const half = Math.max(
					(WINDOW_GLINT.size / 2) * k,
					(WINDOW_GLINT.minPx / 2) * k * pixel * d
				);
				instanceMatrix(buffer, i, g.x, g.y, g.z, 0, half * share);
			}
			mesh.thinInstanceCount = n;
			mesh.setEnabled(n > 0);
			if (n > 0) {
				mesh.thinInstanceBufferUpdated('matrix');
				material.setVector3('right', right);
				material.setVector3('up', up);
				material.setFloat('rays', share >= 1 ? 1 : 0);
			}
			const list: Pickup[] = [...shown];
			// In the fist (#1483's cut): the doll rides out with the hand.
			if (held)
				list.push({
					// Keyed by where it is: the pickups' view re-places a doll only when its key changes.
					id: `held@${held.x.toFixed(2)},${held.y.toFixed(2)},${held.z.toFixed(2)}`,
					kind: 'crystal',
					building: -1,
					floor: 0,
					x: held.x,
					y: held.y - PICKUP_LOOK.hover - 0.3,
					z: held.z
				});
			if (list.length || dolls) {
				dolls ??= createPickupView(scene, look, scaleOf);
				// No more than the pickups' view has slots for (#1822: rooftop dolls join the window ones).
				dolls.frame(list.slice(0, PICKUP_SLOTS), dtMs, eye, right, up);
			}
		},
		stats() {
			const own = mesh.isEnabled()
				? { drawCalls: 1, triangles: 2 * mesh.thinInstanceCount }
				: { drawCalls: 0, triangles: 0 };
			const kit = dolls?.stats() ?? { drawCalls: 0, triangles: 0 };
			return {
				drawCalls: own.drawCalls + kit.drawCalls,
				triangles: own.triangles + kit.triangles
			};
		},
		dispose() {
			disposed = true;
			dolls?.dispose();
			mesh.dispose();
			material.dispose();
		}
	};
}
