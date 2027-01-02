// The hangar raid HUD alert (#4369): countdown during warning, breach prompt,
// screen-reader live announcements, and hiding when calm.
import { describe, expect, it } from 'vitest';
import { hangarRaidAnnounce, hangarRaidLook } from './hangarRaidAlert';

describe('hangar raid HUD alert (#4369)', () => {
	it('formats warning countdown and breach headlines', () => {
		expect(hangarRaidLook(null)).toBeNull();
		expect(hangarRaidLook({ phase: 'warn', leftMs: 29_100, stolen: 0 })).toEqual({
			title: 'Hangar under attack · 30 s',
			phase: 'warn'
		});
		expect(hangarRaidLook({ phase: 'warn', leftMs: 200, stolen: 0 })).toEqual({
			title: 'Hangar under attack · 1 s',
			phase: 'warn'
		});
		expect(hangarRaidLook({ phase: 'breach', leftMs: 0, stolen: 0 })).toEqual({
			title: 'Hangar breached · Stop the thieves',
			phase: 'breach'
		});
		expect(hangarRaidLook({ phase: 'breach', leftMs: 0, stolen: 2 })).toEqual({
			title: 'Protoculture stolen · Stop the thieves',
			phase: 'breach'
		});
	});

	it('announces once per phase change and stays quiet while ticking down', () => {
		expect(hangarRaidAnnounce({ title: 'Hangar under attack · 30 s', phase: 'warn' }, null)).toBe(
			'Hangar under attack · 30 s'
		);
		expect(
			hangarRaidAnnounce({ title: 'Hangar under attack · 29 s', phase: 'warn' }, 'warn')
		).toBeNull();
		expect(
			hangarRaidAnnounce(
				{ title: 'Protoculture stolen · Stop the thieves', phase: 'breach' },
				'warn'
			)
		).toBe('Protoculture stolen · Stop the thieves');
		expect(
			hangarRaidAnnounce(
				{ title: 'Protoculture stolen · Stop the thieves', phase: 'breach' },
				'breach'
			)
		).toBeNull();
		expect(hangarRaidAnnounce(null, 'breach')).toBeNull();
	});
});
