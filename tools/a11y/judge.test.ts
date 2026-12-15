import { describe, expect, it } from 'vitest';
import {
	fatalCount,
	formatViolations,
	isFatal,
	RAID_HIDDEN,
	RAID_SHOWN,
	raidFailures,
	type AxeViolation
} from './judge.ts';

const contrast = (impact: AxeViolation['impact']): AxeViolation => ({
	id: 'color-contrast',
	impact,
	help: 'Elements must meet minimum color contrast ratio thresholds',
	nodes: [{ target: ['#resume'] }]
});

const v = (impact: AxeViolation['impact']): AxeViolation => ({
	id: 'button-name',
	impact,
	help: 'Buttons must have discernible text',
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
			'FAIL menu: button-name (serious) Buttons must have discernible text',
			'       #resume',
			'note menu: button-name (minor) Buttons must have discernible text',
			'       #resume'
		]);
	});
});

describe('contrast is not checked (#1494)', () => {
	it('a contrast finding no longer fails the run', () => {
		expect(isFatal(contrast('serious'))).toBe(false);
		expect(isFatal({ id: 'color-contrast-enhanced', impact: 'critical' })).toBe(false);
		expect(fatalCount([contrast('serious')], [], [])).toBe(0);
	});

	it('an unreached control still does, and so do other serious rules', () => {
		expect(fatalCount([contrast('serious')], ['#resume'], [])).toBe(1);
		expect(fatalCount([v('serious')], [], [])).toBe(1);
		expect(fatalCount([], [], ['#reset is visible'])).toBe(1);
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
