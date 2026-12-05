import { Document } from '@gltf-transform/core';
import { KHRMaterialsPBRSpecularGlossiness } from '@gltf-transform/extensions';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { compressTextures, pruneMaps, resizeTextures } from './stages';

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

	it('keeps an extension slot keepMaps did ask for', async () => {
		const { doc, slots } = await docWithSpecularGlossiness();
		await pruneMaps(doc, ['baseColor', 'metallicRoughness']);
		expect(slots.getSpecularGlossinessTexture()).not.toBeNull();
		expect(doc.getRoot().listTextures()).toHaveLength(2);
	});
});

describe('resizeTextures', () => {
	it('clamps the longest edge to maxSize and preserves aspect ratio', async () => {
		const doc = new Document();
		const t = doc
			.createTexture()
			.setImage(await png(4096, 2048))
			.setMimeType('image/png');
		await resizeTextures(doc, 1024);
		const meta = await sharp(t.getImage() as Uint8Array).metadata();
		expect([meta.width, meta.height]).toEqual([1024, 512]);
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
