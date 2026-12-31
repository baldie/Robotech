import { describe, expect, it } from 'vitest';
import { stepGuardian } from '../guardian/guardian';
import { gunAim } from '../guardian/view';
import { buildCityRules } from '../net/cityRules';
import { buildSpaceRules, cityRulesData, spaceRulesData } from '../net/rules';
import { handoffStart, startRun, type RunStart } from '../net/start';
import * as onFoot from '../onfoot';
import { createRun, endlessRun, quitRun, stepRun, type Run, type RunInput } from '../run';
import { runSoundEnded } from '../../ui/soundWire';
import { SHIP_HITS, shipHitsArmed, startShipHits, stepShipHits } from './shipHits';

// Ship hits (#743) in a real run (#3089): a run that came in keeps its arrival,
// in 'flight', to the end, so they must arm on the arrival being over, not gone.

const code = { core: { stepGuardian }, view: { gunAim }, foot: onFoot };
const city = buildCityRules(
	cityRulesData('?cityseed=5', { seed: 5, lowPower: false, arrival: true, supplySeed: 1 }),
	code
);

const hands: RunInput = {
	launch: () => false,
	intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 1, boost: false }),
	fire: () => false,
	missile: () => false
};

const armed = (run: Run) =>
	shipHitsArmed({ inCity: true, arrival: run.arrival, ended: false, mia: false });

/** The run flown in until the player has the controls, and whether hits were ever armed on the route. */
function flyIn(start: RunStart) {
	let run = startRun(city, start);
	let armedOnRoute = false;
	for (let i = 0; i < 60 * 60 && run.arrival && run.arrival.phase !== 'flight'; i++) {
		if (run.arrival.phase === 'descent') armedOnRoute ||= armed(run);
		run = stepRun(run, hands, city).run;
	}
	return { run, armedOnRoute };
}

/** When (s) each hit lands over `seconds` of the run going on as it is. */
function hitsIn(run: Run, seconds: number, on: boolean = armed(run)): number[] {
	const random = () => 0.5;
	const dt = 0.1;
	let state = startShipHits(random);
	const fired: number[] = [];
	for (let i = 1; i * dt <= seconds; i++) {
		const step = stepShipHits(state, dt, { armed: on, blocked: false }, random);
		state = step.state;
		if (step.fired) fired.push(i * dt);
	}
	return fired;
}

describe('ship hits in a run that flew in (#3089)', () => {
	const space = buildSpaceRules(spaceRulesData('?intro=0'), code);
	const starts: [string, RunStart][] = [
		['a retry in the city', { from: 'arrival', speed: 150, stages: [] }],
		['the handoff from space', handoffStart(createRun(space, 'deck'))]
	];

	it.each(starts)('%s: none on the way down, then the first in its window', (_, start) => {
		const { run, armedOnRoute } = flyIn(start);
		expect(run.arrival?.phase).toBe('flight');
		expect(armedOnRoute).toBe(false);
		const hits = hitsIn(run, 360);
		expect(hits.length).toBeGreaterThanOrEqual(2);
		expect(hits[0]!).toBeGreaterThanOrEqual(SHIP_HITS.firstS[0]);
		expect(hits[0]!).toBeLessThanOrEqual(SHIP_HITS.firstS[1]);
	});

	it('a run with no arrival (?biome=city, a joined world) has them too', () => {
		const run = createRun(city, 'deck');
		expect(run.arrival).toBeNull();
		expect(hitsIn(run, 360).length).toBeGreaterThanOrEqual(2);
	});

	it('never out of the city, once the run is over, or while MIA', () => {
		const on = { inCity: true, arrival: null, ended: false, mia: false };
		expect(shipHitsArmed(on)).toBe(true);
		expect(shipHitsArmed({ ...on, inCity: false })).toBe(false);
		expect(shipHitsArmed({ ...on, ended: true })).toBe(false);
		expect(shipHitsArmed({ ...on, mia: true })).toBe(false);
	});

	// #4189: main.ts armed on the space mission's end only, so Victory and End run kept hitting.
	it('none under Victory, nor under End run after going endless (#4189)', () => {
		const base = createRun(city, 'deck');
		const waves = city.waves!;
		const won = {
			...base,
			waves: { ...base.waves!, phase: 'won' as const, phaseMs: waves.victoryMs + 1 }
		};
		expect(runSoundEnded(won, city)).toBe(true);
		const wonAt = (r: Run) =>
			shipHitsArmed({
				inCity: true,
				arrival: r.arrival,
				ended: runSoundEnded(r, city),
				mia: false
			});
		expect(wonAt(won)).toBe(false);
		expect(hitsIn(won, 300, wonAt(won))).toEqual([]);
		const endless = endlessRun({ ...won, waves: { ...won.waves, phaseMs: 0 } });
		expect(endless.waves?.endless).toBeTruthy();
		expect(wonAt(endless)).toBe(true);
		const quit = quitRun(endless);
		expect(quit.waves?.quit).toBe(true);
		expect(wonAt(quit)).toBe(false);
		expect(hitsIn(quit, 300, wonAt(quit))).toEqual([]);
	});
});
