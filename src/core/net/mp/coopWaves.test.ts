/**
 * The waves come for everyone (#3030; multiplayer spec section 10, phase 5): one
 * wave in a shared world, the same Intruders on every page, down on one tick and
 * credited once. In a small world; `coopWaves.sweep.test.ts` has the real city.
 */
import { describe, expect, it } from 'vitest';
import { createHealth } from '../../combat/damage';
import { playsCutScenes } from '../../guardian/windowCut';
import { STEP_MS } from '../../loop';
import { allFoes, idOf } from '../../body/foes';
import type { DownEvent } from '../../body/events';
import { playerIdOf } from '../../players/world';
import type { Run } from '../../run';
import { victorious, WAVES } from '../../waves/waves';
import { OPEN_AIR } from '../predict.checks';
import type { View } from '../view';
import { before, gunner, SMALL } from './coop.checks';
import { coopRules } from './hostedWorld';

import { PLAIN_SCREEN } from './roomSight';
import { createRoomWorld } from './roomWorld';
import { record } from './script.checks';
import { createSharedRoom, type SharedOptions } from './sharedRoom.checks';
import type { SimOptions } from './sim';

/** The Intruders of `run`, each by its id, its place and what it has left. */
const foes = (run: Pick<Run, 'lead' | 'waves'> | null) =>
	run &&
	allFoes(run as Run).flatMap((f, i) =>
		f ? [{ id: idOf(f, i), at: f.position, left: f.health.left }] : []
	);

/** Pages in one small world with waves, seat `i` starting as `start` has it. */
function room(start: (seat: number) => Run, over: Partial<SharedOptions> = {}) {
	let seated = 0;
	/** The room's ticks an Intruder went down on, as each page was told them. */
	const fell = [new Set<number>(), new Set<number>()];
	const h = createSharedRoom({
		sent(i, { events }) {
			for (const e of events)
				if (e.events.some(({ kind }) => kind === 'down')) fell[i]!.add(e.tick);
		},
		rules: SMALL,
		world: { start: () => start(seated++) },
		script: (_, t) => record(t),
		...over
	});
	expect(h.inside.waves, 'a world with waves').toBe(true);
	const truth = (i: number): View => h.inside.truth(h.pages[i]!.mp.you!)!;
	const downs = (i: number) =>
		h.pages[i]!.heard.flatMap((s) =>
			(s.events ?? []).filter((e) => e.kind === 'down')
		) as DownEvent[];
	return { ...h, truth, downs, fell, me: (i: number) => playerIdOf(h.pages[i]!.mp.token!) };
}

describe('one wave for everybody in a shared world (#3030)', () => {
	it('a world whose rules have waves starts the first of them with whoever comes first, and says so', () => {
		const inside = createRoomWorld({ rules: SMALL });
		inside.enter(1, 'ada', PLAIN_SCREEN);
		expect(inside.waves).toBe(true);
		expect(inside.world!.waves).toMatchObject({ index: 0, phase: 'fighting' });
		expect(inside.world!.lead!.health).toEqual(createHealth('grunt'));
		inside.enter(2, 'ben', PLAIN_SCREEN);
		// They come in through the doors, as a run does alone, and the wave is the one there is.
		for (const p of Object.values(inside.world!.players)) expect(p.arrival?.phase).toBe('descent');
		expect(inside.world!.waves).toMatchObject({ index: 0, phase: 'fighting' });
		// ...and a world without them has none, whoever comes.
		const quiet = createRoomWorld({ rules: OPEN_AIR });
		quiet.enter(1, 'ada', PLAIN_SCREEN);
		expect([quiet.waves, quiet.world!.waves]).toEqual([false, null]);
	});

	it('the welcome tells the page which of the two it is in', () => {
		const said = [SMALL, OPEN_AIR].map((rules) => {
			const h = createSharedRoom({ rules, script: () => null });
			return h.pages[0]!.mp.waves;
		});
		expect(said).toEqual([true, false]);
	});

	it('both pages see the next wave break in on one tick, with the same Intruders in it', () => {
		const h = room((i) => (i ? gunner(i) : before(1)), { pipe: { delay: 50 } });
		const breaches = [0, 1].map(() => [] as number[]);
		for (let t = 0; t < 120; t++) {
			h.run(1);
			h.pages.forEach((p, i) => {
				const said = p.heard.at(-1)?.waves;
				if (said?.breach != null) breaches[i]!.push(said.breach);
			});
		}
		expect(breaches).toEqual([[1], [1]]);
		expect(foes(h.truth(0))).toHaveLength(3);
		expect(foes(h.truth(1))).toEqual(foes(h.truth(0)));
		expect(foes(h.pages[0]!.run)!.map((f) => f.id)).toEqual(foes(h.truth(0))!.map((f) => f.id));
		expect(h.pages.map((p) => p.wrong)).toEqual([0, 0]);
	});
});

