import { describe, expect, it } from 'vitest';
import { EXPERIMENTS } from '../experiments';
import { openNetPipe, pickNetPipe } from './netpipe';

/** Which pipe single player's server is across (#2432, multiplayer spec phase 4b). */
describe('netpipe (#2432)', () => {
	it('is the loopback unless the link says the Worker, and with the AI editor always', () => {
		expect(pickNetPipe('')).toBe('loopback');
		expect(pickNetPipe('?netpipe=nonsense')).toBe('loopback');
		expect(pickNetPipe('?netpipe=worker')).toBe('worker');
		expect(pickNetPipe('?netpipe=worker', true)).toBe('loopback');
	});

	it('builds only the one that was picked: off, no Worker is ever made', async () => {
		const made: string[] = [];
		const make = {
			loopback: () => void made.push('loopback'),
			worker: () => Promise.resolve(void made.push('worker'))
		};
		await openNetPipe('loopback', make);
		expect(made).toEqual(['loopback']);
		await openNetPipe('worker', make);
		expect(made).toEqual(['loopback', 'worker']);
	});

	it('is in the Experimental section, off as it ships', () => {
		const entry = EXPERIMENTS.find((e) => e.param === 'netpipe');
		expect(entry?.options.map((o) => o.value)).toEqual([null, 'worker']);
	});
});
