// Where the page finds the server, and its switch (#1799, written first).
import { describe, expect, it } from 'vitest';
import { EXPERIMENTS } from '../experiments';
import { MP_SERVER_PORT, MP_SERVER_URL, pickMpHost } from './host';

describe('the multiplayer server the page connects to (#1799, spec section 4.8)', () => {
	it('is on a pinned port of its own, never one of the pages', () => {
		expect(MP_SERVER_PORT).toBeGreaterThan(1024);
		expect([5173, 4173, 4180]).not.toContain(MP_SERVER_PORT);
		expect(MP_SERVER_URL).toBe(`ws://localhost:${MP_SERVER_PORT}`);
	});

	it('is used only with mphost on; mpserver points it elsewhere', () => {
		expect(pickMpHost('')).toBeNull();
		expect(pickMpHost('?mphost=off')).toBeNull();
		expect(pickMpHost('?mpserver=ws://10.0.0.2:4188')).toBeNull();
		expect(pickMpHost('?mphost=on')).toBe(MP_SERVER_URL);
		expect(pickMpHost('?mphost=ON')).toBe(MP_SERVER_URL);
		expect(pickMpHost('?mphost=on&mpserver=ws://10.0.0.2:4188')).toBe('ws://10.0.0.2:4188');
		expect(pickMpHost('?mphost=on&mpserver=wss://relay.example.run.app')).toBe(
			'wss://relay.example.run.app'
		);
		expect(pickMpHost('?mphost=on&mpserver=javascript:alert(1)')).toBe(MP_SERVER_URL);
	});

	it('is an Experimental switch, off by default, stacked on the two-tabs tracer', () => {
		const entry = EXPERIMENTS.find((e) => e.param === 'mphost');
		expect(entry).toMatchObject({
			kind: 'switch',
			label: 'Multiplayer tracer: through the server',
			issue: 1799,
			options: [
				{ value: null, label: 'Off' },
				{ value: 'on', label: 'On' }
			]
		});
		expect(entry?.about).toMatch(/two tabs/i);
	});
});
