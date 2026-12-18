// Where the page finds the server, and its switch (#1799, written first; the relay, #2044).
import { describe, expect, it } from 'vitest';
import { EXPERIMENTS } from '../experiments';
import { MP_RELAY_URL, MP_SERVER_PORT, MP_SERVER_URL, mpServerUrl, pickMpHost } from './host';

describe('the multiplayer server the page connects to (#1799, spec section 4.8)', () => {
	it('is on a pinned port of its own, never one of the pages', () => {
		expect(MP_SERVER_PORT).toBeGreaterThan(1024);
		expect([5173, 4173, 4180]).not.toContain(MP_SERVER_PORT);
		expect(MP_SERVER_URL).toBe(`ws://localhost:${MP_SERVER_PORT}`);
	});

	it('is the relay on Cloud Run in a production build, localhost otherwise (#2044)', () => {
		expect(MP_RELAY_URL).toBe('wss://robotech-relay-820747493571.us-central1.run.app');
		expect(mpServerUrl(true)).toBe(MP_RELAY_URL);
		expect(mpServerUrl(false)).toBe(MP_SERVER_URL);
		expect(pickMpHost('?mphost=on', true)).toBe(MP_RELAY_URL);
		expect(pickMpHost('?mphost=on', false)).toBe(MP_SERVER_URL);
	});

	it('is used only with mphost on; mpserver points it elsewhere', () => {
		for (const prod of [false, true]) {
			const home = mpServerUrl(prod);
			expect(pickMpHost('', prod)).toBeNull();
			expect(pickMpHost('?mphost=off', prod)).toBeNull();
			expect(pickMpHost('?mpserver=ws://10.0.0.2:4188', prod)).toBeNull();
			expect(pickMpHost('?mphost=on', prod)).toBe(home);
			expect(pickMpHost('?mphost=ON', prod)).toBe(home);
			expect(pickMpHost('?mphost=on&mpserver=ws://10.0.0.2:4188', prod)).toBe('ws://10.0.0.2:4188');
			expect(pickMpHost('?mphost=on&mpserver=wss://relay.example.run.app', prod)).toBe(
				'wss://relay.example.run.app'
			);
			expect(pickMpHost('?mphost=on&mpserver=javascript:alert(1)', prod)).toBe(home);
			expect(pickMpHost('?mphost=on&mpserver=https://relay.example.run.app', prod)).toBe(home);
		}
	});

	it('has no Experimental switch since the tracer toggle went (#1880 A, #1898)', () => {
		expect(EXPERIMENTS.find((e) => e.param === 'mphost')).toBeUndefined();
	});
});
