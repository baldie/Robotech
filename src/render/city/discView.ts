// The Invid's shot (#3296), as David's frame from the show has it: a pink ball that grows
// at each barrel, then flat white-hot discs with a thin soft pink halo, in pairs, each
// tipped a little outward. No trail, no outline, no sparks. For any armed Invid: it is
// given balls and discs, and only draws them. When, where and how fast is
// core/earth/invidDiscs'.
//
// A disc is a solid, thin in the middle of its height and round on plan, so it is as wide
// coming straight at you as from the side and never a line: each is one quad turned to the
// eye, its outline the ellipse that solid would show from there, worked out in the shader.
// A ball is one as thick as it is wide. All of them are one mesh and one draw, rewritten in
// place, hidden while there are none. Its shader is built with the mesh (`ready`, and the
// load's own pass, render/precompile), never on the first shot (#3283).
//
// Laid over what is behind it, not added to it: white added to a bright sky is lost.
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { Constants } from '@babylonjs/core/Engines/constants';
import { Effect } from '@babylonjs/core/Materials/effect';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { BoundingInfo } from '@babylonjs/core/Culling/boundingInfo';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { Scene } from '@babylonjs/core/scene';
import { claimFx } from '../../core/city/fxBudget';
import { DISC_POOL, DISCS, discAt, type Disc } from '../../core/earth/invidDiscs';
import type { Vec3 } from '../../core/math';
import { WORLD_GROUP } from '../groups';
import { noShadow } from '../shadowPolicy';

/**
 * Metres, ms and colours. The shape and the colours are the frame's; every number is a
 * guess, not yet seen by David (taste: colour-lighting).
 */
export const DISC_LOOK = {
	/** Half its height against half its width: between five and six times as long as it is thick. */
	thick: 0.18,
	/** How far past its edge the pink goes, and how far inside it the white begins. */
	halo: 0.24,
	edge: 0.05,
	/** Its outer edge dips by this, radians. */
	tip: 0.14,
	/** It comes out of the ball at this much of its size, and is whole this long after. */
	born: 0.35,
	bornMs: 90,
	/** The ball, whole: its middle to its edge, its halo, and white only at its heart. */
	ball: 0.4,
	ballHalo: 0.38,
	ballEdge: 0.9,
	white: [1, 0.985, 0.995],
	pink: [1, 0.36, 0.68]
} as const;

/** Numbers a corner: its corner, middle, up, and shape (half its width, half its height, halo, edge). */
const CORNER = 2;
const SHAPE = 4;

Effect.ShadersStore['invidDiscVertexShader'] = /* glsl */ `
precision highp float;
attribute vec2 corner;
attribute vec3 position;
attribute vec3 normal;
attribute vec4 shape;
uniform mat4 viewProjection;
uniform vec3 eye;
uniform float pixel;
varying vec2 vAt;
varying vec2 vHalf;
varying vec2 vRim;
void main(void) {
	vec3 toEye = eye - position;
	float far = max(length(toEye), 0.001);
	vec3 v = toEye / far;
	// A far one is still a sliver a pixel or two high.
	float px = far * pixel;
	float wide = max(shape.x, px * 2.5);
	float high = max(shape.y, px * 0.8);
	float c = dot(normal, v);
	vec3 along = cross(normal, v);
	// Seen from right above or below it is round: any way along will do.
	if (dot(along, along) < 1e-6) along = cross(vec3(0.0, 0.0, 1.0), v) + vec3(1e-4, 0.0, 0.0);
	along = normalize(along);
	vec3 across = cross(v, along);
	vec2 half2 = vec2(wide, sqrt(high * high + (wide * wide - high * high) * c * c));
	float halo = max(shape.z, px * 1.5);
	vAt = corner * (half2 + halo);
	vHalf = half2;
	vRim = vec2(halo, shape.w);
	// Brought to its near side, the same size on screen, so what it comes out of is behind it.
	float near = min(sqrt(wide * wide * (1.0 - c * c) + high * high * c * c), far * 0.5);
	vec3 at = position + (along * vAt.x + across * vAt.y) * (1.0 - near / far) + v * near;
	gl_Position = viewProjection * vec4(at, 1.0);
}`;
Effect.ShadersStore['invidDiscFragmentShader'] = /* glsl */ `
precision highp float;
varying vec2 vAt;
varying vec2 vHalf;
varying vec2 vRim;
uniform vec3 white;
uniform vec3 pink;
void main(void) {
	// Round from above, its ends drawn to slight points as it turns edge on.
	float ends = mix(1.35, 2.0, clamp(vHalf.y / vHalf.x, 0.0, 1.0));
	vec2 p = abs(vAt) / vHalf;
	float level = p.x * p.x + pow(max(p.y, 1e-4), ends) - 1.0;
	vec2 slope = vec2(2.0 * p.x, ends * pow(max(p.y, 1e-4), ends - 1.0)) / vHalf;
	// Metres outside its edge; below 0, inside.
	float off = level / max(length(slope), 0.5);
	float hot = 1.0 - smoothstep(-vRim.y, 0.0, off);
	float glow = clamp(1.0 - off / vRim.x, 0.0, 1.0);
	float alpha = off < 0.0 ? 1.0 : 0.85 * glow * glow;
	if (alpha < 0.004) discard;
	gl_FragColor = vec4(mix(pink, white, hot), alpha);
}`;

