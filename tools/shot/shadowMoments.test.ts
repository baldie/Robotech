import { describe, expect, it } from 'vitest';
import { SCENARIOS } from './scenarios.ts';
import { SHADOW_MOMENTS, shadowReport } from './shadowMoments.ts';

describe('the shadow check (#1650)', () => {
	it('runs over real shot moments, the planted beacon first', () => {
		expect(SHADOW_MOMENTS[0]).toBe('destroid-volley');
		for (const name of SHADOW_MOMENTS) expect(SCENARIOS[name], name).toBeDefined();
	});

	it('names each uncast mesh once, with its view and the moments it showed in', () => {
		const report = shadowReport({
			a: [
				{ mesh: 'Strike: beacon 0', view: 'Strike' },
				{ mesh: 'Strike: lamp', view: 'Strike' }
			],
			b: [{ mesh: 'Strike: beacon 0', view: 'Strike' }],
			c: []
		});
		expect(report).toEqual([
			'uncast: "Strike: beacon 0" (view Strike) in a, b',
			'uncast: "Strike: lamp" (view Strike) in a',
			'2 meshes neither cast a shadow nor say why not: cast them, or noShadow(meshes, reason) (src/render/shadowPolicy.ts)'
		]);
		expect(shadowReport({ a: [] })).toEqual([]);
	});
});
