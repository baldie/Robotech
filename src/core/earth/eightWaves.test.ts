// Eight waves on Earth (#4358), written first: who comes in each, where the run is won, and
// what comes after. David, 2026-12-31: "I want my single players to be able to play against
// all types of enemies"; "let's do 8 waves, 30 minutes."
import { describe, expect, it } from 'vitest';
import { startRun } from '../net/start';
import { coopRules } from '../net/mp/hostedWorld';
import { cleanSpeedrunLink } from '../score/speedrun';
import type { Run } from '../run';
import { begin, hidden, nextWave, play, killAll, rulesFor } from './invidWaves.checks';
import { pickEarthWaves } from './invidWaves';
import {
	blackCount,
	EARTH_WAVES,
	enforcerCount,
	greenCount,
	invidCount,
	invidEdge,
	pinkCount,
	soldierCount,
	trooperCount
} from './waveCounts';

/** Who is in a run's wave, by kind: none of them named is none of them there. */
function who(run: Run): Record<string, number> {
	const all: Record<string, number> = {};
	for (const s of run.scouts ?? []) {
		const kind = s.royal?.hue ?? s.kind ?? 'scout';
		all[kind] = (all[kind] ?? 0) + 1;
	}
	return all;
}

/** The ticket's table. */
const TABLE: readonly Record<string, number>[] = [
	{ scout: 1 },
	{ scout: 4 },
	{ scout: 7, soldier: 1 },
	{ scout: 8, shockTrooper: 2 },
	{ scout: 9, soldier: 1, shockTrooper: 2 },
	{ scout: 11, enforcer: 1 },
	{ scout: 12, pink: 1 },
	{ scout: 12, pink: 1, green: 1 }
];
const all = (mix: Record<string, number>) => Object.values(mix).reduce((a, b) => a + b, 0);

describe('the eight waves (#4358)', () => {
	it('are played one after another on a clean link as the table has them, and the run is won after the eighth', () => {
		let run = hidden(begin());
		const met: Record<string, number>[] = [who(run)];
		const won: number[] = [];
		for (let wave = 1; wave < TABLE.length; wave++) {
			const beaten = play(killAll(run), 0.1);
			if (beaten.waves!.phase === 'won') won.push(wave);
			run = nextWave(run);
			met.push(who(run));
		}
		expect(won).toEqual([]);
		expect(met).toEqual(TABLE);
		const last = play(killAll(run), 0.1);
		expect(last.waves).toMatchObject({
			index: 7,
			phase: 'won',
			kills: TABLE.reduce((n, mix) => n + all(mix), 0),
			scouts: TABLE.reduce((n, mix) => n + mix['scout']!, 0)
		});
		expect(last.waves!.endless).toBeUndefined();
	}, 30_000);

	it('bring somebody new with Scouts alone, but for the green Battloid, and no more than 12 Scouts from wave one on', () => {
		const seen = new Set(['scout']);
		for (let index = 0; index < 40; index++) {
			const others = {
				soldier: soldierCount(index),
				shockTrooper: trooperCount(index),
				enforcer: enforcerCount(index),
				pink: pinkCount(index),
				green: greenCount(index),
				black: blackCount(index)
			};
			const here = Object.entries(others).flatMap(([kind, n]) => (n ? [kind] : []));
			const fresh = here.filter((kind) => !seen.has(kind));
			expect(fresh.length, `wave ${index + 1}`).toBeLessThan(2);
			if (index < EARTH_WAVES && fresh.length && fresh[0] !== 'green') expect(here).toEqual(fresh);
			here.forEach((kind) => seen.add(kind));
			expect(invidCount(index) - all(others), `wave ${index + 1} Scouts`).toBeLessThanOrEqual(12);
			expect(invidCount(index)).toBeLessThanOrEqual(16);
		}
		expect(seen.size).toBe(7);
		expect(EARTH_WAVES).toBe(8);
	});

	it('are none of them the climb’s: its edge starts in endless, after the ninth', () => {
		const edges = Array.from({ length: 18 }, (_, index) => invidEdge(index));
		expect(edges).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 2]);
		const opened = begin(rulesFor('&at=chase&wave=8'));
		expect(opened.waves!.endless).toBeUndefined();
		expect(opened.scouts!.every((s) => !s.edge)).toBe(true);
	});
});

describe('endless from wave nine (#4358)', () => {
	it('opens there, with the mix the old waves past the tenth had: every kind but the Battloids, and both in every third', () => {
		const nine = begin(rulesFor('&at=chase&wave=endless'));
		expect(nine.waves).toMatchObject({ index: 8, phase: 'fighting' });
		expect(nine.waves!.endless).toBeDefined();
		expect(who(nine)).toEqual({ scout: 12, soldier: 1, shockTrooper: 1, enforcer: 1, black: 1 });
		for (const [wave, mix] of [
			[10, { scout: 10, soldier: 2, shockTrooper: 2, enforcer: 1, black: 1 }],
			[11, { scout: 8, soldier: 2, shockTrooper: 3, enforcer: 1, pink: 1, green: 1 }],
			[12, { scout: 6, soldier: 2, shockTrooper: 3, enforcer: 2, black: 2 }]
		] as const)
			expect(who(begin(rulesFor(`&at=chase&wave=${wave}`))), `wave ${wave}`).toEqual(mix);
		expect(
			begin(rulesFor('&at=chase&wave=won')).waves,
			'the link that opens on Victory'
		).toMatchObject({ index: 7, phase: 'won' });
	});

	it('is the same order from wave one in a shared run, which has no last wave (#3434)', () => {
		const rules = coopRules(rulesFor('&at=chase&wave=8'));
		const run = startRun(rules, { from: 'deck', speed: 0, stages: [] });
		expect(who(run)).toEqual(TABLE[7]);
		expect(run.waves!.endless).toBeDefined();
	});
});

describe('the word that brings back three waves (#4358)', () => {
	it('is ?earthwaves=3, off for everyone else, and no speedrun', () => {
		expect(pickEarthWaves('?biome=earth&earthwaves=3')).toBe(3);
		for (const search of ['', '?biome=earth', '?earthwaves=8', '?earthwaves=2', '?earthwaves='])
			expect(pickEarthWaves(search), search).toBe(8);
		expect(cleanSpeedrunLink('?earthwaves=3')).toBe(false);
		// Won after the third, all three of them Scouts alone as they were, and endless is the fourth.
		const three = rulesFor('&at=chase&wave=3&earthwaves=3');
		const run = begin(three);
		expect(who(run)).toEqual({ scout: 8 });
		const beaten = play(killAll(run), 0.1, undefined, undefined, three);
		expect(beaten.waves).toMatchObject({ index: 2, phase: 'won' });
		const won = begin(rulesFor('&at=chase&wave=won&earthwaves=3'));
		expect(won.waves).toMatchObject({ index: 2, phase: 'won' });
		const on = begin(rulesFor('&at=chase&wave=endless&earthwaves=3'));
		expect(on.waves).toMatchObject({ index: 3, phase: 'fighting' });
		expect(on.waves!.endless).toBeDefined();
	});
});
