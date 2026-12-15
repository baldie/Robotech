import { describe, expect, it } from 'vitest';
import {
	contrastNeeded,
	contrastRatio,
	formatViolations,
	isFatal,
	panelContrast,
	parseRgb,
	RAID_HIDDEN,
	RAID_SHOWN,
	raidFailures,
	type AxeViolation
} from './judge.ts';

const v = (impact: AxeViolation['impact']): AxeViolation => ({
	id: 'color-contrast',
	impact,
	help: 'Elements must meet minimum color contrast ratio thresholds',
	nodes: [{ target: ['#resume'] }]
});

describe('the accessibility check (#1435)', () => {
	it('fails on serious and critical violations only', () => {
		expect(isFatal(v('critical'))).toBe(true);
		expect(isFatal(v('serious'))).toBe(true);
		expect(isFatal(v('moderate'))).toBe(false);
		expect(isFatal(v('minor'))).toBe(false);
		expect(isFatal(v(null))).toBe(false);
	});

	it('also fails on a missing main, a missing h1 and content outside a landmark (#1468)', () => {
		for (const id of ['landmark-one-main', 'page-has-heading-one', 'region'])
			expect(isFatal({ id, impact: 'moderate' })).toBe(true);
		expect(isFatal({ id: 'bypass', impact: 'moderate' })).toBe(false);
	});

	it('names the screen, the rule and each element', () => {
		expect(formatViolations('menu', [v('serious'), v('minor')])).toEqual([
			'FAIL menu: color-contrast (serious) Elements must meet minimum color contrast ratio thresholds',
			'       #resume',
			'note menu: color-contrast (minor) Elements must meet minimum color contrast ratio thresholds',
			'       #resume'
		]);
	});
});

describe('panel contrast (#1435)', () => {
	it('reads computed colours', () => {
		expect(parseRgb('rgb(4, 21, 11)')).toEqual({ r: 4, g: 21, b: 11, a: 1 });
		expect(parseRgb('rgba(0, 0, 0, 0.5)')).toEqual({ r: 0, g: 0, b: 0, a: 0.5 });
		expect(parseRgb('rgb(1 8 5 / 62%)')).toEqual({ r: 1, g: 8, b: 5, a: 0.62 });
		expect(parseRgb('oklch(0.5 0.1 120)')).toBeNull();
	});

	it('measures WCAG contrast', () => {
		const black = { r: 0, g: 0, b: 0, a: 1 };
		const white = { r: 255, g: 255, b: 255, a: 1 };
		expect(contrastRatio(black, white)).toBeCloseTo(21);
		expect(contrastRatio(white, white)).toBeCloseTo(1);
		// The theme's own note: --ui-phos-dim on --ui-fill is 11.4:1.
		expect(contrastRatio(parseRgb('rgb(111, 224, 140)')!, parseRgb('rgb(4, 21, 11)')!)).toBeCloseTo(
			11.4,
			1
		);
	});

	it('holds small text to 4.5:1 and large text to 3:1', () => {
		expect(contrastNeeded(16, 600)).toBe(4.5);
		expect(contrastNeeded(19, 700)).toBe(3);
		expect(contrastNeeded(24, 400)).toBe(3);
	});

	it('fails dim words on the fill and passes bright ones', () => {
		const fill = 'rgb(4, 21, 11)';
		const found = panelContrast([
			{ target: '#ok', color: 'rgb(141, 255, 168)', background: fill, fontPx: 16, weight: 600 },
			{ target: '#dim', color: 'rgb(29, 107, 54)', background: fill, fontPx: 16, weight: 600 }
		]);
		expect(found.map((v) => v.nodes[0]!.target[0])).toEqual(['#dim']);
		expect(found[0]!.impact).toBe('serious');
	});
});

describe('the raid cutscene check (#1468 review)', () => {
	const shown = Object.fromEntries(RAID_SHOWN.map((id) => [id, 'visible']));
	const hidden = Object.fromEntries(RAID_HIDDEN.map((id) => [id, 'hidden']));

	it('passes when the scene shows and the HUD hides', () => {
		expect(raidFailures({ ...shown, ...hidden })).toEqual([]);
	});

	it('fails when the scene or its bars are hidden, or missing', () => {
		expect(raidFailures({ ...shown, ...hidden, '#scene': 'hidden' })).toEqual([
			'#scene is hidden in a raid cutscene, it must show'
		]);
		expect(raidFailures({ ...hidden })).toHaveLength(RAID_SHOWN.length);
	});

	it('fails when the HUD stays up', () => {
		expect(raidFailures({ ...shown, ...hidden, '#reset': 'visible' })).toEqual([
			'#reset is visible in a raid cutscene, the HUD must hide'
		]);
	});
});
