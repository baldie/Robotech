import { describe, expect, it } from 'vitest';
import {
	edgeShare,
	inDiamonds,
	pickSpeedLines,
	SPEED_LINES_INNER,
	SPEED_LINES_MAX,
	SPEED_LINES_MIN,
	speedLineCel,
	speedLinesActive
} from './speedLines';

function seeded(seed: number) {
	let s = seed;
	return () => {
		s = (s * 1664525 + 1013904223) % 4294967296;
		return s / 4294967296;
	};
}

describe('speed lines (#270)', () => {
	it('are off unless asked for', () => {
		expect(pickSpeedLines('')).toBe(false);
		expect(pickSpeedLines('?speedlines=on')).toBe(true);
	});

	it('show only while boosting above 90% of the boost speed', () => {
		expect(speedLinesActive(true, 290, 320, false)).toBe(true);
		expect(speedLinesActive(true, 288, 320, false)).toBe(false);
		expect(speedLinesActive(false, 320, 320, false)).toBe(false);
	});

	it('are gone the frame the boost lets go, well inside two frames', () => {
		expect(speedLinesActive(true, 320, 320, false)).toBe(true);
		expect(speedLinesActive(false, 320, 320, false)).toBe(false);
	});

	it('do nothing under reduced motion', () => {
		expect(speedLinesActive(true, 320, 320, true)).toBe(false);
	});

	it('hold 12 to 20 lines, each starting in the outer third and clear of the diamonds', () => {
		for (let seed = 1; seed < 40; seed++) {
			const lines = speedLineCel(seeded(seed), 1280, 720, { x: 640, y: 360 });
			expect(lines.length).toBeGreaterThanOrEqual(SPEED_LINES_MIN - 4);
			expect(lines.length).toBeLessThanOrEqual(SPEED_LINES_MAX);
			for (const l of lines) {
				expect(edgeShare(l.x0, l.y0, 1280, 720)).toBeGreaterThanOrEqual(SPEED_LINES_INNER);
				expect(edgeShare(l.x1, l.y1, 1280, 720)).toBeGreaterThanOrEqual(SPEED_LINES_INNER - 1e-9);
				expect(inDiamonds(l.x0, l.y0, 1280, 720)).toBe(false);
				expect(inDiamonds(l.x1, l.y1, 1280, 720)).toBe(false);
			}
		}
	});

	it('draw nothing when the vanishing point is behind the camera', () => {
		expect(speedLineCel(seeded(1), 1280, 720, null)).toEqual([]);
	});
});
