import { describe, expect, it } from 'vitest';
import {
	ALARM_LOOKS,
	CAR_ALARM,
	CarAlarms,
	alarmChoke,
	alarmCycle,
	alarmFalloff,
	alarmGain,
	alarmVoice,
	pickCarAlarm
} from './carAlarm';

const at = { x: 0, y: 1, z: 0 };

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
	const rate = 48000;
	const rms = (s: Float32Array) => Math.sqrt(s.reduce((a, x) => a + x * x, 0) / s.length);

	it.each(ALARM_LOOKS)('%s: one cycle that loops without a click, never clipping', (look) => {
		const s = alarmCycle(look, rate);
		expect(s.length).toBeGreaterThan(rate * 0.3);
		expect(s.length).toBeLessThan(rate * 1.5);
		const peak = s.reduce((a, x) => Math.max(a, Math.abs(x)), 0);
		expect(peak).toBeLessThanOrEqual(1);
		expect(peak).toBeGreaterThan(0.5);
		// The seam: last sample to first is no bigger a step than the cycle takes anywhere.
		let worst = 0;
		for (let i = 1; i < s.length; i++) worst = Math.max(worst, Math.abs(s[i]! - s[i - 1]!));
		expect(Math.abs(s[0]! - s[s.length - 1]!)).toBeLessThanOrEqual(worst + 1e-6);
	});

	it.each(ALARM_LOOKS)('%s: its gain lands it near the target level', (look) => {
		const s = alarmCycle(look, rate);
		const lufs = -0.691 + 20 * Math.log10(rms(s) * alarmGain(look));
		expect(lufs).toBeCloseTo(CAR_ALARM.lufs, 1);
	});

	it('the choke is short and dies away to nothing', () => {
		const s = alarmChoke(rate);
		expect(s.length / rate).toBeLessThan(0.5);
		const tail = s.subarray(s.length - 50);
		for (const x of tail) expect(Math.abs(x)).toBeLessThan(0.02);
	});
});

describe('pickCarAlarm', () => {
	it('is off by default; the menu words pick a sound', () => {
		expect(pickCarAlarm('')).toBeNull();
		expect(pickCarAlarm('?caralarm=whoop')).toBe('whoop');
		expect(pickCarAlarm('?caralarm=TwoTone')).toBe('twotone');
		expect(pickCarAlarm('?caralarm=horn')).toBe('horn');
		expect(pickCarAlarm('?caralarm=on')).toBe('whoop');
		expect(pickCarAlarm('?caralarm=off')).toBeNull();
		expect(pickCarAlarm('?caralarm=nonsense')).toBeNull();
	});
});
