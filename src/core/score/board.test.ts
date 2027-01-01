// The shared high-score board's rules (#1589, Slice 3, written first, #1527):
// what a post must look like, the light anti-cheat, and the top 100.
import { describe, expect, it } from 'vitest';
import { ARRIVAL } from '../arrival/arrival';
import { DOORS } from '../arrival/doors';
import { TIERS } from '../combat/damage';
import {
	blackCount,
	EARTH_WAVES,
	THREE_WAVES,
	enforcerCount,
	greenCount,
	invidCount,
	pinkCount,
	soldierCount,
	trooperCount
} from '../earth/waveCounts';
import { RAID } from '../waves/raid';
import { ENDLESS, LINEUP, WAVES } from '../waves/waves';
import {
	BOARD,
	boardView,
	CHECKS,
	fullRun,
	isScorePost,
	killsMost,
	listPath,
	makesBoard,
	postRefusal,
	projectedRank,
	rankOnBoard,
	scoresUrl,
	speedLeastMs,
	type BoardEntry,
	type ScorePost
} from './board';

const post = (over: Partial<ScorePost> = {}): ScorePost => ({
	name: 'Max',
	kills: 7,
	worth: 7 * TIERS.grunt,
	ms: 180_000,
	wave: 3,
	build: '#2067',
	...over
});

let n = 0;
const entry = (score: number, over: Partial<BoardEntry> = {}): BoardEntry => ({
	id: `e${++n}`,
	name: 'Max',
	score,
	kills: Math.floor(score / 1000),
	ms: 60_000,
	wave: 3,
	date: '2026-12-18T09:00:00.000Z',
	build: '#2067',
	...over
});

describe('a score post on the wire (#1589)', () => {
	it('is a name, whole kills, worth, ms and wave, and a build label; nothing else passes', () => {
		expect(isScorePost(post())).toBe(true);
		expect(isScorePost({ ...post(), score: 99 })).toBe(true);
		for (const bad of [
			null,
			'Max',
			42,
			[],
			{},
			{ ...post(), name: 7 },
			{ ...post(), kills: '7' },
			{ ...post(), kills: 7.5 },
			{ ...post(), kills: -1 },
			{ ...post(), worth: Number.NaN },
			{ ...post(), ms: Infinity },
			{ ...post(), wave: 0 },
			{ ...post(), scouts: -1 },
			{ ...post(), scouts: 1.5 },
			{ ...post(), scouts: '1' },
			{ ...post(), build: 3 },
			{ ...post(), build: 'x'.repeat(BOARD.buildMost + 1) }
		])
			expect(isScorePost(bad), JSON.stringify(bad)).toBe(false);
	});
});

