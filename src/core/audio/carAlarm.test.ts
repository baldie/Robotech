import { describe, expect, it } from 'vitest';
import {
	ALARM_CHOKE,
	ALARM_CLIP_NAMES,
	ALARM_CLIPS,
	CAR_ALARM,
	CAR_ALARM_SHARE,
	CarAlarms,
	hasCarAlarm,
	alarmClip,
	alarmFalloff,
	alarmGain,
	alarmVoice,
	pickCarAlarm
} from './carAlarm';

const at = { x: 0, y: 1, z: 0 };

describe('hasCarAlarm (#1327)', () => {
	it('fits about one car in four with an alarm', () => {
		expect(CAR_ALARM_SHARE).toBe(0.25);
		for (const seed of [1, 42, 123456, 999999]) {
			let fitted = 0;
			for (let id = 0; id < 2000; id++) if (hasCarAlarm(seed, id)) fitted++;
			expect(fitted / 2000).toBeGreaterThan(0.21);
			expect(fitted / 2000).toBeLessThan(0.29);
		}
	});

	it('is the same answer for the same seed and car, and differs across seeds', () => {
		const pick = (seed: number) => Array.from({ length: 200 }, (_, id) => hasCarAlarm(seed, id));
		expect(pick(7)).toEqual(pick(7));
		expect(pick(7)).not.toEqual(pick(8));
	});

	it('a car with no alarm stays silent when dented, so its hazard lamps never light', () => {
		const a = new CarAlarms<string>(false, (k) => k === 'loud');
		expect(a.start('quiet', at, 0)).toBe(false);
		expect(a.sounding).toBe(0);
		expect(a.list()).toHaveLength(0);
		// Hit again later, it still says nothing.
		a.strike('quiet', CAR_ALARM.armMs + 10);
		a.frame(CAR_ALARM.armMs + 10);
		expect(a.start('quiet', at, CAR_ALARM.armMs + 20)).toBe(false);
		expect(a.takeChoked()).toHaveLength(0);
		expect(a.start('loud', at, 0)).toBe(true);
		expect(a.list().map((s) => s.key)).toEqual(['loud']);
	});
});

describe('CarAlarms', () => {
	it('starts an alarm on a car once a run: a car that has had its say stays quiet', () => {
		const a = new CarAlarms<string>(false);
		expect(a.start('car', at, 0)).toBe(true);
		a.frame(CAR_ALARM.runMs + 1);
		expect(a.list()).toHaveLength(0);
		expect(a.start('car', at, CAR_ALARM.runMs + 100)).toBe(false);
		expect(a.list()).toHaveLength(0);
	});

	it('runs out after runMs on its own, so one can never sound for good', () => {
		const a = new CarAlarms<string>(false);
		a.start('car', at, 1000);
		a.frame(1000 + CAR_ALARM.runMs - 1);
		expect(a.list()).toHaveLength(1);
		a.frame(1000 + CAR_ALARM.runMs);
		expect(a.list()).toHaveLength(0);
		// Running out is not a choke: no bleat.
		expect(a.takeChoked()).toHaveLength(0);
	});

	it('caps the alarms at once, the oldest let go for the newest', () => {
		const desk = new CarAlarms<string>(false);
		for (const [i, k] of ['a', 'b', 'c'].entries()) desk.start(k, at, i * 100);
		expect(desk.list().map((s) => s.key)).toEqual(['b', 'c']);
		expect(desk.list()).toHaveLength(CAR_ALARM.voices.desktop);
		const phone = new CarAlarms<string>(true);
		phone.start('a', at, 0);
		phone.start('b', at, 100);
		expect(phone.list().map((s) => s.key)).toEqual(['b']);
		// Let go for another is not a choke either.
		expect(phone.takeChoked()).toHaveLength(0);
	});

	it('a second hit on a sounding car finishes it: choked, once', () => {
		const a = new CarAlarms<string>(false);
		a.start('car', at, 0);
		a.strike('car', CAR_ALARM.armMs + 10);
		a.frame(CAR_ALARM.armMs);
		expect(a.list()).toHaveLength(1);
		a.frame(CAR_ALARM.armMs + 10);
		expect(a.list()).toHaveLength(0);
		expect(a.takeChoked().map((s) => s.key)).toEqual(['car']);
		expect(a.takeChoked()).toHaveLength(0);
		// And it stays finished.
		expect(a.start('car', at, CAR_ALARM.armMs + 20)).toBe(false);
	});

	it('ignores a hit before the alarm is armed: the blow that set it off is still landing', () => {
		const a = new CarAlarms<string>(false);
		a.start('car', at, 0);
		a.strike('car', CAR_ALARM.armMs - 1);
		a.frame(CAR_ALARM.armMs + 50);
		expect(a.list()).toHaveLength(1);
		expect(a.takeChoked()).toHaveLength(0);
	});

	it('ignores a hit on a car that is not sounding', () => {
		const a = new CarAlarms<string>(false);
		a.strike('other', 10);
		a.frame(20);
		expect(a.takeChoked()).toHaveLength(0);
		expect(a.sounding).toBe(0);
	});

	it('a car that blows up chokes at once, armed or not, and never sounds again (#479)', () => {
		const a = new CarAlarms<string>(false);
		a.start('car', at, 0);
		a.strike('car', CAR_ALARM.armMs + 10);
		a.blow('car');
		expect(a.list()).toHaveLength(0);
		expect(a.takeChoked().map((s) => s.key)).toEqual(['car']);
		// The strike in the air finds nothing to finish.
		a.frame(CAR_ALARM.armMs + 20);
		expect(a.takeChoked()).toHaveLength(0);
		expect(a.start('car', at, 100)).toBe(false);
		// One that never sounded: nothing to choke, and it stays quiet after.
		a.blow('quiet');
		expect(a.takeChoked()).toHaveLength(0);
		expect(a.start('quiet', at, 200)).toBe(false);
	});

	it('reset: silence, and every car may sound again', () => {
		const a = new CarAlarms<string>(false);
		a.start('car', at, 0);
		a.reset();
		expect(a.list()).toHaveLength(0);
		expect(a.start('car', at, 10)).toBe(true);
	});
});

