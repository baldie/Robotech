/**
 * The sandstorm at the edge of the Earth town's world, drawn (#2899; what it
 * does is core/earth/storm's):
 *
 * - **From town, nothing** (#3445; David, 2026-12-27: "Yes, replace the wall"):
 *   the sand runs into the horizon (./stormEdge). For an eye near the edge the
 *   dust climbs the sky ahead of it, told to the shaders here.
 * - **The yard's** (#2905), beyond the mesa, where the ground ends close by: one
 *   ring of dust round it, behind everything, in the flat tones of the sky's
 *   clouds, its banks drifting. Drawn only for an eye that is there.
 * - **The air** (./stormAir): from its edge in, everything the town hazes is
 *   hazed closer and closer, in the dust's colour. No layers of anything: it is
 *   the haze the town's shaders work out already, with other numbers, so it
 *   costs a phone nothing.
 * - **The veil**: one see-through sheet of blown dust before the eye, on only
 *   inside, which ends by hiding everything. It is what the turn happens behind,
 *   so it is the same on every device; a weak one draws fewer banks.
 *
 * Render only reads: it is told where the eye is. Taste call (colour-lighting):
 * a guess, not yet seen by David (Taste.md).
 */
import { Constants } from '@babylonjs/core/Engines/constants';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { Color4 } from '@babylonjs/core/Maths/math.color';
import { Vector3, Vector4 } from '@babylonjs/core/Maths/math.vector';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Scene } from '@babylonjs/core/scene';
import { RINGS } from '../../core/earth/land';
import { atYard, YARD, YARD_MIDDLE } from '../../core/earth/passage';
import { pickStorm, STORM, stormDepth, stormWind, weather } from '../../core/earth/storm';
import { cityLookOf } from '../city/haze';
import { hazePluginOf, type HazeAir } from '../city/hazePlugin';
import { BACKDROP_GROUP, CAR_GROUP, DAY_SKY } from '../groups';
import { noShadow } from '../shadowPolicy';
import { STORM_TALL, stormAir } from './stormAir';
import { DUST, risen, type V3, type V4 } from './stormEdge';

const v3 = (c: V3) => `vec3(${c.map((n) => n.toFixed(3)).join(', ')})`;

const NOISE = /* glsl */ `
float hash(vec2 p) {
	vec3 q = fract(vec3(p.xyx) * 0.1031);
	q += dot(q, q.yzx + 33.33);
	return fract((q.x + q.y) * q.z);
}
float noise(vec2 p) {
	vec2 i = floor(p);
	vec2 f = p - i;
	f = f * f * (3.0 - 2.0 * f);
	return mix(
		mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
		mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
		f.y
	);
}`;

const WALL_VERTEX = /* glsl */ `
precision highp float;
attribute vec3 position;
attribute vec2 uv;
uniform mat4 worldViewProjection;
varying vec3 vPos;
varying vec2 vUV;
void main() {
	vPos = position;
	vUV = uv;
	gl_Position = worldViewProjection * vec4(position, 1.0);
}`;

