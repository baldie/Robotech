import { describe, expect, it } from 'vitest';

import {
	DIFFERS,
	gaps,
	judge,
	narrowed,
	NOTHING_RAN,
	nextToTry,
	recentNights,
	slowerThan,
	summarise,
	type Load,
	type Measured,
	type Merge,
	type Night,
	type Search
} from './judge.ts';
import { SCENES, SET_VERSION } from './scenes.ts';

const machine = { card: 'RTX', driver: '1', browser: '150', windows: '10' };
const at = (ms: number, spread = 0.1): Measured => ({
	readings: { frame: { ms, lo: ms - spread / 2, hi: ms + spread / 2 } },
	also: {}
});
const night = (date: string, ms: number, more: Partial<Night> = {}, play?: string): Night => ({
	v: 1,
	date,
	state: 'ran',
	commit: `c-${date}`,
	set: SET_VERSION,
	old: 'old',
	machine,
	scenes: { street: { ...at(ms), ...(play ? { play } : {}), verdict: 'ok' } },
	...more
});
const slow = (n: Night): Night => ({
	...n,
	scenes: { street: { ...n.scenes!['street']!, verdict: 'slower' } }
});
const names = (nights: readonly Night[]) => nights.map((n) => n.date);

describe('a scene from its loads', () => {
	const fight = (frames: number[], play = 'p'): Load => ({
		renderer: 'RTX',
		busy: 0.1,
		frames,
		marks: [
			{ name: 'salvo', from: 0, to: 4 },
			{ name: 'after', from: 4, to: 8 }
		],
		play,
		also: { draws: 300 }
	});

	it('counts a long frame only when it repeats across loads', () => {
		const m = summarise([
			fight([5, 5, 5, 5, 5, 60, 5, 20]),
			fight([5, 5, 5, 5, 5, 5, 5, 22]),
			fight([5, 40, 5, 5, 5, 5, 5, 21])
		]);
		expect(m.readings['longest, after']).toEqual({ ms: 21, lo: 20, hi: 22 });
		expect(m.readings['longest, salvo']!.ms).toBe(5);
		expect(m.readings['work']!.ms).toBe(11.38);
	});

	it('says so when its own loads did not play alike', () => {
		const m = summarise([fight([5, 5, 5, 5, 5, 5, 5, 5]), fight([5, 5, 5, 5, 5, 5, 5, 5], 'q')]);
		expect(m.play).toBe(DIFFERS);
		expect(judge(m, [night('2027-01-01', 5, {}, DIFFERS)], 'street').verdict).toBe(
			'not comparable'
		);
	});
});

describe('slower than its recent nights', () => {
	it('needs 0.5 ms on a short frame and 10% on a long one', () => {
		expect(slowerThan(at(3.4), [at(3)])).toEqual([]);
		expect(slowerThan(at(3.6), [at(3)])).toEqual([{ reading: 'frame', ms: 3.6, was: 3 }]);
		expect(slowerThan(at(21.5), [at(20)])).toEqual([]);
		expect(slowerThan(at(22.5), [at(20)])).toHaveLength(1);
	});

	it('asks more of a number made of a few frames', () => {
		const few = (ms: number): Measured => ({
			readings: { 'longest, salvo': { ms, lo: ms, hi: ms } },
			also: {}
		});
		expect(slowerThan(few(13), [few(10.5)])).toEqual([]);
		expect(slowerThan(few(24), [few(20)])).toEqual([]);
		expect(slowerThan(few(26), [few(20)])).toHaveLength(1);
	});

	it('wants a longest frame past it in every load, as one build can give two sizes', () => {
		const armour = (ms: number, lo: number, hi: number): Measured => ({
			readings: { 'longest, armour on': { ms, lo, hi } },
			also: {}
		});
		// Both were read on the same build on David's PC (#3865).
		expect(slowerThan(armour(28.2, 19.8, 28.5), [armour(19.1, 18.3, 20.5)])).toEqual([]);
		expect(slowerThan(armour(30, 27, 31), [armour(19.1, 18.3, 20.5)])).toHaveLength(1);
	});

	it('never lets a few frames of the old build blame the PC', () => {
		const few = (ms: number): Measured => ({
			readings: { 'longest, salvo': { ms, lo: ms, hi: ms } },
			also: {}
		});
		const was = night('2027-01-01', 3, { oldScenes: { scouts: { ...few(10), verdict: 'ok' } } });
		expect(judge(few(30), [was], 'scouts', 'oldScenes').verdict).toBe('ok');
	});

	it('is held against the slowest of them, and past its own spread', () => {
		expect(slowerThan(at(4), [at(3), at(3.8)])).toEqual([]);
		expect(slowerThan(at(4, 3), [at(3)])).toEqual([]);
	});

	it('compares nothing on the first night', () => {
		expect(judge(at(9), [], 'street').verdict).toBe('first');
	});
});

