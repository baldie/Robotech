// The Invid colony through the server (#4065): one run on both sides, played again the same, and a page told only what shows.
import { beforeAll, describe, expect, it } from 'vitest';
import { expressionOf } from '../earth/colony/expression';
import type { Fact } from '../earth/colony/evidence';
import { dataOf, townOf } from '../earth/scout.checks';
import { code, hands } from '../players/hands.checks';
import { createWorld, SOLO } from '../players/world';
import { stepRun, type Run, type RunRules } from '../run';
import { buildCityRules } from './cityRules';
import { throughJson } from './json.checks';
import { createLocalServer } from './server';
import { startRun, type RunStart } from './start';
import { createLoopback, createNetClient } from './transport';
import { viewOf, type View } from './view';

const { sim } = townOf(5);
/** One Scout on its rounds, and the pilot well away from it. */
const START: RunStart = { from: 'deck', speed: 0, stages: [] };
/** Smoke that hangs a little way before it, from the fifth tick. */
function smokeFor(rules: RunRules): Fact {
	const { position: p, heading } = startRun(rules, START).scouts![0]!;
	const at = { x: p.x + Math.sin(heading) * 10, y: 2, z: p.z + Math.cos(heading) * 10 };
	return {
		...{ source: 'script', key: 'smoke', at, life: 200 },
		channels: { sight: { strength: 0.9, reach: 120 } }
	};
}
/** The game's own rules for the word, with something for them to notice. */
function rulesOf(words: string): RunRules {
	const rules = buildCityRules(dataOf(5, `&death=off${words}`), code, { sim });
	const { scouts } = rules;
	const { colony } = scouts!;
	if (!colony) return rules;
	const smoke = smokeFor(rules);
	const smokes = ({ tick }: { readonly tick: number }) => (tick === 5 ? [smoke] : []);
	return {
		...rules,
		scouts: { ...scouts!, colony: { ...colony, producers: [...colony.producers, smokes] } }
	};
}
const TICKS = 150;
const played = (rules: RunRules) => {
	const runs: Run[] = [startRun(rules, START)];
	for (let t = 0; t < TICKS; t++) runs.push(stepRun(runs[t]!, hands(), rules).run);
	return runs;
};

let rules: RunRules;
let runs: readonly Run[];
beforeAll(() => {
	rules = rulesOf('&colony=reference');
	runs = played(rules);
});
const seen = (run: Run): View => viewOf(createWorld(run), SOLO, rules);

describe('a page of a run with the colony in it (#4065)', () => {
	it('is sent no ledger, no senses and nobody’s mind', () => {
		expect(runs.some((r) => r.colony?.patches.length)).toBe(true);
		expect(runs.some((r) => r.scouts!.some((s) => s.senses && s.attention))).toBe(true);
		for (const run of runs) {
			const view = seen(run);
			expect(view).not.toHaveProperty('colony');
			for (const s of view.scouts!) {
				expect(s).not.toHaveProperty('senses');
				expect(s).not.toHaveProperty('attention');
			}
			// Nor by any other name: where the smoke is, to a metre, is in none of it.
			expect(JSON.stringify(view)).not.toContain('"smoke"');
		}
	});

	it('is sent what shows of it, the same as the run’s own record says, and through JSON', () => {
		const moods = new Set<string>();
		let there = 0;
		for (const run of runs) {
			const tick = run.colony?.tick ?? 0;
			const view = throughJson(seen(run));
			run.scouts!.forEach((s, k) => {
				const mine = view.scouts![k]!;
				const says = expressionOf(s, tick);
				// A page has no tick of it, and needs none.
				const got = expressionOf(mine, 0);
				expect(got?.mood).toBe(says?.mood);
				if (!says || says.mood === 'quiet') return expect(mine).not.toHaveProperty('shows');
				moods.add(says.mood);
				expect(got).toMatchObject(says);
				if (mine.shows!.there !== undefined) there++;
				// A way to look, and no place.
				expect(Object.keys(mine.shows!).sort()).not.toContain('where');
			});
		}
		expect(moods.size).toBeGreaterThan(1);
		expect(there).toBeGreaterThan(0);
	});

	it('goes the same on the server’s side as stepped by itself, and again from its start', () => {
		const server = createLocalServer();
		const client = createNetClient(createLoopback(server));
		expect(runs.at(-1)!.colony?.tick).toBe(TICKS);
		for (let again = 0; again < 2; again++) {
			let view = client.start(START, rules);
			expect(server.run).not.toHaveProperty('colony');
			expect(server.run!.scouts!.some((s) => s.senses ?? s.attention)).toBe(false);
			for (let t = 1; t <= TICKS; t++) {
				view = client.step(view, hands(), rules).run;
				if (t % 25 === 0) {
					expect(server.run!.colony, `${again}: ${t}`).toEqual(runs[t]!.colony);
					expect(server.run!.scouts, `${again}: ${t}`).toEqual(runs[t]!.scouts);
					expect(view, `${again}: ${t}`).toEqual(seen(runs[t]!));
				}
			}
		}
	});

	it('is kept by a server that builds its rules from the page’s own words', () => {
		const built = (more: string) => {
			const server = createLocalServer({ guardian: code, city: buildCityRules });
			server.receive({ kind: 'world', world: dataOf(5, `&death=off${more}`) });
			return server.rules!.scouts!.colony;
		};
		expect(built('&colony=reference')?.curious).toBeDefined();
		expect(built('&colony=reference&swarm=b')).toBeUndefined();
		expect(built('')).toBeUndefined();
	});
});
