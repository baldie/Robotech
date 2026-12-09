// The red warning lights on the tallest towers (#337): masts and corners, a
// slow steady blink, a Veritech's reminder that the city has an air lane.
// One mesh of camera-facing discs, two triangles each, drawn unhazed so they
// show through the distance, and widened with range so a far one is still a
// few pixels across. Nothing else in the city moves in time but the tram, so
// the blink is a uniform on the frame clock, not geometry.
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Vector3 } from '@babylonjs/core/Maths/math';
import type { Scene } from '@babylonjs/core/scene';
import { WORLD_GROUP } from '../groups';
import type { Beacon } from './build';

/** Seconds from one blink to the next: slow, like a real obstruction light. */
export const BLINK_PERIOD = 3.2;
/** A light's radius: at least this many metres, and this share of its range. */
const MIN_RADIUS = 0.8;
const RANGE_RADIUS = 0.0032;

export const BEACON_VERTEX = /* glsl */ `
precision highp float;
attribute vec3 position;
attribute vec2 uv;
attribute vec4 color;
uniform mat4 view;
uniform mat4 viewProjection;
uniform vec3 eye;
varying vec2 vDisc;
varying float vPhase;
void main() {
	vec3 right = vec3(view[0][0], view[1][0], view[2][0]);
	vec3 up = vec3(view[0][1], view[1][1], view[2][1]);
	float r = max(${MIN_RADIUS.toFixed(2)}, length(position - eye) * ${RANGE_RADIUS});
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
			uniforms: ['view', 'viewProjection', 'eye', 'time']
		}
	);
	m.backFaceCulling = false;
	m.setFloat('time', 0);
	mesh.material = m;
	return {
		mesh,
		setTime: (seconds) => m.setFloat('time', seconds),
		setEye: (eye) => m.setVector3('eye', eye)
	};
}
