import { Document } from '@gltf-transform/core';
import { describe, expect, it } from 'vitest';
import { makeOpaque } from './stages';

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
