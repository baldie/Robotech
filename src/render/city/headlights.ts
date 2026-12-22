// A driven car's headlights in the road tunnel (#2461): their light on the
// pavement and the lane markings ahead, following the car as it moves and
// turns. Only where the roof keeps the sun off (core/city/covered): on a sunlit
// street a headlight adds nothing to see.
//
// Its own flat patches laid on the road, not a term in the city's shader: that
// runs for every pixel of the street on every device, this for a few metres of
// one road while somebody drives down it. Two patches a car (the road, and the
// raised walkways, each keeping to its own level by where a pixel lies), one
// draw call for them all, no light, no texture and no pass; hidden, so
// nothing at all, with no car driven in the tunnel. Added to what is under it,
// so the asphalt's grain and the paint stay as they are, only brighter.
//
// The two beams meet in a few hard steps, as every light in the city is drawn.
// Taste call (colour-lighting): every number is a guess (Taste.md).
import { Constants } from '@babylonjs/core/Engines/constants';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { Vector2, Vector3, Vector4 } from '@babylonjs/core/Maths/math';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Scene } from '@babylonjs/core/scene';
import { TUNNEL, type Tunnel } from '../../core/city/tunnel';
import { coplanar } from '../coplanar';
import { WORLD_GROUP } from '../groups';
import { noShadow } from '../shadowPolicy';
import { HAZE_UNIFORMS, setHaze } from './haze';
import type { CityLook } from './looks';

export const HEADLIGHTS = {
	/** How far ahead of the nose the light reaches, and how far out to each side at most (m). */
	reach: 22,
	side: 7.5,
	/** Each lamp out from the car's middle, as a share of its half-width. */
	lamp: 0.72,
	/** A beam's half-width at the lamp (m), and how much wider it is each metre on. */
	mouth: 0.45,
	spread: 0.24,
	/** Warm white, and how much of it lands on the road at the brightest: under the bloom's threshold on white paint. */
	colour: [1, 0.93, 0.74],
	strength: 0.3
} as const;

/** The most cars lit at once: a room's players (#1527). */
export const MAX_LIT = 8;
/** Metres the light lies over its ground: over the lane paint's own lift. */
const LIFT = 0.02;
/** Corners a car: two patches of four. */
const CORNERS = 8;

/** A car with its headlights on: where it is drawn, and its half-sizes. */
export interface LitCar {
	readonly x: number;
	readonly y: number;
	readonly z: number;
	readonly heading: number;
	readonly hw: number;
	readonly hd: number;
}

/** Whether a car's light falls on any of the tunnel's covered road: down in it, and its patch reaching under the roof. */
export function lightsTunnel(t: Tunnel, car: LitCar): boolean {
	const far = car.hd + HEADLIGHTS.reach;
	return (
		// Down on the ramps' lower half or the road: never the street over the tunnel.
		car.y < t.road / 2 &&
		car.z > t.z0 &&
		car.z < t.z1 &&
		car.x > t.mouths[0].portal - far &&
		car.x < t.mouths[1].portal + far
	);
}

/**
 * The light's patch on the ground for a car: its corners, near left, near
 * right, far right, far left, with where each is from the middle of the nose
 * (`across` to the right, `ahead`), metres.
 */
export function lightPatch(car: LitCar): { x: number; z: number; across: number; ahead: number }[] {
	const { reach, side } = HEADLIGHTS;
	// The car's right is (cos, -sin), its nose (sin, cos) (core/drive carDistance).
	const c = Math.cos(car.heading),
		s = Math.sin(car.heading);
	return (
		[
			[-side, 0],
			[side, 0],
			[side, reach],
			[-side, reach]
		] as const
	).map(([across, ahead]) => ({
		x: car.x + c * across + s * (car.hd + ahead),
		z: car.z - s * across + c * (car.hd + ahead),
		across,
		ahead
	}));
}

const VERTEX = /* glsl */ `
precision highp float;
attribute vec3 position;
attribute vec4 beam;
uniform mat4 viewProjection;
varying vec3 vPos;
varying vec4 vBeam;
void main() {
	vPos = position;
	vBeam = beam;
	gl_Position = viewProjection * vec4(position, 1.0);
}`;

const f = (n: number) => n.toFixed(3);

