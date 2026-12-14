// The triangles a written model holds (#1374), read from its own JSON.
//
// A count taken from the in-memory document is not what ships: Draco's encoder
// drops every face with a repeated corner or two corners in the same place, a
// UV seam notwithstanding, and gltf-transform only encodes at write. The
// prefabs warehouse lost 8 triangles that way (5,716 counted, 5,708 written),
// and the flagship slice 515. So every manifest count comes from here, after
// the write: the indices accessors' counts, which the encoder sets to what it
// kept, and which the game's loader and kitMeshes.checks read.
import { readFile } from 'node:fs/promises';

interface GltfPrimitive {
	attributes: { POSITION?: number };
	indices?: number;
	mode?: number;
}
interface GltfNode {
	mesh?: number;
	children?: number[];
}
export interface GltfJson {
	scene?: number;
	scenes?: { nodes?: number[] }[];
	nodes?: GltfNode[];
	meshes?: { primitives: GltfPrimitive[] }[];
	accessors?: { count: number }[];
}

const GLB_MAGIC = 0x46546c67;

/** The JSON chunk of GLB bytes. */
export function glbJson(glb: Uint8Array): GltfJson {
	const dv = new DataView(glb.buffer, glb.byteOffset, glb.byteLength);
	if (dv.getUint32(0, true) !== GLB_MAGIC) throw new Error('not a glb');
	const length = dv.getUint32(12, true);
	return JSON.parse(new TextDecoder().decode(glb.subarray(20, 20 + length))) as GltfJson;
}

/** A written model's JSON: a .glb's chunk, or a .gltf's file. */
export async function writtenJson(path: string): Promise<GltfJson> {
	const bytes = new Uint8Array(await readFile(path));
	return path.toLowerCase().endsWith('.glb')
		? glbJson(bytes)
		: (JSON.parse(new TextDecoder().decode(bytes)) as GltfJson);
}

/** One primitive's triangles: a list's corners by three, a strip's or fan's less two; no points or lines. */
function primitiveTriangles(j: GltfJson, p: GltfPrimitive): number {
	const at = p.indices ?? p.attributes.POSITION;
	const n = at === undefined ? 0 : j.accessors![at]!.count;
	const mode = p.mode ?? 4;
	if (mode === 4) return Math.floor(n / 3);
	if (mode === 5 || mode === 6) return Math.max(0, n - 2);
	return 0;
}

function meshTriangles(j: GltfJson, mesh: number): number {
	return j.meshes![mesh]!.primitives.reduce((n, p) => n + primitiveTriangles(j, p), 0);
}

/** Every mesh's triangles, each mesh once. */
export function emittedTriangles(j: GltfJson): number {
	return (j.meshes ?? []).reduce((n, _, m) => n + meshTriangles(j, m), 0);
}

/** Each of the scene's top nodes' triangles, its children's with it, in the scene's order. */
export function rootTriangles(j: GltfJson): number[] {
	const roots = j.scenes?.[j.scene ?? 0]?.nodes ?? [];
	const walk = (i: number): number => {
		const node = j.nodes![i]!;
		const own = node.mesh === undefined ? 0 : meshTriangles(j, node.mesh);
		return (node.children ?? []).reduce((n, c) => n + walk(c), own);
	};
	return roots.map(walk);
}
