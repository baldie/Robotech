import { describe, expect, it } from 'vitest';
import { EXPERIMENTS } from '../../core/experiments';
import { pickHud } from './hudLook';

describe('the phone HUD look (#687)', () => {
	it('is compact unless the link or the stored pick says full', () => {
		expect(pickHud('')).toBe('compact');
		expect(pickHud('?hud=compact')).toBe('compact');
		expect(pickHud('?hud=FULL')).toBe('full');
		expect(pickHud('?hud=nonsense')).toBe('compact');
	});

	it('is an Experimental choice, compact first (#255)', () => {
		const hud = EXPERIMENTS.find((e) => e.param === 'hud');
		expect(hud?.kind).toBe('choice');
		expect(hud?.options.map((o) => o.value)).toEqual([null, 'full']);
		expect(pickHud(hud?.options[0]?.value ? `?hud=${hud.options[0].value}` : '')).toBe('compact');
	});
});
