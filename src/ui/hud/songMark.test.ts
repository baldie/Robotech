import { describe, expect, it } from 'vitest';
import {
	CASSETTE,
	createCassette,
	standAt,
	stepHeld,
	raptureCountdown,
	transfix,
	wake
} from '../../core/cassette/cassette';
import { createHealth } from '../../core/combat/damage';
import type { Lead } from '../../core/guide/lead';
import { STEP_MS } from '../../core/loop';
import { lookRotation } from '../../core/mission/sequencer';
import { silenceStereo, type Run } from '../../core/run';
import { createSongMarks, pickSongNote, songNoted } from './songMark';

const foe = (over: Partial<Lead> = {}): Lead => ({
	travelled: 0,
	position: { x: 0, y: 40, z: 0 },
	before: { x: 0, y: 40, z: 0 },
	orientation: lookRotation({ x: 1, y: 0, z: 0 }),
	moving: true,
	health: createHealth('grunt'),
	...over
});
// Its body standing on the street before the shop (#786), its soles at y 0.
const hold = standAt(foe(), { x: 0, y: 0, z: 50 });
const flatRoofs = () => 0;
const stereo = { x: 0, y: 0, z: 60 };

const fakeEl = () => ({ hidden: false, style: { left: '', top: '' } });

describe('the pink note over a Zentraedi the song holds (#761)', () => {
	it('shows from the moment the song takes it, and through its hold', () => {
		const free = foe();
		expect(songNoted(free)).toBe(false);
		let held = transfix(free, hold, flatRoofs);
		expect(songNoted(held)).toBe(true);
		for (let t = 0; t < 4000; t += STEP_MS) held = stepHeld(held, stereo, STEP_MS);
		expect(held.transfix!.state).toBe('held');
		expect(songNoted(held)).toBe(true);
	});

	it('goes the moment it wakes: shot, or a boss shaking it off', () => {
		const held = transfix(foe(), hold, flatRoofs);
		expect(songNoted(wake(held))).toBe(false);
		let boss = transfix(foe({ role: 'boss' }), hold, flatRoofs);
		expect(songNoted(boss)).toBe(true);
		for (let t = 0; t <= CASSETTE.staggerMs; t += STEP_MS) boss = stepHeld(boss, stereo, STEP_MS);
		expect(boss.transfix!.state).toBe('woken');
		expect(songNoted(boss)).toBe(false);
	});

	it('goes when the stereo is destroyed and the song stops', () => {
		const held = transfix(foe(), hold, flatRoofs);
		const escort = transfix(foe(), hold, flatRoofs);
		const run = {
			cassette: { ...createCassette(), phase: 'playing', playedAt: 0, shot: null, on: 0 },
			lead: held,
			waves: { escorts: [escort] }
		} as unknown as Run;
		const silent = silenceStereo(run);
		expect(songNoted(silent.lead)).toBe(false);
		expect(songNoted(silent.waves!.escorts[0])).toBe(false);
	});

	it('never shows over a dead foe, or none at all', () => {
		const held = transfix(foe(), hold, flatRoofs);
		expect(songNoted({ ...held, health: { ...held.health, left: 0 } })).toBe(false);
		expect(songNoted(null)).toBe(false);
	});

	it('draws one note per held foe on screen, and hides them all as they wake', () => {
		const els: ReturnType<typeof fakeEl>[] = [];
		const marks = createSongMarks(() => {
			const el = fakeEl();
			els.push(el);
			return el;
		});
		marks.update([
			{ x: 0, y: 0, behind: false },
			{ x: 0.5, y: -0.5, behind: false },
			{ x: 0, y: 0, behind: true },
			{ x: 2, y: 0, behind: false }
		]);
		expect(marks.shown()).toBe(2);
		expect(els[0]!.style.left).toBe('50%');
		expect(els[1]!.style.left).toBe('75%');
		expect(els[1]!.style.top).toBe('75%');
		marks.update([{ x: 0, y: 0, behind: false }]);
		expect(marks.shown()).toBe(1);
		marks.update([]);
		expect(marks.shown()).toBe(0);
		expect(els.every((el) => el.hidden)).toBe(true);
	});

	it('writes each note its countdown beside it, blinking at the end, and only on screen (#1969)', () => {
		type CountEl = ReturnType<typeof fakeEl> & {
			count: { textContent: string | null };
			dataset: { blink?: string };
		};
		const els: CountEl[] = [];
		const marks = createSongMarks(() => {
			const el = { ...fakeEl(), count: { textContent: '' as string | null }, dataset: {} };
			els.push(el);
			return el;
		});
		marks.update(
			[
				{ x: 0, y: 0, behind: true },
				{ x: 0, y: 0, behind: false },
				{ x: 0.2, y: 0, behind: false }
			],
			[
				{ seconds: 9, blink: false },
				{ seconds: 40, blink: false },
				{ seconds: 3, blink: true }
			]
		);
		expect(marks.counts()).toEqual(['40', '3']);
		expect(els[0]!.count.textContent).toBe('40');
		expect(els[0]!.dataset.blink).toBeUndefined();
		expect(els[1]!.dataset.blink).toBe('');
		// Read off core: the held foe's own countdown.
		const held = transfix(foe(), hold, flatRoofs);
		marks.update([{ x: 0, y: 0, behind: false }], [raptureCountdown(held)]);
		expect(marks.counts()).toEqual(['40']);
		expect(els[0]!.dataset.blink).toBeUndefined();
	});

	it('is on unless ?songnote=off', () => {
		expect(pickSongNote('')).toBe(true);
		expect(pickSongNote('?cassette=on')).toBe(true);
		expect(pickSongNote('?songnote=off')).toBe(false);
		expect(pickSongNote('?songnote=0')).toBe(false);
		expect(pickSongNote('?songnote=false')).toBe(false);
	});
});
