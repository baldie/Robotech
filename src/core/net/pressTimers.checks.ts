// What pressTimers.test.ts and pressTimers.sweep.test.ts share (#2713).
import { stepGuardian } from '../guardian/guardian';
import { gunAim } from '../guardian/view';
import { HOLDS } from '../hold/hold';
import { STEP_MS } from '../loop';
import * as onFoot from '../onfoot';
import { createWorld, seatOf, stepWorld, type World } from '../players/world';
import type { Run, RunInput, RunRules } from '../run';
import { buildCityRules } from './cityRules';
import { createLatches, handsOnly, latch, replayInput } from './input';
import { type InputRecord, type Press } from './messages';
import { record } from './mp/script.checks';
import { cityRulesData, type GuardianCode } from './rules';
import { startRun, type RunStart } from './start';

export const code: GuardianCode = { core: { stepGuardian }, view: { gunAim }, foot: onFoot };
export const city = (search = '') =>
	buildCityRules(
		cityRulesData(`?cityseed=5${search}`, { seed: 5, lowPower: false, arrival: false }),
		code
	);
export const rules = city();
export const FLYING: RunStart = { from: 'chase', speed: 150, stages: [] };
/** On foot beside a damaged Veritech, the kit in hand: a tap gets in, a hold repairs. */
export const REPAIRING: RunStart = {
	from: 'chase',
	speed: 150,
	stages: [{ kind: 'repair', pose: 'craft', out: null }]
};
/** The tick a press kept down becomes a hold on. */
export const HOLD_TICKS = Math.ceil(HOLDS.press / STEP_MS - 1e-6);

export type Hands = { transform?: boolean; exit?: boolean; presses?: readonly string[] };
export const said = (tick: number, { transform, exit, presses = [] }: Hands): InputRecord => {
	const base = record(tick, { presses: presses as Press[], foot: onFoot.STAND_STILL });
	const held = { ...base.held, transformDown: !!transform, exitDown: !!exit };
	return JSON.parse(JSON.stringify({ ...base, held })) as InputRecord;
};

/** A world stepped from what each player's records say. */
export function session(world: World, r: RunRules = rules) {
	const latches = createLatches();
	let tick = 0;
	return {
		at: (id: string) => seatOf(world, id),
		/** `n` ticks with everybody's hands so. */
		step(n: number, hands: Record<string, Hands>) {
			for (let i = 0; i < n; i++, tick++) {
				const inputs: Record<string, RunInput> = {};
				for (const [id, h] of Object.entries(hands)) {
					const sent = said(tick, h);
					latch(latches.of(id), sent);
					inputs[id] = replayInput(latches.of(id), handsOnly(sent));
				}
				world = stepWorld(world, inputs, r).world;
			}
		}
	};
}
export const alone = (start: RunStart, r = rules) =>
	session(createWorld(startRun(r, start), 'ada'), r);
export const form = (run: Run) => run.mode!.form;
export const DOWN = { transform: true };
export const LET_GO = { presses: ['transformUp'] };
