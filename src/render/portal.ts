// A hole drawn through what is already on screen (#195, #1747): the SDF-1's
// breach (render/breach) and the Destroid's floor hatch in the street
// (render/city/strikeView) both draw this way, last of the world's opaque
// meshes, in rank order:
//
//   1. the hole  - the opening, depth-tested against everything already drawn,
//                  writes the stencil bit and no colour
//   2. the reset - the same opening, where the bit is set, pushes depth to the
//                  far plane: what was drawn behind the opening stops counting
//   3. and on    - what is seen through it, drawn after
//
// So anything in front of the opening (a lamp post, the hatch's doors, the
// Destroid standing in it) still covers it, and what lies behind the
// opening's plane shows through it.
import { Constants } from '@babylonjs/core/Engines/constants';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import type { Material } from '@babylonjs/core/Materials/material';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { SubMesh } from '@babylonjs/core/Meshes/subMesh';
import { RenderingGroup } from '@babylonjs/core/Rendering/renderingGroup';
import type { Scene } from '@babylonjs/core/scene';
import { WORLD_GROUP } from './groups';

/** Draw order among the world's opaque meshes: everything else first, then these by rank. */
const ranks = new WeakMap<AbstractMesh, number>();
const ordered = new WeakSet<Scene>();

/** Where a mesh falls in that order: 0 for the rest of the world. */
export function drawRank(mesh: AbstractMesh): number {
	return ranks.get(mesh) ?? 0;
}

/** Draws `mesh` after the world's unranked opaque meshes, after those of a lower rank. */
export function rankDraw(mesh: AbstractMesh, value: number): void {
	ranks.set(mesh, value);
	const scene = mesh.getScene();
	if (ordered.has(scene)) return;
	ordered.add(scene);
	// Babylon's default for opaque meshes is PainterSortCompare (by material), kept
	// as the tie-break. Nothing else in the game sets an order for this group.
	scene.setRenderingOrder(
		WORLD_GROUP,
		(a: SubMesh, b: SubMesh) =>
			(ranks.get(a.getMesh()) ?? 0) - (ranks.get(b.getMesh()) ?? 0) ||
			RenderingGroup.PainterSortCompare(a, b)
	);
}

const PLAIN_VERTEX = /* glsl */ `
precision highp float;
attribute vec3 position;
uniform mat4 world;
uniform mat4 viewProjection;
uniform float far;
void main() {
	gl_Position = viewProjection * world * vec4(position, 1.0);
	// The reset pass sits on the far plane; the hole pass keeps its own depth.
	if (far > 0.5) gl_Position.z = gl_Position.w * 0.99999;
}`;
const PLAIN_FRAGMENT = /* glsl */ `
precision highp float;
void main() { gl_FragColor = vec4(0.0); }`;

/**
 * Writes `bit` where the mesh draws, or draws only where `bit` is set. The
 * breach's is bit 0 over the whole byte (the space scene draws nothing else
 * through it); the hatch's minds only its own bit, so the craft's
 * (render/reticle CRAFT_BIT) is left alone.
 */
export function stencilled(material: Material, op: 'write' | 'test', bit = 1, mask = 0xff): void {
	const s = material.stencil;
	s.enabled = true;
	s.mask = mask;
	s.funcMask = mask;
	s.funcRef = bit;
	s.opStencilFail = Constants.KEEP;
	s.opDepthFail = Constants.KEEP;
	if (op === 'write') {
		s.func = Constants.ALWAYS;
		s.opStencilDepthPass = Constants.REPLACE;
	} else {
		s.func = Constants.EQUAL;
		s.opStencilDepthPass = Constants.KEEP;
	}
}

/** The hole's pass (`far` false) or the reset's (`far` true): no colour, only the stencil and depth. */
export function plainMaterial(
	scene: Scene,
	name: string,
	far: boolean,
	bit = 1,
	mask = 0xff
): ShaderMaterial {
	const material = new ShaderMaterial(
		name,
		scene,
		{ vertexSource: PLAIN_VERTEX, fragmentSource: PLAIN_FRAGMENT },
		{ attributes: ['position'], uniforms: ['world', 'viewProjection', 'far'] }
	);
	material.setFloat('far', far ? 1 : 0);
	material.backFaceCulling = false;
	material.disableColorWrite = true;
	if (far) {
		material.depthFunction = Constants.ALWAYS;
		stencilled(material, 'test', bit, mask);
	} else {
		material.disableDepthWrite = true;
		stencilled(material, 'write', bit, mask);
	}
	return material;
}