describe('the relay refuses a run the game cannot make (#1589, light anti-cheat)', () => {
	it('counts the foes the waves spawn: the lineup, then the endless waves up to the cap', () => {
		expect(killsMost(1)).toBe(LINEUP[0]!.length);
		expect(killsMost(3)).toBe(LINEUP.flat().length);
		expect(killsMost(4)).toBe(LINEUP.flat().length + 4);
		const far = killsMost(40) - killsMost(39);
		expect(far).toBe(ENDLESS.cap);
	});

	it('passes an honest run, and refuses more kills than its waves spawned', () => {
		expect(postRefusal(post())).toBeNull();
		expect(
			postRefusal(post({ kills: killsMost(3), worth: killsMost(3) * TIERS.grunt }))
		).toBeNull();
		expect(postRefusal(post({ kills: killsMost(3) + 1, worth: 99 * TIERS.grunt }))).toBe('kills');
		expect(postRefusal(post({ kills: 500, worth: 500 * TIERS.grunt, wave: 2 }))).toBe('kills');
	});

	it("holds an Earth run to Earth's waves (#3417): one, then four, past the city's it may have carried in (#2907)", () => {
		const city = LINEUP.flat().length;
		const run = (kills: number, scouts = kills - city) =>
			post({ kills, scouts, worth: kills * TIERS.grunt, wave: 2 });
		const most = city + 5;
		expect(killsMost(2, 'earth')).toBe(most);
		expect(postRefusal(run(most), 'earth')).toBeNull();
		expect(postRefusal(run(most + 1), 'earth')).toBe('kills');
		// No more than the city has to bring down may be counted at a city foe's worth.
		expect(postRefusal(run(most, most - city - 1), 'earth')).toBe('kills');
		// More Scouts than kills, or any in the city, is no run at all.
		expect(postRefusal(run(3, 4), 'earth')).toBe('kills');
		expect(postRefusal(run(3, 1), 'city')).toBe('kills');
	});

	it("counts Earth's bigger Invid (#3424, #3425, #3426, #3432) as no Scouts, each from the wave it comes in (#4358)", () => {
		const city = LINEUP.flat().length;
		// A Soldier, two Shock Troopers, three, an Enforcer, the pink one, both: added up.
		const upTo = [0, 0, 1, 3, 6, 7, 8, 10];
		upTo.forEach((others, k) => {
			const wave = k + 1;
			const kills = killsMost(wave, 'earth');
			const at = (bigger: number) =>
				postRefusal(
					post({
						kills,
						scouts: kills - city - bigger,
						worth: kills * TIERS.grunt,
						wave,
						ms: 9_000_000
					}),
					'earth'
				);
			expect(at(others), `wave ${wave}`).toBeNull();
			expect(at(others + 1), `wave ${wave}, one more`).toBe('kills');
		});
	});

	it('accepts the first endless wave (wave 9: Soldiers, Shock Troopers and Enforcer together) at its exact limits, and refuses one over (#3414, #4358)', () => {
		expect([soldierCount(8), trooperCount(8), enforcerCount(8), blackCount(8)]).toEqual([
			1, 1, 1, 1
		]);
		const city = LINEUP.flat().length;
		const bigger = Array.from(
			{ length: 9 },
			(_, k) =>
				soldierCount(k) +
				trooperCount(k) +
				enforcerCount(k) +
				pinkCount(k) +
				greenCount(k) +
				blackCount(k)
		).reduce((a, b) => a + b);
		const total = killsMost(9, 'earth');
		const scouts = total - city - bigger;
		const worth =
			city * TIERS.grunt +
			scouts * TIERS.grunt +
			Array.from(
				{ length: 9 },
				(_, k) =>
					soldierCount(k) * TIERS.grunt +
					trooperCount(k) * 2 * TIERS.grunt +
					enforcerCount(k) * TIERS.leader +
					(pinkCount(k) + greenCount(k)) * 10 * TIERS.grunt +
					blackCount(k) * 40
			).reduce((a, b) => a + b);
		const full = post({ kills: total, scouts, worth, wave: 9, ms: total * 5_000 });
		expect(postRefusal(full, 'earth')).toBeNull();
		expect(postRefusal({ ...full, scouts: scouts - 1 }, 'earth')).toBe('kills');
		expect(postRefusal({ ...full, kills: total + 1, worth: worth + TIERS.grunt }, 'earth')).toBe(
			'kills'
		);
	});

	it('accepts a finished 3-wave Earth run and an endless Earth run past the cap, including tougher hulls (#3411)', () => {
		const city = LINEUP.flat().length;
		// Finished Earth run started directly on Earth: 1 + 4 + 8 = 13 Scouts on wave 3.
		expect(
			postRefusal(
				post({ kills: 13, scouts: 13, worth: 13 * TIERS.grunt, wave: 3, ms: 240_000 }),
				'earth'
			)
		).toBeNull();
		// Finished Earth run continued from Macross City: 7 city foes + 13 Scouts = 20 kills on wave 3.
		expect(
			postRefusal(
				post({
					kills: city + 13,
					scouts: 13,
					worth: (city + 13) * TIERS.grunt,
					wave: 3,
					ms: 480_000
				}),
				'earth'
			)
		).toBeNull();
		// Too many Scouts for a finished 3-wave Earth run is refused.
		expect(
			postRefusal(
				post({ kills: 14, scouts: 14, worth: 14 * TIERS.grunt, wave: 3, ms: 240_000 }),
				'earth'
			)
		).toBe('kills');
		// Endless Earth run past the cap (wave 20) with tougher hulls (higher worth per kill).
		const w20Most = killsMost(20, 'earth');
		const w20Scouts = w20Most - city;
		expect(
			postRefusal(
				post({
					kills: w20Scouts,
					scouts: w20Scouts,
					worth: w20Scouts * TIERS.grunt * 2,
					wave: 20,
					ms: w20Scouts * 5_000
				}),
				'earth'
			)
		).toBeNull();
		expect(
			postRefusal(
				post({
					kills: w20Most + 1,
					scouts: w20Scouts,
					worth: (w20Most + 1) * TIERS.grunt,
					wave: 20,
					ms: (w20Most + 1) * 5_000
				}),
				'earth'
			)
		).toBe('kills');
	});

	it('refuses kills faster than the game allows, worth below the weakest foe, and an absurd wave', () => {
		expect(postRefusal(post({ ms: 1000 }))).toBe('pace');
		expect(postRefusal(post({ ms: 0 }))).toBe('pace');
		expect(postRefusal(post({ worth: 7 * TIERS.grunt - 1 }))).toBe('worth');
		expect(postRefusal(post({ wave: 100_000 }))).toBe('wave');
	});

	it("refuses the name the page's filter refuses, with the same reason", () => {
		expect(postRefusal(post({ name: '' }))).toBe('empty');
		expect(postRefusal(post({ name: '   ' }))).toBe('empty');
		expect(postRefusal(post({ name: 'x'.repeat(17) }))).toBe('long');
		expect(postRefusal(post({ name: 'f u c k' }))).toBe('vulgar');
		expect(postRefusal(post({ name: 'Roy Fokker' }))).toBeNull();
	});
});

