import { Document } from '@gltf-transform/core';
import { KHRMaterialsPBRSpecularGlossiness } from '@gltf-transform/extensions';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { compressTextures, makeOpaque, pruneMaps, resizeTextures } from './stages';

async function png(width: number, height: number): Promise<Uint8Array> {
	const buf = await sharp({
		create: { width, height, channels: 3, background: { r: 200, g: 40, b: 40 } }
	})
		.png()
		.toBuffer();
	return new Uint8Array(buf);
}

async function docWithMaps() {
	const doc = new Document();
	const image = await png(8, 8);
	const tex = (name: string) =>
		doc.createTexture(name).setImage(image).setMimeType('image/png').setURI(`${name}.png`);
	const base = tex('base');
	const mr = tex('mr');
	const orphan = tex('orphan');
	const material = doc.createMaterial().setBaseColorTexture(base).setMetallicRoughnessTexture(mr);
	return { doc, material, base, mr, orphan };
}

describe('pruneMaps', () => {
	it('drops metallicRoughness when keep is baseColor only', async () => {
		const { doc, material } = await docWithMaps();
		await pruneMaps(doc, ['baseColor']);
		expect(material.getMetallicRoughnessTexture()).toBeNull();
		expect(material.getBaseColorTexture()).not.toBeNull();
	});

	it('removes textures left unreferenced after pruning', async () => {
		const { doc } = await docWithMaps();
		expect(doc.getRoot().listTextures()).toHaveLength(3);
		await pruneMaps(doc, ['baseColor']);
		expect(
			doc
				.getRoot()
				.listTextures()
				.map((t) => t.getName())
		).toEqual(['base']);
	});

	it('does nothing to a document with no textures', async () => {
		const doc = new Document();
		doc.createMaterial();
		await pruneMaps(doc, ['baseColor']);
		expect(doc.getRoot().listTextures()).toHaveLength(0);
	});

	/**
	 * meltrandi's albedo and its specular-glossiness map both live on
	 * KHR_materials_pbrSpecularGlossiness rather than on the material, so the
	 * five core slots do not see either of them. Before this, keepMaps
	 * ['baseColor'] still shipped a 366 KB specularGlossinessTexture.
	 */
	async function docWithSpecularGlossiness() {
		const doc = new Document();
		const image = await png(8, 8);
		const tex = (name: string) =>
			doc.createTexture(name).setImage(image).setMimeType('image/png').setURI(`${name}.png`);
		const specGloss = doc.createExtension(KHRMaterialsPBRSpecularGlossiness);
		const slots = specGloss
			.createPBRSpecularGlossiness()
			.setDiffuseTexture(tex('diffuse'))
			.setSpecularGlossinessTexture(tex('specGloss'));
		const material = doc.createMaterial('painted');
		material.setExtension('KHR_materials_pbrSpecularGlossiness', slots);
		return { doc, slots };
	}

	it('drops an extension specular-glossiness slot keepMaps did not ask for', async () => {
		const { doc, slots } = await docWithSpecularGlossiness();
		await pruneMaps(doc, ['baseColor']);
		expect(slots.getSpecularGlossinessTexture()).toBeNull();
		// diffuse is the albedo under another name, so baseColor keeps it.
		expect(slots.getDiffuseTexture()).not.toBeNull();
		expect(
			doc
				.getRoot()
				.listTextures()
				.map((t) => t.getName())
		).toEqual(['diffuse']);
	});

	/**
	 * A factor multiplies its map, so dropping the map and keeping the factor
	 * ships the factor alone. glTF defaults metallic and roughness to 1, and
	 * meltrandi's specular and glossiness were 1: the SDF-1 shipped as rough
	 * bare metal and the Queadluun-Rau as a black mirror, because spec-gloss
	 * scales diffuse by (1 - specular). The map's mean is what it contributed.
	 */
	async function flat(r: number, g: number, b: number, alpha?: number): Promise<Uint8Array> {
		const channels = alpha === undefined ? 3 : 4;
		const background = alpha === undefined ? { r, g, b } : { r, g, b, alpha: alpha / 255 };
		const buf = await sharp({ create: { width: 4, height: 4, channels, background } })
			.png()
			.toBuffer();
		return new Uint8Array(buf);
	}

	it('folds a dropped metallic-roughness map into the factors', async () => {
		const doc = new Document();
		const mr = doc
			.createTexture('mr')
			.setImage(await flat(0, 102, 51))
			.setMimeType('image/png');
		const material = doc.createMaterial().setMetallicRoughnessTexture(mr).setRoughnessFactor(0.5);
		await pruneMaps(doc, ['baseColor']);
		expect(material.getMetallicFactor()).toBeCloseTo(51 / 255, 2);
		expect(material.getRoughnessFactor()).toBeCloseTo(0.5 * (102 / 255), 2);
	});

	it('folds a dropped specular-glossiness map into the factors', async () => {
		const { doc, slots } = await docWithSpecularGlossiness();
		const sg = slots.getSpecularGlossinessTexture()!;
		// meltrandi's map is grey with alpha: near-black specular, low gloss.
		sg.setImage(await flat(10, 10, 10, 51));
		slots.setSpecularFactor([1, 1, 1]).setGlossinessFactor(1);
		await pruneMaps(doc, ['baseColor']);
		const linear = Math.pow((10 / 255 + 0.055) / 1.055, 2.4);
		for (const s of slots.getSpecularFactor()) expect(s).toBeCloseTo(linear, 3);
		expect(slots.getGlossinessFactor()).toBeCloseTo(51 / 255, 2);
	});

	it('keeps an extension slot keepMaps did ask for', async () => {
		const { doc, slots } = await docWithSpecularGlossiness();
		await pruneMaps(doc, ['baseColor', 'metallicRoughness']);
		expect(slots.getSpecularGlossinessTexture()).not.toBeNull();
		expect(doc.getRoot().listTextures()).toHaveLength(2);
	});
});

