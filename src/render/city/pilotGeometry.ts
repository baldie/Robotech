// The pilot's meshes (#421, #649), engine-free. The old pilot comes as 37
// primitives over 8 flat materials and is drawn as three, one per slot;
// David's TRELLIS pilot (#649) comes as one primitive on one atlas, its UVs
// carried through, and is drawn as one.
// `accent` (the helmet shell, crest and side arrows) and `squadron` (shoulder
// pads, boot toes, wrist patch) each keep a mesh and a material of their own,
// white on the vertices and coloured by the material's tint, so a player's
// colours can go on them when there is multiplayer. Every other material
// (`red` among them: fixed detail, never recoloured with accent) is folded
// into the body, its colour carried on the vertices.
//
// Each primitive is inked as a prop kit's is (ink.ts): every triangle its own
// three corners, creases and open edges marked, unless its picture has its lines on it. The skin's joints and weights
// are carried to the same corners.
import { inkGeometry } from './ink';

export type PilotSlot = 'body' | 'accent' | 'squadron';

/** The slots, each its own mesh and material: what a player's colours will go on. */
export const PILOT_SLOTS: readonly PilotSlot[] = ['body', 'accent', 'squadron'];

/** Which slot a material of the model's is drawn in. */
export function slotOf(material: string): PilotSlot {
	if (material === 'accent') return 'accent';
	if (material === 'squadron') return 'squadron';
	return 'body';
}

/** One primitive of the model, as loaded. */
export interface PilotPrimitive {
	readonly material: string;
	/** Its base colour, in display (sRGB) values, as the city's shader reads colour. */
	readonly color: readonly [number, number, number];
	readonly positions: ArrayLike<number>;
	readonly indices: ArrayLike<number>;
	/** Four joint indices a vertex. */
	readonly joints: ArrayLike<number>;
	/** Four weights a vertex. */
	readonly weights: ArrayLike<number>;
	/** Two a vertex, into the material's texture (#649); absent on a flat-coloured model. */
	readonly uvs?: ArrayLike<number> | null;
	/** Three a vertex: smooth shading (#3245). Absent, every face is flat. */
	readonly normals?: ArrayLike<number> | null;
	/** A light (#3245): drawn at its full colour, out of the shader's bands. */
	readonly lit?: boolean;
	/** Its lines are drawn on its picture (#3401), and it has normals: no edge of it is inked over them. */
	readonly drawn?: boolean;
}

/** One slot's mesh, ready for Babylon. */
export interface PilotPart {
	readonly slot: PilotSlot;
	/** The slot's colour for the material's tint: white for the body, whose colours are on its vertices. */
	readonly tint: readonly [number, number, number];
	readonly positions: Float32Array;
	readonly normals: Float32Array;
	readonly colors: Float32Array;
	readonly uvs: Float32Array;
	readonly bary: Float32Array;
	readonly joints: Float32Array;
	readonly weights: Float32Array;
	readonly indices: Uint32Array;
}

/** The fold (degrees) past which an edge is inked: the city's props' 40. */
const CREASE = 40;

export function pilotParts(prims: readonly PilotPrimitive[]): PilotPart[] {
	const parts: PilotPart[] = [];
	for (const slot of PILOT_SLOTS) {
		const mine = prims.filter((p) => slotOf(p.material) === slot);
		if (!mine.length) continue;
		const tint: [number, number, number] = slot === 'body' ? [1, 1, 1] : [...mine[0]!.color];
		const inked = mine.map((p) => {
			const count = p.positions.length / 3;
			const colors = new Float32Array(count * 4);
			const c = slot === 'body' ? p.color : ([1, 1, 1] as const);
			for (let v = 0; v < count; v++) colors.set([c[0], c[1], c[2], p.lit ? 0 : 1], v * 4);
			if (p.drawn && p.normals) {
				// Nothing to ink, so its corners stay shared, as many as the file has.
				const g = {
					positions: p.positions,
					normals: p.normals,
					colors,
					uvs: p.uvs ?? new Float32Array(count * 2),
					bary: new Float32Array(count * 3).fill(1),
					indices: p.indices
				};
				return { g, joints: p.joints, weights: p.weights };
			}
			const g = inkGeometry(
				{ positions: p.positions, indices: p.indices, colors, uvs: p.uvs ?? null },
				CREASE
			);
			// inkGeometry gives corner k of the output the input's vertex indices[k].
			const n = p.indices.length;
			const joints = new Float32Array(n * 4);
			const weights = new Float32Array(n * 4);
			for (let k = 0; k < n; k++) {
				const src = p.indices[k]!;
				if (p.normals) for (let j = 0; j < 3; j++) g.normals[k * 3 + j] = p.normals[src * 3 + j]!;
				for (let j = 0; j < 4; j++) {
					joints[k * 4 + j] = p.joints[src * 4 + j]!;
					weights[k * 4 + j] = p.weights[src * 4 + j]!;
				}
			}
			return { g, joints, weights };
		});
		const total = inked.reduce((s, i) => s + i.g.positions.length / 3, 0);
		const out = {
			positions: new Float32Array(total * 3),
			normals: new Float32Array(total * 3),
			colors: new Float32Array(total * 4),
			uvs: new Float32Array(total * 2),
			bary: new Float32Array(total * 3),
			joints: new Float32Array(total * 4),
			weights: new Float32Array(total * 4),
			indices: new Uint32Array(inked.reduce((s, i) => s + i.g.indices.length, 0))
		};
		let at = 0;
		let index = 0;
		for (const { g, joints, weights } of inked) {
			out.positions.set(g.positions, at * 3);
			out.normals.set(g.normals, at * 3);
			out.colors.set(g.colors, at * 4);
			out.uvs.set(g.uvs, at * 2);
			out.bary.set(g.bary, at * 3);
			out.joints.set(joints, at * 4);
			out.weights.set(weights, at * 4);
			for (let k = 0; k < g.indices.length; k++) out.indices[index + k] = at + g.indices[k]!;
			index += g.indices.length;
			at += g.positions.length / 3;
		}
		parts.push({ slot, tint, ...out });
	}
	return parts;
}

/** A linear colour channel (glTF's base colour) in display values. */
export function toDisplay(linear: number): number {
	const c = Math.min(1, Math.max(0, linear));
	return c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
}
