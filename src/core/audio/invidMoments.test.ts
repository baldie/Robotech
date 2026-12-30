import { describe, expect, it } from 'vitest';
import type { Scout } from '../earth/scout';
import type { Ear } from './intruder';
import {
	goesOn,
	INVID_MOMENT_CLIPS,
	INVID_MOMENTS,
	loopVoices,
	momentCarries,
	momentLevel,
	podsOpen,
	type InvidMoment
} from './invidMoments';

const EAR: Ear = {
	eye: { x: 0, y: 2, z: 0 },
	target: { x: 0, y: 2, z: 10 },
	up: { x: 0, y: 1, z: 0 }
};
const one = (id: number, x: number, more: object): Scout =>
	({ id, position: { x, y: 2, z: 0 }, health: { max: 1, left: 1 }, speed: 7, ...more }) as Scout;
const battloid = (id: number, x: number, phase = 'air', more: object = {}) =>
	one(id, x, { kind: 'royalCommand', royal: { phase, act: null }, ...more });
const trooper = (id: number, x: number, phase = 'under', more: object = {}) =>
	one(id, x, { kind: 'shockTrooper', trooper: { phase }, ...more });
const NONE = new Set<number>();
const DEAD = { health: { max: 1, left: 0 } };

describe("David's Invid sounds (#3956)", () => {
	it.each(Object.keys(INVID_MOMENTS) as InvidMoment[])(
		'%s: every take lands at one loudness, under full scale, and fades out to nothing',
		(moment) => {
			const { clips, lufs, near, far } = INVID_MOMENTS[moment];
			for (const clip of clips) {
				const db = 20 * Math.log10(momentLevel(moment, clip));
				expect(INVID_MOMENT_CLIPS[clip].lufs + db).toBeCloseTo(lufs, 6);
				expect(INVID_MOMENT_CLIPS[clip].peakDb + db).toBeLessThan(0);
			}
			const by = (x: number) => momentCarries(moment, { x, y: 2, z: 0 }, EAR);
			expect(by(near)).toBe(1);
			expect(by(far * 0.5)).toBeLessThan(1);
			expect(by(far * 0.99)).toBeLessThan(0.01);
			expect(by(far)).toBe(0);
			expect(momentCarries(moment, EAR.eye, null)).toBe(0);
		}
	);

	it('an engine runs off the ground, and stops on it or shot down', () => {
		expect(['air', 'lands', 'ground', 'lifts'].map((p) => goesOn('engine', battloid(1, 9, p)))) //
			.toEqual([true, true, false, false]);
		expect(goesOn('engine', battloid(1, 9, 'air', DEAD))).toBe(false);
		expect(goesOn('engine', trooper(1, 9))).toBe(false);
	});

	it('digging is heard on its way under the ground alone: not lying in wait, out of it, or dead', () => {
		expect(['under', 'swell', 'climb', 'up', 'dig'].map((p) => goesOn('dig', trooper(1, 9, p)))) //
			.toEqual([true, false, false, false, false]);
		expect(goesOn('dig', trooper(1, 9, 'under', { speed: 0 }))).toBe(false);
		expect(goesOn('dig', trooper(1, 9, 'under', DEAD))).toBe(false);
	});

	it('many at once are the nearest few, no louder together than one right beside you', () => {
		const crowd = Array.from({ length: 8 }, (_, k) => battloid(k + 1, 40 - 4 * k));
		const heard = loopVoices('engine', crowd, EAR, NONE, false);
		expect(heard.map((v) => v.id).sort()).toEqual([7, 8]);
		const alone = momentLevel('engine', 'earth_battloid_engine_loop');
		expect(Math.hypot(...heard.map((v) => v.gain))).toBeLessThanOrEqual(alone + 1e-9);
		expect(new Set(heard.map((v) => v.rate)).size).toBe(2);
		expect(loopVoices('engine', crowd, EAR, NONE, true)).toHaveLength(1);
	});

	it('one sounding keeps its voice from another as far off, and gives it up to one much nearer', () => {
		const ids = (x: number) =>
			loopVoices('dig', [trooper(1, 30), trooper(2, x)], EAR, new Set([1]), true).map((v) => v.id);
		expect(ids(29)).toEqual([1]);
		expect(ids(10)).toEqual([2]);
	});

	it('is on the side its Invid is on', () => {
		const pan = (x: number) => loopVoices('dig', [trooper(1, x)], EAR, NONE, false)[0]!.pan;
		expect(pan(30)).toBeGreaterThan(0.3);
		expect(pan(-30)).toBeCloseTo(-pan(30), 6);
	});

	it('knows whose pods are open', () => {
		const opens = battloid(3, 9, 'air', { royal: { phase: 'air', act: { kind: 'pods' } } });
		expect(podsOpen([opens], 3)).toBe(true);
		expect(podsOpen([{ ...opens, ...DEAD }], 3)).toBe(false);
		expect(podsOpen([battloid(3, 9)], 3)).toBe(false);
		expect(podsOpen([], 3)).toBe(false);
	});
});
