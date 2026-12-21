import { describe, expect, it } from 'vitest';
import { bakeData } from '../../../../tools/emblem/bake';
import { EMBLEM_DATA } from './unSpacyEmblem.data';
import { emblemHalf, emblemTriangles } from './unSpacyEmblem';

describe('the UN Spacy emblem (#2346)', () => {
	it('is baked from UN_Spacy_Logo.svg as it stands', () => {
		expect(JSON.parse(JSON.stringify(EMBLEM_DATA))).toEqual(bakeData());
	});
	it('winds every triangle clockwise in (u, v)', () => {
		for (const t of [...emblemTriangles(), ...emblemHalf(1), ...emblemHalf(-1)])
			expect(
				(t.b[0] - t.a[0]) * (t.c[1] - t.a[1]) - (t.b[1] - t.a[1]) * (t.c[0] - t.a[0])
			).toBeLessThan(0);
	});
	it('stays inside its outline and splits on the spine', () => {
		for (const t of emblemTriangles())
			for (const p of [t.a, t.b, t.c]) expect(Math.hypot(p[0], p[1])).toBeLessThanOrEqual(1.005);
		for (const t of emblemHalf(1))
			for (const p of [t.a, t.b, t.c]) expect(p[0]).toBeGreaterThanOrEqual(-1e-9);
		for (const t of emblemHalf(-1))
			for (const p of [t.a, t.b, t.c]) expect(p[0]).toBeLessThanOrEqual(1e-9);
	});
});
