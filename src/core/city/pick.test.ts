import { describe, expect, it } from 'vitest';
import { defaultMissionTuning } from '../mission/sequencer';
import { missionRules } from './pick';

describe('missionRules', () => {
	it('passes the space run its debug starts', () => {
		const rules = missionRules('space', '?mission=entry&autopilot=on');
		expect(rules.missionStart).toBe('entry');
		expect(rules.autopilot).not.toBeNull();
		expect(rules.mission).toEqual(defaultMissionTuning);
	});

	it('keeps the city in free flight forever, whatever the URL asks', () => {
		const rules = missionRules('city', '?mission=entry&autopilot=on');
		expect(rules.missionStart).toBe('free-flight');
		expect(rules.autopilot).toBeNull();
		expect(rules.mission.freeFlightSeconds).toBe(Infinity);
	});
});
