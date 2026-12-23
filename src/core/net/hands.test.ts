/**
 * The local server takes only what hands make (#1977, spec section 4.4): the
 * stick's axes clamped as the relay room clamps them, and a record's own
 * `speedBonus` dropped so only the run's slipstream wake sets it.
 */
import { describe, expect, it } from 'vitest';
import { defaultGrazeTuning, type Graze } from '../collision/graze';
import { box } from '../collision/proxy';
import { createArcadeModel } from '../flight/arcade';
import { defaultTuning } from '../flight/model';
import { defaultGuardianTuning, stepGuardian } from '../guardian/guardian';
import { gunAim } from '../guardian/view';
import type { InputIntent } from '../input/intent';
import { defaultMissionTuning } from '../mission/sequencer';
import { STAND_STILL, type FootIntent } from '../onfoot';
import type { Run, RunRules } from '../run';
import { boxOccluders } from '../world/occlusion';
import { handsOnly } from './input';
import { NET_VERSION, type InputRecord } from './messages';
import { createLocalServer } from './server';
import type { RunStart } from './start';

const passThrough: Graze = (_, after) => ({ state: after, contact: null });
const street = box({ x: 0, y: -30, z: 0 }, { x: 5000, y: 30, z: 5000 });

function rules(): RunRules {
	return {
		fly: createArcadeModel(defaultTuning),
		hull: { sealed: passThrough, open: passThrough },
		flight: { ...defaultTuning },
		graze: { ...defaultGrazeTuning },
		mission: { ...defaultMissionTuning, freeFlightSeconds: Infinity },
		intro: null,
		spawn: { position: { x: 0, y: 60, z: 0 }, orientation: { x: 0, y: 0, z: 0, w: 1 } },
		guardian: {
			tuning: { ...defaultGuardianTuning },
			ground: [street],
			step: stepGuardian,
			aim: gunAim
		},
		missiles: true,
		occluders: boxOccluders([street])
	};
}

const TITLE: RunStart = { from: 'title', speed: 0, stages: [] };

const hands: InputIntent = { pitch: 0.2, yaw: -0.3, roll: 0.1, throttle: 0.6, boost: false };

function recordOf(intent: InputIntent, foot: FootIntent | null = null, tick = 0): InputRecord {
	return {
		v: NET_VERSION,
		tick,
		presses: [],
		stick: { intent, foot },
		held: { fire: false, transformDown: false, exitDown: false, look: 0, aim: null }
	};
}

/** The run after `ticks` steps of the same record on a fresh local server. */
function served(intent: InputIntent, ticks = 120): Run {
	const server = createLocalServer();
	server.receive({ kind: 'rules', rules: rules() });
	server.receive({ kind: 'start', start: TITLE });
	for (let t = 0; t < ticks; t++)
		server.receive({ kind: 'input', input: recordOf(intent, null, t) });
	return server.run!;
}

describe('the local server takes only what hands make (#1977, spec 4.4)', () => {
	it('a record with a stick axis of 1e9 steps the same as one at 1', () => {
		const full = served({ ...hands, pitch: 1, yaw: -1, roll: 1, throttle: 1 });
		const wild = served({ ...hands, pitch: 1e9, yaw: -1e9, roll: 1e9, throttle: 1e9 });
		expect(wild.craft).toEqual(full.craft);
		expect(wild).toEqual(full);
	});

	it('a throttle below 0 steps the same as one at 0', () => {
		expect(served({ ...hands, throttle: -1e9 })).toEqual(served({ ...hands, throttle: 0 }));
	});

	it('a record with speedBonus 50 and no wake flies no faster than one without it', () => {
		const plain = served(hands);
		const hacked = served({ ...hands, speedBonus: 50 });
		expect(plain.craft.speed).toBeGreaterThan(0);
		expect(hacked.craft.speed).toBeLessThanOrEqual(plain.craft.speed);
		expect(hacked).toEqual(plain);
	});
});

describe('handsOnly (#1977): the same clamps the relay room makes', () => {
	it('clamps the flight, ground and foot axes, leaving the look and the aim alone', () => {
		const foot: FootIntent = { ...STAND_STILL, forward: 7, right: -7, turn: 9, tilt: -9 };
		const record: InputRecord = {
			...recordOf(
				{
					pitch: 5,
					yaw: -5,
					roll: 5,
					throttle: -2,
					boost: true,
					ground: { turn: 3, strafe: -3 }
				},
				foot
			),
			held: {
				fire: true,
				transformDown: false,
				exitDown: false,
				look: 40,
				aim: { point: { x: 99, y: -99 } } as never
			}
		};
		const out = handsOnly(record);
		expect(out.stick?.intent).toEqual({
			pitch: 1,
			yaw: -1,
			roll: 1,
			throttle: 0,
			boost: true,
			ground: { turn: 1, strafe: -1 }
		});
		expect(out.stick?.foot).toEqual({ ...foot, forward: 1, right: -1 });
		expect(out.held).toBe(record.held);
		expect(out.presses).toBe(record.presses);
	});

	it('hands a record already in range back as it was', () => {
		const r = recordOf(hands, STAND_STILL);
		expect(handsOnly(r)).toEqual(r);
		expect(handsOnly(r).stick?.intent).not.toHaveProperty('ground');
	});

	it('leaves a record with no stick alone', () => {
		const r: InputRecord = { ...recordOf(hands), stick: null };
		expect(handsOnly(r)).toBe(r);
	});
});
