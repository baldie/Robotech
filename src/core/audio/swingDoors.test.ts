import { describe, expect, it } from 'vitest';
import {
	SWING_DOOR_CLIPS,
	SWING_DOORS_IDLE,
	SWING_SOUND,
	swingDoorSound,
	swingGain
} from './swingDoors';

describe('Earth wooden swing doors (#3366, #3456)', () => {
	it('is louder the harder it is shoved, quieter further off, and silent past far or still', () => {
		const at = (speed: number, d: number) => swingGain({ kind: 'push', speed }, d);
		const fullLevel = 10 ** ((SWING_SOUND.lufs.push - SWING_DOOR_CLIPS.earth_door_open.lufs) / 20);
		expect(at(SWING_SOUND.full, 1)).toBeCloseTo(fullLevel);
		expect(at(1, 1)).toBeLessThan(at(3, 1));
		expect(at(1.5, 1)).toBeGreaterThan(fullLevel * SWING_SOUND.min);
		expect(at(3, 20)).toBeLessThan(at(3, 5));
		expect(at(3, SWING_SOUND.far)).toBe(0);
		expect(at(0, 1)).toBe(0);
	});

	it('plays earth_door_open on push and earth_door_close on shut and stop, levelled to LUFS', () => {
		const push = swingDoorSound(
			SWING_DOORS_IDLE,
			{ kind: 'push', speed: SWING_SOUND.full },
			1,
			() => 0.5
		)!;
		expect(push.play.clip).toBe('earth_door_open');
		expect(SWING_DOOR_CLIPS[push.play.clip].lufs + 20 * Math.log10(push.play.gain)).toBeCloseTo(
			SWING_SOUND.lufs.push
		);

		const shut = swingDoorSound(
			SWING_DOORS_IDLE,
			{ kind: 'shut', speed: SWING_SOUND.full },
			1,
			() => 0.5
		)!;
		expect(shut.play.clip).toBe('earth_door_close');
		expect(SWING_DOOR_CLIPS[shut.play.clip].lufs + 20 * Math.log10(shut.play.gain)).toBeCloseTo(
			SWING_SOUND.lufs.shut
		);

		const stop = swingDoorSound(
			SWING_DOORS_IDLE,
			{ kind: 'stop', speed: SWING_SOUND.full },
			1,
			() => 0.5
		)!;
		expect(stop.play.clip).toBe('earth_door_close');
		expect(stop.play.gain).toBeLessThan(shut.play.gain);
		expect(
			swingDoorSound(SWING_DOORS_IDLE, { kind: 'shut', speed: 3 }, SWING_SOUND.far, () => 0.5)
		).toBeNull();
	});

	it('wanders in pitch within jitter and never repeats a take back to back when several exist', () => {
		for (const r of [0, 0.5, 0.999]) {
			const play = swingDoorSound(SWING_DOORS_IDLE, { kind: 'push', speed: 3 }, 2, () => r)!.play;
			expect(Math.abs(play.rate - 1)).toBeLessThanOrEqual(SWING_SOUND.jitter + 1e-9);
		}
		const twoTakes = {
			push: ['earth_door_open', 'earth_door_close'] as const,
			shut: ['earth_door_close'] as const,
			stop: ['earth_door_close'] as const
		};
		let state = SWING_DOORS_IDLE;
		const heard: string[] = [];
		for (let i = 0; i < 8; i++) {
			const next = swingDoorSound(state, { kind: 'push', speed: 3 }, 2, () => 0.1, twoTakes)!;
			state = next.state;
			heard.push(next.play.clip);
		}
		for (let i = 1; i < heard.length; i++) expect(heard[i]).not.toBe(heard[i - 1]);
	});
});
