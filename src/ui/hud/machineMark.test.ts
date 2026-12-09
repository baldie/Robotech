import { describe, expect, it } from 'vitest';
import { machineMark } from './machineMark';

describe('your Veritech marked while you are out of it (#451)', () => {
	it('marks it under attack first, then the spare, and never from inside it', () => {
		expect(machineMark(true, true, true)).toBe('attack');
		expect(machineMark(true, true, false)).toBe('attack');
		expect(machineMark(true, false, true)).toBe('spare');
		expect(machineMark(true, false, false)).toBeNull();
		expect(machineMark(false, true, true)).toBeNull();
	});
});
