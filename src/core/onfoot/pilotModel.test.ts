import { describe, expect, it } from 'vitest';
import { pickPilotModel } from './pilotModel';

describe('which pilot is drawn on foot (#649)', () => {
	it('is David’s TRELLIS pilot, standard', () => {
		expect(pickPilotModel('')).toBe('trellis');
		expect(pickPilotModel('?at=street')).toBe('trellis');
		expect(pickPilotModel('?pilot=new')).toBe('trellis');
	});

	it('is the old one with ?pilot=old, the kill switch', () => {
		expect(pickPilotModel('?pilot=old')).toBe('old');
		expect(pickPilotModel('?at=street&pilot=OLD')).toBe('old');
	});
});
