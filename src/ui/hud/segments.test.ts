import { describe, expect, it } from 'vitest';
import { LIT_SEGMENTS, segmentSvg } from './segments';

const lit = (svg: string) => (svg.match(/class="on"/g) ?? []).length;
const ghost = (svg: string) => (svg.match(/class="off"/g) ?? []).length;
const digits = (svg: string) => (svg.match(/<g /g) ?? []).length;

describe('segmentSvg', () => {
	it('lights the segments of each digit and ghosts the rest', () => {
		const svg = segmentSvg('120');
		expect(digits(svg)).toBe(3);
		expect(lit(svg)).toBe(2 + 5 + 6);
		expect(ghost(svg)).toBe(21 - 13);
	});
	it('pads on the left with unlit digits, as a real readout does', () => {
		const svg = segmentSvg('7', 3);
		expect(digits(svg)).toBe(3);
		expect(lit(svg)).toBe(3);
	});
	it('grows rather than truncates when the number is wider than the readout', () => {
		expect(digits(segmentSvg('1000', 3))).toBe(4);
	});
	it('draws an unknown character as an unlit digit', () => {
		expect(lit(segmentSvg('-', 1))).toBe(0);
	});
	it('is decoration: hidden from assistive tech, which reads the number itself', () => {
		expect(segmentSvg('120')).toContain('aria-hidden="true"');
	});
	it('knows every digit', () => {
		expect(LIT_SEGMENTS.map((s) => s.length)).toEqual([6, 2, 5, 5, 4, 5, 6, 3, 7, 6]);
	});
});
