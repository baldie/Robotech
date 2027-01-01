import { describe, expect, it } from 'vitest';
import { ARMOUR } from '../drive/armour';
import { CHANGE, riding, rulesOf, steps, STILL } from '../earth/armourSkid.checks';
import { townOf } from '../earth/scout.checks';
import { onStreet } from '../smoke/dustTrails';
import {
	ARMOUR_AUDIO_IDLE,
	ARMOUR_CLIPS,
	ARMOUR_SOUND,
	armourBlowDue,
	armourBlowPlay,
	armourGround,
	armourLandPlay,
	armourSkidPlay,
	armourSkidSurface,
	armourStepPlay,
	pickArmourSound,
	skidHeard,
	type ArmourAudioState
} from './armour';
import { CITY_CLIPS } from './city';
import { cycloneSurface } from './cycloneRide';
import { DRIVE_CLIPS } from './drive';
import { FILM_CLIPS, FILM_USES } from './film';
import { STEP_CLIPS, STEP_LUFS } from './steps';

const fixed = (v: number) => () => v;
const clipSeconds = (clip: (typeof ARMOUR_CLIPS)[number]): number =>
	clip in STEP_CLIPS
		? STEP_CLIPS[clip as keyof typeof STEP_CLIPS].seconds
		: clip in CITY_CLIPS
			? CITY_CLIPS[clip as keyof typeof CITY_CLIPS].seconds
			: clip in DRIVE_CLIPS
				? DRIVE_CLIPS[clip as keyof typeof DRIVE_CLIPS].seconds
				: FILM_CLIPS[clip as keyof typeof FILM_CLIPS].seconds;

