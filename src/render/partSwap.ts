/**
 * The New Veritech (#4282) is two models taken for one: a fighter's parts and a
 * battloid's, on the same pivots, one of the two shown for each part. Each part changes over
 * as it swings fastest in the clip, and is drawn out or in over a moment either side, so both
 * are one size where they change. All of it is a function of the clip's time alone, so it
 * runs back, or turns round halfway, the same as it runs on.
 *
 * tools/assets/graft.ts writes the nodes: `New:F:<part>` and `New:B:<part>` hold the two, and
 * an empty `New:F:<part>@<seconds>` beside each says when, and its stretch and shift then.
 */
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { Node } from '@babylonjs/core/node';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { warmShader, type WarmOptions } from './warmShader';

/** How long (clip seconds) before and after its change a part is drawn out or in. A silhouettes guess. */
export const SWAP_EASE = 0.6;

/**
 * Every part is this much longer than it is wide, always: a tenth of a millimetre on the
 * whole craft (#4325). Babylon builds another shader for a mesh scaled unevenly, as parts are
 * while they change over; even at rest, they had it built in the middle of their first change.
 */
const UNEVEN = 1 + 1e-5;

const PART = /New:([FB]):(\w+)$/;
const CHANGE = /New:([FB]):(\w+)@([\d.]+)$/;

/** Whether these are the New Veritech's nodes. */
export const isNewVeritech = (nodes: readonly Node[]): boolean =>
	nodes.some((n) => PART.test(n.name));

/** How much (0..1) of its stretch a part has at `t`, when it changes over at `at`: all of it there, none a moment off. */
export function stretchAt(t: number, at: number): number {
	const k = Math.max(0, 1 - Math.abs(t - at) / SWAP_EASE);
	return k * k * (3 - 2 * k);
}

export interface PartSwap {
	/** Shows the parts as they are `seconds` into the clip. */
	at(seconds: number): void;
}

/** Null on any craft but the New Veritech. It starts as a Fighter. */
export function createPartSwap(nodes: readonly Node[]): PartSwap | null {
	const changes = new Map<string, { at: number; node: TransformNode }>();
	for (const n of nodes) {
		const [, which, part, at] = CHANGE.exec(n.name) ?? [];
		if (part) changes.set(`${which}:${part}`, { at: Number(at), node: n as TransformNode });
	}
	const parts = nodes.flatMap((n) => {
		const [, which, part] = PART.exec(n.name) ?? [];
		const change = part && changes.get(`${which}:${part}`);
		if (!change) return [];
		return {
			node: n as TransformNode,
			fighter: which === 'F',
			at: change.at,
			size: change.node.scaling.clone(),
			shift: change.node.position.clone(),
			stretched: -1
		};
	});
	if (parts.length === 0) return null;
	const swap: PartSwap = {
		at(seconds) {
			for (const p of parts) {
				const on = p.fighter === seconds < p.at;
				if (p.node.isEnabled(false) !== on) p.node.setEnabled(on);
				const k = on ? stretchAt(seconds, p.at) : 0;
				if (k === p.stretched) continue;
				p.stretched = k;
				Vector3.LerpToRef(Vector3.OneReadOnly, p.size, k, p.node.scaling);
				p.node.scaling.z *= UNEVEN;
				Vector3.LerpToRef(Vector3.ZeroReadOnly, p.shift, k, p.node.position);
			}
		}
	};
	swap.at(0);
	// Known to be uneven before anything is drawn, the hidden ones too: the load asks for their shaders.
	for (const { node } of parts) {
		node.computeWorldMatrix(true);
		for (const mesh of node.getChildMeshes()) mesh.computeWorldMatrix(true);
	}
	return swap;
}

/** The vertex buffers a part may carry that its paint's shader reads. */
const KINDS: WarmOptions['kinds'] = ['position', 'normal', 'uv', 'uv2', 'color'];

/**
 * The paint of the parts hidden now, each drawn unseen from the load (#4325, ./warmShader): a
 * hidden part is asked whether it is ready, but the loading card's frames never draw it, and
 * drawn it takes another shader. Once the craft is lit, its parts as they start.
 */
export function warmHidden(nodes: readonly Node[]): Mesh[] {
	const warm = new Map<string, Mesh>();
	for (const n of nodes) {
		if (!PART.test(n.name) || n.isEnabled(false)) continue;
		for (const mesh of n.getChildMeshes()) {
			const { material } = mesh;
			if (!material) continue;
			const kinds = KINDS.filter((k) => mesh.isVerticesDataPresent(k));
			const key = `${material.uniqueId}:${kinds.join()}`;
			if (warm.has(key)) continue;
			const stand = warmShader(mesh.getScene(), material, { kinds });
			// All else the shader is chosen by, as the part has it.
			stand.receiveShadows = mesh.receiveShadows;
			stand.scaling.z = UNEVEN;
			stand.computeWorldMatrix(true);
			warm.set(key, stand);
		}
	}
	return [...warm.values()];
}