describe('the board (#1589): the top 100, the menu shows 10', () => {
	it('ranks by score, the earlier of two equal scores first, and gives the new line its rank', () => {
		const a = entry(5000, { date: '2026-12-18T08:00:00.000Z' });
		const b = entry(9000);
		const first = rankOnBoard([], a);
		expect(first.rank).toBe(1);
		const second = rankOnBoard(first.entries, b);
		expect(second.rank).toBe(1);
		expect(second.entries.map((e) => e.id)).toEqual([b.id, a.id]);
		const tie = entry(5000, { date: '2026-12-18T09:30:00.000Z' });
		const third = rankOnBoard(second.entries, tie);
		expect(third.rank).toBe(3);
		expect(third.entries.map((e) => e.id)).toEqual([b.id, a.id, tie.id]);
	});

	it('keeps 100: a score below the 100th has no rank and changes nothing', () => {
		let entries: readonly BoardEntry[] = [];
		for (let i = 1; i <= BOARD.keep; i++) entries = rankOnBoard(entries, entry(1000 * i)).entries;
		expect(entries).toHaveLength(BOARD.keep);
		const low = rankOnBoard(entries, entry(500));
		expect(low.rank).toBeNull();
		expect(low.entries).toEqual(entries);
		const high = rankOnBoard(entries, entry(1500));
		expect(high.rank).toBe(BOARD.keep);
		expect(high.entries).toHaveLength(BOARD.keep);
		expect(high.entries.at(-1)!.score).toBe(1500);
	});

	it("shows the top 10 and the 100th score as the floor, none while there's room", () => {
		let entries: readonly BoardEntry[] = [];
		for (let i = 1; i <= 12; i++) entries = rankOnBoard(entries, entry(1000 * i)).entries;
		const v = boardView(entries);
		expect(v.top).toHaveLength(BOARD.show);
		expect(v.top[0]!.score).toBe(12_000);
		expect(v.floor).toBeNull();
		for (let i = 13; i <= 120; i++) entries = rankOnBoard(entries, entry(1000 * i)).entries;
		expect(boardView(entries).floor).toBe(21_000);
	});

	it('a score makes the board above the floor; nothing for 0; unknown board, it may try', () => {
		const room = { top: [], floor: null };
		const full = { top: [], floor: 21_000 };
		expect(makesBoard(1, room)).toBe(true);
		expect(makesBoard(0, room)).toBe(false);
		expect(makesBoard(21_001, full)).toBe(true);
		expect(makesBoard(21_000, full)).toBe(false);
		expect(makesBoard(5, null)).toBe(true);
		expect(makesBoard(0, null)).toBe(false);
	});
});

describe("the board's address (#1589)", () => {
	it("is the multiplayer server's, over HTTP(S), at /scores", () => {
		expect(scoresUrl('wss://robotech-relay-820747493571.us-central1.run.app')).toBe(
			'https://robotech-relay-820747493571.us-central1.run.app/scores'
		);
		expect(scoresUrl('ws://localhost:4188')).toBe('http://localhost:4188/scores');
		expect(scoresUrl('ws://192.168.1.5:4188/')).toBe('http://192.168.1.5:4188/scores');
	});
});

