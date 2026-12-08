import { Document } from '@gltf-transform/core';
import type { Material, Primitive } from '@gltf-transform/core';
import { KHRMaterialsSpecular } from '@gltf-transform/extensions';
import { describe, expect, it } from 'vitest';
import { makeMask, makeOpaque, mergeByVertexColour, setMetallic } from './stages';

/**
 * #169: the SDF-1's bridge tower (1016) shipped as BLEND for the one glass
 * strip in its albedo's alpha. A blended mesh writes no depth, so the tower's
 * own inner faces drew over its outer walls and the hull read as hollow.
 * makeOpaque flattens only the materials a variant names, so a real cut-out
 * elsewhere in the model keeps its alpha.
 */
describe('makeOpaque', () => {
	it('turns the named materials opaque and returns the ones it changed', () => {
		const doc = new Document();
		const glass = doc.createMaterial('glass').setAlphaMode('BLEND');
		const grille = doc.createMaterial('grille').setAlphaMode('MASK').setAlphaCutoff(0.3);
		const hull = doc.createMaterial('hull');
		expect(makeOpaque(doc, ['glass', 'hull'])).toEqual(['glass']);
		expect(glass.getAlphaMode()).toBe('OPAQUE');
		expect(hull.getAlphaMode()).toBe('OPAQUE');
		// Not named: a cut-out stays a cut-out.
		expect(grille.getAlphaMode()).toBe('MASK');
	});

	it('refuses a name the document does not have', () => {
		const doc = new Document();
		doc.createMaterial('glass').setAlphaMode('BLEND');
		expect(() => makeOpaque(doc, ['glass', '9999'])).toThrow(/9999/);
	});

	it('changes nothing when no name is given', () => {
		const doc = new Document();
		const glass = doc.createMaterial('glass').setAlphaMode('BLEND');
		expect(makeOpaque(doc, [])).toEqual([]);
		expect(glass.getAlphaMode()).toBe('BLEND');
	});
});

/**
 * #177: the VF-1's insignia (the UN Spacy roundel, the Skull Squadron emblems)
 * are BLEND decals whose alpha is a real cut-out: drawn opaque they show their
 * square backgrounds. makeMask keeps the cut-out but tests it instead of
 * blending, so the decals write depth and draw with the opaque meshes.
 */
describe('makeMask', () => {
	it('alpha-tests the named materials at the cutoff and returns the ones it changed', () => {
		const doc = new Document();
		const decal = doc.createMaterial('decal').setAlphaMode('BLEND');
		const cut = doc.createMaterial('cut').setAlphaMode('MASK').setAlphaCutoff(0.5);
		const glass = doc.createMaterial('glass').setAlphaMode('BLEND');
		expect(makeMask(doc, { decal: 0.5, cut: 0.5 })).toEqual(['decal']);
		expect(decal.getAlphaMode()).toBe('MASK');
		expect(decal.getAlphaCutoff()).toBe(0.5);
		expect(cut.getAlphaMode()).toBe('MASK');
		// Not named: the canopy keeps its blend.
		expect(glass.getAlphaMode()).toBe('BLEND');
	});

	it('sets the cutoff it is given', () => {
		const doc = new Document();
		const decal = doc.createMaterial('decal').setAlphaMode('BLEND');
		makeMask(doc, { decal: 0.3 });
		expect(decal.getAlphaCutoff()).toBe(0.3);
	});

	it('refuses a name the document does not have', () => {
		const doc = new Document();
		doc.createMaterial('decal').setAlphaMode('BLEND');
		expect(() => makeMask(doc, { decal: 0.5, missing: 0.5 })).toThrow(/missing/);
	});

	it('refuses a cutoff outside 0..1', () => {
		const doc = new Document();
		doc.createMaterial('decal').setAlphaMode('BLEND');
		expect(() => makeMask(doc, { decal: 1.5 })).toThrow(/cutoff/);
	});
});

/**
 * #212: the Nupetiet model's one material sets a roughness factor and no
 * metallic one, and glTF defaults metallic to 1. A fully metallic hull with no
 * metallic map reflects only the environment, and the battle's environment is
 * black space, so the hull drew near black. setMetallic overrides the factor on
 * the named materials only.
 */
