// The red warning lights on the tallest towers (#337): masts and corners, a
// slow steady blink, a Veritech's reminder that the city has an air lane.
// One mesh of camera-facing discs, two triangles each, drawn unhazed so they
// show through the distance. A light is a real lamp's size up close and shrinks
// with range like the windows around it, down to a floor of a pixel or so, so
// a far one stays a pinprick and never grows to the size of a window (David,
// 2026-12-09). Nothing else in the city moves in time but the tram, so
// the blink is a uniform on the frame clock, not geometry.
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Vector3 } from '@babylonjs/core/Maths/math';
import type { Scene } from '@babylonjs/core/scene';
import { WORLD_GROUP } from '../groups';
import type { Beacon } from './build';
import { noShadow } from '../shadowPolicy';

/** Seconds from one blink to the next: slow, like a real obstruction light. */
export const BLINK_PERIOD = 3.2;
/** A light's radius in metres: a lamp, well under a window's width. */
export const BEACON_RADIUS = 0.45;
/** The smallest a light draws, as a radius in screen pixels. */
export const BEACON_MIN_PIXELS = 1.2;

/**
 * A light's radius in metres at a view depth, as the shader computes it: its
 * own size, or wider when that would fall under the pixel floor. `p11` is the
 * projection's [1][1] term and `viewHeight` the render height in pixels.
 */
export function beaconRadius(depth: number, viewHeight: number, p11: number): number {
	return Math.max(BEACON_RADIUS, (BEACON_MIN_PIXELS * 2 * depth) / (viewHeight * p11));
}

export const BEACON_VERTEX = /* glsl */ `
precision highp float;
attribute vec3 position;
attribute vec2 uv;
attribute vec4 color;
uniform mat4 view;
uniform mat4 viewProjection;
uniform mat4 projection;
uniform float viewHeight;
varying vec2 vDisc;
varying float vPhase;
void main() {
	vec3 right = vec3(view[0][0], view[1][0], view[2][0]);
	vec3 up = vec3(view[0][1], view[1][1], view[2][1]);
	float depth = max((viewProjection * vec4(position, 1.0)).w, 0.01);
	float r = max(${BEACON_RADIUS.toFixed(2)}, ${(BEACON_MIN_PIXELS * 2).toFixed(2)} * depth / (max(viewHeight, 1.0) * projection[1][1]));
	vec3 p = position + (right * uv.x + up * uv.y) * r;
	vDisc = uv;
	vPhase = color.r;
	gl_Position = viewProjection * vec4(p, 1.0);
}`;

export const BEACON_FRAGMENT = /* glsl */ `
precision highp float;
varying vec2 vDisc;
varying float vPhase;
uniform float time;
void main() {
	float d = length(vDisc);
	if (d > 1.0) discard;
	// On for about two thirds of the beat, fading in and out, never quite dark.
	float on = smoothstep(-0.35, 0.25, sin(6.2831853 * (time / ${BLINK_PERIOD.toFixed(1)} + vPhase)));
	float glow = mix(0.3, 1.0, on);
	vec3 red = vec3(1.0, 0.2, 0.16);
	vec3 core = mix(red, vec3(1.0, 0.86, 0.8), smoothstep(0.55, 0.0, d) * on);
	gl_FragColor = vec4(core * glow, 1.0);
}`;

export interface BeaconView {
	readonly mesh: Mesh;
	/** Seconds since the city came up. */
	setTime(seconds: number): void;
	setEye(eye: Vector3): void;
}

export function createBeacons(scene: Scene, beacons: readonly Beacon[]): BeaconView | null {
	if (!beacons.length) return null;
	const positions: number[] = [];
	const uvs: number[] = [];
	const colors: number[] = [];
	const indices: number[] = [];
	beacons.forEach((b, i) => {
		for (const [u, v] of [
			[-1, -1],
			[1, -1],
			[1, 1],
			[-1, 1]
		] as const) {
			positions.push(b.x, b.y, b.z);
			uvs.push(u, v);
			colors.push(b.phase, 0, 0, 1);
		}
		const s = i * 4;
		indices.push(s, s + 1, s + 2, s, s + 2, s + 3);
	});
	const mesh = new Mesh('City beacons', scene);
	// Blinking lamps on the roofs, a lit quad each: light, not a solid (#1650).
	noShadow([mesh], 'vfx');
	const data = new VertexData();
	data.positions = positions;
	data.uvs = uvs;
	data.colors = colors;
	data.indices = indices;
	data.applyToMesh(mesh, false);
	mesh.geometry?.clearCachedData();
	mesh.renderingGroupId = WORLD_GROUP;
	mesh.isPickable = false;
	mesh.freezeWorldMatrix();
	// A point's quad is wider than its bounds say: never cull them on the frustum.
	mesh.alwaysSelectAsActiveMesh = true;
	const m = new ShaderMaterial(
		'City beacons',
		scene,
		{ vertexSource: BEACON_VERTEX, fragmentSource: BEACON_FRAGMENT },
		{
			attributes: ['position', 'uv', 'color'],
			uniforms: ['view', 'viewProjection', 'projection', 'viewHeight', 'time']
		}
	);
	m.backFaceCulling = false;
	m.setFloat('time', 0);
	m.setFloat('viewHeight', scene.getEngine().getRenderHeight());
	mesh.material = m;
	return {
		mesh,
		setTime: (seconds) => m.setFloat('time', seconds),
		// The eye moves every frame; so may the canvas, so the floor follows its height.
		setEye: () => m.setFloat('viewHeight', scene.getEngine().getRenderHeight())
	};
}
