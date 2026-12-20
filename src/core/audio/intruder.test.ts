import { describe, expect, it } from 'vitest';
import {
	CITY_BLOCK_PITCH,
	DOPPLER_CUT_SPEED,
	DOPPLER_FAR,
	DOPPLER_MAX_RATE,
	DOPPLER_MIN_RATE,
	DOPPLER_RANGE,
	INTRUDER_CLOSE,
	INTRUDER_FADE_FROM,
	INTRUDER_FAR,
	INTRUDER_GAIN,
	ROLLOFF_DB_PER_DOUBLING,
	closingSpeed,
	dopplerRate,
	intruderFalloff,
	intruderVoice,
	pickFlybyDoppler,
	pickIntruderLevel,
	pickRolloff,
	voiceAt,
	type Ear
} from './intruder';
import { createMission, type MissionState } from '../mission/sequencer';
import type { Vec3 } from '../math';

const dB = (x: number) => 20 * Math.log10(x);

describe('intruderFalloff', () => {
	it('is full at and inside the close range: right next to it is as loud as it gets', () => {
		for (const d of [0, 1, 20, INTRUDER_CLOSE]) expect(intruderFalloff(d)).toBe(1);
	});

	it('drops by the rolloff per doubling of distance past the close range', () => {
		const at = (d: number) => dB(intruderFalloff(d));
		expect(at(2 * INTRUDER_CLOSE)).toBeCloseTo(-ROLLOFF_DB_PER_DOUBLING, 6);
		expect(at(4 * INTRUDER_CLOSE)).toBeCloseTo(-2 * ROLLOFF_DB_PER_DOUBLING, 6);
	});

	it('falls monotonically, so closing in always sounds closer', () => {
		let last = 1;
		for (let d = 0; d <= INTRUDER_FAR + 100; d += 5) {
			const g = intruderFalloff(d);
			expect(g).toBeLessThanOrEqual(last);
			last = g;
		}
	});

	it('is heard only within a few blocks (#1084): fading from 1.5 block pitches, silent past 3', () => {
		expect(CITY_BLOCK_PITCH).toBeGreaterThanOrEqual(120);
		expect(CITY_BLOCK_PITCH).toBeLessThanOrEqual(160);
		expect(INTRUDER_FADE_FROM).toBe(1.5 * CITY_BLOCK_PITCH);
		expect(INTRUDER_FAR).toBe(3 * CITY_BLOCK_PITCH);
		expect(INTRUDER_FAR).toBeLessThanOrEqual(450);
		for (const d of [INTRUDER_FAR, INTRUDER_FAR + 1, 700, 1200, INTRUDER_FAR * 3])
			expect(intruderFalloff(d)).toBe(0);
		// Still heard, clearly falling, across the blocks before that.
		expect(intruderFalloff(CITY_BLOCK_PITCH)).toBeGreaterThan(0);
		expect(intruderFalloff((INTRUDER_FADE_FROM + INTRUDER_FAR) / 2)).toBeGreaterThan(0);
		expect(dB(intruderFalloff(INTRUDER_FADE_FROM))).toBeLessThan(-10);
	});

	it('falls at real air or steeper, and keeps full gain around the Queadluun-Rau', () => {
		expect(ROLLOFF_DB_PER_DOUBLING).toBeGreaterThanOrEqual(6);
		expect(INTRUDER_CLOSE).toBeGreaterThanOrEqual(16.75);
		expect(INTRUDER_CLOSE).toBeLessThan(INTRUDER_FADE_FROM);
	});

	it('falls strictly through the fade, for every slope ?rolloff= allows', () => {
		for (const rolloff of [1, ROLLOFF_DB_PER_DOUBLING, 12]) {
			let last = intruderFalloff(INTRUDER_CLOSE, rolloff);
			for (let d = INTRUDER_CLOSE + 5; d < INTRUDER_FAR; d += 5) {
				const g = intruderFalloff(d, rolloff);
				expect(g).toBeLessThan(last);
				last = g;
			}
		}
	});

	it('treats nonsense as silence', () => {
		expect(intruderFalloff(NaN)).toBe(0);
		expect(intruderFalloff(Infinity)).toBe(0);
	});
});

const ear: Ear = {
	eye: { x: 0, y: 0, z: 0 },
	target: { x: 0, y: 0, z: 10 },
	up: { x: 0, y: 1, z: 0 }
};

