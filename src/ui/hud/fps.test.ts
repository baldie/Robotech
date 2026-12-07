import { describe, expect, it } from 'vitest';
import { createFpsReadout, fpsEnabled } from './fps';

/** A text element that counts its writes. */
function text() {
	let value: string | null = '';
	const writes: string[] = [];
	return {
		writes,
		get textContent() {
			return value;
		},
		set textContent(next: string | null) {
			writes.push(String(next));
			value = next;
		}
	};
}

/** Feeds `count` frames of `ms` each. */
function run(readout: ReturnType<typeof createFpsReadout>, count: number, ms: number) {
	for (let i = 0; i < count; i++) readout.frame(ms);
}

describe('the FPS readout (#167)', () => {
	it('shows dashes until the first window has passed', () => {
		const value = text();
		const readout = createFpsReadout(value);
		expect(value.textContent).toBe('--');
		run(readout, 10, 16);
		expect(value.textContent).toBe('--');
	});

	it('shows the average over about half a second, rounded', () => {
		const value = text();
		const readout = createFpsReadout(value);
		run(readout, 30, 1000 / 60);
		expect(value.textContent).toBe('60');
	});

	it('smooths a single slow frame instead of flickering to it', () => {
		const value = text();
		const readout = createFpsReadout(value);
		// 29 frames at 60 fps and one 50 ms hitch: about 55 over the window, not 20.
		run(readout, 29, 1000 / 60);
		readout.frame(50);
		expect(Number(value.textContent)).toBeGreaterThanOrEqual(53);
		expect(Number(value.textContent)).toBeLessThanOrEqual(57);
	});

	it('holds a reading between windows and writes only when the number changes', () => {
		const value = text();
		const readout = createFpsReadout(value);
		run(readout, 30, 1000 / 60);
		const after = value.writes.length;
		run(readout, 29, 1000 / 60);
		readout.frame(1000 / 60);
		expect(value.textContent).toBe('60');
		expect(value.writes.length).toBe(after);
	});

	it('follows a drop in the frame rate in the next window', () => {
		const value = text();
		const readout = createFpsReadout(value);
		run(readout, 30, 1000 / 60);
		run(readout, 15, 1000 / 30);
		expect(value.textContent).toBe('30');
	});

	it('is the same number every run under a fixed 16 ms frame (the visual shots)', () => {
		const a = text();
		const b = text();
		run(createFpsReadout(a), 40, 16);
		run(createFpsReadout(b), 40, 16);
		expect(a.textContent).toBe(b.textContent);
		expect(a.textContent).toBe('63');
	});

	it('drops a gap of a second or more (a hidden tab) rather than averaging it in', () => {
		const value = text();
		const readout = createFpsReadout(value);
		// Averaged in, the gap would close the window at about 6 fps.
		run(readout, 29, 1000 / 60);
		readout.frame(5000);
		readout.frame(1000 / 60);
		expect(value.textContent).toBe('--');
		run(readout, 30, 1000 / 60);
		expect(value.textContent).toBe('60');
		expect(value.writes).toEqual(['--', '60']);
	});

	it('ignores a zero or negative delta', () => {
		const value = text();
		const readout = createFpsReadout(value);
		readout.frame(0);
		readout.frame(-5);
		run(readout, 30, 1000 / 60);
		expect(value.textContent).toBe('60');
	});
});

describe('?fps=', () => {
	it('is on by default', () => {
		expect(fpsEnabled('')).toBe(true);
		expect(fpsEnabled('?intro=0')).toBe(true);
		expect(fpsEnabled('?fps=on')).toBe(true);
	});

	it('is off for off, 0, false or hide', () => {
		for (const search of ['?fps=off', '?fps=0', '?fps=false', '?fps=%20HIDE%20'])
			expect(fpsEnabled(search)).toBe(false);
	});
});