describe('Fastest runs board (#3750)', () => {
	const fullKills =
		LINEUP.flat().length +
		Array.from({ length: THREE_WAVES }, (_, i) => invidCount(i)).reduce((a, b) => a + b, 0);
	const earthScouts = Array.from({ length: THREE_WAVES }, (_, i) => invidCount(i)).reduce(
		(a, b) => a + b,
		0
	);

	it('ranks fastest runs by lowest ms first, earlier date on ties, keeps top 100, and exposes the 100th ms as floor (#3750)', () => {
		const slow = entry(12_000, { ms: 240_000, date: '2026-12-28T08:00:00.000Z' });
		const fast = entry(9_000, { ms: 185_400, date: '2026-12-28T09:00:00.000Z' });
		const tieLater = entry(15_000, { ms: 185_400, date: '2026-12-28T10:00:00.000Z' });

		let list = rankOnBoard([], slow, 'speed').entries;
		const second = rankOnBoard(list, fast, 'speed');
		expect(second.rank).toBe(1);
		list = second.entries;
		const third = rankOnBoard(list, tieLater, 'speed');
		expect(third.rank).toBe(2);
		expect(third.entries.map((e) => e.id)).toEqual([fast.id, tieLater.id, slow.id]);

		// Top 100 kept, 100th ms is floor; slower or later tie at #100 falls off.
		let full: readonly BoardEntry[] = [];
		for (let i = 1; i <= BOARD.keep; i++) {
			full = rankOnBoard(
				full,
				entry(10_000, { ms: 100_000 + i * 1000, date: '2026-12-28T08:00:00.000Z' }),
				'speed'
			).entries;
		}
		expect(full).toHaveLength(BOARD.keep);
		const view = boardView(full, 'speed');
		expect(view.top).toHaveLength(BOARD.show);
		expect(view.top[0]!.ms).toBe(101_000);
		expect(view.floor).toBe(200_000);

		const slower = rankOnBoard(full, entry(20_000, { ms: 205_000 }), 'speed');
		expect(slower.rank).toBeNull();
		const tieAt100 = rankOnBoard(
			full,
			entry(20_000, { ms: 200_000, date: '2026-12-28T12:00:00.000Z' }),
			'speed'
		);
		expect(tieAt100.rank).toBeNull();
		const faster = rankOnBoard(full, entry(10_000, { ms: 199_500 }), 'speed');
		expect(faster.rank).toBe(BOARD.keep);
		expect(faster.entries.at(-1)!.ms).toBe(199_500);
	});

	it('checks makesBoard for speed runs: faster than floor when full, any positive time when room or unknown (#3750)', () => {
		const room = { top: [], floor: null };
		const full = { top: [], floor: 200_000 };
		expect(makesBoard(180_000, room, 'speed')).toBe(true);
		expect(makesBoard(0, room, 'speed')).toBe(false);
		expect(makesBoard(199_999, full, 'speed')).toBe(true);
		expect(makesBoard(200_000, full, 'speed')).toBe(false);
		expect(makesBoard(250_000, full, 'speed')).toBe(false);
		expect(makesBoard(180_000, null, 'speed')).toBe(true);
	});

	it('works out the least honest speedrun time from the waves fixed waits and refuses impossible speed posts (#3750)', () => {
		const expectedLeast =
			Math.floor((ARRIVAL.length / ARRIVAL.speed[1]) * 1000) +
			(WAVES.lineup.length - 1) * (WAVES.rumbleMs + Math.min(RAID.blastMs, DOORS.openMs)) +
			WAVES.victoryMs +
			fullKills * CHECKS.msPerKill;
		expect(speedLeastMs('speed')).toBe(expectedLeast);

		const honest = post({
			kills: fullKills,
			scouts: earthScouts,
			worth: fullKills * TIERS.grunt,
			ms: expectedLeast,
			wave: THREE_WAVES
		});
		expect(postRefusal(honest, 'speed')).toBeNull();
		expect(postRefusal({ ...honest, ms: expectedLeast - 1 }, 'speed')).toBe('pace');
		expect(postRefusal({ ...honest, ms: 0 }, 'speed')).toBe('pace');
		expect(postRefusal({ ...honest, wave: 2 }, 'speed')).toBe('wave');
		expect(postRefusal({ ...honest, wave: 4 }, 'speed')).toBe('wave');
		expect(postRefusal({ ...honest, kills: earthScouts, scouts: earthScouts }, 'speed')).toBe(
			'kills'
		);
		expect(postRefusal({ ...honest, kills: fullKills + 1 }, 'speed')).toBe('kills');
		expect(postRefusal({ ...honest, name: 'f u c k' }, 'speed')).toBe('vulgar');
	});

	it('projects a speedrun rank against a board view and routes speed to /speed (#3750)', () => {
		const view = boardView(
			[
				entry(10_000, { ms: 180_000 }),
				entry(10_000, { ms: 200_000 }),
				entry(10_000, { ms: 220_000 })
			],
			'speed'
		);
		expect(listPath('speed')).toBe('/speed');
		expect(projectedRank(170_000, view)).toBe(1);
		// Tie goes to whoever got there first, so a new 180_000 ranks #2 behind the existing #1.
		expect(projectedRank(180_000, view)).toBe(2);
		expect(projectedRank(210_000, view)).toBe(3);
		expect(projectedRank(250_000, view)).toBe(4);
		expect(projectedRank(250_000, null)).toBeNull();
	});
});

