// Car hazard lights (#807): a dented car's hazards blink with its alarm.
import { describe, expect, it } from 'vitest';
import loops from '../../../assets/audio/sfx/loops.json';
import { ALARM_CLIP_NAMES, alarmClip, CAR_ALARM, CarAlarms } from '../audio/carAlarm';
import { EXPERIMENTS, experimentSearch } from '../experiments';
import { HAZARDS, hazardLit, hazardsLit, loopSeconds, pickHazards } from './hazards';

const at = { x: 12.3, y: 0, z: -40.7 };

describe('hazardLit', () => {
	it('is lit the moment the alarm goes off', () => {
		expect(hazardLit({ key: 1, at, since: 5000 }, 5000)).toBe(true);
	});

	it('blinks on and off evenly, in time with the alarm’s own loop', () => {
		const clip = alarmClip(at);
		const period = (loopSeconds(clip) * 1000) / HAZARDS.blinksPerLoop;
		const s = { key: 1, at, since: 1000 };
		expect(hazardLit(s, 1000 + period * 0.25)).toBe(true);
		expect(hazardLit(s, 1000 + period * 0.75)).toBe(false);
		expect(hazardLit(s, 1000 + period * 1.25)).toBe(true);
		// A whole loop on, the blink is where it began: it never drifts off the sound.
		const loop = loopSeconds(clip) * 1000;
		for (const f of [0.1, 0.3, 0.6, 0.9])
			expect(hazardLit(s, 1000 + loop * 7 + period * f)).toBe(hazardLit(s, 1000 + period * f));
	});

	it('is on for half of every blink', () => {
		const s = { key: 1, at, since: 0 };
		let on = 0;
		const n = 6000;
		for (let i = 0; i < n; i++) if (hazardLit(s, (i / n) * 6000)) on++;
		expect(on / n).toBeGreaterThan(0.45);
		expect(on / n).toBeLessThan(0.55);
	});

	it('blinks like a car’s hazards: about one and a half a second', () => {
		for (const clip of ALARM_CLIP_NAMES) {
			const hz = HAZARDS.blinksPerLoop / loopSeconds(clip);
			expect(hz).toBeGreaterThan(1);
			expect(hz).toBeLessThan(2.5);
		}
	});
});

describe('loopSeconds', () => {
	it('is each recording’s loop as shipped', () => {
		for (const clip of ALARM_CLIP_NAMES)
			expect(loopSeconds(clip)).toBeCloseTo(loops[clip].end - loops[clip].start, 6);
	});
});

describe('hazardsLit', () => {
	it('names the cars whose alarm sounds and whose lamps are on now; none once it stops', () => {
		const alarms = new CarAlarms<string>(false);
		alarms.start('a', at, 0);
		alarms.frame(10);
		expect([...hazardsLit(alarms.list(), 10)]).toEqual(['a']);
		alarms.frame(CAR_ALARM.runMs + 1);
		expect([...hazardsLit(alarms.list(), CAR_ALARM.runMs + 1)]).toEqual([]);
	});

	it('never lights a car fitted with no alarm (#1327): lamps and sound agree', () => {
		const alarms = new CarAlarms<string>(false, (k) => k !== 'quiet');
		alarms.start('quiet', at, 0);
		alarms.start('loud', at, 0);
		alarms.frame(10);
		expect([...hazardsLit(alarms.list(), 10)]).toEqual(['loud']);
	});

	it('goes dark with the alarm when the car is finished off or blown up', () => {
		const alarms = new CarAlarms<string>(false);
		alarms.start('a', at, 0);
		alarms.blow('a');
		alarms.frame(10);
		expect([...hazardsLit(alarms.list(), 10)]).toEqual([]);
	});
});

describe('pickHazards', () => {
	it('is off unless Options > Experimental (or the link) turns it on', () => {
		expect(pickHazards('')).toBe(false);
		expect(pickHazards('?hazards=off')).toBe(false);
		expect(pickHazards('?hazards=0')).toBe(false);
		expect(pickHazards('?hazards=on')).toBe(true);
		expect(pickHazards('?hazards=ON')).toBe(true);
	});

	it('is the Experimental toggle "Car hazard lights", off by default (#255)', () => {
		const e = EXPERIMENTS.find((x) => x.param === 'hazards');
		expect(e?.label).toBe('Car hazard lights');
		expect(e?.options.map((o) => o.value)).toEqual([null, 'on']);
		expect(pickHazards(experimentSearch('', {}))).toBe(false);
		expect(pickHazards(experimentSearch('', { hazards: 'on' }))).toBe(true);
		// The link still wins: a debug alias.
		expect(pickHazards(experimentSearch('?hazards=off', { hazards: 'on' }))).toBe(false);
	});
});
