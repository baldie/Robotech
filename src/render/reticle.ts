// The gun reticle in the world (#983, core/gun/reticleDepth): the HUD's green
// brackets, drawn in 3D at the aim point, hidden by the player's own Veritech
// where it is nearer, and by nothing else.
//
// How only the craft hides it: the craft's opaque materials write one stencil
// bit (CRAFT_BIT) wherever they draw, so after the world's opaque pass a
// pixel with the bit holds the craft's own depth. The reticle then draws
// twice, last of the world group:
//
//   1. over the craft - where the bit is set, depth-tested (LEQUAL): it shows
//                       only where it is nearer than the craft there
//   2. elsewhere      - where the bit is clear, never depth-tested: buildings,
//                       the street and the sky never hide it, as the HUD's
//                       mark never was hidden
//
// Neither writes depth or stencil. The brackets are flat shapes, kept the
// same size on the screen at any depth, in the HUD's colours (theme.css
// `#reticle`), with no lighting, fog or tone mapping. The breach (#195) uses
// the stencil's low bit for its hole; the craft's bit is the high one, so
// neither reads the other's.
import { Constants } from '@babylonjs/core/Engines/constants';
import { Effect } from '@babylonjs/core/Materials/effect';
import type { Material } from '@babylonjs/core/Materials/material';
import { MultiMaterial } from '@babylonjs/core/Materials/multiMaterial';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import type { Camera } from '@babylonjs/core/Cameras/camera';
import { Matrix, Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { Scene } from '@babylonjs/core/scene';
import type { AimPoint } from '../core/gun/aim';
import { WORLD_GROUP } from './groups';

/** The stencil bit the craft's pixels carry (the breach's hole is bit 0). */
export const CRAFT_BIT = 0x80;

/**
 * After every other transparent mesh of the world group (#2164). Babylon's
 * default `mesh.alphaIndex` is `Number.MAX_VALUE`, so any finite number sorts
 * before default transparent meshes (smoke plumes, explosions, glass); only
 * `Infinity` sorts strictly after them. The two reticle passes test mutually
 * exclusive stencil masks (`EQUAL` vs `NOTEQUAL` on `CRAFT_BIT`), so their
 * relative order does not matter.
 */
const LAST = Number.POSITIVE_INFINITY;

/** The HUD's reticle colours (theme.css `#reticle`): the green, and its black ink. */
const GREEN = [0x8d / 255, 1, 0xa8 / 255] as const;
const INK = [0, 0, 0] as const;

/**
 * The brackets as theme.css draws them: a 24-unit box, four corners of 6
 * units each from (2, 2), stroked 4 wide in ink, then 1.6 wide in green.
 * Each corner is two bars; the ink first, so the green draws over it.
 */
function bars(): { quads: [number, number, number, number][]; colors: (readonly number[])[] } {
	const quads: [number, number, number, number][] = [];
	const colors: (readonly number[])[] = [];
	for (const [width, color] of [
		[4, INK],
		[1.6, GREEN]
	] as const) {
		const h = width / 2;
		for (const sx of [-1, 1])
			for (const sy of [-1, 1]) {
				// The top-left corner (x 2..8, y 2..8, y down), mirrored, in -1..1 with y up.
				const corner = [
					[2 - h, 2 + h, 2 - h, 8],
					[2 - h, 8, 2 - h, 2 + h]
				];
				for (const [x0, x1, y0, y1] of corner) {
					const u0 = ((x0! - 12) / 12) * -sx;
					const u1 = ((x1! - 12) / 12) * -sx;
					const v0 = ((12 - y0!) / 12) * -sy;
					const v1 = ((12 - y1!) / 12) * -sy;
					quads.push([Math.min(u0, u1), Math.max(u0, u1), Math.min(v0, v1), Math.max(v0, v1)]);
					colors.push(color);
				}
			}
	}
	return { quads, colors };
}

const VERTEX = /* glsl */ `
precision highp float;
attribute vec3 position;
attribute vec3 color;
uniform mat4 viewProjection;
varying vec3 vColor;
void main(void) {
	vColor = color;
	gl_Position = viewProjection * vec4(position, 1.0);
}`;
const FRAGMENT = /* glsl */ `
precision highp float;
varying vec3 vColor;
void main(void) {
	gl_FragColor = vec4(vColor, 1.0);
}`;
Effect.ShadersStore['reticleVertexShader'] = VERTEX;
Effect.ShadersStore['reticleFragmentShader'] = FRAGMENT;

/**
 * The craft's opaque materials write CRAFT_BIT where they draw (#983). Blended
 * parts (the canopy's glass) write no depth, so they mark nothing: the
 * reticle shows through them as through the air.
 */
export function markCraft(meshes: readonly AbstractMesh[]): void {
	const seen = new Set<Material>();
	const mark = (m: Material | null | undefined) => {
		if (!m || seen.has(m)) return;
		seen.add(m);
		if (m instanceof MultiMaterial) {
			for (const sub of m.subMaterials) mark(sub);
			return;
		}
		if (m.needAlphaBlending()) return;
		const s = m.stencil;
		s.enabled = true;
		s.func = Constants.ALWAYS;
		s.funcRef = CRAFT_BIT;
		s.funcMask = 0xff;
		s.mask = CRAFT_BIT;
		s.opStencilFail = Constants.KEEP;
		s.opDepthFail = Constants.KEEP;
		s.opStencilDepthPass = Constants.REPLACE;
	};
	for (const mesh of meshes) mark(mesh.material);
}

/** A pass of the reticle: over the craft (depth-tested) or off it (never). */
function passMaterial(scene: Scene, over: boolean): ShaderMaterial {
	const m = new ShaderMaterial(over ? 'reticle over craft' : 'reticle', scene, 'reticle', {
		attributes: ['position', 'color'],
		uniforms: ['viewProjection'],
		needAlphaBlending: true
	});
	m.backFaceCulling = false;
	m.disableDepthWrite = true;
	m.depthFunction = over ? Constants.LEQUAL : Constants.ALWAYS;
	const s = m.stencil;
	s.enabled = true;
	s.func = over ? Constants.EQUAL : Constants.NOTEQUAL;
	s.funcRef = CRAFT_BIT;
	s.funcMask = CRAFT_BIT;
	s.mask = 0;
	s.opStencilFail = Constants.KEEP;
	s.opDepthFail = Constants.KEEP;
	s.opStencilDepthPass = Constants.KEEP;
	return m;
}

export interface ReticleView {
	/** The two passes: over the craft, then off it. */
	readonly meshes: readonly [Mesh, Mesh];
	/**
	 * Shows the reticle at aim `at` (tangents off the view's centre, core/gun/aim),
	 * `half` its half size in the same tangents, `depth` metres ahead of the eye.
	 * Drawn on the next render, on that render's camera.
	 */
	place(at: AimPoint, half: number, depth: number): void;
	hide(): void;
	/** Where the brackets' corners are, view space, as last placed (for the tests). */
	readonly corners: readonly Vector3[];
	dispose(): void;
}

export function createReticleView(scene: Scene, camera: Camera): ReticleView {
	const { quads, colors } = bars();
	const count = quads.length * 4;
	const local = new Float32Array(count * 2);
	const colour = new Float32Array(count * 3);
	const indices = new Uint16Array(quads.length * 6);
	quads.forEach(([u0, u1, v0, v1], q) => {
		const corners = [u0, v0, u1, v0, u1, v1, u0, v1];
		local.set(corners, q * 8);
		for (let i = 0; i < 4; i++) colour.set(colors[q]!, (q * 4 + i) * 3);
		indices.set(
			[0, 1, 2, 0, 2, 3].map((i) => q * 4 + i),
			q * 6
		);
	});
	const positions = new Float32Array(count * 3);
	const make = (over: boolean) => {
		const mesh = new Mesh(over ? 'Reticle over craft' : 'Reticle', scene);
		mesh.setVerticesData(VertexBuffer.PositionKind, positions, true, 3);
		mesh.setVerticesData(VertexBuffer.ColorKind, colour, false, 3);
		mesh.setIndices(indices);
		mesh.material = passMaterial(scene, over);
		mesh.alwaysSelectAsActiveMesh = true;
		mesh.renderingGroupId = WORLD_GROUP;
		mesh.alphaIndex = LAST;
		mesh.isPickable = false;
		mesh.setEnabled(false);
		return mesh;
	};
	const meshes = [make(true), make(false)] as const;
	let placed: { at: AimPoint; half: number; depth: number } | null = null;
	const inverse = new Matrix();
	const p = new Vector3();
	const view = new Vector3();
	const corners = [0, 1, 2, 3].map(() => new Vector3());
	const draw = (drawn: Camera) => {
		if (drawn !== camera || !placed) return;
		const { at, half, depth } = placed;
		camera.getViewMatrix().invertToRef(inverse);
		for (let i = 0; i < count; i++) {
			view.set(
				(at.x + local[i * 2]! * half) * depth,
				(at.y + local[i * 2 + 1]! * half) * depth,
				depth
			);
			Vector3.TransformCoordinatesToRef(view, inverse, p);
			positions[i * 3] = p.x;
			positions[i * 3 + 1] = p.y;
			positions[i * 3 + 2] = p.z;
		}
		for (const mesh of meshes) mesh.updateVerticesData(VertexBuffer.PositionKind, positions);
		corners[0]!.set((at.x - half) * depth, (at.y - half) * depth, depth);
		corners[1]!.set((at.x + half) * depth, (at.y - half) * depth, depth);
		corners[2]!.set((at.x + half) * depth, (at.y + half) * depth, depth);
		corners[3]!.set((at.x - half) * depth, (at.y + half) * depth, depth);
	};
	// After the camera's matrices are this frame's, before the meshes are drawn.
	const observer = scene.onBeforeCameraRenderObservable.add(draw);
	return {
		meshes,
		corners,
		place(at, half, depth) {
			placed = { at, half, depth };
			for (const mesh of meshes) if (!mesh.isEnabled()) mesh.setEnabled(true);
		},
		hide() {
			placed = null;
			for (const mesh of meshes) if (mesh.isEnabled()) mesh.setEnabled(false);
		},
		dispose() {
			scene.onBeforeCameraRenderObservable.remove(observer);
			for (const mesh of meshes) {
				mesh.material?.dispose();
				mesh.dispose();
			}
		}
	};
}