const WALL_FRAGMENT = /* glsl */ `
precision highp float;
varying vec3 vPos;
varying vec2 vUV;
uniform vec3 eye;
uniform vec3 sun;
uniform float clock;
uniform vec3 haze;
uniform vec3 hazeRange;
uniform float dust;
float hash(vec2 p) {
	vec3 q = fract(vec3(p.xyx) * 0.1031);
	q += dot(q, q.yzx + 33.33);
	return fract((q.x + q.y) * q.z);
}
// Round heads of dust side by side, 0 where two meet to 1: 'count' of them once round, so there is no seam.
float heads(float x, float count, float row) {
	float i = floor(x);
	float f = 2.0 * (x - i) - 1.0;
	float r = hash(vec2(mod(i, count), row));
	// Leaning the way it blows, no two as tall.
	f = clamp(f + 0.35 * (r - 0.3) * (1.0 - f * f), -1.0, 1.0);
	return (0.25 + 0.75 * r) * sqrt(max(1.0 - f * f, 0.0));
}
void main() {
	float turn = 6.2831853 * vUV.x;
	// Long swells along the crest: whole numbers of them.
	float swell = 0.5 + 0.2 * sin(3.0 * turn + 1.0 + clock * 0.01) + 0.17 * sin(7.0 * turn + 4.0) + 0.13 * sin(17.0 * turn - clock * 0.015);
	float toSun = dot(normalize(vPos.xz), normalize(sun.xz));
	float soft = 1.5 + fwidth(vPos.y) * 1.2;
	vec3 c = ${v3(DUST.thick)};
	float a = 0.0;
	// Bank before bank, each lower and nearer, drawn over the last: lit along its heads, fading into dust under them.
	for (int k = 0; k < BANKS; k++) {
		float row = float(k);
		float back = 1.0 - row / float(BANKS);
		float count = 17.0 + 8.0 * row;
		float blown = clock * (0.004 + 0.002 * row);
		float x = vUV.x * count + blown;
		// Two runs of heads, the one in the gaps of the other, and small ones riding both.
		float big = max(heads(x, count, row), 0.9 * heads(x * 2.0 + 0.5, count * 2.0, row + 5.0));
		float small = max(heads(x * 5.0 + blown * 3.0, count * 5.0, row + 9.0), 0.8 * heads(x * 8.0 + 0.5, count * 8.0, row + 13.0));
		float top = ${STORM_TALL.toFixed(1)} * (back * (0.4 + 0.3 * swell) + 0.2 * big + 0.06 * small);
		float under = top - vPos.y;
		float on = smoothstep(-soft, soft, under);
		// The side the sun is behind is duller, but for its very crest.
		float lit = (1.0 - smoothstep(0.0, 46.0, under)) * (0.62 - 0.26 * toSun);
		vec3 bank = mix(${v3(DUST.shade)}, ${v3(DUST.thick)}, 0.62 + 0.25 * back + 0.3 * smoothstep(30.0, 90.0, under));
		bank = mix(bank, ${v3(DUST.lit)}, lit);
		c = mix(c, bank, on);
		a = max(a, on);
	}
	if (a <= 0.0) discard;
	// Its foot is all one dust, as the sand before it is.
	c = mix(${v3(DUST.thick)}, c, smoothstep(2.0, 60.0, vPos.y));
	// From inside, lost in the dust as everything is; from the town, plain to see through the haze.
	float d = length(vPos - eye);
	c = mix(c, haze, dust * smoothstep(hazeRange.x, hazeRange.y, d));
	gl_FragColor = vec4(c, a);
}`;

const VEIL_VERTEX = /* glsl */ `
precision highp float;
attribute vec3 position;
varying vec2 vAt;
void main() {
	vAt = position.xy;
	gl_Position = vec4(position.xy, 0.5, 1.0);
}`;

const VEIL_FRAGMENT = /* glsl */ `
precision highp float;
varying vec2 vAt;
uniform float clock;
uniform float dust;
uniform float veil;
uniform float aspect;
${NOISE}
void main() {
	// Blown across the view, in long low streaks. By the screen alone, so nothing here shows which way one looks.
	vec2 p = vec2(vAt.x * aspect, vAt.y + 0.12 * sin(vAt.x * 1.7 + clock * 0.6));
	float gust = noise(p * vec2(1.1, 5.0) + vec2(-clock * 3.4, clock * 0.3));
#ifndef PLAIN
	gust = 0.62 * gust + 0.38 * noise(p * vec2(3.1, 17.0) + vec2(-clock * 8.0, 9.0));
#endif
	vec3 c = mix(${v3(DUST.shade)}, ${v3(DUST.lit)}, 0.38 + 0.4 * smoothstep(0.25, 0.8, gust));
	float a = max(veil, dust * 0.42 * smoothstep(0.45, 0.85, gust) * (1.0 - 0.5 * veil));
	gl_FragColor = vec4(mix(${v3(DUST.thick)}, c, 0.7), a);
}`;

export interface StormView {
	/** The yard's ring of it. */
	readonly wall: Mesh | null;
	readonly veil: Mesh | null;
	/** Whether the eye is in the thick of it, and how hard the wind blows there, 0-1. */
	readonly thick: boolean;
	readonly wind: number;
	/**
	 * Every frame, before it is drawn: the eye that draws it, and how long since the last. `clear`: how
	 * many times as far one sees through the town's own haze, from up in the air (#4473).
	 */
	frame(eye: { readonly x: number; readonly z: number }, dtMs: number, clear?: number): void;
}

