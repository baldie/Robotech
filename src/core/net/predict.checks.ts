/**
 * What the prediction's tests share (#2432): a small world that costs little to
 * step, hands that fly it, and the pipe table of multiplayer spec section 10.
 */
import { defaultGrazeTuning, type Graze } from '../collision/graze';
import { box } from '../collision/proxy';
import { createArcadeModel } from '../flight/arcade';
import { defaultTuning } from '../flight/model';
import { defaultGuardianTuning, stepGuardian } from '../guardian/guardian';
import { gunAim } from '../guardian/view';
import { defaultMissionTuning } from '../mission/sequencer';
import type { Run, RunRules } from '../run';
import { boxOccluders } from '../world/occlusion';
import type { InputRecord, Press } from './messages';
import { record } from './mp/script.checks';
import type { SimOptions } from './mp/sim';
import { startRun } from './start';

const passThrough: Graze = (_, after) => ({ state: after, contact: null });
const street = box({ x: 0, y: -30, z: 0 }, { x: 5000, y: 30, z: 5000 });

/** Open air over one wide street: every form flies, nobody to fight. */
export const OPEN_AIR: RunRules = {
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

/** Player `i` in it, 200 m along from the last. */
export function flyer(i: number): Run {
	const run = startRun(OPEN_AIR, { from: 'deck', speed: 120, stages: [] });
	const position = { ...run.craft.position, x: i * 200 };
	const craft = { ...run.craft, position };
	return { ...run, craft, craftBefore: craft };
}

/** Player `i`'s hands at `tick`: the stick wanders, the gun and the forms come and go. */
export function wander(i: number, tick: number): InputRecord {
	const u = tick + i * 97;
	const presses: Press[] = [];
	if (u % 150 === 40) presses.push('transform', 'transformUp');
	if (u % 90 === 60) presses.push('missile');
	return record(tick, {
		presses,
		fire: u % 60 < 30,
		intent: {
			pitch: Math.sin(u / 37) * 0.3,
			yaw: Math.cos(u / 23) * 0.4,
			roll: Math.sin(u / 71) * 0.2,
			throttle: 0.6,
			boost: u % 90 < 20
		}
	});
}

/** A pipe, and how far the prediction may be from the truth on it (m). */
export interface PipeCase {
	readonly name: string;
	readonly pipe: SimOptions;
	readonly bound: number;
}

/** The whole pipe table (#1558). A steady pipe never surprises the prediction; the bound is one of late records. */
export const PIPES: readonly PipeCase[] = [
	{ name: 'a perfect pipe', pipe: {}, bound: 0 },
	{ name: 'a 50 ms pipe', pipe: { delay: 50 }, bound: 0 },
	{ name: 'a 150 ms pipe', pipe: { delay: 150 }, bound: 0 },
	{ name: 'a 300 ms pipe', pipe: { delay: 300 }, bound: 0 },
	{ name: '150 ms with 30% jitter', pipe: { delay: 150, jitter: 45 }, bound: 20 },
	{ name: 'a pipe dropping 2%', pipe: { delay: 50, drop: 0.02 }, bound: 20 },
	{ name: 'a pipe dropping 10%', pipe: { delay: 50, drop: 0.1 }, bound: 20 },
	{
		name: 'a pipe with 500 ms stalls',
		pipe: {
			delay: 50,
			stalls: [
				{ at: 1000, ms: 500 },
				{ at: 3000, ms: 500 }
			]
		},
		bound: 20
	},
	{ name: 'a pipe sending duplicates', pipe: { delay: 50, duplicate: 0.1 }, bound: 0 },
	{ name: 'a reordering pipe', pipe: { delay: 150, jitter: 45, reorder: true }, bound: 20 }
];
