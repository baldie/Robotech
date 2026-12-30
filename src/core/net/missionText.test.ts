import { expect, it } from 'vitest';
import { stepRun } from '../run';
import { throughJson } from './json.checks';
import { buildSpaceRules, spaceRulesData } from './rules';
import { isRunStart, startRun, type RunStart } from './start';

// Mission text (#3829) through the server's own way in: the rules from their data, the run from its start.

const start: RunStart = { from: 'deck', speed: 0, stages: [], told: ['chase'] };

it('a start says what the device has been told, in known lines only', () => {
	const said = throughJson(start);
	expect(isRunStart(said)).toBe(true);
	expect(isRunStart({ ...said, told: ['nonsense'] })).toBe(false);
	expect(isRunStart({ ...said, told: 'chase' })).toBe(false);
	const rules = buildSpaceRules(spaceRulesData('?missiontext=first'), null);
	expect(startRun(rules, start).nudge?.told).toEqual(['chase']);
});

it("the server's space rules carry the switch, and the run's line survives the wire", () => {
	const data = throughJson(spaceRulesData('?intro=0&missiontext=every'));
	const rules = buildSpaceRules(data, null);
	expect(rules.nudge).toBe('every');
	expect(buildSpaceRules(spaceRulesData(''), null).nudge).toBeNull();
	const input = {
		launch: () => false,
		intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0.5, boost: false })
	};
	const { run } = stepRun(startRun(rules, start), input, rules);
	expect(run.nudge?.line?.id).toBe('chase');
	expect(throughJson(run.nudge)).toEqual(run.nudge);
});