const FRAGMENT = /* glsl */ `
#extension GL_OES_standard_derivatives : enable
precision highp float;
varying vec3 vPos;
// x across and y ahead of the nose (m), z the lamps' offset, w 1 on the walkways' patch.
varying vec4 vBeam;
uniform vec3 eye;
uniform vec3 hazeRange;
uniform vec3 colour;
// The covered road: x from and to the portals.
uniform vec2 portals;
// Its walls (x, y) and the walkways' edges (z, w) across z.
uniform vec4 walls;
float beam(float u, float v) {
	float a = abs(u) / (${f(HEADLIGHTS.mouth)} + ${f(HEADLIGHTS.spread)} * v);
	return max(1.0 - a * a, 0.0);
}
float level(float light, float at, float px) {
	return clamp((light - at) / px + 0.5, 0.0, 1.0);
}
void main() {
	float v = max(vBeam.y, 0.0);
	float along = clamp(1.0 - v / ${f(HEADLIGHTS.reach)}, 0.0, 1.0);
	float light = (beam(vBeam.x - vBeam.z, v) + beam(vBeam.x + vBeam.z, v)) * 0.5 * along;
	float px = max(fwidth(light), 1e-4);
	float onWalk = step(vPos.z, walls.z) + step(walls.w, vPos.z);
	bool mine = vPos.x > portals.x && vPos.x < portals.y && vPos.z > walls.x && vPos.z < walls.y
		&& abs(onWalk - vBeam.w) < 0.5;
	if (!mine || light < 0.01) discard;
	// Three cel steps, each edge antialiased.
	float a = 0.36 * level(light, 0.05, px) + 0.32 * level(light, 0.2, px) + 0.32 * level(light, 0.42, px);
	a *= 1.0 - smoothstep(hazeRange.x, hazeRange.y, length(vPos - eye)) * hazeRange.z;
	gl_FragColor = vec4(colour, a * ${f(HEADLIGHTS.strength)});
}`;

export interface HeadlightsView {
	readonly mesh: Mesh;
	/** This frame's cars with their headlights on: those not in the tunnel light nothing. */
	frame(cars: readonly LitCar[]): void;
	dispose(): void;
}

export function createHeadlights(scene: Scene, tunnel: Tunnel, look: CityLook): HeadlightsView {
	const positions = new Float32Array(MAX_LIT * CORNERS * 3);
	const beams = new Float32Array(MAX_LIT * CORNERS * 4);
	const indices: number[] = [];
	for (let o = 0; o < MAX_LIT * CORNERS; o += 4) indices.push(o, o + 1, o + 2, o, o + 2, o + 3);
	const mesh = new Mesh('Headlights', scene);
	const data = new VertexData();
	data.positions = positions;
	data.indices = indices;
	data.applyToMesh(mesh, true);
	mesh.setVerticesBuffer(new VertexBuffer(scene.getEngine(), beams, 'beam', true, false, 4));
	const mat = new ShaderMaterial(
		'Headlights',
		scene,
		{ vertexSource: VERTEX, fragmentSource: FRAGMENT },
		{
			attributes: ['position', 'beam'],
			uniforms: ['viewProjection', 'eye', ...HAZE_UNIFORMS, 'colour', 'portals', 'walls'],
			needAlphaBlending: true
		}
	);
	mat.alphaMode = Constants.ALPHA_ADD;
	mat.backFaceCulling = false;
	mat.disableDepthWrite = true;
	mat.setVector3('colour', new Vector3(...HEADLIGHTS.colour));
	mat.setVector2('portals', new Vector2(tunnel.mouths[0].portal, tunnel.mouths[1].portal));
	const walk = TUNNEL.walkway;
	mat.setVector4('walls', new Vector4(tunnel.z0, tunnel.z1, tunnel.z0 + walk, tunnel.z1 - walk));
	setHaze(mat, look);
	coplanar(mat, 'headlight');
	const eye = new Vector3();
	const follow = scene.onBeforeRenderObservable.add(() => {
		const camera = scene.activeCamera;
		if (camera && mesh.isEnabled()) mat.setVector3('eye', eye.copyFrom(camera.globalPosition));
	});
	mesh.material = mat;
	mesh.renderingGroupId = WORLD_GROUP;
	mesh.isPickable = false;
	// On the ground: under every other blended thing (glass, smoke).
	mesh.alphaIndex = 0;
	mesh.alwaysSelectAsActiveMesh = true;
	mesh.doNotSyncBoundingInfo = true;
	mesh.freezeWorldMatrix();
	// Light on the ground: nothing to cast (#1650).
	noShadow([mesh], 'vfx');
	mesh.setEnabled(false);
	return {
		mesh,
		frame(cars) {
			let n = 0;
			for (const car of cars) {
				if (n === MAX_LIT || !lightsTunnel(tunnel, car)) continue;
				const patch = lightPatch(car);
				for (const raised of [0, 1])
					patch.forEach((p, k) => {
						const v = (n * 2 + raised) * 4 + k;
						positions.set([p.x, tunnel.road + raised * TUNNEL.walkwayRise + LIFT, p.z], v * 3);
						beams.set([p.across, p.ahead, car.hw * HEADLIGHTS.lamp, raised], v * 4);
					});
				n++;
			}
			mesh.setEnabled(n > 0);
			if (!n) return;
			// The slots no car has: no area, nothing drawn.
			positions.fill(0, n * CORNERS * 3);
			mesh.updateVerticesData('position', positions);
			mesh.getVertexBuffer('beam')!.update(beams);
		},
		dispose() {
			scene.onBeforeRenderObservable.remove(follow);
			mesh.dispose();
			mat.dispose();
		}
	};
}
