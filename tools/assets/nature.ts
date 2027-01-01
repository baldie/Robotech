// Prepares the Earth town's plants and rocks (#3407): reads 38 selected models
// from EH98's Low Poly Nature Biomes pack (git-ignored in assets/private/eh98/),
// harmonizes their flat cel colours to the Earth town's sunlit grass, concrete,
// ruins and desert mesa palette (recolouring pink cactus flowers to desert
// yellow so Flowers of Life stand out alone), centers symmetrical rocks/logs/
// arches horizontally while keeping tree & saguaro trunk origins at (0, 0),
// remodels the oaks, birches, dead trees (#4294), bushes and desert shrubs (#4504)
// finer near the eye (finerTrees.ts; the pack's own model is baked as their far copy), and
// writes the source of the sealed `nature` kit to assets/private/eh98/EarthNature/.
//
//   npx tsx tools/assets/nature.ts
//   npx tsx tools/assets/bake-one-kit.ts nature
//
// Deterministic every run. Taste call (materials): every colour is a guess,
// not yet seen by David (Taste.md).
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Document, type Primitive } from '@gltf-transform/core';
import {
	NATURE_IDS,
	NATURE_LEAFY_IDS,
	NATURE_BARE_IDS,
	NATURE_BUSH_IDS,
	type NatureId
} from '../../src/core/earth/naturePlans';
import { EH98_PACKS } from './eh98';
import { BARE, BUSH_MID, BUSH_NEAR, finerTree, MID, NEAR, type Tri, type V3 } from './finerTrees';
import { createIO } from './run';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

/** Each item's source GLB under the Nature Biomes pack. */
export const NATURE_FILES: Readonly<Record<NatureId, string>> = {
	// Middle (green) trees
	'oak-a': 'forest/oak_a.glb',
	'oak-b': 'forest/oak_b.glb',
	'oak-c': 'forest/oak_c.glb',
	'birch-a': 'forest/birch_a.glb',
	'birch-b': 'forest/birch_b.glb',
	// Middle (green) understory & ground clutter
	'bush-a': 'forest/bush_a.glb',
	'bush-b': 'forest/bush_b.glb',
	'fern-a': 'forest/fern_a.glb',
	'fern-b': 'forest/fern_b.glb',
	'grass-a': 'forest/grass_tuft_a.glb',
	'grass-b': 'forest/grass_tuft_b.glb',
	'flower-yellow': 'forest/flowers_yellow.glb',
	'flower-white': 'forest/flowers_white.glb',
	'flower-purple': 'forest/flowers_purple.glb',
	stump: 'forest/stump.glb',
	'log-a': 'forest/log_a.glb',
	'log-b': 'forest/log_b.glb',
	// Ruins / outer ring
	'dead-tree': 'forest/dead_tree.glb',
	vine: 'jungle/vine_hanging.glb',
	'rock-a': 'rocks/rock_a.glb',
	'rock-b': 'rocks/rock_b.glb',
	'rock-c': 'rocks/rock_c.glb',
	'rock-flat': 'rocks/rock_flat.glb',
	boulder: 'rocks/boulder.glb',
	// Desert ring
	'mesa-rock': 'desert/mesa_rock.glb',
	'sandstone-a': 'desert/sandstone_rock_a.glb',
	'sandstone-b': 'desert/sandstone_rock_b.glb',
	'sandstone-c': 'desert/sandstone_rock_c.glb',
	'rock-arch': 'desert/rock_arch.glb',
	'saguaro-a': 'desert/saguaro_a.glb',
	'saguaro-b': 'desert/saguaro_b.glb',
	'saguaro-c': 'desert/saguaro_c.glb',
	'prickly-pear': 'desert/prickly_pear.glb',
	'joshua-tree': 'desert/joshua_tree.glb',
	'desert-shrub-a': 'desert/desert_shrub_a.glb',
	'desert-shrub-b': 'desert/desert_shrub_b.glb',
	'desert-grass': 'desert/desert_grass.glb',
	'dead-desert-tree': 'desert/dead_desert_tree.glb'
};