describe('Fastest runs of eight waves (#4358)', () => {
	const city = LINEUP.flat().length;
	const honest = post({
		kills: city + 74,
		scouts: 64,
		worth: 900,
		ms: 1_500_000,
		wave: 8
	});

	it('takes a run of all eight waves: every Invid of them, no fewer and no more, and never in less than it must take', () => {
		expect(EARTH_WAVES).toBe(8);
		expect(fullRun('speed8')).toEqual({ kills: city + 74, scouts: 64, wave: 8 });
		expect(postRefusal(honest, 'speed8')).toBeNull();
		const least = speedLeastMs('speed8');
		expect(least - speedLeastMs('speed')).toBe((74 - 13) * CHECKS.msPerKill);
		expect(postRefusal({ ...honest, ms: least }, 'speed8')).toBeNull();
		expect(postRefusal({ ...honest, ms: least - 1 }, 'speed8')).toBe('pace');
		expect(postRefusal({ ...honest, kills: honest.kills - 1 }, 'speed8')).toBe('kills');
		expect(postRefusal({ ...honest, scouts: 65 }, 'speed8')).toBe('kills');
		expect(postRefusal({ ...honest, wave: 9 }, 'speed8')).toBe('wave');
	});

	it('keeps the two kinds apart: neither board takes the other’s run, and the three-wave rules are as they were', () => {
		const old = post({
			kills: city + 13,
			scouts: 13,
			worth: (city + 13) * TIERS.grunt,
			ms: 240_000,
			wave: 3
		});
		expect(fullRun('speed')).toEqual({ kills: city + 13, scouts: 13, wave: 3 });
		expect(postRefusal(old, 'speed')).toBeNull();
		expect(postRefusal(old, 'speed8')).toBe('wave');
		expect(postRefusal(honest, 'speed')).toBe('wave');
		expect(listPath('speed8')).toBe('/speed8');
		expect(listPath('speed')).toBe('/speed');
	});

	it('ranks by time as the three-wave board does', () => {
		const slow = entry(90_000, { ms: 1_800_000, wave: 8 });
		const fast = entry(60_000, { ms: 1_500_000, wave: 8 });
		const { entries, rank } = rankOnBoard([slow], fast, 'speed8');
		expect(rank).toBe(1);
		expect(entries.map((e) => e.id)).toEqual([fast.id, slow.id]);
		const full = Array.from({ length: BOARD.keep }, (_, i) =>
			entry(1000, { ms: 1_500_000 + i * 1000, wave: 8 })
		);
		expect(boardView(full, 'speed8').floor).toBe(1_599_000);
		expect(makesBoard(1_598_000, boardView(full, 'speed8'), 'speed8')).toBe(true);
		expect(makesBoard(1_600_000, boardView(full, 'speed8'), 'speed8')).toBe(false);
	});
});
