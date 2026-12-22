// The red warning lights on the tallest towers (#337): masts and corners, a
// slow steady blink, a Veritech's reminder that the city has an air lane.
// One mesh of camera-facing discs, two triangles each, drawn unhazed so they
// show through the distance. A light is a real lamp's size up close and shrinks
// with range like the windows around it, down to a floor of a pixel or so, so
// a far one stays a pinprick and never grows to the size of a window (David,
// 2026-12-09). Nothing else in the city moves in time but the tram, so
// the blink is a uniform on the frame clock, not geometry.
//
// The U.N. Spacy depots' masts (#1617) carry the one blue light in the city,
// drawn the same way (render/city/depotView builds their own mesh, so a fallen
// depot's goes with it): a little bigger, and never under a few pixels, the
// light the pilot heads for from anywhere.
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { LAMP_WARM, WINDOW_TONES } from './cityLights';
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
export function beaconRadius(
	depth: number,
	viewHeight: number,
	p11: number,
	scale = 1,
	floor = 1
): number {
	return Math.max(
		BEACON_RADIUS * scale,
		(BEACON_MIN_PIXELS * floor * 2 * depth) / (viewHeight * p11)
	);
}

/** A depot's blue light (#1617): this many times a red one's size, and its pixel floor this many times theirs. */
export const BLUE_SCALE = 2.2;
export const BLUE_FLOOR = 3;
/** City lights' amber roof lights (#2443), the same two against the red ones. */
export const AMBER_SCALE = 1.4;
export const AMBER_FLOOR = 2;

/**
 * During the break between waves (#2177, taste:colour-lighting guess): each
 * depot's blue beacon grows and brightens so it reads from anywhere in the
 * city, without becoming a light source over the streets.
 */
export const BLUE_BREAK_SCALE = 1.85;
export const BLUE_BREAK_FLOOR = 1.85;

/** Whether depot beacons brighten during the wave break (#2177): `?depotbeacon=off` (`view`) is the kill switch. */
export function pickBreakBeacon(search: string): boolean {
	return new URLSearchParams(search).get('depotbeacon') !== 'off';
}

/** The colours, as the shader mixes them: the red obstruction lights' and the depots' blue (#1617). */
export type BeaconColour = 'red' | 'blue';

export const BEACON_VERTEX = /* glsl */ `
precision highp float;
attribute vec3 position;
attribute vec2 uv;
attribute vec4 color;
uniform mat4 view;
uniform mat4 viewProjection;
uniform mat4 projection;
uniform float viewHeight;
uniform float boost;
varying vec2 vDisc;
varying float vPhase;
varying float vBlue;
varying float vAmber;
void main() {
	vec3 right = vec3(view[0][0], view[1][0], view[2][0]);
	vec3 up = vec3(view[0][1], view[1][1], view[2][1]);
	float depth = max((viewProjection * vec4(position, 1.0)).w, 0.01);
	// color.g: 1 for a depot's blue light (#1617), bigger and with a higher floor;
	// boost: 1 during the wave break (#2177), brighter and larger across the city.
	float br = color.g * boost;
	float scale = mix(1.0, ${BLUE_SCALE.toFixed(2)}, color.g) * mix(1.0, ${BLUE_BREAK_SCALE.toFixed(2)}, br) * mix(1.0, ${AMBER_SCALE.toFixed(2)}, color.b);
	float floorPx = mix(1.0, ${BLUE_FLOOR.toFixed(2)}, color.g) * mix(1.0, ${BLUE_BREAK_FLOOR.toFixed(2)}, br) * mix(1.0, ${AMBER_FLOOR.toFixed(2)}, color.b);
	float r = max(${BEACON_RADIUS.toFixed(2)} * scale, ${(BEACON_MIN_PIXELS * 2).toFixed(2)} * floorPx * depth / (max(viewHeight, 1.0) * projection[1][1]));
	vec3 p = position + (right * uv.x + up * uv.y) * r;
	vDisc = uv;
	vPhase = color.r;
	vBlue = color.g;
	vAmber = color.b;
	gl_Position = viewProjection * vec4(p, 1.0);
}`;

const vec3 = (c: readonly number[]) => `vec3(${c.map((v) => v.toFixed(3)).join(', ')})`;

export const BEACON_FRAGMENT = /* glsl */ `
precision highp float;
varying vec2 vDisc;
varying float vPhase;
varying float vBlue;
varying float vAmber;
uniform float time;
uniform float boost;
void main() {
	float d = length(vDisc);
	if (d > 1.0) discard;
	// On for about two thirds of the beat, fading in and out, never quite dark.
	float on = smoothstep(-0.35, 0.25, sin(6.2831853 * (time / ${BLINK_PERIOD.toFixed(1)} + vPhase)));
	float br = vBlue * boost;
	// A depot's blue (#1617) never dims below half: the light to find, not a warning.
	// During the break (#2177) it stays bright and pulses hotter.
	float glow = mix(mix(0.3, mix(0.55, 0.85, br), vBlue), mix(1.0, 1.25, br), on);
	vec3 lamp = mix(vec3(1.0, 0.2, 0.16), vec3(0.25, 0.6, 1.0), vBlue);
	vec3 hot = mix(vec3(1.0, 0.86, 0.8), vec3(0.82, 0.92, 1.0), vBlue);
	vec3 core = mix(lamp, hot, smoothstep(mix(0.55, 0.85, br), 0.0, d) * mix(on, 1.0, br * 0.6));
	// City lights' roof lights (#2443): amber, steady, hot in the middle.
	vec3 amber = mix(${vec3(WINDOW_TONES[0]!)}, ${vec3(LAMP_WARM)}, 1.0 - smoothstep(0.3, 0.9, d));
	gl_FragColor = vec4(mix(core * glow, amber, vAmber), 1.0);
}`;

export interface BeaconView {
	readonly mesh: Mesh;
	/** Seconds since the city came up. */
	setTime(seconds: number): void;
	setEye(eye: Vector3): void;
	/** 0 for normal, 1 during the break between waves (#2177). */
	setBoost(boost: number): void;
}

export function createBeacons(
	scene: Scene,
	beacons: readonly Beacon[],
	colour: BeaconColour = 'red',
	name = 'City beacons'
): BeaconView | null {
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
			colors.push(b.phase, colour === 'blue' ? 1 : 0, b.amber ? 1 : 0, 1);
		}
		const s = i * 4;
		indices.push(s, s + 1, s + 2, s, s + 2, s + 3);
	});
	const mesh = new Mesh(name, scene);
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
		name,
		scene,
		{ vertexSource: BEACON_VERTEX, fragmentSource: BEACON_FRAGMENT },
		{
			attributes: ['position', 'uv', 'color'],
			uniforms: ['view', 'viewProjection', 'projection', 'viewHeight', 'time', 'boost']
		}
	);
	m.backFaceCulling = false;
	m.setFloat('time', 0);
	m.setFloat('boost', 0);
	m.setFloat('viewHeight', scene.getEngine().getRenderHeight());
	mesh.material = m;
	return {
		mesh,
		setTime: (seconds) => m.setFloat('time', seconds),
		// The eye moves every frame; so may the canvas, so the floor follows its height.
		setEye: () => m.setFloat('viewHeight', scene.getEngine().getRenderHeight()),
		setBoost: (boost) => m.setFloat('boost', boost)
	};
}