/**
 * Items whose horizontal bounding box is centred at (0, 0) so collision boxes
 * align symmetrically after kitView's x-mirror. Trees and saguaros keep their
 * pack origin at the trunk base (0, 0).
 */
const CENTER_XZ: ReadonlySet<NatureId> = new Set([
	'boulder',
	'rock-a',
	'rock-b',
	'rock-c',
	'rock-flat',
	'mesa-rock',
	'sandstone-a',
	'sandstone-b',
	'sandstone-c',
	'rock-arch',
	'prickly-pear',
	'stump',
	'log-a',
	'log-b'
]);

/**
 * Sunlit Earth cel palette matching LAND_COLOURS, homes.ts, ruins.ts and
 * MESA_LOOK. Crucially, NB_CactusFlower is shifted from pink (#f06a8a) to warm
 * pale desert yellow (#efd670) so nothing in the pack competes with the bright
 * magenta-pink Flowers of Life (#3227).
 */
const PALETTE: Readonly<Record<string, string>> = {
	// Bark & timber
	NB_Bark: '#7a5a40',
	NB_BarkDark: '#5c4636',
	NB_BarkLight: '#9c7e5e',
	NB_Birch: '#e6dfd0',
	NB_BirchMark: '#3b3530',
	NB_WoodCut: '#c9a675',
	// Middle green foliage (warm sunlit Earth greens, matching LAND_COLOURS & ruins.ts)
	NB_Leaf: '#6a9942',
	NB_LeafDark: '#497234',
	NB_LeafLight: '#8db656',
	NB_Fern: '#588d3f',
	NB_Grass: '#769d42',
	NB_GrassDark: '#547d34',
	NB_Vine: '#4f7d36',
	NB_JungleLeaf: '#639244',
	// Wildflowers (no red or pink; muted next to Flowers of Life)
	NB_FlowerYellow: '#edd058',
	NB_FlowerWhite: '#f0ede0',
	NB_FlowerPurple: '#8d7ec2',
	NB_FlowerCenter: '#d99e42',
	// Ruins rocks (warm weathered concrete/stone buff, not cold blue-grey)
	NB_Rock: '#9e998d',
	NB_RockDark: '#7c776c',
	NB_RockLight: '#bab5a8',
	// Desert sandstone (warm ochre-terracotta matching MESA_LOOK)
	NB_SandstoneLight: '#dbb284',
	NB_SandstoneOrange: '#c78f63',
	NB_SandstoneRed: '#b07854',
	// Desert flora (sunlit sage-greens & dry scrub; yellow cactus blossoms)
	NB_Cactus: '#6b9652',
	NB_CactusDark: '#507840',
	NB_CactusFlower: '#efd670',
	NB_PricklyPear: '#7fa354',
	NB_JoshuaLeaf: '#758c48',
	NB_DryBush: '#a6965c',
	NB_DryBushDark: '#857546'
};

async function readTris(path: string): Promise<Tri[]> {
	const io = await createIO();
	const doc = await io.readBinary(new Uint8Array(await readFile(path)));
	const out: Tri[] = [];
	for (const node of doc.getRoot().listNodes()) {
		const mesh = node.getMesh();
		if (!mesh) continue;
		const m = node.getWorldMatrix();
		for (const prim of mesh.listPrimitives()) {
			const pos = prim.getAttribute('POSITION')!;
			const idx = prim.getIndices();
			const n = idx ? idx.getCount() : pos.getCount();
			const at = (k: number): V3 => {
				const v: V3 = [0, 0, 0];
				pos.getElement(idx ? idx.getScalar(k) : k, v);
				return [0, 1, 2].map(
					(a) => m[a]! * v[0] + m[a + 4]! * v[1] + m[a + 8]! * v[2] + m[a + 12]!
				) as V3;
			};
			const mat = prim.getMaterial()?.getName() ?? '';
			const rgb = (prim.getMaterial()?.getBaseColorFactor() ?? [1, 1, 1, 1]).slice(0, 3);
			const fallback = `#${rgb
				.map((v) => Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)))
				.map((v) => v.toString(16).padStart(2, '0'))
				.join('')}`;
			const c = PALETTE[mat] ?? fallback;
			for (let k = 0; k + 2 < n; k += 3) out.push({ p: [at(k), at(k + 1), at(k + 2)], mat, c });
		}
	}
	return out;
}

