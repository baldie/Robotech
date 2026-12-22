import { describe, expect, it } from 'vitest';
import { CITY_DISTANCE } from './city';
import {
	FILM_CLIPS,
	FILM_USES,
	LANDING_RATE,
	PLAYER_GUN,
	PREVIOUS_GUN_TAKES,
	PREVIOUS_SFX,
	clipEnd,
	clipStart,
	filmGain,
	FOOTSTEP_OFFSET,
	NEW_SFX
} from './film';
import {
	CHATTER_TAKES,
	FOE_GUN,
	PREVIOUS_FOE_GUN,
	FOE_SOUND,
	FOE_SOUND_IDLE,
	admitVoice,
	foeFalloff,
	hearFoes,
	ONFOOT_STEP,
	onFootStepFalloff,
	pickFoeSound,
	pickPodStep,
	POD_STEP,
	type FoeHeard
} from './foes';
import type { Ear } from './intruder';

/** At the origin, looking down +Z, +Y up: +X is to the right. */
const ear: Ear = {
	eye: { x: 0, y: 0, z: 0 },
	target: { x: 0, y: 0, z: 1 },
	up: { x: 0, y: 1, z: 0 }
};
const still = () => 0.5;
const gun = (x: number, z = 0): FoeHeard => ({ kind: 'gun', at: { x, y: 0, z } });
const turn = (x: number, z = 0): FoeHeard => ({ kind: 'actuator', at: { x, y: 0, z } });

describe('the foes’ guns (#482)', () => {
	it('never opens a burst the way the player’s gun pod does, in either set', () => {
		const playerOpens = PLAYER_GUN.takes[0]!.clip;
		for (const take of FOE_GUN) expect(take.clip).not.toBe(playerOpens);
		expect(FOE_GUN.map((t) => t.clip)).toEqual(FILM_USES.foeGun.clips);
		for (const take of PREVIOUS_FOE_GUN) expect(take.clip).not.toBe(PREVIOUS_GUN_TAKES[0]!.clip);
		expect(PREVIOUS_FOE_GUN.map((t) => t.clip)).toEqual(PREVIOUS_SFX.uses.foeGun.clips);
	});

	it('takes David’s two laser shots in turn, burst by burst (#728)', () => {
		let state = FOE_SOUND_IDLE;
		const clips: string[] = [];
		for (let i = 0; i < 4; i++) {
			const out = hearFoes(state, i * 1000, [gun(0, 30)], ear, 1, still);
			state = out.state;
			clips.push(out.plays[0]!.clip);
		}
		expect(clips).toEqual([
			'single_laser_fired_1',
			'single_laser_fired_2',
			'single_laser_fired_1',
			'single_laser_fired_2'
		]);
	});

	it('plays each laser shot whole, from its first sound', () => {
		for (const take of FOE_GUN) {
			expect(take.from).toBe(clipStart(take.clip));
			expect(take.from).toBeGreaterThan(0);
			expect(take.seconds).toBeUndefined();
		}
	});

	it('with ?newsfx=off, the film’s machine guns in turn, one burst long, inside each clip', () => {
		let state = FOE_SOUND_IDLE;
		const clips: string[] = [];
		for (let i = 0; i < 4; i++) {
			const out = hearFoes(state, i * 1000, [gun(0, 30)], ear, 1, still, POD_STEP, PREVIOUS_SFX);
			state = out.state;
			clips.push(out.plays[0]!.clip);
		}
		expect(clips).toEqual(['machine_gun', 'machine_gun_fire', 'machine_gun', 'machine_gun_fire']);
		for (const take of PREVIOUS_FOE_GUN) {
			expect(take.seconds).toBeGreaterThan(0.5);
			expect(take.from + take.seconds!).toBeLessThan(FILM_CLIPS[take.clip].seconds);
		}
	});

	it('falls off with distance by the city’s law, and is silent past its range', () => {
		const at = (d: number) => hearFoes(FOE_SOUND_IDLE, 0, [gun(0, d)], ear, 1, still).plays;
		const full = filmGain('single_laser_fired_1', FILM_USES.foeGun.lufs);
		expect(at(0)[0]!.gain).toBeCloseTo(full, 9);
		expect(at(CITY_DISTANCE.halfAt)[0]!.gain).toBeCloseTo(full / 2, 9);
		expect(at(400)[0]!.gain).toBeLessThan(at(100)[0]!.gain);
		expect(at(FOE_SOUND.gun.farthest + 1)).toEqual([]);
	});

	it('pans to the side the foe is on', () => {
		const right = hearFoes(FOE_SOUND_IDLE, 0, [gun(50, 10)], ear, 1, still).plays[0]!;
		const left = hearFoes(FOE_SOUND_IDLE, 0, [gun(-50, 10)], ear, 1, still).plays[0]!;
		expect(right.pan).toBeGreaterThan(0.3);
		expect(left.pan).toBeLessThan(-0.3);
	});

	it('hears the nearest of bursts opening together, and lets the rest go', () => {
		const out = hearFoes(FOE_SOUND_IDLE, 0, [gun(0, 300), gun(0, 40)], ear, 1, still);
		expect(out.plays).toHaveLength(1);
		expect(out.plays[0]!.gain).toBeGreaterThan(
			filmGain('single_laser_fired_1', FILM_USES.foeGun.lufs) * foeFalloff(300, 900)
		);
	});

	it('is silent with no ear, or trimmed off', () => {
		expect(hearFoes(FOE_SOUND_IDLE, 0, [gun(0, 10)], null).plays).toEqual([]);
		expect(hearFoes(FOE_SOUND_IDLE, 0, [gun(0, 10)], ear, 0).plays).toEqual([]);
	});
});

