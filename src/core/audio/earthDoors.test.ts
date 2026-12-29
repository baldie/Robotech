import { describe, expect, it } from 'vitest';
import {
	EARTH_DOOR_CLIPS,
	EARTH_DOOR_CLIP_NAMES,
	GARAGE_DOOR_SOUND,
	TAILGATE_SOUND,
	garageDoorGain,
	tailgateClip,
	tailgateGain
} from './earthDoors';

describe('Earth garage door and Lunk’s truck tailgate sound (#3460)', () => {
	it('maps tailgate directions to David’s down and up clips', () => {
		expect(tailgateClip('down')).toBe('earth_tailgate_down');
		expect(tailgateClip('up')).toBe('earth_tailgate_up');
		expect(EARTH_DOOR_CLIP_NAMES).toEqual([
			'earth_garage_door',
			'earth_tailgate_down',
			'earth_tailgate_up'
		]);
	});

	it('lands each clip at its target loudness near the source without clipping', () => {
		const garage = garageDoorGain(0);
		expect(garage).toBeCloseTo(garageDoorGain(GARAGE_DOOR_SOUND.near), 9);
		expect(EARTH_DOOR_CLIPS.earth_garage_door.lufs + 20 * Math.log10(garage)).toBeCloseTo(
			GARAGE_DOOR_SOUND.lufs,
			6
		);
		expect(EARTH_DOOR_CLIPS.earth_garage_door.peakDb + 20 * Math.log10(garage)).toBeLessThan(-2);

		for (const kind of ['down', 'up'] as const) {
			const clip = tailgateClip(kind);
			const g = tailgateGain(kind, 0);
			expect(g).toBeCloseTo(tailgateGain(kind, TAILGATE_SOUND.near), 9);
			expect(EARTH_DOOR_CLIPS[clip].lufs + 20 * Math.log10(g)).toBeCloseTo(
				TAILGATE_SOUND.lufs[kind],
				6
			);
			expect(EARTH_DOOR_CLIPS[clip].peakDb + 20 * Math.log10(g)).toBeLessThan(-2);
		}
	});

	it('carries the garage door clearly across the whole Earth town and silences past its reach', () => {
		const near = garageDoorGain(GARAGE_DOOR_SOUND.near);
		const midTown = garageDoorGain(250);
		const farTown = garageDoorGain(450);
		expect(midTown).toBeLessThan(near);
		expect(midTown).toBeGreaterThan(near * 0.35);
		expect(farTown).toBeLessThan(midTown);
		expect(farTown).toBeGreaterThan(near * 0.25);
		// Monotonic into the far taper and silent at or beyond reach.
		expect(garageDoorGain(625)).toBeGreaterThan(0);
		expect(garageDoorGain(625)).toBeLessThan(garageDoorGain(550));
		expect(garageDoorGain(GARAGE_DOOR_SOUND.far)).toBe(0);
		expect(garageDoorGain(GARAGE_DOOR_SOUND.far + 100)).toBe(0);
		expect(garageDoorGain(-1)).toBe(0);
		expect(garageDoorGain(Number.NaN)).toBe(0);
	});

	it('keeps the truck tailgate local (audible nearby and silent past 60 m)', () => {
		const close = tailgateGain('down', 4);
		const away = tailgateGain('down', 24);
		expect(away).toBeLessThan(close);
		expect(away).toBeGreaterThan(close * 0.4);
		expect(tailgateGain('down', TAILGATE_SOUND.far)).toBe(0);
		expect(tailgateGain('up', TAILGATE_SOUND.far)).toBe(0);
		expect(tailgateGain('up', -5)).toBe(0);
		expect(tailgateGain('down', Number.POSITIVE_INFINITY)).toBe(0);
	});
});
