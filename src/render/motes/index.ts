// Speed motes (#154): dust around the camera that streams past as it flies.
// One mesh, one draw call: every mote is a quad whose seed the vertex shader
// wraps into the box centred on the eye (core/motes/field wrapAround), then
// stretches along the camera's motion. Nothing is allocated per frame.
import { Constants } from '@babylonjs/core/Engines/constants';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { Vector3, Vector4 } from '@babylonjs/core/Maths/math';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import type { Camera } from '@babylonjs/core/Cameras/camera';
import type { Scene } from '@babylonjs/core/scene';
import {
	createMoteMotion,
	cutMoteMotion,
	generateMotes,
	moteCount,
	speedFade,
	stepMoteMotion,
	type MoteSpec
} from '../../core/motes/field';
import { WORLD_GROUP } from '../groups';

export const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

/** The page's `prefers-reduced-motion`; false where it cannot be asked. */
export function prefersReducedMotion(): boolean {
	try {
		return globalThis.matchMedia?.(REDUCED_MOTION_QUERY).matches ?? false;
	} catch {
		return false;
	}
}

const vertex = /* glsl */ `
precision highp float;
attribute vec3 position;
attribute vec2 corner;
attribute float brightness;
uniform mat4 viewProjection;
uniform vec3 eye;
uniform vec3 velocity;
uniform vec4 fades;
uniform vec4 shape;
uniform vec2 pixel;
uniform float focal;
varying vec2 vAlong;
varying float vAcross;
varying float vRadius;
varying float vAlpha;
void main() {
	float box = shape.x;
	// wrapAround: the copy of this seed inside the box centred on the eye.
	vec3 rel = mod(position * box - eye + 0.5 * box, box) - 0.5 * box;
	vec3 world = eye + rel;
	float dist = length(rel);
	float fade = smoothstep(fades.x, fades.y, dist) * (1.0 - smoothstep(fades.z, fades.w, dist));
	vec4 head = viewProjection * vec4(world, 1.0);
	// Where the mote was, relative to the camera, one exposure ago: ahead along
	// the flight, since the camera has since flown past it.
	vec4 tail = viewProjection * vec4(world + velocity * shape.y, 1.0);
	const float minW = 0.5;
	if (head.w < minW || fade <= 0.0) {
		gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
		vAlong = vec2(0.0);
		vAcross = 0.0;
		vRadius = 1.0;
		vAlpha = 0.0;
		return;
	}
	// Keep the tail in front of the lens.
	if (tail.w < minW) tail = mix(head, tail, (head.w - minW) / (head.w - tail.w));
	vec2 hp = head.xy / head.w / pixel;
	vec2 tp = tail.xy / tail.w / pixel;
	vec2 d = hp - tp;
	float len = length(d);
	vec2 dir = len > 0.001 ? d / len : vec2(1.0, 0.0);
	vec2 across = vec2(-dir.y, dir.x);
	float r = max(shape.z, shape.w * focal / head.w / pixel.y);
	bool front = corner.x > 0.0;
	vec2 p = (front ? hp : tp) + dir * corner.x * r + across * corner.y * r;
	gl_Position = vec4(p * pixel, head.z / head.w, 1.0);
	vAlong = vec2(front ? len + r : -r, len);
	vAcross = corner.y * r;
	vRadius = r;
	// A streak spreads the same light along its length, so it dims as it grows.
	vAlpha = fade * brightness * sqrt(2.0 * r / (2.0 * r + len));
}`;

const fragment = /* glsl */ `
precision highp float;
uniform vec3 color;
uniform float level;
varying vec2 vAlong;
varying float vAcross;
varying float vRadius;
varying float vAlpha;
void main() {
	float len = vAlong.y;
	float dx = vAlong.x - clamp(vAlong.x, 0.0, len);
	float i = exp(-1.6 * (dx * dx + vAcross * vAcross) / (vRadius * vRadius));
	// Brightest at the head, where the mote is now.
	float trail = len > vRadius ? mix(0.35, 1.0, clamp(vAlong.x / len, 0.0, 1.0)) : 1.0;
	gl_FragColor = vec4(color * (i * trail * vAlpha * level), 1.0);
}`;

/**
 * After the sky (Number.MIN_SAFE_INTEGER) and before the distance-sorted
 * effects such as the plumes, which keep Babylon's default. Additive, so the
 * order changes nothing among the motes themselves.
 */
export const MOTES_ALPHA_INDEX = 0;

export interface Motes {
	readonly mesh: Mesh;
	/**
	 * Called once a game frame, before the scene draws, with the game's frame
	 * time (core/loop frameDelta: 0 while paused) and whether the camera cut
	 * this frame (a reset). The engine's own clock keeps running behind the
	 * menu, so the motes never read it.
	 */
	frame(dtMs: number, cut: boolean): void;
	/** Slipstream (#267): the streaks are this many times their length; 1 is as shipped. */
	stretch(by: number): void;
}

