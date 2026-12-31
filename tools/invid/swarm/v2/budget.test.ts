// The estimator (#4051): whether §9's least search fits its time at a measured pace.
import { describe, expect, it } from 'vitest';
import { estimate, LEAST, type Plan } from './budget';

const plan: Plan = { ...LEAST, perTown: { 5: 6, 16: 2 }, controls: 2, spare: 0 };
const pace = { 5: 2400, 16: 800 };

describe('the estimate', () => {
	it('adds up: every vector and control, in every town, generation and start', () => {
		const e = estimate(plan, pace);
		// 8 encounters × 10 arms × 2 towns × 5 generations × 2 starts.
		expect(e.encounters).toBe(1600);
		// 6/2400 + 2/800 = 0.005 h an arm and town.
		expect(e.hours).toBeCloseTo(1, 9);
		expect(e.generationsPerHour).toBeCloseTo(10, 9);
		expect(e).toMatchObject({ fits: true, short: 0, within: 2, under: [], mostPerTown: 16 });
	});
	it('says by how much it does not fit, with time kept back', () => {
		const e = estimate({ ...plan, perTown: { 5: 12, 16: 4 }, spare: 0.25 }, pace);
		expect(e).toMatchObject({ fits: false, within: 1.5, mostPerTown: 12 });
		expect(e.short).toBeCloseTo(0.5, 9);
	});
	it('names what is less than the spec asks for', () => {
		const e = estimate({ ...plan, starts: 1, towns: 1 }, pace);
		expect(e.under).toEqual(['1 starts, not 2', '1 towns, not 2']);
	});
	it('makes up no pace, and takes no plan that is none', () => {
		expect(() => estimate({ ...plan, perTown: { 3: 1 } }, pace)).toThrow('Nobody has measured 3');
		expect(() => estimate({ ...plan, perTown: {} }, pace)).toThrow('No encounters');
		expect(() => estimate({ ...plan, vectors: 0 }, pace)).toThrow('vectors');
		expect(() => estimate({ ...plan, spare: 1 }, pace)).toThrow('spare');
		expect(() => estimate({ ...plan, controls: -1 }, pace)).toThrow('controls');
	});
});