describe('the nights a scene is held against', () => {
	it('are the last seven of the same set and old build', () => {
		const all = Array.from({ length: 9 }, (_, i) => night(`2027-01-0${i + 1}`, 3));
		expect(names(recentNights(all, 'street', 'old'))).toEqual(names(all.slice(2)));
		expect(recentNights(all, 'street', 'another')).toEqual([]);
		expect(recentNights([night('2027-01-01', 3, { set: 0 })], 'street', 'old')).toEqual([]);
	});

	it('leave out a slow night until its cause is settled', () => {
		const search = { scenes: ['street'], state: 'open' } as unknown as Search;
		const good = night('2027-01-01', 3);
		const bad = { ...slow(night('2027-01-02', 5)), searches: [search] };
		expect(names(recentNights([good, bad], 'street', 'old'))).toEqual(['2027-01-01']);
		const next = {
			...slow(night('2027-01-03', 5)),
			searches: [{ ...search, state: 'found' as const }]
		};
		expect(recentNights([good, bad, next], 'street', 'old')).toHaveLength(3);
	});

	it('leave out a night the PC was slow, until it stays so or its parts changed', () => {
		const pc = (date: string, more: Partial<Night> = {}) => night(date, 5, { pc: true, ...more });
		const good = night('2027-01-01', 3);
		const [a, b, c] = [pc('2027-01-02'), pc('2027-01-03'), pc('2027-01-04')];
		expect(names(recentNights([good, a, b], 'street', 'old'))).toEqual(['2027-01-01']);
		expect(names(recentNights([good, a, b, c], 'street', 'old'))).toEqual(names([a, b, c]));
		const driver = pc('2027-01-02', { machine: { ...machine, driver: '2' } });
		expect(names(recentNights([good, driver], 'street', 'old'))).toEqual(['2027-01-02']);
	});

	it('start over when the fight plays out differently', () => {
		const nights = [night('2027-01-01', 3, {}, 'a'), night('2027-01-02', 3, {}, 'b')];
		expect(names(recentNights(nights, 'street', 'old'))).toEqual(['2027-01-02']);
		const now = { ...at(9), play: 'c' };
		expect(judge(now, recentNights(nights, 'street', 'old'), 'street').verdict).toBe(
			'not comparable'
		);
	});
});

describe('the search', () => {
	const merge = (n: number): Merge => ({ sha: `m${n}`, parent: `m${n - 1}`, title: `#${n}` });
	const search: Search = {
		since: '2027-01-02',
		scene: 'street',
		reading: 'frame',
		scenes: ['street'],
		good: 'm0',
		bad: 'm90',
		checked: true,
		left: Array.from({ length: 90 }, (_, i) => merge(i + 1)),
		skipped: [],
		state: 'open'
	};

	it.each([1, 2, 45, 89, 90])('lands on merge %i of a day of 90 in seven tries', (cause) => {
		let s = search;
		let tries = 0;
		for (let m = nextToTry(s); m; m = nextToTry(s)) {
			s = narrowed(s, m, Number(m.sha.slice(1)) >= cause ? 'slow' : 'fast');
			tries++;
		}
		expect(s.left).toEqual([merge(cause)]);
		expect(tries).toBeLessThanOrEqual(7);
	});

	it('goes round a merge that cannot be timed, and ends with those it cannot tell apart', () => {
		let s: Search = { ...search, left: [merge(1), merge(2), merge(3)] };
		s = narrowed(s, nextToTry(s)!, 'skip');
		s = narrowed(s, nextToTry(s)!, 'slow');
		expect(nextToTry(s)).toBeNull();
		expect(s.left).toEqual([merge(1), merge(2)]);
	});
});

it('writes a missed line for every night nobody wrote down', () => {
	const said = gaps([night('2026-12-30', 3)], '2027-01-02');
	expect(said.map((n) => [n.date, n.state, n.reason])).toEqual([
		['2026-12-31', 'missed', NOTHING_RAN],
		['2027-01-01', 'missed', NOTHING_RAN]
	]);
	expect(gaps([], '2027-01-02')).toEqual([]);
});

it('has a set of still views, fights in every place, and three scenes on the old build', () => {
	expect(new Set(SCENES.map((s) => s.name)).size).toBe(SCENES.length);
	expect(SCENES.filter((s) => s.old)).toHaveLength(3);
	for (const biome of ['city', 'earth', 'space'])
		expect(SCENES.some((s) => s.parts && s.query.includes(`biome=${biome}`))).toBe(true);
	// `perf=` is the loader's to add: a word twice in a link would read as the first.
	for (const s of SCENES) expect(s.query).not.toMatch(/perf=/);
});