describe('alarmVoice', () => {
	const ear = { eye: { x: 0, y: 0, z: 0 }, target: { x: 0, y: 0, z: 1 }, up: { x: 0, y: 1, z: 0 } };

	it('falls with distance, carrying far down the street, silent past farthest', () => {
		expect(alarmFalloff(0)).toBe(1);
		expect(alarmFalloff(CAR_ALARM.halfAt)).toBeCloseTo(0.5, 6);
		expect(alarmFalloff(200)).toBeGreaterThan(0.15);
		expect(alarmFalloff(CAR_ALARM.farthest)).toBe(0);
		let last = 2;
		for (let d = 0; d <= CAR_ALARM.farthest; d += 10) {
			const g = alarmFalloff(d);
			expect(g).toBeLessThanOrEqual(last);
			last = g;
		}
	});

	it('pans to the side the car is on, never fully', () => {
		const right = alarmVoice({ x: 20, y: 0, z: 0 }, ear);
		const left = alarmVoice({ x: -20, y: 0, z: 0 }, ear);
		const ahead = alarmVoice({ x: 0, y: 0, z: 20 }, ear);
		expect(right.pan).toBeGreaterThan(0.3);
		expect(right.pan).toBeLessThan(1);
		expect(left.pan).toBeCloseTo(-right.pan, 6);
		expect(ahead.pan).toBeCloseTo(0, 6);
		expect(alarmVoice(at, null).gain).toBe(0);
	});
});

describe('alarm sound', () => {
	it('is David’s two recordings, each landed at the target level', () => {
		expect(ALARM_CLIP_NAMES).toEqual(['car_alarm_1', 'car_alarm_2']);
		for (const clip of ALARM_CLIP_NAMES)
			expect(ALARM_CLIPS[clip].lufs + 20 * Math.log10(alarmGain(clip))).toBeCloseTo(
				CAR_ALARM.lufs,
				6
			);
	});

	it('gives each car one recording for good, and a street of cars both', () => {
		const seen = new Set<string>();
		for (let i = 0; i < 40; i++) {
			const car = { x: -300 + i * 13.7, y: 0, z: 40 - i * 9.1 };
			expect(alarmClip(car)).toBe(alarmClip({ ...car }));
			seen.add(alarmClip(car));
		}
		expect([...seen].sort()).toEqual([...ALARM_CLIP_NAMES].sort());
	});

	it('chokes short, the pitch falling', () => {
		expect(ALARM_CHOKE.seconds).toBeLessThan(0.5);
		expect(ALARM_CHOKE.pitchTo).toBeGreaterThan(0);
		expect(ALARM_CHOKE.pitchTo).toBeLessThan(1);
	});
});

describe('pickCarAlarm', () => {
	it('is on by default (#545); off is the kill switch', () => {
		expect(pickCarAlarm('')).toBe(true);
		expect(pickCarAlarm('?caralarm=on')).toBe(true);
		expect(pickCarAlarm('?caralarm=off')).toBe(false);
		expect(pickCarAlarm('?caralarm=0')).toBe(false);
		expect(pickCarAlarm('?caralarm=OFF')).toBe(false);
	});
});