describe('the foes’ actuator (#482)', () => {
	it('plays David’s gun movement whole at the foe, from its first sound (#728)', () => {
		const p = hearFoes(FOE_SOUND_IDLE, 0, [turn(0, 20)], ear, 1, still).plays[0]!;
		expect(p.clip).toBe('mech_gun_movement');
		expect(p.offset).toBe(clipStart('mech_gun_movement'));
		expect(p.duration).toBeUndefined();
	});

	it('with ?newsfx=off, the whole film actuator', () => {
		const p = hearFoes(FOE_SOUND_IDLE, 0, [turn(0, 20)], ear, 1, still, POD_STEP, PREVIOUS_SFX)
			.plays[0]!;
		expect(p.clip).toBe('actuator');
		expect(p.offset).toBe(0);
		expect(p.duration).toBeUndefined();
	});

	it('does not chatter: turns across every foe closer than the gap are one', () => {
		let state = FOE_SOUND_IDLE;
		let n = 0;
		for (let t = 0; t < 1000; t += 16) {
			const out = hearFoes(state, t, [turn(0, 20), turn(5, 20)], ear, 1, still);
			state = out.state;
			n += out.plays.length;
		}
		expect(n).toBe(Math.ceil(1000 / (Math.ceil(FOE_SOUND.actuator.gapMs / 16) * 16)));
	});

	it('is a close sound', () => {
		expect(
			hearFoes(FOE_SOUND_IDLE, 0, [turn(0, FOE_SOUND.actuator.farthest + 1)], ear).plays
		).toEqual([]);
	});

	it('does not hold the guns back, nor they it', () => {
		const out = hearFoes(FOE_SOUND_IDLE, 0, [turn(0, 20), gun(0, 20)], ear, 1, still);
		expect(out.plays.map((p) => p.kind).sort()).toEqual(['actuator', 'gun']);
	});
});

describe('admitVoice', () => {
	it('plays under the cap', () => {
		expect(admitVoice([0.2], 0.1, 2)).toBe(-1);
	});
	it('lets the quietest go for a louder one at the cap', () => {
		expect(admitVoice([0.3, 0.1, 0.2], 0.25, 3)).toBe(1);
	});
	it('drops a new one quieter than all at the cap', () => {
		expect(admitVoice([0.3, 0.2], 0.1, 2)).toBeNull();
	});
});

