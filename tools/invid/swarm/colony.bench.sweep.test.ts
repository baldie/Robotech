// The colony with more going on than there is room for, and drawn or not (#4066, ./colony.bench.md): it is held to its limits and got over, and no picture changes what they sense.
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { LIMITS } from '../../../src/core/earth/colony/evidence';
import { shown } from '../../../src/core/earth/colony/shown';
import type { Scout } from '../../../src/core/earth/scout';
import { SCOUT_URL } from '../../../src/render/city/scoutModel';
import { SOLDIER_URL } from '../../../src/render/city/soldierModel';
import { loadInBabylon } from '../../assets/babylon';
import { stage, type Files, type Stage } from './colony.bench.page';
import { countScene, FLOOD, go, open, type Opening } from './colony.bench.scene';
import { blastSeen } from './colony.seen';

describe('more than there is room for', () => {
	it.each([1, 5, 16])('is held to its limits and counted, and gone soon after: %i', (units) => {
		const c = countScene('flood', units, FLOOD.to + 240);
		expect(c.pendingMost).toBe(LIMITS.pending);
		expect(c.patchesMost).toBe(LIMITS.patches);
		expect(c.askedMost).toBeLessThanOrEqual(units * (LIMITS.pending + LIMITS.patches));
		// Each looks along one line at the most for a thing, however many ways it could be seen.
		expect(c.looksMost).toBeLessThanOrEqual(c.askedMost);
		// Every tick of it brings so many too many.
		expect(c.dropped['script']).toBeGreaterThanOrEqual(
			(FLOOD.to - FLOOD.from) * (FLOOD.facts - LIMITS.pending)
		);
		expect(c.settledIn!.senses).toBeGreaterThanOrEqual(0);
		expect(c.settledIn!.senses).toBeLessThanOrEqual(FLOOD.life + 1);
		expect(c.settledIn!.minds).toBeGreaterThanOrEqual(0);
	});

	it('leaves them to sense the next thing just as if it had never been', () => {
		const after = FLOOD.to + 60;
		const told = (scene: Opening['scene']) => {
			// They sense and do nothing about it, so both towns are the same but for the flood.
			const play = go(open({ scene, units: 5, arm: 'senses' }), after);
			const { sealed, waiting, patches } = play.run.colony!;
			expect([sealed, waiting, patches]).toEqual([[], [], []]);
			play.run = blastSeen(play.run, play.rules, 0)!.run;
			const all: (Scout['senses'] | null)[] = [];
			go(play, after + 90, (run) => all.push(...run.scouts!.map((s) => s.senses ?? null)), after);
			return all;
		};
		const calm = told('quiet');
		expect(calm.some(Boolean)).toBe(true);
		expect(told('flood')).toEqual(calm);
	});
});

describe('what is drawn', () => {
	const file = (url: string) => `public${url}`;
	const data = (url: string) => `data:;base64,${readFileSync(file(url)).toString('base64')}`;
	let files: Files;
	beforeAll(async () => {
		await loadInBabylon(file(SCOUT_URL));
		files = { scout: data(SCOUT_URL), soldier: data(SOLDIER_URL) };
	});
	const freeze = <T>(x: T): T => {
		if (x && typeof x === 'object' && !Object.isFrozen(x)) {
			Object.freeze(x);
			Object.values(x).forEach(freeze);
		}
		return x;
	};
	/** What each sensed and had in mind, every tick, with `page` drawing them every `every` ticks. */
	const minds = (page: Stage | null, every = 1, lowPower = false) => {
		const all: unknown[] = [];
		const play = open({ scene: 'blasts', units: 5, arm: 'reference', lowPower });
		go(play, 200, (run, t) => {
			all.push(run.scouts!.map(({ senses, attention }) => [senses, attention]));
			if (!page || t % every) return;
			// Nothing the page does may reach what they go by.
			page.pose(shown(freeze(run.scouts!), run.colony!.tick), play, true);
			page.render();
		});
		return JSON.stringify(all);
	};

	it('is nothing to what they sense: all of them out of the picture, all in it, now and then, or on a weak machine', async () => {
		const plain = minds(null);
		expect(plain).toContain('salience');
		const [away, there] = [await stage(files, 'up'), await stage(files, 'on')];
		expect(minds(away)).toBe(plain);
		expect(minds(there, 3)).toBe(plain);
		expect(minds(null, 1, true)).toBe(plain);
		away.dispose();
		there.dispose();
	});
});
