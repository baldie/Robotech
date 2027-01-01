// A shared run on Earth (#3411): endless from the first wave, with no Victory after the eighth.
// David: "if its multiplayer, it immediately is endless loop". No page gets there yet (#3434).
import { expect, it } from 'vitest';
import { applyAct } from '../net/acts';
import { startRun } from '../net/start';
import { coopRules } from '../net/mp/hostedWorld';
import { createWorld, joinWorld, seatOf, stepWorld, withSeat, type World } from '../players/world';
import type { RunInput } from '../run';
import {
	begin as aloneIn,
	hidden,
	killAll,
	READY,
	rules,
	rulesFor,
	STILL,
	up
} from './invidWaves.checks';
import { EARTH_WAVES, invidCount } from './waveCounts';

const shared = coopRules(rules);
const begin = () => startRun(shared, { from: 'deck', speed: 0, stages: [] });

it('a shared run on Earth is endless from wave 1, and plays on past wave 8 with no Victory (#3411, #4358)', () => {
	expect(EARTH_WAVES).toBe(8);
	expect(begin().waves).toMatchObject({ index: 0, phase: 'fighting' });
	expect(begin().waves!.endless).toBeDefined();
	let world: World = joinWorld(createWorld(hidden(begin()), 'ada'), 'ben', hidden(begin()));
	const phases = new Set<string>();
	let won = false;
	const go = (ticks: number, hands: RunInput) => {
		for (let t = 0; t < ticks; t++) {
			const out = stepWorld(world, { ada: hands, ben: STILL }, shared);
			world = out.world;
			phases.add(world.waves!.phase);
			won ||= Object.values(out.steps).some((s) => !!s?.waves?.won || !!s?.over);
		}
	};
	for (let index = 0; index < EARTH_WAVES + 2; index++) {
		expect(world.waves, `wave ${index + 1}`).toMatchObject({ index, phase: 'fighting' });
		expect(up(seatOf(world, 'ada'))).toHaveLength(invidCount(index));
		world = withSeat(world, 'ada', killAll(seatOf(world, 'ada')));
		go(6, STILL);
		expect(world.waves, `after wave ${index + 1}`).toMatchObject({ index, phase: 'quiet' });
		// Both call it: a lull is over once everybody is ready, or its time is up.
		for (let t = 0; t < 6 && world.waves!.phase === 'quiet'; t++)
			world = stepWorld(world, { ada: READY, ben: READY }, shared).world;
	}
	expect(won).toBe(false);
	expect([...phases]).not.toContain('won');
	// Nobody's to choose, and nobody's to end.
	const run = seatOf(world, 'ada');
	expect(applyAct(run, shared, { kind: 'endless' })).toBe(run);
	expect(applyAct(run, shared, { kind: 'quit' })).toBe(run);
}, 30_000);

it('a run alone is not: its eighth wave is its last until it chooses (#3411)', () => {
	for (const words of ['', '&wave=8'])
		expect(aloneIn(rulesFor(`&at=chase${words}`)).waves!.endless, words).toBeUndefined();
	expect(aloneIn(rulesFor('&at=chase&wave=9')).waves!.endless).toBeDefined();
});
