import { describe, expect, it } from 'vitest';
import { EXPERIMENTS } from '../experiments';
import { mpTabsSearch, pickMpTabs } from './mpTabs';

describe('the multiplayer tracer switch (#1556)', () => {
	it('is on only for ?mptabs=on', () => {
		expect(pickMpTabs('?mptabs=on')).toBe(true);
		expect(pickMpTabs('?biome=city&mptabs=on')).toBe(true);
		expect(pickMpTabs('')).toBe(false);
		expect(pickMpTabs('?mptabs=off')).toBe(false);
	});

	it("makes each page's own run a city visit with the waves off while it is on", () => {
		const on = new URLSearchParams(mpTabsSearch('?mptabs=on&cityseed=7'));
		expect(on.get('biome')).toBe('city');
		expect(on.get('waves')).toBe('off');
		expect(on.get('cityseed')).toBe('7');
		const forced = new URLSearchParams(mpTabsSearch('?mptabs=on&biome=space&waves=on'));
		expect([forced.get('biome'), forced.get('waves')]).toEqual(['city', 'off']);
	});

	it('leaves the link alone while it is off', () => {
		expect(mpTabsSearch('?biome=space&wave=2')).toBe('?biome=space&wave=2');
		expect(mpTabsSearch('')).toBe('');
	});

	it('is one Experimental switch, off by default', () => {
		const entry = EXPERIMENTS.find((e) => e.param === 'mptabs');
		expect(entry).toBeDefined();
		expect(entry).toMatchObject({
			kind: 'switch',
			label: 'Multiplayer tracer: two tabs',
			issue: 1556,
			options: [
				{ value: null, label: 'Off' },
				{ value: 'on', label: 'On' }
			]
		});
	});
});
