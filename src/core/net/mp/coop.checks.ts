/**
 * A small shared world with the waves in it (#3030): open air over a street, one
 * wall for the foes to come in by, so a test pays for no city. The real city's
 * are played in `coopWaves.sweep.test.ts`.
 */
import type { CeilingBreach } from '../../arrival/arrival';
import { createHealth } from '../../combat/damage';
import { pickDeath } from '../../death/death';
import type { Lead } from '../../guide/lead';
import { STEP_MS } from '../../loop';
import { sampledPath } from '../../mission/path';
import { createRun, stepRun, type Run, type RunRules } from '../../run';
import { WAVES } from '../../waves/waves';
import { OPEN_AIR } from '../predict.checks';
import { coopRules } from './hostedWorld';

const DOORS: CeilingBreach = {
	kind: 'wall',
	hole: { x: -1000, y: 120, z: 0 },
	half: { x: 0, y: 30, z: 45 },
	heading: { x: 1, y: 0, z: 0 }
};

/** A Battloid stood on the street, no foe about yet. */
const stood: Run = (() => {
	let run = createRun(OPEN_AIR, 'deck');
	for (let i = 0; i < 480; i++)
		run = stepRun(
			run,
			{
				launch: () => false,
				intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0.5, boost: false }),
				hold: () => i === 0
			},
			OPEN_AIR
		).run;
	return run;
})();

/** Where the first wave's Intruder waits: 60 m before seat 0's gun, at its route's end. */
const POST = { ...stood.craft.position, z: stood.craft.position.z + 60 };
const ROUTE = sampledPath([{ ...POST, x: POST.x - 200 }, POST]);

export const SMALL: RunRules = coopRules({
	...OPEN_AIR,
	arrival: DOORS,
	lead: ROUTE,
	waves: WAVES,
	death: pickDeath('')
});

/** The first wave's one Intruder, a hit from down. */
const WEAK: Lead = {
	id: 7,
	travelled: ROUTE.total,
	position: POST,
	before: POST,
	orientation: { x: 0, y: 1, z: 0, w: 0 },
	moving: false,
	health: { ...createHealth('grunt'), left: 0.01 },
	role: 'tactical'
};

/** Seat `i`: a Battloid, 40 m along from the last, and the first wave's last foe before seat 0's. */
export function gunner(i: number, rules: RunRules = SMALL): Run {
	const at = stood.craft.position;
	const craft = { ...stood.craft, position: { ...at, x: at.x + i * 40 } };
	return {
		...createRun(rules, 'chase'),
		clock: stood.clock,
		mode: stood.mode,
		gun: stood.gun,
		craft,
		craftBefore: craft,
		fall: 0,
		foeSerial: 7,
		lead: WEAK
	};
}

/** Anybody, a moment before wave `next` (0 the first) breaks in. */
export function before(next: number, rules: RunRules = SMALL, from: Run = gunner(0)): Run {
	const down = { ...from.lead!, health: { ...from.lead!.health, left: 0 }, tallied: true as const };
	return {
		...from,
		lead: down,
		waves: {
			...from.waves!,
			index: next - 1,
			phase: 'rumble',
			phaseMs: rules.waves!.rumbleMs - 60 * STEP_MS,
			escorts: []
		}
	};
}