describe('pickFoeSound', () => {
	it('reads off, a trim, or unity', () => {
		expect(pickFoeSound('?foesound=off')).toBeNull();
		expect(pickFoeSound('?foesound=-6')).toBeCloseTo(0.501, 3);
		expect(pickFoeSound('')).toBe(1);
	});
});

describe('a battle pod’s feet (#448)', () => {
	it('plays the mech footstep at the pod, from where the foot lands, and not past its range', () => {
		const step = (x: number): FoeHeard => ({ kind: 'step', at: { x, y: 0, z: 0 } });
		const near = hearFoes(FOE_SOUND_IDLE, 0, [step(40)], ear, 1, still).plays;
		expect(near).toHaveLength(1);
		expect(near[0]!.clip).toBe('mech_footstep_clean');
		expect(near[0]!.offset).toBe(clipStart('mech_footstep_clean'));
		const old = hearFoes(FOE_SOUND_IDLE, 0, [step(40)], ear, 1, still, POD_STEP, PREVIOUS_SFX);
		expect(old.plays[0]!.clip).toBe('mech_footstep');
		expect(old.plays[0]!.offset).toBeGreaterThan(0);
		expect(near[0]!.pan).toBeGreaterThan(0);
		expect(hearFoes(FOE_SOUND_IDLE, 0, [step(FOE_SOUND.step.farthest + 1)], ear).plays).toEqual([]);
	});
});

describe('a battle pod’s step is lower and heavier than the Guardian’s (#647, #611 B)', () => {
	const step: FoeHeard = { kind: 'step', at: { x: 0, y: 0, z: 0 } };
	const pod = () => hearFoes(FOE_SOUND_IDLE, 0, [step], ear, 1, still).plays[0]!;
	const plain = () => hearFoes(FOE_SOUND_IDLE, 0, [step], ear, 1, still, null).plays[0]!;

	it('plays slower than the player’s stride, and slower than the player’s landing', () => {
		// The Guardian's stride plays at 1, its landing at LANDING_RATE (ui/filmAudio footfall).
		expect(POD_STEP.rate).toBeGreaterThanOrEqual(0.7);
		expect(POD_STEP.rate).toBeLessThanOrEqual(0.8);
		expect(POD_STEP.rate).toBeLessThan(LANDING_RATE);
		expect(pod().rate).toBeCloseTo(POD_STEP.rate, 9);
		expect(plain().rate).toBeCloseTo(1, 9);
	});

	it('is low-passed, and a little louder, where the player’s step is neither', () => {
		expect(pod().lowpass).toBe(POD_STEP.lowpassHz);
		expect(plain().lowpass).toBeUndefined();
		const boost = 10 ** (POD_STEP.gainDb / 20);
		expect(pod().gain).toBeCloseTo(plain().gain * boost, 9);
		expect(POD_STEP.gainDb).toBeGreaterThan(0);
		expect(POD_STEP.gainDb).toBeLessThanOrEqual(4);
	});

	it('leaves the foes’ guns and joints alone', () => {
		const out = hearFoes(FOE_SOUND_IDLE, 0, [gun(0, 30), turn(5)], ear, 1, still).plays;
		for (const p of out) expect(p.lowpass).toBeUndefined();
	});

	it('?podstep=off is the kill switch: the plain footstep', () => {
		expect(pickPodStep('?podstep=off')).toBeNull();
		expect(pickPodStep('')).toBe(POD_STEP);
		expect(pickPodStep('?podstep=on')).toBe(POD_STEP);
	});
});