describe('Cyclone armour sounds on Earth (#3448)', () => {
	it('steps play armoured metal boots + light servo, softened with grass on soft ground', () => {
		const hard = armourStepPlay(ARMOUR_AUDIO_IDLE, 'hard', fixed(0.5)).play;
		expect(hard.boot.clip).toBe('footsteps_metal');
		expect(hard.grass).toBeUndefined();
		expect(hard.servo.clip).toBe('mech_gun_movement');
		expect(hard.boot.lowpassHz).toBeUndefined();
		expect(hard.servo.highpassHz).toBeGreaterThan(500);
		// Sits between bare pilot steps (-31 LUFS) and 14 m Battloid footsteps (-21 LUFS).
		expect(ARMOUR_SOUND.step.hardLufs).toBeGreaterThan(STEP_LUFS.concrete);
		expect(ARMOUR_SOUND.step.hardLufs).toBeLessThan(FILM_USES.footfall.lufs);

		const soft = armourStepPlay(ARMOUR_AUDIO_IDLE, 'soft', fixed(0.5)).play;
		expect(soft.boot.clip).toBe('footsteps_metal');
		expect(soft.boot.lowpassHz).toBeGreaterThan(0);
		expect(soft.boot.gain).toBeLessThan(hard.boot.gain);
		expect(soft.grass?.clip).toBe('footsteps_grass');
	});

	it('never repeats the same step boot slice or servo slice back to back', () => {
		let state: ArmourAudioState = ARMOUR_AUDIO_IDLE;
		let lastBoot = -1;
		let lastServo = -1;
		for (let i = 0; i < 30; i++) {
			const next = armourStepPlay(state, 'hard', fixed(0.25));
			expect(next.play.boot.offset).not.toBe(lastBoot);
			expect(next.play.servo.offset).not.toBe(lastServo);
			lastBoot = next.play.boot.offset;
			lastServo = next.play.servo.offset;
			state = next.state;
		}
	});

	it('lands with both boots staggered, knee servo and body thump, scaling with drop speed', () => {
		expect(ARMOUR_SOUND.landFull).toBe(ARMOUR.legs.landFull);
		const soft = armourLandPlay(ARMOUR_AUDIO_IDLE, 6, 'hard', fixed(0.5)).play;
		const hard = armourLandPlay(ARMOUR_AUDIO_IDLE, 28, 'hard', fixed(0.5)).play;
		expect(soft.boots).toHaveLength(2);
		expect(soft.boots[0].offset).not.toBe(soft.boots[1].offset);
		expect(soft.boots[0].delayS).toBe(0);
		expect(soft.boots[1].delayS).toBeGreaterThan(0);
		expect(hard.boots[0].gain).toBeGreaterThan(soft.boots[0].gain);
		expect(hard.boots[0].rate).toBeLessThan(soft.boots[0].rate);
		expect(hard.knee.gain).toBeGreaterThan(soft.knee.gain);
		expect(hard.thump.gain).toBeGreaterThan(soft.thump.gain);

		// Two landing takes alternate without repeating back to back.
		let state: ArmourAudioState = ARMOUR_AUDIO_IDLE;
		let lastPair = -1;
		for (let i = 0; i < 10; i++) {
			const next = armourLandPlay(state, 18, 'hard', fixed(0.1));
			expect(next.state.lastLand).not.toBe(lastPair);
			lastPair = next.state.lastLand;
			state = next.state;
		}
	});

	it('taking a blow rotates 3 plate-knock takes without back-to-back repeats and rings briefly', () => {
		let state: ArmourAudioState = ARMOUR_AUDIO_IDLE;
		let last = -1;
		const seenClips = new Set<string>();
		for (let i = 0; i < 24; i++) {
			const next = armourBlowPlay(state, () => (i * 0.37) % 1);
			expect(next.state.lastBlow).not.toBe(last);
			last = next.state.lastBlow;
			seenClips.add(next.play.impact.clip);
			expect(next.play.ring.hz[0]).toBeGreaterThan(600);
			expect(next.play.ring.durationS).toBeLessThanOrEqual(0.45);
			state = next.state;
		}
		expect(seenClips).toEqual(new Set(['car_damage_1', 'car_damage_2', 'small_generic_damage']));

		// Rapid-hit guard drops blows within gapS and allows blows at/past gapS.
		expect(armourBlowDue(null, 0)).toBe(true);
		expect(armourBlowDue(1, 1.05)).toBe(false);
		expect(armourBlowDue(1, 1 + ARMOUR_SOUND.blow.gapS)).toBe(true);
		expect(armourBlowDue(2, 0.5)).toBe(true); // context restarted
	});

	it('skids play metal scrape + sparks on road and grass + dirt spray off road, alternating takes', () => {
		let roadState: ArmourAudioState = ARMOUR_AUDIO_IDLE;
		const roadClips = new Set<string>();
		for (let i = 0; i < 6; i++) {
			const next = armourSkidPlay(roadState, 'road', 24, fixed(0));
			expect(next.state.lastSkidRoad).not.toBe(roadState.lastSkidRoad);
			expect(next.play.clip.highpassHz).toBeGreaterThan(0);
			expect(next.play.noise.sparse).toBe(true);
			roadClips.add(next.play.clip.clip);
			roadState = next.state;
		}
		expect(roadClips).toEqual(new Set(['car_scrape_1', 'car_scrape_2']));

		let dirtState: ArmourAudioState = ARMOUR_AUDIO_IDLE;
		const dirtOffsets = new Set<number>();
		for (let i = 0; i < 6; i++) {
			const next = armourSkidPlay(dirtState, 'dirt', 24, fixed(0));
			expect(next.state.lastSkidDirt).not.toBe(dirtState.lastSkidDirt);
			expect(next.play.clip.clip).toBe('footsteps_grass');
			expect(next.play.noise.sparse).toBeUndefined();
			expect(next.play.noise.bands.length).toBeGreaterThanOrEqual(2);
			dirtOffsets.add(next.play.clip.offset);
			dirtState = next.state;
		}
		expect(dirtOffsets.size).toBe(2);

		// Faster skid is louder than a slow skid.
		const slow = armourSkidPlay(ARMOUR_AUDIO_IDLE, 'road', 5, fixed(0.5)).play;
		const fast = armourSkidPlay(ARMOUR_AUDIO_IDLE, 'road', 30, fixed(0.5)).play;
		expect(fast.clip.gain).toBeGreaterThan(slow.clip.gain);
	});

	it('skidHeard only fires when skid and scrape are both present', () => {
		const scrape = { at: { x: 1, y: 0, z: 2 }, nx: 0, nz: 0, ax: 1, az: 0, speed: 20 };
		expect(skidHeard(undefined)).toBeNull();
		expect(skidHeard({ step: { slide: 0, scrape } })).toBeNull();
		expect(skidHeard({ step: { slide: 0, skid: true } })).toBeNull();
		expect(skidHeard({ step: { slide: 0, skid: true, scrape }, bike: true })).toEqual({
			at: scrape.at,
			speed: 20
		});
	});

	it('classifies paved Earth streets as road/hard and dirt streets, lawns and sand as dirt/soft (#4394)', () => {
		const { layout } = townOf(5).sim;
		const main = layout.streets[0]!;
		const paved = { x: 0, y: 0, z: main.at };
		const westDirt = { x: main.from + 1, y: 0, z: main.at };
		const eastDirt = { x: main.to - 1, y: 0, z: main.at };
		const dirtSide = layout.streets.find((s) => s.paved === null)!;
		const dirtSideMid =
			dirtSide.axis === 'x'
				? { x: (dirtSide.from + dirtSide.to) / 2, y: 0, z: dirtSide.at }
				: { x: dirtSide.at, y: 0, z: (dirtSide.from + dirtSide.to) / 2 };
		const sand = { x: 450, y: 0, z: 450 };

		expect(armourSkidSurface(layout, paved)).toBe('road');
		expect(onStreet(layout, paved)).toBe(true);
		expect(armourGround(layout, paved)).toBe('hard');
		expect(cycloneSurface(layout, paved)).toBe('road');

		for (const spot of [westDirt, eastDirt, dirtSideMid, sand]) {
			expect(armourSkidSurface(layout, spot)).toBe('dirt');
			expect(onStreet(layout, spot)).toBe(false);
			expect(armourGround(layout, spot)).toBe('soft');
			expect(cycloneSurface(layout, spot)).toBe('sand');
		}
	});

	it('skidding into armour on main street dirt reports dirt and no sparks, while paved downtown reports road (#4394)', () => {
		const rules = rulesOf(5, '&saddlegun=off');
		const { layout } = townOf(5).sim;
		const skidAt = (x: number) =>
			steps(
				riding(rules, x, 0, Math.PI / 2, 34),
				[
					[1, CHANGE],
					[100, STILL]
				],
				rules
			).flatMap((s) => {
				const drag = skidHeard(s.drive);
				return drag ? [drag] : [];
			});

		const dirtSkid = skidAt(-299);
		expect(dirtSkid.length).toBeGreaterThan(10);
		for (const drag of dirtSkid) {
			expect(armourSkidSurface(layout, drag.at)).toBe('dirt');
			expect(onStreet(layout, drag.at)).toBe(false);
		}

		const pavedSkid = skidAt(-40);
		expect(pavedSkid.length).toBeGreaterThan(10);
		for (const drag of pavedSkid) {
			expect(armourSkidSurface(layout, drag.at)).toBe('road');
			expect(onStreet(layout, drag.at)).toBe(true);
		}
	});

	it('keeps every slice strictly within its clip length and every gain finite', () => {
		const plays = [
			armourStepPlay(ARMOUR_AUDIO_IDLE, 'hard', fixed(0.5)).play.boot,
			armourStepPlay(ARMOUR_AUDIO_IDLE, 'hard', fixed(0.5)).play.servo,
			armourStepPlay(ARMOUR_AUDIO_IDLE, 'soft', fixed(0.5)).play.grass!,
			...armourLandPlay(ARMOUR_AUDIO_IDLE, 28, 'soft', fixed(0.5)).play.boots,
			armourLandPlay(ARMOUR_AUDIO_IDLE, 28, 'soft', fixed(0.5)).play.knee,
			armourBlowPlay(ARMOUR_AUDIO_IDLE, fixed(0.5)).play.impact,
			armourSkidPlay(ARMOUR_AUDIO_IDLE, 'road', 30, fixed(0)).play.clip,
			armourSkidPlay(ARMOUR_AUDIO_IDLE, 'road', 30, fixed(0.9)).play.clip,
			armourSkidPlay(ARMOUR_AUDIO_IDLE, 'dirt', 30, fixed(0)).play.clip,
			armourSkidPlay(ARMOUR_AUDIO_IDLE, 'dirt', 30, fixed(0.9)).play.clip
		];
		for (const p of plays) {
			expect(p.offset).toBeGreaterThanOrEqual(0);
			expect(p.duration).toBeGreaterThan(0);
			expect(p.offset + p.duration).toBeLessThanOrEqual(clipSeconds(p.clip) + 1e-6);
			expect(p.gain).toBeGreaterThan(0);
			expect(p.gain).toBeLessThan(10 ** (16 / 20));
		}
	});

	it('silences only when ?armoursfx=off (or 0, false)', () => {
		expect(pickArmourSound('')).toBe(true);
		expect(pickArmourSound('?armoursfx=on')).toBe(true);
		for (const off of ['off', '0', 'false'])
			expect(pickArmourSound(`?armoursfx=${off}`)).toBe(false);
	});
});