describe('setMetallic', () => {
	it('sets the metallic factor of the named materials and returns the ones it changed', () => {
		const doc = new Document();
		const hull = doc.createMaterial('hull');
		const trim = doc.createMaterial('trim').setMetallicFactor(0);
		const chrome = doc.createMaterial('chrome');
		expect(setMetallic(doc, { hull: 0, trim: 0 })).toEqual(['hull']);
		expect(hull.getMetallicFactor()).toBe(0);
		expect(trim.getMetallicFactor()).toBe(0);
		// Not named: keeps the glTF default.
		expect(chrome.getMetallicFactor()).toBe(1);
	});

	it('refuses a name the document does not have', () => {
		const doc = new Document();
		doc.createMaterial('hull');
		expect(() => setMetallic(doc, { hull: 0, missing: 0 })).toThrow(/missing/);
	});

	it('refuses a factor outside 0..1', () => {
		const doc = new Document();
		doc.createMaterial('hull');
		expect(() => setMetallic(doc, { hull: -0.1 })).toThrow(/metallic/);
	});
});

/**
 * #258: the hero's guardian variant draws 151 primitives, because most of its
 * 39 pivots carry several of its ~50 materials, and 33 of those materials are
 * a flat colour that differs from its neighbours only in baseColorFactor.
 * mergeByVertexColour folds such materials into one, carrying each one's colour
 * on the vertices instead, so a join leaves one draw where there were several.
 */
