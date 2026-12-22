/**
 * The quiet after a throw, in a co-op room (#2475): each page steps its own
 * run on its own records, and the room passes the poses on, so the pilot must
 * stay aboard in what the *other* player's page is sent too. Seat 1 grabs a
 * foe, mashes the Use through the throw and on, stops, then presses once more.
 * Seat 2 only watches.
 */
import { describe, expect, it } from 'vitest';
import { defaultGrazeTuning, type Graze } from '../../collision/graze';
import { box } from '../../collision/proxy';
import { createHealth } from '../../combat/damage';
import { createArcadeModel } from '../../flight/arcade';
import { defaultTuning } from '../../flight/model';
import { defaultGrappleTuning } from '../../guardian/grapple';
import { defaultGuardianTuning, stepGuardian } from '../../guardian/guardian';
import { STEP_MS } from '../../loop';
import { defaultMissionTuning } from '../../mission/sequencer';
import * as onFootCode from '../../onfoot';
import { createRun, stepReads, stepRun, type Run, type RunInput, type RunRules } from '../../run';
import { createLatch, latch, replayInput, sampleInput } from '../input';
import { createHarness } from './harness';
import { flight } from './script.checks';
import { seatPose } from './seat';

const street = box({ x: 0, y: -30, z: 0 }, { x: 5000, y: 30, z: 5000 });
const open: Graze = (_, after) => ({ state: after, contact: null });
const rules: RunRules = {
	fly: createArcadeModel(defaultTuning),
	hull: { sealed: open, open },
	flight: { ...defaultTuning },
	graze: { ...defaultGrazeTuning },
	mission: { ...defaultMissionTuning, freeFlightSeconds: Infinity },
	intro: null,
	spawn: { position: { x: 0, y: 30, z: 0 }, orientation: { x: 0, y: 0, z: 0, w: 1 } },
	guardian: {
		tuning: { ...defaultGuardianTuning, grapple: defaultGrappleTuning },
		ground: [street],
		step: stepGuardian,
		aim: (craft) => ({ origin: craft.position, direction: { x: 0, y: 0, z: 1 } })
	},
	foot: { tuning: onFootCode.PILOT, world: { near: () => [street] }, code: onFootCode }
};

/** The page's hands: the stand held on `stand`, the Use pressed on `use`. */
function hands(stand: boolean, use: boolean): RunInput {
	return {
		launch: () => false,
		intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0.5, boost: false }),
		transform: () => false,
		hold: () => stand,
		exit: () => use,
		fire: () => false,
		foot: () => onFootCode.STAND_STILL
	};
}

/** A Battloid stood on the street with a foe 10 m in front of its nose. */
function standoff(): Run {
	let run = createRun(rules, 'deck');
	for (let i = 0; i < 480; i++) run = stepRun(run, hands(i === 0, false), rules).run;
	const p = run.craft.position;
	const at = { x: p.x, y: p.y - 2, z: p.z + 10 };
	return {
		...run,
		foeSerial: 7,
		lead: {
			id: 7,
			travelled: 0,
			position: at,
			before: at,
			orientation: { x: 0, y: 1, z: 0, w: 0 },
			moving: false,
			health: createHealth('heavy'),
			role: 'armour'
		}
	};
}

describe('co-op: the mash through a throw never gets the pilot out (#2475)', () => {
	it('the other seat sees the machine flown on through the quiet, then the pilot out on a fresh press', () => {
		let run = standoff();
		const taken = createLatch();
		const quiet = Math.round(defaultGrappleTuning.exitQuietMs / STEP_MS);
		let thrown: number | null = null;
		let fresh = Infinity;
		const harness = createHarness({
			players: 2,
			clock: 'host',
			pipes: { delay: 40, jitter: 10 },
			script: (i, tick) => {
				if (i === 1) return flight(i, tick);
				// Mashed every 4 ticks until most of the quiet is gone; one press well after it.
				const mashing = thrown === null || tick < thrown + quiet - 4;
				const use = tick === fresh || (mashing && tick % 4 === 0);
				const record = sampleInput(hands(false, use), tick, stepReads(run, rules));
				latch(taken, record);
				const step = stepRun(run, replayInput(taken, record), rules);
				run = step.run;
				if (step.grapple?.kind === 'throw') {
					thrown = tick;
					fresh = tick + quiet + 60;
				}
				return { record, pose: seatPose({ ...run, mode: run.mode ?? null }, tick) };
			}
		});
		const watcher = harness.clients[1]!;
		const seen = () => watcher.latest(harness.clients[0]!.you!)?.body;
		const ticks = (n: number) => harness.run(n * STEP_MS);
		for (let i = 0; i < 300 && thrown === null; i++) ticks(1);
		expect(thrown).not.toBeNull();
		// Through the quiet and most of a second past it, nothing pressed since.
		for (let i = 0; i < quiet + 50; i++) {
			ticks(1);
			expect(seen()).toBe('craft');
		}
		expect(run.foot).toBeNull();
		ticks(60);
		expect(run.foot).not.toBeNull();
		expect(seen()).toBe('pilot');
	});
});
