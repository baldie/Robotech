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

	it('wears CVR-3 on Earth only (#2911), unless ?pilot= says otherwise', () => {
		expect(pickPilotModel('', false)).toBe('cvr3');
		expect(pickPilotModel('?biome=earth', false)).toBe('cvr3');
		expect(pickPilotModel('?pilot=trellis', false)).toBe('trellis');
		expect(pickPilotModel('?pilot=old', false)).toBe('old');
		// No word puts the armour on in Macross City.
		expect(pickPilotModel('?pilot=cvr3', true)).toBe('trellis');
	});
});