describe('mergeByVertexColour', () => {
	function triangle(doc: Document, material: Material, colour?: number[]): Primitive {
		const buffer = doc.getRoot().listBuffers()[0] ?? doc.createBuffer();
		const prim = doc
			.createPrimitive()
			.setAttribute(
				'POSITION',
				doc
					.createAccessor()
					.setType('VEC3')
					.setArray(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]))
					.setBuffer(buffer)
			)
			.setMaterial(material);
		if (colour) {
			prim.setAttribute(
				'COLOR_0',
				doc
					.createAccessor()
					.setType('VEC4')
					.setArray(new Float32Array([...colour, ...colour, ...colour]))
					.setBuffer(buffer)
			);
		}
		doc.createMesh().addPrimitive(prim);
		return prim;
	}
	function colours(prim: Primitive): number[][] {
		const c = prim.getAttribute('COLOR_0')!;
		expect(c.getType()).toBe('VEC3');
		return [0, 1, 2].map((i) => [...c.getElement(i, [0, 0, 0])]);
	}

	it('folds flat colours that differ only in their factor into one white material', () => {
		const doc = new Document();
		const red = doc
			.createMaterial('red')
			.setBaseColorFactor([0.8, 0, 0, 1])
			.setRoughnessFactor(0.5);
		const blue = doc
			.createMaterial('blue')
			.setBaseColorFactor([0, 0, 0.5, 1])
			.setRoughnessFactor(0.5);
		const a = triangle(doc, red);
		const b = triangle(doc, blue);
		expect(mergeByVertexColour(doc)).toEqual({ before: 2, after: 1 });
		expect(a.getMaterial()).toBe(b.getMaterial());
		expect(a.getMaterial()!.getBaseColorFactor()).toEqual([1, 1, 1, 1]);
		expect(a.getMaterial()!.getRoughnessFactor()).toBe(0.5);
		expect(colours(a)[0]![0]).toBeCloseTo(0.8);
		expect(colours(b)[2]).toEqual([0, 0, 0.5]);
		expect(doc.getRoot().listMaterials()).toHaveLength(1);
	});

	it('multiplies a colour the vertices already carry, as the renderer would have', () => {
		const doc = new Document();
		const grey = doc.createMaterial('grey').setBaseColorFactor([0.5, 0.5, 0.5, 1]);
		const black = doc.createMaterial('black').setBaseColorFactor([0, 0, 0, 1]);
		const a = triangle(doc, grey, [0.5, 1, 1, 1]);
		triangle(doc, black);
		mergeByVertexColour(doc);
		expect(colours(a)[0]).toEqual([0.25, 0.5, 0.5]);
	});

	it('keeps materials apart that differ in anything but the factor', () => {
		const doc = new Document();
		const smooth = doc
			.createMaterial('smooth')
			.setBaseColorFactor([1, 0, 0, 1])
			.setRoughnessFactor(0.2);
		const rough = doc
			.createMaterial('rough')
			.setBaseColorFactor([0, 1, 0, 1])
			.setRoughnessFactor(0.9);
		const a = triangle(doc, smooth);
		const b = triangle(doc, rough);
		expect(mergeByVertexColour(doc)).toEqual({ before: 2, after: 2 });
		expect(a.getMaterial()).toBe(smooth);
		expect(b.getMaterial()).toBe(rough);
		expect(a.getAttribute('COLOR_0')).toBeNull();
	});

	it('leaves blended materials alone: their factor carries the alpha', () => {
		const doc = new Document();
		const glass = doc
			.createMaterial('glass')
			.setBaseColorFactor([0, 1, 1, 0.25])
			.setAlphaMode('BLEND');
		const tint = doc
			.createMaterial('tint')
			.setBaseColorFactor([1, 0, 1, 0.25])
			.setAlphaMode('BLEND');
		const a = triangle(doc, glass);
		triangle(doc, tint);
		expect(mergeByVertexColour(doc)).toEqual({ before: 2, after: 2 });
		expect(a.getMaterial()).toBe(glass);
	});

	it('merges identical materials without colouring the vertices', () => {
		const doc = new Document();
		const texture = doc
			.createTexture('paint')
			.setImage(new Uint8Array([1, 2, 3]))
			.setMimeType('image/png');
		const one = doc.createMaterial('one').setBaseColorTexture(texture);
		const two = doc.createMaterial('two').setBaseColorTexture(texture);
		const other = doc.createMaterial('other').setBaseColorTexture(
			doc
				.createTexture('decal')
				.setImage(new Uint8Array([9]))
				.setMimeType('image/png')
		);
		const a = triangle(doc, one);
		const b = triangle(doc, two);
		const c = triangle(doc, other);
		expect(mergeByVertexColour(doc)).toEqual({ before: 3, after: 2 });
		expect(a.getMaterial()).toBe(b.getMaterial());
		expect(c.getMaterial()).toBe(other);
		expect(a.getAttribute('COLOR_0')).toBeNull();
	});

	it('drops texture coordinates from a primitive whose material reads no map', () => {
		const doc = new Document();
		const flat = doc.createMaterial('flat');
		const texture = doc
			.createTexture('paint')
			.setImage(new Uint8Array([1]))
			.setMimeType('image/png');
		const painted = doc.createMaterial('painted').setBaseColorTexture(texture);
		const uv = () =>
			doc
				.createAccessor()
				.setType('VEC2')
				.setArray(new Float32Array(6))
				.setBuffer(doc.getRoot().listBuffers()[0]!);
		const a = triangle(doc, flat).setAttribute('TEXCOORD_0', uv()).setAttribute('TEXCOORD_1', uv());
		const b = triangle(doc, painted).setAttribute('TEXCOORD_0', uv());
		mergeByVertexColour(doc);
		expect(a.listSemantics()).toEqual(['POSITION']);
		expect(b.listSemantics()).toEqual(['POSITION', 'TEXCOORD_0']);
	});

	it('merges roughnesses within the tolerance, keeping the most-drawn one', () => {
		const doc = new Document();
		const grey = doc
			.createMaterial('grey')
			.setBaseColorFactor([0.5, 0.5, 0.5, 1])
			.setRoughnessFactor(0.5);
		const dark = doc
			.createMaterial('dark')
			.setBaseColorFactor([0.1, 0.1, 0.1, 1])
			.setRoughnessFactor(0.6);
		const matte = doc
			.createMaterial('matte')
			.setBaseColorFactor([0.1, 0.1, 0.1, 1])
			.setRoughnessFactor(1);
		triangle(doc, dark);
		const a = triangle(doc, grey);
		triangle(doc, grey);
		const c = triangle(doc, matte);
		expect(mergeByVertexColour(doc, { roughness: 0.1 })).toEqual({ before: 3, after: 2 });
		expect(a.getMaterial()!.getRoughnessFactor()).toBe(0.5);
		expect(c.getMaterial()).toBe(matte);
	});

	it('drops a specular extension left at its defaults, which draws as none', () => {
		const doc = new Document();
		const specular = doc.createExtension(KHRMaterialsSpecular);
		const plain = doc.createMaterial('plain').setBaseColorFactor([1, 0, 0, 1]);
		const noop = doc
			.createMaterial('noop')
			.setBaseColorFactor([0, 1, 0, 1])
			.setExtension('KHR_materials_specular', specular.createSpecular());
		const real = doc
			.createMaterial('real')
			.setBaseColorFactor([0, 0, 1, 1])
			.setExtension('KHR_materials_specular', specular.createSpecular().setSpecularFactor(0.2));
		const a = triangle(doc, plain);
		const b = triangle(doc, noop);
		const c = triangle(doc, real);
		expect(mergeByVertexColour(doc)).toEqual({ before: 3, after: 2 });
		expect(a.getMaterial()).toBe(b.getMaterial());
		expect(c.getMaterial()).toBe(real);
	});
});