function centerXZ(tris: readonly Tri[]): Tri[] {
	let x0 = Infinity,
		x1 = -Infinity,
		z0 = Infinity,
		z1 = -Infinity;
	for (const t of tris)
		for (const [x, , z] of t.p) {
			if (x < x0) x0 = x;
			if (x > x1) x1 = x;
			if (z < z0) z0 = z;
			if (z > z1) z1 = z;
		}
	const cx = (x0 + x1) / 2;
	const cz = (z0 + z1) / 2;
	return tris.map((t) => ({
		...t,
		p: t.p.map(([x, y, z]): V3 => [x - cx, y, z - cz]) as Tri['p']
	}));
}

function write(name: string, tris: readonly Tri[]): Document {
	const doc = new Document();
	const buffer = doc.createBuffer();
	const mesh = doc.createMesh(name);
	const by = new Map<string, Tri[]>();
	for (const t of tris) by.set(t.c, [...(by.get(t.c) ?? []), t]);
	for (const [c, list] of by) {
		const linear = [1, 3, 5]
			.map((i) => parseInt(c.slice(i, i + 2), 16) / 255)
			.map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
		const mat = doc
			.createMaterial(`Nature_${c.slice(1)}`)
			.setBaseColorFactor([linear[0]!, linear[1]!, linear[2]!, 1])
			.setRoughnessFactor(1)
			.setMetallicFactor(0);
		const prim: Primitive = doc
			.createPrimitive()
			.setMaterial(mat)
			.setAttribute(
				'POSITION',
				doc
					.createAccessor()
					.setType('VEC3')
					.setArray(new Float32Array(list.flatMap((t) => t.p.flat())))
					.setBuffer(buffer)
			)
			.setIndices(
				doc
					.createAccessor()
					.setType('SCALAR')
					.setArray(new Uint32Array(list.length * 3).map((_, i) => i))
					.setBuffer(buffer)
			);
		mesh.addPrimitive(prim);
	}
	doc.createScene().addChild(doc.createNode(name).setMesh(mesh));
	return doc;
}

async function main() {
	const out = join(ROOT, EH98_PACKS.earthNature);
	await mkdir(out, { recursive: true });
	const io = await createIO();
	const only = process.argv.slice(2);
	let totalTris = 0;
	for (const id of NATURE_IDS) {
		if (only.length && !only.includes(id)) continue;
		const source = await readTris(join(ROOT, EH98_PACKS.nature, NATURE_FILES[id]));
		const prepped = CENTER_XZ.has(id) ? centerXZ(source) : source;
		totalTris += prepped.length;
		// The trees and bushes finer near the eye (#4294, #4504); the pack's own model is their far copy.
		const leafy = (NATURE_LEAFY_IDS as readonly string[]).includes(id);
		const bush = (NATURE_BUSH_IDS as readonly string[]).includes(id);
		const finer = leafy || bush || (NATURE_BARE_IDS as readonly string[]).includes(id);
		const seed = NATURE_IDS.indexOf(id) + 1;
		const models: [string, readonly Tri[]][] = finer
			? [
					[id, finerTree(prepped, bush ? BUSH_NEAR : leafy ? NEAR : BARE, seed)],
					...(leafy || bush
						? [[`${id}.mid`, finerTree(prepped, bush ? BUSH_MID : MID, seed)] as [string, Tri[]]]
						: []),
					[`${id}.far`, prepped]
				]
			: [[id, prepped]];
		for (const [name, tris] of models) {
			if (finer) console.log(`${name}: ${tris.length} tris`);
			await writeFile(join(out, `${name}.glb`), await io.writeBinary(write(name, tris)));
		}
	}
	console.log(`Prepared ${NATURE_IDS.length} nature models (${totalTris} tris) into ${out}`);
}
await main();
