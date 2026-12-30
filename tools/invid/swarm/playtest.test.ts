// The playtest links and their capture (#3511): the page's own game, said in few enough lines, and the same twice.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { pickShotSwarm, SWARM_SCENES } from '../../../src/core/earth/swarmPose';
import { pickSwarm, SWARM_TABLE } from '../../../src/core/earth/swarmOption';
import { buildCityRules } from '../../../src/core/net/cityRules';
import { cityRulesData } from '../../../src/core/net/rules';
import { startRun } from '../../../src/core/net/start';
import { code } from '../../../src/core/players/hands.checks';
import { stepRun } from '../../../src/core/run';
import { BOUNDS, capture, HANDS, linkOf, SETTINGS } from './playtest';
import { handsAt } from './runner';
import { groundOf } from './scenarios';
import { gapsOf } from './scenarios.ground';
import { CHOKE } from './scenarios.sites';

const sha = (text: string) => createHash('sha256').update(text).digest('hex');

describe('the links', () => {
	it('differ in the setting alone, and are what the page reads', () => {
		for (const scene of SWARM_SCENES) {
			const links = SETTINGS.map((s) => linkOf(scene, s, 8));
			expect(new Set(links).size).toBe(4);
			expect(links.map(pickSwarm)).toEqual([null, 'A', 'B', 'C']);
			for (const link of links) {
				expect(pickShotSwarm(link)).toEqual({ kind: 'swarm', scene, count: 8 });
				expect(link.replace(/&swarm=\w+/, '')).toBe(links[0]!.replace(/&swarm=\w+/, ''));
			}
		}
	});

	it('are the ones the instructions give', () => {
		const page = new URL('./playtest.md', import.meta.url);
		const said = existsSync(page) ? readFileSync(page, 'utf8') : '';
		expect(said).not.toBe('');
		for (const scene of SWARM_SCENES)
			for (const s of SETTINGS) expect(said).toContain(linkOf(scene, s));
	});
});

describe('a capture', () => {
	it('is the game the page plays from that link, step for step', () => {
		const link = linkOf('soldier', 'b');
		const got = capture(link, 4);
		expect(got.ticks).toBe(240);
		const data = cityRulesData(link, { seed: 5, lowPower: false, arrival: false });
		const rules = buildCityRules(data, code);
		let run = startRun(rules, { from: 'deck', speed: 0, stages: [pickShotSwarm(link)!] });
		for (let t = 0; t < 240; t++) run = stepRun(run, handsAt(HANDS.soldier, t), rules).run;
		expect(got.final).toBe(sha(JSON.stringify(run)));
		expect(capture(link, 4)).toEqual(got);
		expect(JSON.parse(JSON.stringify(got))).toEqual(got);
	});

	it('says the setting, the weights, the seed, the hands, and where each cue and order came from', () => {
		const [current, b, c] = (['current', 'b', 'c'] as const).map((s) =>
			capture(linkOf('soldier', s), 6)
		);
		expect(b).toMatchObject({
			setting: 'b',
			inForce: 'b',
			why: null,
			seed: 5,
			hands: HANDS.soldier
		});
		expect(b!.artifact).toEqual({ id: SWARM_TABLE.id, sha256: sha(JSON.stringify(SWARM_TABLE)) });
		expect(current).toMatchObject({ setting: 'current', inForce: 'current', artifact: null });
		expect(b!.start.map((s) => s.role).sort()).toEqual([...Array(5).fill('scout'), 'soldier']);
		// What it saw itself, and whom it saw, are never one thing; and only B and C see anybody.
		expect(b!.events.some((e) => e.direct === 'quarry')).toBe(true);
		expect(b!.events.some((e) => e.local.length)).toBe(true);
		expect(current!.events.every((e) => !e.local.length)).toBe(true);
		// The Soldier says it in all of them, and in B to nobody.
		expect(b!.orders.length).toBeGreaterThan(0);
		expect(b!.orders.every((o) => !o.delivered && !o.received.length)).toBe(true);
		expect(b!.events.every((e) => !e.order)).toBe(true);
		for (const got of [current!, c!]) {
			expect(got.orders.some((o) => o.delivered && o.received.length)).toBe(true);
			expect(got.events.find((e) => e.order)!.order).toMatchObject({ role: 'soldier' });
		}
	});

	it('says so when the weights are refused, and plays the shipped game', () => {
		const got = capture(linkOf('gap', 'b'), 2, { table: { ...SWARM_TABLE, version: 1 } });
		expect(got).toMatchObject({ setting: 'b', inForce: 'current', artifact: null });
		expect(got.why).toMatch(/version/);
		expect(got.final).toBe(capture(linkOf('gap', 'current'), 2).final);
	});

	it('is bounded: so many lines and no more, counting the rest, and a changed line only', () => {
		const all = capture(linkOf('gap', 'b', 15), 8);
		expect(all.events.length).toBeGreaterThan(15);
		expect(all.events.length).toBeLessThan(15 * 480 * 0.25);
		expect(all.dropped).toBe(0);
		const few = capture(linkOf('gap', 'b', 15), 8, { most: 10 });
		expect(few.events).toEqual(all.events.slice(0, 10));
		expect(few.dropped).toBe(all.events.length - 10);
		expect(few.final).toBe(all.final);
		expect(() => capture(linkOf('gap', 'b'), BOUNDS.seconds + 1)).toThrow(/120/);
	});

	it('takes a link of waves, defaults to Directed with no swarm word, and refuses unknown words', () => {
		const wave = '?biome=earth&at=chase&intro=0&cityseed=5&bigger=waves&wave=4&swarm=c';
		expect(capture(wave, 1).start.filter((s) => s.role === 'soldier')).toHaveLength(1);
		const bare = '?biome=earth&intro=0&cityseed=5&shotswarm=gap:5';
		expect(capture(bare, 2)).toMatchObject({
			setting: 'c',
			inForce: 'c',
			final: capture(linkOf('gap', 'c'), 2).final
		});
		for (const bad of [
			'?biome=city&cityseed=5&swarm=b',
			'?biome=earth&swarm=b',
			`${wave}&dev=words`,
			`${wave}&shotbunch=5`,
			'?biome=earth&cityseed=5&shotswarm=gap:99'
		])
			expect(() => capture(bad, 1), bad).toThrow();
	});
});

describe('the scenes in town 5', () => {
	it('gap: every Scout has an opening one body wide between it and the player', () => {
		const { start } = capture(linkOf('gap', 'current', 15), 1) as unknown as {
			start: { x: number; z: number }[];
		};
		expect(start).toHaveLength(15);
		const { town } = groundOf(5);
		const player = { x: -32.93, z: 55.01 };
		const gap = gapsOf(town, CHOKE.least, CHOKE.most).find(
			(g) => Math.abs(g.z - player.z) < 2 && g.x < player.x && g.x > player.x - 12
		)!;
		expect(gap).toBeDefined();
		const shut = town.plugged(gap.rect);
		for (const s of start) {
			expect(town.way(s, player).there).toBe(true);
			expect(town.way(s, player, shut).long).toBeGreaterThan(town.way(s, player).long);
		}
	});

	it('escape: Scouts feel the running engine before the dismount cuts it', () => {
		const got = capture(linkOf('escape', 'c'), 4);
		expect(got.start).toHaveLength(5);
		expect(got.events.some((e) => e.direct === 'engine')).toBe(true);
		expect(got.events.some((e) => e.direct === 'quarry')).toBe(false);
	});
});