/** The ring it stands on, made as the land's rings are (core/earth/land `outwards`): the yard's is this made smaller. */
function ring(arcs: number): { x: number; z: number }[] {
	const out: { x: number; z: number }[] = [];
	for (const side of [1, -1])
		for (let k = 0; k <= arcs; k++) {
			// The +x end from +z round to -z, then the -x end back.
			const a = (k / arcs) * Math.PI;
			out.push({
				x: side * (RINGS.spine + Math.sin(a) * STORM.wall),
				z: side * Math.cos(a) * STORM.wall
			});
		}
	return out;
}

function wallMesh(scene: Scene, arcs: number): Mesh {
	const at = ring(arcs);
	const positions: number[] = [];
	const steps = at.map((p, k) => {
		const q = at[(k + 1) % at.length]!;
		return Math.hypot(q.x - p.x, q.z - p.z);
	});
	const round = steps.reduce((d, n) => d + n, 0);
	const uvs: number[] = [];
	const indices: number[] = [];
	let along = 0;
	for (let k = 0; k <= at.length; k++) {
		const p = at[k % at.length]!;
		if (k) along += steps[k - 1]! / round;
		// A little under the ground, so its foot is never a line on the sand.
		positions.push(p.x, -4, p.z, p.x, STORM_TALL, p.z);
		uvs.push(along, 0, along, 1);
		if (k) indices.push(2 * k - 2, 2 * k - 1, 2 * k, 2 * k, 2 * k - 1, 2 * k + 1);
	}
	const mesh = new Mesh('sandstorm', scene);
	const data = new VertexData();
	Object.assign(data, { positions, uvs, indices });
	data.applyToMesh(mesh);
	return mesh;
}

