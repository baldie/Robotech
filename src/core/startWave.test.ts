// Start on Wave # (#4045): the Dev section's number, and the Earth run it opens.
import { describe, expect, it } from 'vitest';
import { pickWaves } from './waves/waves';
import { continueSearch } from './continue/continue';
import { INVID_WAVES, pickOpening, wavesOnEarth } from './earth/invidWaves';
import { begin, killAll, play, rulesFor, up } from './earth/invidWaves.checks';
import { invidCount, OPENING_MOST, trooperCount } from './earth/waveCounts';
import { cleanSpeedrunLink } from './score/speedrun';
import { START_BIOMES, startBiomeSearch } from './startBiome';
import {
	loadStartWave,
	readStartWave,
	saveStartWave,
	START_WAVE_KEY,
	startWaveRow,
	startWaveSearch
} from './startWave';

function memory(initial: Record<string, string> = {}) {
	const data = new Map(Object.entries(initial));
	return {
		data,
		getItem: (key: string) => data.get(key) ?? null,
		setItem: (key: string, value: string) => void data.set(key, value),
		removeItem: (key: string) => void data.delete(key)
	};
}
const blocked = () => {
	throw new Error('blocked');
};
const refusing = { getItem: blocked, setItem: blocked, removeItem: blocked };
const waveOf = (search: string) => new URLSearchParams(search).get('wave');

describe('the number typed (#4045)', () => {
	it('is a positive whole number, up to the furthest a run opens on; an empty field is the first', () => {
		expect(readStartWave('7')).toBe(7);
		expect(readStartWave(' 12 ')).toBe(12);
		expect(readStartWave('')).toBe(1);
		expect(readStartWave(String(OPENING_MOST))).toBe(OPENING_MOST);
		for (const no of ['0', '-3', '2.5', '1e1', '0x5', 'lull', '3 4', String(OPENING_MOST + 1)])
			expect(readStartWave(no), no).toBeNull();
	});

	it('is remembered on an unlocked device only, and an odd or blocked store is the first wave', () => {
		const store = memory();
		expect(loadStartWave(store, true)).toBe(1);
		saveStartWave(store, 9);
		expect(loadStartWave(store, true)).toBe(9);
		expect(loadStartWave(store, false)).toBe(1);
		saveStartWave(store, 1);
		expect(store.data.size).toBe(0);
		for (const odd of ['0', '-1', '2.5', 'won', '1000'])
			expect(loadStartWave(memory({ [START_WAVE_KEY]: odd }), true), odd).toBe(1);
		expect(loadStartWave(refusing, true)).toBe(1);
		expect(loadStartWave(null, true)).toBe(1);
		expect(() => saveStartWave(refusing, 4)).not.toThrow();
	});
});

describe('the query it boots with (#4045)', () => {
	it('reaches every start on Earth that has waves, and nowhere else', () => {
		const starts = START_BIOMES.map(({ id }) => startBiomeSearch('?seed=4', id));
		for (const search of [...starts, '?biome=earth', '?biome=earth&at=street', '?at=chase', '']) {
			const played = search.includes('biome=earth') && wavesOnEarth(search);
			const out = startWaveSearch(search, 5);
			if (played) expect(pickOpening(out), search).toEqual({ index: 4, lull: false });
			else expect(out, search).toBe(search);
			// None picked: the start is as it was, to the letter.
			expect(startWaveSearch(search, 1), search).toBe(search);
		}
		// The city's waves read the same word, and never get it from here.
		const city = startWaveSearch(startBiomeSearch('', 'city'), 3);
		expect(pickWaves(city)).toBe(pickWaves(''));
	});

	it('gives way to the link’s own word, is no speedrun, and is not carried on from the city', () => {
		const earth = startBiomeSearch('', 'earth');
		expect(waveOf(startWaveSearch(`${earth}&wave=lull`, 5))).toBe('lull');
		expect(cleanSpeedrunLink(startWaveSearch(earth, 5))).toBe(false);
		expect(waveOf(continueSearch(startWaveSearch(earth, 5)))).toBeNull();
	});
});

describe('the menu row (#4045)', () => {
	const first = { biome: 'earth', wave: 1 } as const;
	it('offers the reload only when the next run would open elsewhere', () => {
		expect(startWaveRow('', first, first)).toMatchObject({ value: '1', pending: false });
		const picked = startWaveRow('', first, { ...first, wave: 6 });
		expect(picked).toMatchObject({ value: '6', locked: false, pending: true });
		expect(picked.about).toContain('Wave 6 after reload');
		const space = { biome: 'space', wave: 1 } as const;
		const idle = startWaveRow('', space, { ...space, wave: 6 });
		expect(idle).toMatchObject({ value: '6', pending: false });
		expect(idle.about).toContain('only when Start in is Earth');
	});

	it('shows the link’s wave, and holds to it', () => {
		const row = startWaveRow('?biome=earth&at=chase&wave=4', first, { ...first, wave: 6 });
		expect(row).toMatchObject({ value: '4', locked: true, pending: false });
		expect(row.about).toContain('set by the link (?wave=4)');
	});
});

describe('the run it opens (#4045)', () => {
	/** What the menu adds to the checks' own Earth link. */
	const words = (at: 'chase' | 'yard', wave: number) =>
		startWaveSearch(`?biome=earth&at=${at}`, wave).replace('?biome=earth', '');

	it('has that wave’s own Invid, none of the earlier ones played, and goes on to the next', () => {
		for (const start of ['chase', 'yard'] as const) {
			const r = rulesFor(words(start, 9));
			const run = begin(r);
			expect(run.waves).toMatchObject({ index: 8, phase: 'fighting' });
			expect(run.waves!.endless).toBeDefined();
			expect(run.waves!.kills ?? 0).toBe(0);
			expect(up(run)).toHaveLength(invidCount(8));
			expect(up(run).filter((s) => s.kind === 'shockTrooper')).toHaveLength(trooperCount(8));
			const lull = play(killAll(run), 0.1, undefined, undefined, r);
			expect(lull.waves).toMatchObject({ index: 8, phase: 'quiet', kills: invidCount(8) });
			const next = play(
				{ ...lull, waves: { ...lull.waves!, phaseMs: INVID_WAVES.quietMs - 50 } },
				0.1,
				undefined,
				undefined,
				r
			);
			expect(next.waves).toMatchObject({ index: 9, phase: 'fighting' });
			expect(up(next)).toHaveLength(invidCount(9));
		}
	}, 20_000);

	it('opened on wave 8 is won by it, as a run that got there is (#4358)', () => {
		const r = rulesFor(words('chase', 8));
		const run = begin(r);
		expect(run.waves).toMatchObject({ index: 7 });
		expect(run.waves!.endless).toBeUndefined();
		expect(play(killAll(run), 0.1, undefined, undefined, r).waves!.phase).toBe('won');
	}, 20_000);
});