describe('an intruder’s footfall heard on foot is very loud (#960)', () => {
	const step = (x: number): FoeHeard => ({ kind: 'step', at: { x, y: 0, z: 0 } });
	const afoot = (x: number, level = 1, set = NEW_SFX) =>
		hearFoes(FOE_SOUND_IDLE, 0, [step(x)], ear, level, still, POD_STEP, set, true).plays[0];
	const peakDb = (p: { clip: keyof typeof FILM_CLIPS; gain: number }) =>
		FILM_CLIPS[p.clip].peakDb + 20 * Math.log10(p.gain);

	it('plays the film’s mech_footstep itself, from where its foot lands, in either set', () => {
		for (const set of [NEW_SFX, PREVIOUS_SFX]) {
			const p = afoot(10, 1, set)!;
			expect(p.clip).toBe('mech_footstep');
			expect(p.offset).toBe(FOOTSTEP_OFFSET);
		}
	});

	it('up close, lands at its level: over a foe’s guns and the Veritech’s own feet', () => {
		const p = afoot(5)!;
		expect(p.gain).toBeCloseTo(filmGain('mech_footstep', ONFOOT_STEP.lufs), 9);
		expect(ONFOOT_STEP.lufs).toBeGreaterThan(FILM_USES.foeGun.lufs);
		expect(ONFOOT_STEP.lufs).toBeGreaterThan(FILM_USES.footfall.lufs);
		// Louder than the same step heard from the machine, by a lot.
		const inMachine = hearFoes(FOE_SOUND_IDLE, 0, [step(5)], ear, 1, still).plays[0]!;
		const lufs = (q: { clip: keyof typeof FILM_CLIPS; gain: number }) =>
			FILM_CLIPS[q.clip].lufs + 20 * Math.log10(q.gain);
		expect(lufs(p) - lufs(inMachine)).toBeGreaterThan(6);
	});

	it('falls off with distance, and is silent past its range', () => {
		const gains = [5, ONFOOT_STEP.near, 40, 100, 300].map((d) => afoot(d)!.gain);
		for (let i = 1; i < gains.length; i++)
			expect(gains[i]).toBeLessThanOrEqual(gains[i - 1]! + 1e-12);
		expect(gains[4]).toBeLessThan(gains[0]! / 5);
		expect(onFootStepFalloff(ONFOOT_STEP.near + ONFOOT_STEP.halfAt)).toBeCloseTo(0.5, 9);
		expect(afoot(FOE_SOUND.step.farthest + 1)).toBeUndefined();
	});

	it('never takes the clip’s peak past its ceiling, however it is trimmed: no clipping', () => {
		expect(peakDb(afoot(0)!)).toBeLessThanOrEqual(ONFOOT_STEP.peakDb + 1e-9);
		expect(peakDb(afoot(0, 4)!)).toBeLessThanOrEqual(ONFOOT_STEP.peakDb + 1e-9);
		expect(ONFOOT_STEP.peakDb).toBeLessThan(0);
	});

	it('keeps the pod’s heavy rate and low-pass; in the machine the step is as before', () => {
		const p = afoot(5)!;
		expect(p.rate).toBeCloseTo(POD_STEP.rate, 2);
		expect(p.lowpass).toBe(POD_STEP.lowpassHz);
		expect(hearFoes(FOE_SOUND_IDLE, 0, [step(5)], ear, 1, still).plays[0]!.clip).toBe(
			'mech_footstep_clean'
		);
	});

	it('leaves the guns alone on foot', () => {
		const out = hearFoes(FOE_SOUND_IDLE, 0, [gun(0, 30)], ear, 1, still, POD_STEP, NEW_SFX, true);
		expect(out.plays[0]!.gain).toBeCloseTo(
			hearFoes(FOE_SOUND_IDLE, 0, [gun(0, 30)], ear, 1, still).plays[0]!.gain,
			9
		);
	});
});