describe('resizeTextures', () => {
	async function resizedTo(
		width: number,
		height: number,
		maxSize: number
	): Promise<[number | undefined, number | undefined]> {
		const doc = new Document();
		const t = doc
			.createTexture()
			.setImage(await png(width, height))
			.setMimeType('image/png');
		await resizeTextures(doc, maxSize);
		const meta = await sharp(t.getImage() as Uint8Array).metadata();
		return [meta.width, meta.height];
	}

	it('clamps the longest edge to maxSize and preserves aspect ratio', async () => {
		// A power-of-two ratio, so this case passes either way - it cannot tell
		// a true aspect fit from a per-edge power-of-two snap. The two below can.
		expect(await resizedTo(4096, 2048, 1024)).toEqual([1024, 512]);
	});

	/**
	 * The two cases that separate the documented fit from a per-edge
	 * power-of-two snap. Under the old snap these were 1024x512 (aspect 1.5
	 * silently stretched to 2.0) and 1024x1024 (the short edge *upscaled* past
	 * the fit, inflating bytes). Every source texture today is square, so only
	 * a fixture like these holds the docblock honest for the next download.
	 */
	it('derives the short edge from the true ratio, not a power of two', async () => {
		// 1200x800 is 3:2. 1024 / 1200 * 800 = 682.67 -> 683.
		expect(await resizedTo(1200, 800, 1024)).toEqual([1024, 683]);
	});

	it('never upscales the short edge to reach a power of two', async () => {
		// 4096x3000 at quarter scale is 1024x750, and 750 stays 750.
		expect(await resizedTo(4096, 3000, 1024)).toEqual([1024, 750]);
	});

	it('keeps the long edge inside maxSize when maxSize is not a power of two', async () => {
		// Largest power of two at most 1000 is 512; 512 / 4096 * 2048 = 256.
		expect(await resizedTo(4096, 2048, 1000)).toEqual([512, 256]);
	});

	it('leaves a texture already under maxSize untouched', async () => {
		const doc = new Document();
		const original = await png(64, 32);
		const t = doc.createTexture().setImage(original).setMimeType('image/png');
		await resizeTextures(doc, 1024);
		expect(t.getImage()).toBe(original);
	});

	it('does nothing to a document with no textures', async () => {
		const doc = new Document();
		await resizeTextures(doc, 1024);
		expect(doc.getRoot().listTextures()).toHaveLength(0);
	});
});

describe('compressTextures', () => {
	it('converts textures to webp and leaves an already-webp texture alone', async () => {
		const doc = new Document();
		const a = doc
			.createTexture()
			.setImage(await png(16, 16))
			.setMimeType('image/png')
			.setURI('a.png');
		const already = new Uint8Array(
			await sharp(await png(16, 16))
				.webp()
				.toBuffer()
		);
		const b = doc.createTexture().setImage(already).setMimeType('image/webp').setURI('b.webp');
		await compressTextures(doc, 'webp');
		expect(a.getMimeType()).toBe('image/webp');
		expect(a.getURI()).toBe('a.webp');
		expect((await sharp(a.getImage() as Uint8Array).metadata()).format).toBe('webp');
		expect(b.getImage()).toBe(already);
	});

	it('does nothing to a document with no textures', async () => {
		const doc = new Document();
		await compressTextures(doc, 'webp');
		expect(doc.getRoot().listTextures()).toHaveLength(0);
		expect(doc.getRoot().listExtensionsUsed()).toHaveLength(0);
	});

	it('refuses two textures that would be written to the same URI', async () => {
		const doc = new Document();
		const image = await png(16, 16);
		doc.createTexture('a').setImage(image).setMimeType('image/png').setURI('shared.png');
		doc.createTexture('b').setImage(image).setMimeType('image/jpeg').setURI('shared.jpeg');
		await expect(compressTextures(doc, 'webp')).rejects.toThrow(/shared\.webp/);
	});
});

/**
 * #169: the SDF-1's bridge tower (1016) shipped as BLEND for the one glass
 * strip in its albedo's alpha. A blended mesh writes no depth, so the tower's
 * own inner faces drew over its outer walls and the hull read as hollow.
 */
describe('makeOpaque', () => {
	it('turns every blended or masked material opaque', () => {
		const doc = new Document();
		const blend = doc.createMaterial('glass').setAlphaMode('BLEND');
		const mask = doc.createMaterial('grille').setAlphaMode('MASK').setAlphaCutoff(0.3);
		const plain = doc.createMaterial('hull');
		expect(makeOpaque(doc)).toEqual(['glass', 'grille']);
		for (const material of [blend, mask, plain]) expect(material.getAlphaMode()).toBe('OPAQUE');
	});

	it('leaves a document with nothing translucent alone', () => {
		const doc = new Document();
		doc.createMaterial('hull');
		expect(makeOpaque(doc)).toEqual([]);
	});
});
