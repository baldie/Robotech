import { Document } from '@gltf-transform/core';
import { describe, expect, it } from 'vitest';
import { makeMask, makeOpaque } from './stages';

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