function withIntruder(phase: MissionState['phase'], position: Vec3, visible = true): MissionState {
	return {
		...createMission(),
		phase,
		intruder: { position, orientation: { x: 0, y: 0, z: 0, w: 1 }, visible }
	};
}

describe('intruderVoice', () => {
	it('is silent before the intruder spawns', () => {
		const m = createMission();
		expect(intruderVoice(m, m, 0.5, ear).gain).toBe(0);
	});

	it('is silent with no listener yet', () => {
		const m = withIntruder('chase', { x: 0, y: 0, z: 10 });
		expect(intruderVoice(m, m, 0, null).gain).toBe(0);
	});

	it('plays at full gain right next to the listener', () => {
		const m = withIntruder('chase', { x: 0, y: 0, z: 10 });
		expect(intruderVoice(m, m, 0, ear).gain).toBeCloseTo(INTRUDER_GAIN, 9);
	});

	it('follows the distance law between steps, as the renderer draws it', () => {
		const before = withIntruder('chase', { x: 0, y: 0, z: 200 });
		const now = withIntruder('chase', { x: 0, y: 0, z: 400 });
		const v = intruderVoice(before, now, 0.5, ear);
		expect(v.gain).toBeCloseTo(INTRUDER_GAIN * intruderFalloff(300), 9);
	});

	it('is silent once the intruder is hidden inside the ship, and after the run ends', () => {
		const hidden = withIntruder('entry', { x: 0, y: 0, z: 10 }, false);
		expect(intruderVoice(hidden, hidden, 0, ear).gain).toBe(0);
		const ended = withIntruder('ended', { x: 0, y: 0, z: 10 }, false);
		expect(intruderVoice(ended, ended, 0, ear).gain).toBe(0);
	});

	it('plays through contact, the chase and the run-in', () => {
		for (const phase of ['contact', 'chase', 'entry'] as const) {
			const m = withIntruder(phase, { x: 0, y: 0, z: 100 });
			expect(intruderVoice(m, m, 0, ear).gain).toBeGreaterThan(0);
		}
	});

	it('pans towards the side of the view the intruder is on, never fully', () => {
		const right = withIntruder('chase', { x: 300, y: 0, z: 0 });
		const left = withIntruder('chase', { x: -300, y: 0, z: 0 });
		const ahead = withIntruder('chase', { x: 0, y: 0, z: 300 });
		const r = intruderVoice(right, right, 0, ear).pan;
		expect(r).toBeGreaterThan(0.3);
		expect(r).toBeLessThan(1);
		expect(intruderVoice(left, left, 0, ear).pan).toBeCloseTo(-r, 9);
		expect(intruderVoice(ahead, ahead, 0, ear).pan).toBeCloseTo(0, 9);
	});
});

describe('pickIntruderLevel', () => {
	it('defaults to unity, takes a dB trim, and turns off', () => {
		expect(pickIntruderLevel('')).toBe(1);
		expect(pickIntruderLevel('?intruder=-6')).toBeCloseTo(0.501, 3);
		expect(pickIntruderLevel('?intruder=off')).toBeNull();
		expect(pickIntruderLevel('?engine=off')).toBe(1);
	});
});

describe('pickRolloff', () => {
	it('reads ?rolloff=<dB per doubling> within a sane range, else the default', () => {
		expect(pickRolloff('')).toBe(ROLLOFF_DB_PER_DOUBLING);
		expect(pickRolloff('?rolloff=6')).toBe(6);
		expect(pickRolloff('?rolloff=3')).toBe(3);
		expect(pickRolloff('?rolloff=0')).toBe(ROLLOFF_DB_PER_DOUBLING);
		expect(pickRolloff('?rolloff=40')).toBe(ROLLOFF_DB_PER_DOUBLING);
		expect(pickRolloff('?rolloff=loud')).toBe(ROLLOFF_DB_PER_DOUBLING);
	});

	it('changes the slope, not the close range or the fade', () => {
		expect(dB(intruderFalloff(2 * INTRUDER_CLOSE, 6))).toBeCloseTo(-6, 6);
		expect(intruderFalloff(INTRUDER_CLOSE, 6)).toBe(1);
		expect(intruderFalloff(INTRUDER_FAR, 3)).toBe(0);
		const m = withIntruder('chase', { x: 0, y: 0, z: 400 });
		expect(intruderVoice(m, m, 0, ear, 6).gain).toBeCloseTo(
			INTRUDER_GAIN * intruderFalloff(400, 6),
			9
		);
	});
});

