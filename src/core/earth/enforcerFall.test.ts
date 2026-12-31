// An Enforcer's body hitting the ground (#4167): told once a fall, for the crash, the dust and the shake together.
import { describe, expect, it } from 'vitest';
import type { Vec3 } from '../math';
import { buildCityRules } from '../net/cityRules';
import { startRun } from '../net/start';
import { placePilot } from '../onfoot/placePilot';
import { heardBy, stepEvents } from '../players/events';
import { code, hands } from '../players/hands.checks';
import { applyHit, stepRun, type Run, type RunStep } from '../run';
import { enforcerAt } from './enforcer';
import { ENFORCER_FALL, outOf } from './enforcerBody';
import { royalAt } from './royal';
import { scoutAt, type Scout } from './scout';
import { at, dataOf, townOf } from './scout.checks';
import { fromSky } from './skyfall';
import { soldierAt } from './soldier';
import { TREMOR, tremorFelt, tremorShake } from './tremors';

const OPEN = '&saddlegun=off';
const { sim, world } = townOf(5, OPEN);
const rules = buildCityRules(dataOf(5, OPEN), code, { sim });
const start = placePilot(
	startRun(rules, { from: 'deck', speed: 0, stages: [], draw: 3 }),
	rules,
	at(0, 0),
	Math.PI / 2
);
const EAST = Math.PI / 2;

function play(run: Run, seconds: number, until: (s: RunStep) => boolean = () => false) {
	const steps: RunStep[] = [];
	for (let t = 0; t < seconds * 60; t++) {
		const step = stepRun(run, hands(), rules);
		steps.push(step);
		run = step.run;
		if (until(step)) break;
	}
	return { run, steps };
}
const kill = (run: Run, id = 7): Run => {
	const { max } = run.scouts!.find((s) => s.id === id)!.health;
	return applyHit(run, { victim: { kind: 'scout', id }, damage: max * 4 }, rules).run;
};
const crashes = (steps: readonly RunStep[]) => steps.filter((s) => s.scouts?.heavy?.crash);
const shocks = (steps: readonly RunStep[]) =>
	steps.filter((s) => s.tremors?.some((t) => t.kind === 'crash'));
/** Any other jolt of an Enforcer's, or thud of a landing. */
const others = (steps: readonly RunStep[]) =>
	steps.filter(
		(s) =>
			s.scouts?.touched ||
			s.scouts?.heavy?.steps ||
			s.tremors?.some((t) => t.who === 'enforcer' && t.kind !== 'crash')
	);
const stood = (s: Scout): Run => ({ ...start, scouts: [s] });
const one = () => enforcerAt(world, { x: 180, z: 0 }, EAST, 7);

/** Once, the crash and the shock in the one step, and nothing else of it felt. */
function once(steps: readonly RunStep[]): RunStep {
	expect(crashes(steps)).toHaveLength(1);
	expect(shocks(steps)).toEqual(crashes(steps));
	expect(others(steps)).toEqual([]);
	return crashes(steps)[0]!;
}

describe('an Enforcer going down (#4167)', () => {
	it('crashes once as its body meets the ground, and never as it settles', () => {
		const { steps } = play(kill(stood(one())), 20);
		const crash = once(steps);
		const down = steps.findIndex((s) => s.scouts?.down);
		const ms = ((steps.indexOf(crash) - down) * 1000) / 60;
		expect(ms).toBeGreaterThan(ENFORCER_FALL.hitMs - 40);
		expect(ms).toBeLessThan(ENFORCER_FALL.hitMs + 40);
		// Under the middle of it, lying on its face.
		const body = crash.run.scouts![0]!;
		const where = crash.scouts!.heavy!.crash!;
		expect(where).toEqual([outOf(body, { x: 0, y: 0, z: ENFORCER_FALL.ahead })]);
		expect(crash.tremors).toEqual([{ kind: 'crash', who: 'enforcer', at: where[0] }]);
	});

	it('shot out of the air, crashes once, as it hits the ground', () => {
		const up = play(stood(one()), 90, (s) => s.run.scouts![0]!.position.y > 9).run;
		expect(up.scouts![0]!.flight?.phase).toBe('air');
		const { steps } = play(kill(up), 15);
		const crash = once(steps);
		const { position, before } = crash.run.scouts![0]!;
		expect(before.position.y).toBeGreaterThan(position.y);
	});

	it('shot just off the ground, crashes once, with its body', () => {
		const up = play(stood(one()), 90, (s) => s.run.scouts![0]!.position.y > 0.5).run;
		once(play(kill(up), 15).steps);
	});

	it('shot coming down with its wave, crashes once', () => {
		const up = stood(fromSky(enforcerAt(world, { x: 0, z: 470 }, EAST, 7), 0));
		const { steps } = play(kill(play(up, 1).run), 30);
		once(steps);
	});

	it('two of them crash one each', () => {
		const two = [one(), enforcerAt(world, { x: 140, z: 0 }, EAST, 8)];
		const run = kill({ ...start, scouts: two });
		const later = play(run, 1);
		const { steps } = play(kill(later.run, 8), 10);
		expect(crashes([...later.steps, ...steps])).toHaveLength(2);
	});

	it('nobody else does', () => {
		const rest = [
			scoutAt(world, { x: 180, z: 0 }, EAST, 7),
			soldierAt(world, { x: 180, z: 0 }, EAST, 7),
			royalAt(world, at(180, 0), EAST, 7, 12, 'pink')
		];
		for (const s of rest) expect(crashes(play(kill(stood(s)), 10).steps)).toEqual([]);
	});

	it('alive, it lands and walks as it did', () => {
		const { steps } = play(stood(one()), 90, (s) => !!s.tremors?.some((t) => t.kind === 'land'));
		expect(crashes(steps)).toEqual([]);
		expect(others(steps).length).toBeGreaterThan(1);
	});

	it('is told to everybody in the world, sound and shake', () => {
		const { steps } = play(kill(stood(one())), 5);
		const crash = once(steps);
		const was = steps[steps.indexOf(crash) - 1]!.run;
		const told = { run: crash.run, events: stepEvents('p1', was, crash, rules) };
		const heard = heardBy('p2', JSON.parse(JSON.stringify(told)) as typeof told);
		expect(heard.scouts?.heavy?.crash).toEqual(crash.scouts!.heavy!.crash);
		expect(heard.tremors).toEqual(crash.tremors);
	});
});

describe('how hard the ground takes it (#4167)', () => {
	const AT = at(0, 0);
	const crash = { kind: 'crash', who: 'enforcer', at: AT } as const;
	const beside: Vec3 = { x: 8, y: 0, z: 0 };

	it('harder than its landing, less further off, and nothing past its reach', () => {
		const land = tremorShake(beside, { kind: 'land', who: 'enforcer', at: AT, speed: 4 });
		expect(tremorShake(beside, crash)).toBeGreaterThan(land);
		const [near, far] = [40, 150].map((x) => tremorShake({ ...beside, x }, crash));
		expect(near!).toBeGreaterThan(far!);
		expect(far!).toBeGreaterThan(0);
		expect(tremorShake({ ...beside, x: TREMOR.step.range + 1 }, crash)).toBe(0);
	});

	it('is felt on the Cyclone too, where its steps are not', () => {
		const riding = { drive: { id: 1 } } as unknown as Pick<Run, 'drive'>;
		expect(tremorFelt(riding, beside, [crash])).toBeGreaterThan(0);
		expect(tremorFelt(riding, beside, [{ kind: 'step', who: 'enforcer', at: AT }])).toBe(0);
	});
});
