/**
 * The car alarms the learned minds hear (#430, #627), as run state (#1980,
 * multiplayer 4a item 2). Today they reach the minds through a callback into
 * the page's breakables kit (render/city/biome `alarms`, core/mind/cityLearned
 * `AlarmList`), and which alarms sound is the breakables' to say: a car dented
 * there, timed on the page's clock (core/audio/carAlarm `CarAlarms`). Doing
 * this properly needs the breakables in core, multiplayer 4a item 3, so it
 * waits on that; a server built from data hears no alarms until then.
 */
import { describe, expect, it } from 'vitest';
import { NO_ALARMS } from './cityLearned';

describe('the car alarms the learned minds hear (#1980)', () => {
	it('are none on a server built from data, until the breakables are in core', () => {
		expect(NO_ALARMS()).toEqual([]);
	});

	it.todo(
		'are run state stepped by core, never read from the page (waits on multiplayer 4a item 3: the breakables into core)'
	);
});