export interface Ball {
	readonly at: Vec3;
	/** Of its whole size, 0 to 1 (core/earth/invidDiscs `swell`). */
	readonly swell: number;
}
export interface DiscView {
	readonly mesh: Mesh;
	/** Settles once its shader is built. */
	readonly ready: Promise<void>;
	/** What there is now, all Invid together; `backMs` before the last step, for a picture between two. */
	frame(balls: readonly Ball[], discs: readonly Disc[], backMs?: number): void;
	dispose(): void;
}

export function createDiscView(scene: Scene, { lowPower }: { lowPower: boolean }): DiscView {
	const pool = lowPower ? DISC_POOL.lowPower : DISC_POOL.desktop;
	claimFx('invidDiscs', lowPower, 2 * pool);
	const paint = new ShaderMaterial('Invid discs', scene, 'invidDisc', {
		attributes: ['corner', 'position', 'normal', 'shape'],
		uniforms: ['viewProjection', 'eye', 'pixel', 'white', 'pink'],
		needAlphaBlending: true
	});
	paint.backFaceCulling = false;
	paint.disableDepthWrite = true;
	paint.alphaMode = Constants.ALPHA_COMBINE;
	paint.setColor3('white', new Color3(...DISC_LOOK.white));
	paint.setColor3('pink', new Color3(...DISC_LOOK.pink));

	const mesh = new Mesh('Invid discs', scene);
	const corners = new Float32Array(pool * 4 * CORNER);
	const indices = new Uint16Array(pool * 6);
	for (let n = 0; n < pool; n++) {
		corners.set([-1, -1, 1, -1, 1, 1, -1, 1], n * 4 * CORNER);
		indices.set(
			[0, 1, 2, 0, 2, 3].map((i) => i + n * 4),
			n * 6
		);
	}
	const middles = new Float32Array(pool * 12);
	const ups = new Float32Array(pool * 12);
	const shapes = new Float32Array(pool * 4 * SHAPE);
	// The middles first: Babylon drops a kind it does not know if that is a mesh's first.
	mesh.setVerticesData(VertexBuffer.PositionKind, middles, true, 3);
	mesh.setVerticesData('corner', corners, false, CORNER);
	mesh.setVerticesData(VertexBuffer.NormalKind, ups, true, 3);
	mesh.setVerticesData('shape', shapes, true, SHAPE);
	mesh.setIndices(indices);
	mesh.material = paint;
	mesh.renderingGroupId = WORLD_GROUP;
	mesh.isPickable = false;
	mesh.alwaysSelectAsActiveMesh = true;
	mesh.setEnabled(false);
	noShadow([mesh], 'vfx');
	// The eye that draws, whichever it is.
	mesh.onBeforeRenderObservable.add(() => {
		const camera = scene.activeCamera;
		if (!camera) return;
		paint.setVector3('eye', camera.globalPosition);
		paint.setFloat(
			'pixel',
			(2 * Math.tan(camera.fov / 2)) / Math.max(1, scene.getEngine().getRenderHeight())
		);
	});

	// Where they all are: a mesh drawn in part must say, to be sorted among the see-through things.
	const lo = new Vector3();
	const hi = new Vector3();
	const box = new BoundingInfo(lo, hi);
	mesh.subMeshes[0]!.setBoundingInfo(box);

	/** Puts one in the next place: its middle, its up, and its shape. */
	function put(n: number, at: Vec3, up: Vec3, shape: readonly number[]) {
		for (let v = n * 4; v < n * 4 + 4; v++) {
			middles.set([at.x, at.y, at.z], v * 3);
			ups.set([up.x, up.y, up.z], v * 3);
			shapes.set(shape, v * SHAPE);
		}
	}
	const UP: Vec3 = { x: 0, y: 1, z: 0 };
	const L = DISC_LOOK;
	return {
		mesh,
		ready: paint.forceCompilationAsync(mesh),
		frame(balls, discs, backMs = 0) {
			const all: { at: Vec3; disc: Disc | null; swell: number }[] = [
				...balls.filter((b) => b.swell > 0).map((b) => ({ ...b, disc: null })),
				...discs.map((disc) => ({ at: discAt(disc, backMs), disc, swell: 1 }))
			];
			mesh.setEnabled(all.length > 0);
			if (!all.length) return;
			const eye = scene.activeCamera?.globalPosition;
			if (all.length > pool && eye) {
				const off = ({ at }: { at: Vec3 }) =>
					(at.x - eye.x) ** 2 + (at.y - eye.y) ** 2 + (at.z - eye.z) ** 2;
				all.sort((a, b) => off(a) - off(b));
			}
			const count = Math.min(pool, all.length);
			lo.setAll(Infinity);
			hi.setAll(-Infinity);
			for (let n = 0; n < count; n++) {
				const { at, disc, swell } = all[n]!;
				lo.minimizeInPlaceFromFloats(at.x, at.y, at.z);
				hi.maximizeInPlaceFromFloats(at.x, at.y, at.z);
				if (disc) {
					const k = Math.min(1, L.born + ((1 - L.born) * disc.ageMs) / L.bornMs);
					const wide = DISCS.radius * k;
					put(n, at, upOf(disc), [wide, wide * L.thick, L.halo * k, L.edge * k]);
				} else {
					const wide = L.ball * swell;
					put(n, at, UP, [wide, wide, L.ballHalo * swell, L.ballEdge * swell]);
				}
			}
			mesh.updateVerticesData(VertexBuffer.PositionKind, middles);
			mesh.updateVerticesData(VertexBuffer.NormalKind, ups);
			mesh.updateVerticesData('shape', shapes);
			box.reConstruct(lo, hi);
			mesh.subMeshes[0]!.indexCount = count * 6;
		},
		dispose() {
			mesh.dispose();
			paint.dispose();
		}
	};
}

/** The way a disc's flat top faces: square to its way, and tipped out to its own side of it. */
export function upOf({ dir, side }: Disc): Vec3 {
	const flat = Math.hypot(dir.x, dir.z);
	// Straight up or down has no side to tip to.
	if (flat < 1e-6) return { x: 1, y: 0, z: 0 };
	const [rx, rz] = [dir.z / flat, -dir.x / flat];
	const [s, c] = [Math.sin(DISC_LOOK.tip * side), Math.cos(DISC_LOOK.tip * side)];
	return {
		x: rx * s - dir.x * (dir.y / flat) * c,
		y: flat * c,
		z: rz * s - dir.z * (dir.y / flat) * c
	};
}
