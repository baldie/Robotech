import { describe, expect, it } from 'vitest';
import { boxOccluders } from '../world/occlusion';
import { defaultGrazeTuning, type Graze } from '../collision/graze';
import { box } from '../collision/proxy';
import { createArcadeModel } from '../flight/arcade';
import { defaultTuning } from '../flight/model';
import { defaultGuardianTuning, stepGuardian } from '../guardian/guardian';
import { gunAim } from '../guardian/view';
import { defaultMissionTuning } from '../mission/sequencer';
import { collectProtoculture, createRun, type RunRules } from '../run';
import { createShield, defaultShieldTuning } from '../collision/shield';
import { gainsLine } from '../../ui/hud/pickupWord';
import { baseMeters, METERS, PROTOCULTURE_TICKS, raiseBars, type MeterTuning } from './meters';
import { maxGains, NO_GAINS } from './gains';

const passThrough: Graze = (_, after) => ({ state: after, contact: null });
const street = box({ x: 0, y: -30, z: 0 }, { x: 5000, y: 30, z: 5000 });

function rules(meters: MeterTuning | null = METERS): RunRules {
	return {
		fly: createArcadeModel(defaultTuning),
		hull: { sealed: passThrough, open: passThrough },
		flight: { ...defaultTuning },
		graze: { ...defaultGrazeTuning },
		mission: { ...defaultMissionTuning, freeFlightSeconds: Infinity },
		intro: null,
		spawn: { position: { x: 0, y: 200, z: 0 }, orientation: { x: 0, y: 0, z: 0, w: 1 } },
		guardian: {
			tuning: { ...defaultGuardianTuning },
			ground: [street],
			step: stepGuardian,
			aim: gunAim
		},
		missiles: true,
		occluders: boxOccluders([street]),
		meters,
		shield: { ...defaultShieldTuning }
	};
}

describe('maxGains (#1157)', () => {
	it('reads what a protoculture pickup actually applied', () => {
		const r = rules();
		const before = createRun(r, 'deck');
		const after = collectProtoculture(before, r);
		expect(maxGains(before, after, r.shield)).toEqual({
			shield: PROTOCULTURE_TICKS,
			missiles: PROTOCULTURE_TICKS,
			fuel: PROTOCULTURE_TICKS,
			gun: PROTOCULTURE_TICKS
		});
	});

	it('follows the gain, not a fixed figure', () => {
		const m = baseMeters();
		const s = createShield();
		const g = maxGains({ meters: m, shield: s }, { meters: raiseBars(m, 3), shield: s }, null);
		expect(g).toEqual({ shield: 0, missiles: 3, fuel: 3, gun: 3 });
	});

	it('is nothing with the meters off', () => {
		const r = rules(null);
		const before = createRun(r, 'deck');
		const after = collectProtoculture(before, r);
		expect(maxGains(before, after, r.shield)).toEqual(NO_GAINS);
	});
});

describe('gainsLine (#1157)', () => {
	it('a standard protoculture pickup reads exactly as David wrote it', () => {
		const r = rules();
		const before = createRun(r, 'deck');
		const after = collectProtoculture(before, r);
		expect(gainsLine(maxGains(before, after, r.shield))).toBe('+1 MAX SHLD  +1 MAX MSL');
	});

	it('says the numbers it is given, and only what was gained', () => {
		expect(gainsLine({ shield: 2, missiles: 3, fuel: 2, gun: 2 })).toBe('+2 MAX SHLD  +3 MAX MSL');
		expect(gainsLine({ ...NO_GAINS, missiles: 1 })).toBe('+1 MAX MSL');
		expect(gainsLine({ ...NO_GAINS, shield: 1 })).toBe('+1 MAX SHLD');
		expect(gainsLine(NO_GAINS)).toBe('');
	});
});
