import { describe, expect, it } from 'vitest';
import { CITY_DISTANCE } from './city';
import { FILM_CLIPS, FILM_USES, LANDING_RATE, PLAYER_GUN, filmGain } from './film';
import {
	FOE_GUN,
	FOE_SOUND,
	FOE_SOUND_IDLE,
	admitVoice,
	foeFalloff,
	hearFoes,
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
	it('never opens a burst the way the player’s gun pod does', () => {
		const playerOpens = PLAYER_GUN.takes[0]!.clip;
		for (const take of FOE_GUN) expect(take.clip).not.toBe(playerOpens);
		expect(FOE_GUN.map((t) => t.clip)).toEqual(FILM_USES.foeGun.clips);
	});

	it('takes the two clips in turn, burst by burst', () => {
		let state = FOE_SOUND_IDLE;
		const clips: string[] = [];
		for (let i = 0; i < 4; i++) {
			const out = hearFoes(state, i * 1000, [gun(0, 30)], ear, 1, still);
			state = out.state;
			clips.push(out.plays[0]!.clip);
		}
		expect(clips).toEqual(['machine_gun', 'machine_gun_fire', 'machine_gun', 'machine_gun_fire']);
	});

	it('plays one burst long, inside its clip', () => {
		for (const take of FOE_GUN) {
			expect(take.seconds).toBeGreaterThan(0.5);
			expect(take.from + take.seconds).toBeLessThan(FILM_CLIPS[take.clip].seconds);
		}
	});

	it('falls off with distance by the city’s law, and is silent past its range', () => {
		const at = (d: number) => hearFoes(FOE_SOUND_IDLE, 0, [gun(0, d)], ear, 1, still).plays;
		const full = filmGain('machine_gun', FILM_USES.foeGun.lufs);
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
			filmGain('machine_gun', FILM_USES.foeGun.lufs) * foeFalloff(300, 900)
		);
	});

	it('is silent with no ear, or trimmed off', () => {
		expect(hearFoes(FOE_SOUND_IDLE, 0, [gun(0, 10)], null).plays).toEqual([]);
		expect(hearFoes(FOE_SOUND_IDLE, 0, [gun(0, 10)], ear, 0).plays).toEqual([]);
	});
});

describe('the foes’ actuator (#482)', () => {
	it('plays the whole actuator at the foe', () => {
		const p = hearFoes(FOE_SOUND_IDLE, 0, [turn(0, 20)], ear, 1, still).plays[0]!;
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
		expect(near[0]!.clip).toBe('mech_footstep');
		expect(near[0]!.offset).toBeGreaterThan(0);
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