describe('dopplerRate (#2227)', () => {
	it('returns unity at zero radial speed and for non-finite inputs', () => {
		expect(dopplerRate(0)).toBe(1);
		expect(dopplerRate(NaN)).toBe(1);
		expect(dopplerRate(Infinity)).toBe(1);
		expect(dopplerRate(-Infinity)).toBe(1);
	});

	it('raises pitch when approaching and drops pitch when receding, clamped to 0.82–1.22', () => {
		expect(DOPPLER_MIN_RATE).toBe(0.82);
		expect(DOPPLER_MAX_RATE).toBe(1.22);
		expect(dopplerRate(40)).toBeGreaterThan(1);
		expect(dopplerRate(40)).toBeLessThanOrEqual(DOPPLER_MAX_RATE);
		expect(dopplerRate(-40)).toBeLessThan(1);
		expect(dopplerRate(-40)).toBeGreaterThanOrEqual(DOPPLER_MIN_RATE);
		expect(dopplerRate(500)).toBe(DOPPLER_MAX_RATE);
		expect(dopplerRate(-500)).toBe(DOPPLER_MIN_RATE);
	});

	it('applies full shift within DOPPLER_RANGE (~90 m) and smoothly fades back to 1 by DOPPLER_FAR', () => {
		expect(DOPPLER_RANGE).toBe(90);
		const close = dopplerRate(50, 30);
		expect(dopplerRate(50, DOPPLER_RANGE)).toBeCloseTo(close, 9);
		const mid = dopplerRate(50, (DOPPLER_RANGE + DOPPLER_FAR) / 2);
		expect(mid).toBeGreaterThan(1);
		expect(mid).toBeLessThan(close);
		expect(dopplerRate(50, DOPPLER_FAR)).toBe(1);
		expect(dopplerRate(50, DOPPLER_FAR + 50)).toBe(1);
	});

	it('flows through voiceAt and intruderVoice as rate', () => {
		const approaching = voiceAt({ x: 0, y: 0, z: 40 }, ear, ROLLOFF_DB_PER_DOUBLING, 50);
		const receding = voiceAt({ x: 0, y: 0, z: 40 }, ear, ROLLOFF_DB_PER_DOUBLING, -50);
		expect(approaching.rate).toBeGreaterThan(1);
		expect(receding.rate).toBeLessThan(1);
		const m = withIntruder('chase', { x: 0, y: 0, z: 40 });
		expect(intruderVoice(m, m, 0, ear, ROLLOFF_DB_PER_DOUBLING, 50).rate).toBeCloseTo(
			approaching.rate!,
			9
		);
	});
});

describe('closingSpeed (#2227)', () => {
	it('computes positive closing speed when approaching and negative when receding', () => {
		expect(closingSpeed(100, 99, 20)).toBeCloseTo(50, 6);
		expect(closingSpeed(99, 100, 20)).toBeCloseTo(-50, 6);
	});

	it('returns 0 on first frame, invalid dt, or camera-cut distance jumps', () => {
		expect(closingSpeed(null, 50, 16)).toBe(0);
		expect(closingSpeed(50, 40, 0)).toBe(0);
		expect(closingSpeed(50, 40, -16)).toBe(0);
		expect(closingSpeed(500, 10, 16)).toBe(0);
		expect(Math.abs(closingSpeed(100, 100 - (DOPPLER_CUT_SPEED + 10) * 0.016, 16))).toBe(0);
	});
});

describe('pickFlybyDoppler (#2227)', () => {
	it('is off by default and turns on with ?flybydoppler=on', () => {
		expect(pickFlybyDoppler('')).toBe(false);
		expect(pickFlybyDoppler('?flybydoppler=off')).toBe(false);
		expect(pickFlybyDoppler('?flybydoppler=on')).toBe(true);
		expect(pickFlybyDoppler('?flybydoppler=1')).toBe(true);
		expect(pickFlybyDoppler('?flybydoppler=true')).toBe(true);
	});
});
