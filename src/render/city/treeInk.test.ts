// The fold past which a kit item's crease is inked (kitView creaseOf): the
// Earth town's far trees take no line on their crowns' 42° folds (#4294).
import { describe, expect, it } from 'vitest';
import { NATURE_COPY_IDS, NATURE_IDS } from '../../core/earth/naturePlans';
import { creaseOf } from './kitView';

describe('the ink on trees', () => {
	it("leaves the Earth town's far trees' folds bare, and inks every other plant and rock as the city", () => {
		for (const id of [...NATURE_IDS, ...NATURE_COPY_IDS])
			expect(creaseOf('nature', id), id).toBe(id.endsWith('.far') ? 70 : 40);
	});

	it("keeps the other kits' as they were, their far copies too", () => {
		expect(creaseOf('grove', 'a')).toBe(70);
		expect(creaseOf('homes', 'ranch.far')).toBe(40);
	});
});