/** For `?motes=off`: the hook in main.ts stays the same. */
export const NO_MOTES: Pick<Motes, 'frame' | 'stretch'> = { frame() {}, stretch() {} };

export interface MotesOptions {
	readonly lowPower: boolean;
	/** Defaults to the page's `prefers-reduced-motion`. */
	readonly reducedMotion?: boolean;
}

/**
 * Builds the field and drives it from the camera every frame. Reduced motion
 * draws half the motes, as plain specks with no streak.
 */
export function createMotes(
	scene: Scene,
	camera: Camera,
	spec: MoteSpec,
	{ lowPower, reducedMotion = prefersReducedMotion() }: MotesOptions
): Motes {
	const n = moteCount(spec, { lowPower, reducedMotion });
	const field = generateMotes(n);
	const positions = new Float32Array(n * 12),
		corners = new Float32Array(n * 8),
		brightness = new Float32Array(n * 4),
		indices = new Uint16Array(n * 6);
	const quad = [-1, -1, 1, -1, 1, 1, -1, 1];
	for (let i = 0; i < n; i++) {
		for (let v = 0; v < 4; v++) {
			const k = i * 4 + v;
			for (let c = 0; c < 3; c++) positions[k * 3 + c] = field.seeds[i * 3 + c]!;
			corners[k * 2] = quad[v * 2]!;
			corners[k * 2 + 1] = quad[v * 2 + 1]!;
			brightness[k] = field.brightness[i]!;
		}
		indices.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3], i * 6);
	}
	const mesh = new Mesh('motes', scene);
	mesh.setVerticesData(VertexBuffer.PositionKind, positions, false, 3);
	mesh.setVerticesData('corner', corners, false, 2);
	mesh.setVerticesData('brightness', brightness, false, 1);
	mesh.setIndices(indices);

	const material = new ShaderMaterial(
		'motes',
		scene,
		{ vertexSource: vertex, fragmentSource: fragment },
		{
			attributes: ['position', 'corner', 'brightness'],
			uniforms: [
				'viewProjection',
				'eye',
				'velocity',
				'fades',
				'shape',
				'pixel',
				'focal',
				'color',
				'level'
			],
			needAlphaBlending: true
		}
	);
	material.alphaMode = Constants.ALPHA_ADD;
	material.backFaceCulling = false;
	material.disableDepthWrite = true;
	const streak = reducedMotion ? 0 : spec.streakSeconds;
	material.setVector4('fades', new Vector4(spec.near[0], spec.near[1], spec.far[0], spec.far[1]));
	material.setVector4('shape', new Vector4(spec.box, streak, spec.minPixels, spec.size));
	material.setColor3('color', new Color3(...spec.color));

	const eye = new Vector3(),
		velocity = new Vector3();
	const motion = createMoteMotion();
	let level = 0,
		stretch = 1,
		frameMs = 0,
		cutNext = false;
	scene.onBeforeRenderObservable.add(() => {
		// The camera is posed for this frame by now (scene.ts render).
		const at = camera.position;
		if (cutNext) cutMoteMotion(motion, at);
		else stepMoteMotion(motion, at, frameMs);
		cutNext = false;
		frameMs = 0;
		const v = motion.velocity;
		eye.copyFrom(at);
		velocity.set(v.x, v.y, v.z);
		level = spec.intensity * speedFade(Math.hypot(v.x, v.y, v.z));
		mesh.isVisible = level > 0;
	});
	// Straight to the effect: ShaderMaterial uploads its stored values before
	// onBind runs, so material.setX here would land a frame late.
	material.onBindObservable.add(() => {
		const effect = material.getEffect();
		if (!effect) return;
		const engine = scene.getEngine();
		const w = engine.getRenderWidth(),
			h = engine.getRenderHeight();
		// Pixels at 800 px of render height, as the stars measure them.
		const scale = Math.max(1, h / 800);
		effect.setFloat2('pixel', (2 * scale) / w, (2 * scale) / h);
		effect.setFloat('focal', scene.getProjectionMatrix().m[5]!);
		effect.setVector3('eye', eye);
		effect.setVector3('velocity', velocity);
		effect.setFloat('level', level);
		if (stretch !== 1)
			effect.setFloat4('shape', spec.box, streak * stretch, spec.minPixels, spec.size);
	});
	mesh.material = material;
	mesh.alwaysSelectAsActiveMesh = true;
	mesh.renderingGroupId = WORLD_GROUP;
	mesh.alphaIndex = MOTES_ALPHA_INDEX;
	mesh.isPickable = false;
	mesh.isVisible = false;
	return {
		mesh,
		frame(dtMs, cut) {
			frameMs = dtMs;
			cutNext ||= cut;
		},
		stretch(by) {
			stretch = by;
		}
	};
}