const PIPES: readonly [string, SimOptions][] = [
	['a perfect pipe', {}],
	['a 300 ms pipe with jitter', { delay: 300, jitter: 90 }],
	['a pipe that drops and sends twice', { delay: 80, jitter: 30, drop: 0.05, duplicate: 0.1 }]
];

describe('an Intruder goes down once, for everybody (#3030)', () => {
	it.each(PIPES)('on %s: one tick, one kill, the same player’s on both pages', (_, pipe) => {
		const h = room(gunner, { pipe, script: (i, t) => record(t, { fire: i === 0 && t > 10 }) });
		h.run(240);
		expect(h.inside.world!.waves).toMatchObject({ kills: 1, phase: 'quiet', index: 0 });
		const [mine, theirs] = [h.downs(0), h.downs(1)];
		expect(mine).toMatchObject([{ kind: 'down', who: { foe: 7 }, by: h.me(0) }]);
		expect(theirs).toEqual(mine);
		expect(h.fell[0]!.size).toBe(1);
		expect(h.fell[1]).toEqual(h.fell[0]);
		for (const p of h.pages) expect(p.run!.waves!.kills).toBe(1);
	});
});

describe('somebody who joins in the middle of a wave (#3030)', () => {
	it('sees it as it stands: every living Intruder where the server has it', () => {
		const h = room((i) => (i ? gunner(i) : before(1)), {
			pipe: { delay: 50 },
			late: { 1: 150 }
		});
		h.run(149);
		expect(h.inside.world!.waves).toMatchObject({ index: 1, phase: 'fighting' });
		h.run(40);
		const [ada, ben] = h.pages;
		expect(ben!.client.entries).toBe(1);
		expect(ben!.wrong).toBe(0);
		expect(foes(ben!.run)!.map((f) => f.id)).toEqual(foes(ada!.run)!.map((f) => f.id));
		expect(foes(h.truth(1))).toEqual(foes(h.truth(0)));
		expect(h.inside.world!.waves!.index).toBe(1);
	});
});

describe('nothing stops a shared world (#3030, #1553, #1599)', () => {
	it('plays no cut scenes, and a wave’s last fall holds nobody', () => {
		expect([SMALL, OPEN_AIR].map(playsCutScenes)).toEqual([false, true]);
		// The city's rules without waves are nobody's to change.
		expect(coopRules(OPEN_AIR)).toBe(OPEN_AIR);
		const won = before(1);
		const h = room((i) =>
			i ? gunner(i) : { ...won, waves: { ...won.waves!, index: 2, phase: 'won', phaseMs: 0 } }
		);
		h.run(60 + WAVES.victoryMs / STEP_MS);
		const from = h.inside.world!.clock;
		h.run(60);
		expect(h.inside.world!.clock - from).toBeCloseTo(60 * STEP_MS, 3);
		expect(victorious(h.inside.world!.waves, SMALL.waves)).toBe(false);
	});

	it('everybody lost and one back in, the run is not over any more', () => {
		const gone = (i: number): Run => {
			const run = gunner(i);
			const mia = { atMs: 0, afoot: false, at: run.craft.position, from: null };
			return i > 1 ? run : { ...run, death: { ...run.death, mia } };
		};
		const h = room(gone);
		h.run(60);
		expect(h.inside.world!.waves!.over).toBe('mia');
		h.again(0);
		h.run(30);
		expect(h.pages[0]!.run!.death.mia).toBeNull();
		expect(h.inside.world!.waves!.over).toBeUndefined();
	});

	it('everybody lost and gone, a newcomer finds the wave going on, not a run that is over', () => {
		const inside = createRoomWorld({
			rules: SMALL,
			start: () => {
				const run = gunner(0);
				const mia = { atMs: 0, afoot: false, at: run.craft.position, from: null };
				return { ...run, death: { ...run.death, mia } };
			}
		});
		inside.enter(1, 'ada', PLAIN_SCREEN);
		inside.step(1, new Map([[1, null]]));
		expect(inside.world!.waves!.over).toBe('mia');
		inside.leave(1);
		inside.enter(2, 'ben', PLAIN_SCREEN);
		expect(inside.world!.waves!.over).toBeUndefined();
	});
});
