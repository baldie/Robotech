// The opening on Earth (#2913) over the wire: a start that has seen it, the
// menu's Skip opening, and the score carried through it.
import { describe, expect, it } from 'vitest';
import { TIERS } from '../combat/damage';
import { chaseStart } from '../earth/invidWaves';
import { begin, isOpening, openingOf, rulesAt } from '../earth/opening.checks';
import { hands } from '../players/stepWorld.checks';
import { stepRun } from '../run';
import { applyAct, isRunAct, type RunAct } from './acts';
import { isRunStart } from './start';

const rules = rulesAt('opening');
const SKIP: RunAct = { kind: 'skipOpening' };
const WON = { kills: 6, worth: 6 * TIERS.grunt, ms: 240_000 };

describe('the opening on Earth, over the wire (#2913)', () => {
	it('a skip of it is an act: into town, riding, whatever it was at', () => {
		expect(isRunAct(JSON.parse(JSON.stringify(SKIP)))).toBe(true);
		const run = begin(rules);
		openingOf(run);
		const town = applyAct(run, rules, SKIP);
		expect(isOpening(town)).toBe(false);
		expect(town.drive?.cls).toBe('cyclone');
		expect(Math.hypot(town.drive!.x - chaseStart().x, town.drive!.z)).toBeLessThan(12);
		// Nothing to skip: the run as it was.
		expect(applyAct(town, rules, SKIP)).toBe(town);
	});

	it('a start that has seen it goes straight to town, and nothing but true says so', () => {
		const start = { from: 'deck', speed: 0, stages: [], opened: true };
		expect(isRunStart(start)).toBe(true);
		expect(isOpening(begin(rules, { opened: true }))).toBe(false);
		expect(isOpening(begin(rules))).toBe(true);
		for (const opened of [false, 1, 'yes']) expect(isRunStart({ ...start, opened })).toBe(false);
	});

	it('keeps the score brought from the city through it, the time in the yard not counted', () => {
		const run = begin(rules, { carried: WON });
		openingOf(run);
		let on = run;
		for (let t = 0; t < 120; t++) on = stepRun(on, hands(), rules).run;
		const { waves } = applyAct(on, rules, SKIP);
		expect(waves).toMatchObject({ kills: WON.kills, worth: WON.worth });
		expect(on.clock + waves!.beforeMs!).toBeCloseTo(WON.ms);
	});

	it('is plain data the whole way', () => {
		const run = begin(rules);
		expect(JSON.parse(JSON.stringify(openingOf(run)))).toEqual(openingOf(run));
		const { scouts } = run;
		expect(scouts!.length).toBeGreaterThan(1);
		expect(JSON.parse(JSON.stringify(scouts))).toEqual(scouts);
	});
});
