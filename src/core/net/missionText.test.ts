import { expect, it } from 'vitest';
import { begin, openingOf, rulesAt, until } from '../earth/opening.checks';
import { citySim } from '../city/simCity';
import { code } from '../players/hands.checks';
import { stepRun } from '../run';
import { applyAct } from './acts';
import { buildCityRules } from './cityRules';
import { throughJson } from './json.checks';
import { buildSpaceRules, cityRulesData, spaceRulesData } from './rules';
import { startRun, type RunStart } from './start';

// Mission text (#3829) through the server's own way in: the rules from their data, the run from its start.

const start: RunStart = { from: 'deck', speed: 0, stages: [] };

/** Macross City's rules, with `more` in the link. */
function macross(more: string) {
	const search = `?biome=city&cityseed=5${more}`;
	const data = cityRulesData(search, { seed: 5, lowPower: false, arrival: false });
	return buildCityRules(data, code, {
		sim: citySim(search, 5, { lowPower: false, graze: data.graze })
	});
}

it("the server's space rules have it with no word in the link, and the run's line survives the wire", () => {
	const rules = buildSpaceRules(throughJson(spaceRulesData('?intro=0')), null);
	expect(rules.nudge).toBe(true);
	expect(buildSpaceRules(spaceRulesData('?missiontext=off'), null).nudge).toBe(false);
	const input = {
		launch: () => false,
		intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0.5, boost: false })
	};
	const { run } = stepRun(startRun(rules, start), input, rules);
	expect(run.nudge?.line?.id).toBe('chase');
	expect(throughJson(run.nudge)).toEqual(run.nudge);
});

it("Earth's opening has it with no word in the link, in its yard only (#3830)", () => {
	const rules = rulesAt('opening');
	expect(rules.nudge).toBe(true);
	expect(rulesAt('opening', '&missiontext=off').nudge).toBeFalsy();
	const run = until(begin(rules), (r) => !!r.nudge?.line, 600, rules).at(-1)!.run;
	expect(openingOf(run).phase).toBe('yard');
	expect(run.nudge?.line?.id).toBe('refuel');
	expect(throughJson(run.nudge)).toEqual(run.nudge);
	// Skipped, or seen this visit: none of it in town.
	expect(applyAct(run, rules, { kind: 'skipOpening' }).nudge).toBeUndefined();
	expect(begin(rules, { opened: true }).nudge).toBeUndefined();
});

it('no city has it, whatever the link says: its rules are built on the space run’s', () => {
	for (const word of ['', '&missiontext=every']) {
		expect(rulesAt('chase', word).nudge).toBeFalsy();
		expect(macross(word).nudge).toBeFalsy();
		expect(begin(macross(word)).nudge).toBeUndefined();
	}
});