/** Null with `?sandstorm=off`. */
export function createStormView(scene: Scene, lowPower: boolean): StormView;
export function createStormView(scene: Scene, lowPower: boolean, search: string): StormView | null;
export function createStormView(scene: Scene, lowPower: boolean, search = ''): StormView | null {
	if (!pickStorm(search)) return null;
	const look = cityLookOf(scene);
	const defines = lowPower ? ['#define PLAIN', '#define BANKS 2'] : ['#define BANKS 3'];
	const airNames = ['haze', 'hazeRange', 'dust'];

	const wallMat = new ShaderMaterial(
		'sandstorm',
		scene,
		{ vertexSource: WALL_VERTEX, fragmentSource: WALL_FRAGMENT },
		{
			attributes: ['position', 'uv'],
			uniforms: ['worldViewProjection', 'eye', 'sun', 'clock', ...airNames],
			defines,
			needAlphaBlending: true
		}
	);
	wallMat.backFaceCulling = false;
	wallMat.disableDepthWrite = true;
	wallMat.setVector3('sun', new Vector3(...look.key));
	const wall = wallMesh(scene, lowPower ? 24 : 48);
	wall.material = wallMat;
	wall.alwaysSelectAsActiveMesh = true;
	wall.renderingGroupId = BACKDROP_GROUP;
	wall.isPickable = false;
	// Round the yard's middle, and low: it stands near.
	const small = YARD.storm / STORM.wall;
	wall.scaling.set(small, 0.42, small);
	wall.position.set(YARD_MIDDLE.x, 0, YARD_MIDDLE.z);
	wall.freezeWorldMatrix();
	wall.setEnabled(false);
	noShadow([wall], 'sky');

	const veilMat = new ShaderMaterial(
		'sandstorm veil',
		scene,
		{ vertexSource: VEIL_VERTEX, fragmentSource: VEIL_FRAGMENT },
		{
			attributes: ['position'],
			uniforms: ['clock', 'dust', 'veil', 'aspect'],
			defines,
			needAlphaBlending: true
		}
	);
	veilMat.backFaceCulling = false;
	veilMat.disableDepthWrite = true;
	veilMat.depthFunction = Constants.ALWAYS;
	const veil = new Mesh('sandstorm veil', scene);
	const sheet = new VertexData();
	// One triangle over the whole screen.
	Object.assign(sheet, { positions: [-1, -1, 0, 3, -1, 0, -1, 3, 0], indices: [0, 1, 2] });
	sheet.applyToMesh(veil);
	veil.material = veilMat;
	veil.alwaysSelectAsActiveMesh = true;
	// Over all the world draws, whatever it is.
	veil.renderingGroupId = CAR_GROUP;
	veil.alphaIndex = Number.MAX_SAFE_INTEGER;
	veil.isPickable = false;
	noShadow([veil], 'vfx');
	veil.setEnabled(false);

	const haze = new Vector3(...look.haze);
	const range = new Vector3(...look.hazeRange);
	const sky = new Vector4(...DUST.thick, 0);
	const at = new Vector3();
	/** `stormRise` (./stormEdge). */
	const rise = new Vector4(0, 0, 0, 0);
	let inside = false;
	/** Whether the last frame's air was anything but the town's own. */
	let other = false;
	let seconds = 0;

	/** Gives the air as it is to everything that hazes, what was made since the last frame too. */
	function breathe(air: HazeAir) {
		for (const m of scene.materials) {
			if (m instanceof ShaderMaterial) {
				const { uniforms } = m.options;
				if (uniforms.includes('hazeRange')) m.setVector3('hazeRange', range);
				if (uniforms.includes('haze')) m.setVector3('haze', haze);
				if (uniforms.includes('stormRise')) m.setVector4('stormRise', rise);
			} else {
				const plugin = hazePluginOf(m);
				if (plugin) plugin.look = air;
			}
		}
	}
	const skyMat = () => scene.getMeshByName(DAY_SKY)?.material as ShaderMaterial | undefined;

	let [thick, wind] = [false, 0];
	const view: StormView = {
		wall,
		veil,
		get thick() {
			return thick;
		},
		get wind() {
			return wind;
		},
		frame(eye, dtMs, clear = 1) {
			seconds += Math.min(dtMs, 250) / 1000;
			wallMat.setFloat('clock', seconds);
			const camera = scene.activeCamera;
			const yard = atYard(eye.x, eye.z);
			wall.setEnabled(yard);
			at.set(eye.x, camera ? camera.globalPosition.y : 0, eye.z);
			wallMat.setVector3('eye', at);
			const [near, far, most] = look.hazeRange;
			const now = stormAir(eye.x, eye.z, [near * clear, far * clear, most]);
			thick = stormDepth(eye.x, eye.z) > 0.5;
			wind = stormWind(eye.x, eye.z);
			const was = other;
			inside = now.dust > 0;
			const up = yard ? 0 : risen(weather(eye.x, eye.z));
			other = inside || yard || up > 0 || clear > 1;
			// Out in the clear, and the last frame too: nothing to change.
			if (!other && !was) return;
			const off = Math.hypot(eye.x, eye.z) || 1;
			const rises: V4 = [eye.x / off, eye.z / off, up, yard ? 1 : 0];
			rise.set(...rises);
			const colour = look.haze.map((h, i) => h + (DUST.thick[i]! - h) * now.dust);
			const tint: V3 = [colour[0]!, colour[1]!, colour[2]!];
			haze.set(...tint);
			range.set(...now.range);
			breathe(other ? { haze: tint, hazeRange: now.range, rise: rises } : look);
			wallMat.setFloat('dust', now.dust);
			sky.w = now.dust;
			skyMat()?.setVector4('storm', sky);
			scene.clearColor = new Color4(...tint, 1);
			veil.setEnabled(inside);
			if (!inside) return;
			const engine = scene.getEngine();
			veilMat.setFloat('clock', seconds % 600);
			veilMat.setFloat('dust', now.dust);
			veilMat.setFloat('veil', now.veil);
			veilMat.setFloat('aspect', engine.getRenderWidth() / Math.max(1, engine.getRenderHeight()));
		}
	};
	wallMat.setFloat('dust', 0);
	wallMat.setVector3('haze', haze);
	wallMat.setVector3('hazeRange', range);
	view.frame({ x: 0, z: 0 }, 0);
	return view;
}
