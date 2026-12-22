// Tint slots through the whole bake (#1043): a made-up pack, one part per
// slot and one with none, baked as a kit (cut, welded, joined, Draco) and read
// back both by glTF-Transform and by Babylon's loader as the game loads it.
// A kit that names no slot gets no second UV set, so every kit baked before
// slots is byte for byte as it was (`assets:verify` holds the real ones).
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Document, type NodeIO } from '@gltf-transform/core';
import draco3d from 'draco3dgltf';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SLOTS, SLOT_ATTRIBUTE, slotCode, type Slot } from '../../src/core/city/slots';
import type { KitId } from '../../src/core/city/kits';
import { loadInBabylon } from './babylon';
import { bakeKit, KIT_FILE, KITS_DIR } from './kit';
import type { KitConfig, MaterialStyle } from './kits';
import { createIO } from './run';

const PARTS = [...SLOTS, 'none'] as const;

/** A pack of one box per part, each with its own material `M_<part>`. */
function pack(): Document {
	const doc = new Document();
	const buffer = doc.createBuffer();
	const scene = doc.createScene();
	PARTS.forEach((part, k) => {
		// A unit box, each part a few metres along x so none weld together.
		const P: number[] = [];
		for (let i = 0; i < 8; i++) P.push(k * 3 + (i & 1), (i >> 1) & 1, (i >> 2) & 1);
		const I = [
			0, 1, 3, 0, 3, 2, 4, 6, 7, 4, 7, 5, 0, 4, 5, 0, 5, 1, 2, 3, 7, 2, 7, 6, 0, 2, 6, 0, 6, 4, 1,
			5, 7, 1, 7, 3
		];
		const material = doc.createMaterial(`M_${part}`).setBaseColorFactor([0.5, 0.4, 0.3, 1]);
		const prim = doc
			.createPrimitive()
			.setAttribute(
				'POSITION',
				doc.createAccessor().setType('VEC3').setArray(new Float32Array(P)).setBuffer(buffer)
			)
			.setIndices(
				doc.createAccessor().setType('SCALAR').setArray(new Uint32Array(I)).setBuffer(buffer)
			)
			.setMaterial(material);
		scene.addChild(doc.createNode(part).setMesh(doc.createMesh(part).addPrimitive(prim)));
	});
	doc.getRoot().setDefaultScene(scene);
	return doc;
}

const kit = (id: string, extra: Partial<KitConfig>): KitConfig => ({
	id: id as KitId,
	source: 'pack/scene.glb',
	private: true,
	licence: 'Model Information:\n* title: test pack\n',
	scale: 1,
	items: PARTS.map((p) => ({ id: p, nodes: [p] })),
	maxTextureSize: 64,
	pastel: 0,
	saturation: 1,
	...extra
});

let io: NodeIO;
let root: string;
beforeAll(async () => {
	io = (await createIO()).registerDependencies({
		'draco3d.decoder': await draco3d.createDecoderModule()
	});
	root = await mkdtemp(join(tmpdir(), 'slots-bake-'));
	await mkdir(join(root, 'pack'), { recursive: true });
	await writeFile(join(root, 'pack/scene.glb'), await io.writeBinary(pack()));
});
afterAll(async () => {
	await rm(root, { recursive: true, force: true });
});

/** Each item's distinct slot codes as baked, read back by glTF-Transform; null where it has none. */
async function bakedCodes(config: KitConfig): Promise<Record<string, number[] | null>> {
	const { findings } = await bakeKit(io, config, root, join(root, 'out'));
	expect(findings.filter((f) => f.severity === 'fail')).toEqual([]);
	const doc = await io.read(join(root, 'out', KITS_DIR, config.id, KIT_FILE));
	const out: Record<string, number[] | null> = {};
	for (const node of doc.getRoot().listScenes()[0]!.listChildren()) {
		const codes = new Set<number>();
		let any = false;
		for (const p of node.getMesh()!.listPrimitives()) {
			const a = p.getAttribute(SLOT_ATTRIBUTE);
			if (!a) continue;
			any = true;
			const arr = a.getArray()!;
			for (let i = 0; i < arr.length; i += 2) codes.add(Math.round(arr[i]!));
		}
		out[node.getName()] = any ? [...codes] : null;
	}
	return out;
}

const want = Object.fromEntries(PARTS.map((p) => [p, [p === 'none' ? 0 : slotCode(p as Slot)]]));

describe('tint slots through the bake (#1043)', () => {
	it('round-trips every slot name, named one material at a time', async () => {
		const materials: Record<string, MaterialStyle> = Object.fromEntries(
			SLOTS.map((s) => [`M_${s}`, { slot: s }])
		);
		expect(await bakedCodes(kit('slotsnamed', { materials }))).toEqual(want);
	});

	it('round-trips every slot name by rule, as the EH98 table names them', async () => {
		const rules = SLOTS.map((s) => ({ match: new RegExp(`^M_${s}$`), style: { slot: s } }));
		expect(await bakedCodes(kit('slotsrules', { rules }))).toEqual(want);
	});

	it('is read back by Babylon as uv2, as the game loads the kit', async () => {
		const rules = SLOTS.map((s) => ({ match: new RegExp(`^M_${s}$`), style: { slot: s } }));
		await bakedCodes(kit('slotsbabylon', { rules }));
		const loaded = await loadInBabylon(join(root, 'out', KITS_DIR, 'slotsbabylon', KIT_FILE));
		const byPart = Object.fromEntries(
			PARTS.map((p) => [
				p,
				Object.entries(loaded.uv2)
					.filter(([name]) => name === p || name.startsWith(`${p}_`))
					.flatMap(([, codes]) => codes)
			])
		);
		expect(byPart).toEqual(want);
	});

	it('bakes no second UV set into a kit that names no slot, so old kits keep their bytes', async () => {
		const plain = await bakedCodes(
			kit('slotsnone', { materials: { M_wall: { color: '#ff0000' } } })
		);
		expect(Object.values(plain).every((c) => c === null)).toBe(true);
	});
});
