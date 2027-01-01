import { describe, expect, it } from 'vitest';
import { PHONE } from '../release/devices.ts';
import { SHOTS } from './shots.ts';
import { touchLayoutProblems, touchTargetProblems, type Box } from './touchLayout.ts';

const view = { width: 412, height: 839 };
const box = (id: string, left: number, top: number, w: number, h: number): Box => ({
	id,
	left,
	top,
	right: left + w,
	bottom: top + h
});

describe('touchLayoutProblems (#1430)', () => {
	it("passes the phone's real flight HUD, read from a Pixel 7 run", () => {
		// What the phone boot check read after its flight (rounded).
		const controls = [
			box('#reset', 220.7, 10.5, 119.7, 44),
			box('#menu', 346, 10.5, 58, 44),
			box('#transform', 292.4, 767.6, 105.6, 56),
			box('#battloid', 307, 703.2, 91, 56),
			box('#fire', 307, 638.8, 91, 56),
			box('#missile', 257.3, 574.4, 140.7, 56)
		];
		expect(touchLayoutProblems({ viewport: view, controls })).toEqual([]);
	});

	it('names a control that leaves the screen, on any side', () => {
		const problems = touchLayoutProblems({
			viewport: view,
			controls: [
				box('#fire', 380, 600, 60, 48),
				box('#menu', 10, -4, 58, 44),
				box('#hop', 300, 820, 90, 48)
			]
		});
		expect(problems).toHaveLength(3);
		expect(problems[0]).toMatch(/^#fire is off the 412×839 screen/);
		expect(problems[1]).toMatch(/^#menu is off/);
		expect(problems[2]).toMatch(/^#hop is off/);
	});

	it('names every pair that overlaps, and only those', () => {
		const problems = touchLayoutProblems({
			viewport: view,
			controls: [
				box('#fire', 300, 600, 90, 56),
				box('#missile', 250, 640, 140, 56),
				box('#hop', 300, 760, 90, 48)
			]
		});
		expect(problems).toEqual(['#fire overlaps #missile by 90×16 px']);
	});

	it('lets touching edges and sub-pixel rounding pass', () => {
		const problems = touchLayoutProblems({
			viewport: view,
			controls: [
				box('#fire', 300, 600, 90, 56),
				box('#battloid', 300, 656.3, 90, 56),
				box('#transform', 300.2, 783, 112.2, 56.3)
			]
		});
		expect(problems).toEqual([]);
	});
});

describe('the phone shots (#1430)', () => {
	const phone = SHOTS.filter((s) => s.device === 'phone');

	it('cover the menu, the HUD in flight, on foot and in a car', () => {
		expect(phone.map((s) => s.name).sort()).toEqual([
			'phone-car',
			'phone-flight',
			'phone-foot',
			'phone-menu'
		]);
	});

	it('open the menu by a tap, as a thumb does', () => {
		const menu = phone.find((s) => s.name === 'phone-menu')!;
		expect(menu.steps?.some((step) => step.tap === '#menu')).toBe(true);
	});

	it('stage no foes (no `shotfoes`) and never the boss', () => {
		for (const shot of phone) expect(shot.query).not.toMatch(/shotfoes|beaconpose|boss/);
	});

	it('run as a touch phone at a high DPR', () => {
		expect(PHONE.hasTouch).toBe(true);
		expect(PHONE.isMobile).toBe(true);
		expect(PHONE.deviceScaleFactor).toBeGreaterThanOrEqual(2.5);
		expect(PHONE.viewport!.width).toBeLessThan(PHONE.viewport!.height);
	});
});

describe('touchTargetProblems (#4311)', () => {
	const layout = (...controls: Box[]) => ({ viewport: view, controls });

	it('passes 48 px buttons with 6 px between', () => {
		expect(
			touchTargetProblems(layout(box('#fire', 300, 700, 100, 48), box('#hop', 300, 646, 100, 48)))
		).toEqual([]);
	});

	it('names a button under 48 px on either side', () => {
		expect(touchTargetProblems(layout(box('#menu', 300, 10, 58, 44)))).toEqual([
			'#menu is 58×44 px, under 48×48'
		]);
		expect(touchTargetProblems(layout(box('#fire', 300, 10, 40, 60)))).toEqual([
			'#fire is 40×60 px, under 48×48'
		]);
	});

	it('names two buttons closer than 6 px, side by side or one over the other', () => {
		expect(touchTargetProblems(layout(box('#a', 0, 0, 60, 60), box('#b', 64, 0, 60, 60)))).toEqual([
			'#a is only 4 px from #b, under 6'
		]);
		expect(touchTargetProblems(layout(box('#a', 0, 0, 60, 60), box('#b', 20, 62, 60, 60)))).toEqual(
			['#a is only 2 px from #b, under 6']
		);
	});

	it('leaves overlap to touchLayoutProblems, and the radar alone', () => {
		expect(touchTargetProblems(layout(box('#a', 0, 0, 60, 60), box('#b', 20, 20, 60, 60)))).toEqual(
			[]
		);
		expect(
			touchTargetProblems(layout(box('#radar', 0, 0, 126, 126), box('#a', 127, 0, 60, 60)))
		).toEqual([]);
	});
});