describe('a foe’s impact cannon and a pod’s jump (#728)', () => {
	const cannon = (z: number): FoeHeard => ({ kind: 'cannon', at: { x: 0, y: 0, z } });
	const jump = (z: number): FoeHeard => ({ kind: 'jump', at: { x: 0, y: 0, z } });

	it('plays the heavy beam once for the cannon’s pair, from its first sound', () => {
		const out = hearFoes(FOE_SOUND_IDLE, 0, [cannon(30), cannon(31)], ear, 1, still).plays;
		expect(out).toHaveLength(1);
		expect(out[0]!.clip).toBe('heavy_laser_beam');
		expect(out[0]!.offset).toBe(clipStart('heavy_laser_beam'));
		expect(out[0]!.gain).toBeCloseTo(
			filmGain('heavy_laser_beam', FILM_USES.foeCannon.lufs) * foeFalloff(30, 900),
			9
		);
	});

	it('takes the two jumps in turn, the first stopped before the second sound in its file', () => {
		let state = FOE_SOUND_IDLE;
		const plays = [];
		for (let i = 0; i < 3; i++) {
			const out = hearFoes(state, i * 1000, [jump(20)], ear, 1, still);
			state = out.state;
			plays.push(out.plays[0]!);
		}
		expect(plays.map((p) => p.clip)).toEqual(['mech_jump_1', 'mech_jump_2', 'mech_jump_1']);
		expect(plays[0]!.offset).toBe(clipStart('mech_jump_1'));
		expect(plays[0]!.offset + plays[0]!.duration!).toBeCloseTo(clipEnd('mech_jump_1'), 9);
		expect(plays[1]!.duration).toBeUndefined();
	});

	it('does not hold the guns, joints or feet back', () => {
		const out = hearFoes(FOE_SOUND_IDLE, 0, [cannon(20), jump(20), gun(0, 20)], ear, 1, still);
		expect(out.plays.map((p) => p.kind).sort()).toEqual(['cannon', 'gun', 'jump']);
	});

	it('is silent with ?newsfx=off: neither had a sound before', () => {
		const out = hearFoes(
			FOE_SOUND_IDLE,
			0,
			[cannon(20), jump(20)],
			ear,
			1,
			still,
			POD_STEP,
			PREVIOUS_SFX
		);
		expect(out.plays).toEqual([]);
	});
});

describe('the intruders’ chatter (#1257)', () => {
	const call = (x: number, z = 0): FoeHeard => ({ kind: 'chatter', at: { x, y: 0, z } });

	it('plays one short call-out at a time, inside the file, at the caller', () => {
		const out = hearFoes(FOE_SOUND_IDLE, 0, [call(-20, 30), call(5, 200)], ear, 1, still);
		expect(out.plays).toHaveLength(1);
		const play = out.plays[0]!;
		expect(play.clip).toBe('zentradi_chatter_low');
		// The nearer caller, on the left.
		expect(play.pan).toBeLessThan(0);
		expect(play.duration!).toBeLessThan(2.5);
		for (const take of CHATTER_TAKES)
			expect(take.from + take.seconds!).toBeLessThanOrEqual(
				FILM_CLIPS.zentradi_chatter_low.seconds
			);
	});

	it('plays a call-out in the voice it was given (#1462), at the same take', () => {
		const plain = hearFoes(FOE_SOUND_IDLE, 0, [call(0, 30)], ear, 1, still).plays[0]!;
		const miriya = hearFoes(
			FOE_SOUND_IDLE,
			0,
			[{ ...call(0, 30), clip: 'zentradi_chatter_miriya_b' }],
			ear,
			1,
			still
		).plays[0]!;
		expect(miriya.clip).toBe('zentradi_chatter_miriya_b');
		expect(miriya.offset).toBe(plain.offset);
		expect(miriya.duration).toBe(plain.duration);
	});

	it('waits out its gap after one, then takes the next call-out, never the same twice running', () => {
		let state = FOE_SOUND_IDLE;
		const offsets: number[] = [];
		for (let ms = 0; ms < 60_000; ms += 1000) {
			const out = hearFoes(state, ms, [call(0, 30)], ear, 1, still);
			state = out.state;
			for (const p of out.plays) offsets.push(p.offset);
		}
		expect(offsets.length).toBe(Math.ceil(60_000 / FOE_SOUND.chatter.gapMs));
		for (let i = 1; i < offsets.length; i++) expect(offsets[i]).not.toBe(offsets[i - 1]);
		expect(new Set(offsets).size).toBe(CHATTER_TAKES.length);
	});

	it('is not heard past its reach', () => {
		const far = hearFoes(FOE_SOUND_IDLE, 0, [call(0, FOE_SOUND.chatter.farthest + 1)], ear, 1);
		expect(far.plays).toEqual([]);
	});
});
