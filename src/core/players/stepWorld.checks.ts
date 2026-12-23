// What stepWorld.test.ts and stepWorld.sweep.test.ts share (#2713).
import { citySim } from '../city/simCity';
import { stepGuardian } from '../guardian/guardian';
import { gunAim } from '../guardian/view';
import { buildCityRules } from '../net/cityRules';
import { cityRulesData, type GuardianCode } from '../net';
import { startRun, type StartStage } from '../net/start';
import * as onFoot from '../onfoot';
import { type Run, type RunInput, type RunRules } from '../run';
import { type ToldEvent, type WorldEvent } from './events';
import { createWorld, joinWorld, machineOf, stepWorld, type World, type WorldStep } from './world';

export const code: GuardianCode = { core: { stepGuardian }, view: { gunAim }, foot: onFoot };
export const dataOf = (arrival: boolean, search = '') =>
	cityRulesData(`?cityseed=5${search}`, { seed: 5, lowPower: false, arrival });
/** The one city every set of rules here stands in: neither switch lays it out differently (#2713). */
export const sim = citySim('?cityseed=5', 5, { lowPower: false, graze: dataOf(true).graze });
export const city = (arrival: boolean, search = '') =>
	buildCityRules(dataOf(arrival, search), code, { sim });
/** Rules on a city built apart: its street, ruins and glass are no other rules' (a replay's). */
export const ownCity = () => buildCityRules(dataOf(true), code);
export const rules = city(true);
/** The same city with nobody in it to fight. */
export const calm = city(false);
/** ...and one where nobody dies, so a player alone never stops the world. */
export const deathless = city(true, '&death=off');
export const start = (r: RunRules, ...stages: StartStage[]): Run =>
	startRun(r, { from: 'chase', speed: 150, stages });

/** Hands off everything but what `over` says. */
export const hands = (over: Partial<RunInput> = {}): RunInput => ({
	launch: () => false,
	intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0.5, boost: false }),
	exit: () => false,
	foot: () => onFoot.STAND_STILL,
	...over
});
export const walking = hands({ foot: () => ({ ...onFoot.STAND_STILL, forward: 1 }) });
export const use = hands({ exit: () => true });

export type Inputs = Record<string, RunInput>;

/** `n` ticks, everybody's hands as `inputs` has them (by tick, if asked). */
export function go(world: World, n: number, inputs: Inputs | ((t: number) => Inputs), r = rules) {
	const steps: WorldStep[] = [];
	for (let t = 0; t < n; t++) {
		const out = stepWorld(world, typeof inputs === 'function' ? inputs(t) : inputs, r);
		world = out.world;
		steps.push(out);
	}
	return { world, steps, events: steps.flatMap((s) => s.events) };
}

export const two = (ada: Run, ben: Run): World => joinWorld(createWorld(ada, 'ada'), 'ben', ben);
export const kinds = (events: readonly WorldEvent[], kind: string) =>
	events.filter((e) => e.kind === kind) as ToldEvent[];

/** What is `id`'s own: the player, and their Veritech whatever number it has. */
export function own(world: World, id: string) {
	return { player: world.players[id], machine: { ...machineOf(world, id), id: 0 } };
}
/** `own`, by whichever name the world gave its owner. */
export const named = (o: ReturnType<typeof own>) =>
	JSON.parse(JSON.stringify(o).replaceAll(/"(ada|ben|solo)"/g, '"me"')) as unknown;
/** Everything that is nobody's own. */
export function shared(world: World) {
	const { players, machines, machineSerial, tramHolds = [0, 0], ...rest } = world;
	return Object.keys(players).length && machines && machineSerial ? { ...rest, tramHolds } : null;
}

/** On foot beside a parked Veritech, whole and empty-handed. */
export function afoot(r: RunRules): Run {
	const run = start(r, { kind: 'repair', pose: 'craft', out: null });
	return {
		...run,
		repair: { toolkit: false, heldMs: 0, rack: null },
		death: { hits: 0, hitAt: null, mia: null }
	};
}
