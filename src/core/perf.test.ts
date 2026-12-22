import { describe, expect, it } from 'vitest';
import { pickPerf } from './perf';

describe('pickPerf', () => {
	it('is off unless asked', () => {
		expect(pickPerf('')).toBe('off');
		expect(pickPerf('?perf=off')).toBe('off');
		expect(pickPerf('?perf=nonsense')).toBe('off');
	});
	it('reads on and hold', () => {
		expect(pickPerf('?perf=on')).toBe('on');
		expect(pickPerf('?perf=1')).toBe('on');
		expect(pickPerf('?perf= HOLD ')).toBe('hold');
	});
});
