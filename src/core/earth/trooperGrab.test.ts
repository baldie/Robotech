// A Shock Trooper's grab and throw (#4073), played through `stepRun`.
import { describe, expect, it } from 'vitest';
import { STEP_MS } from '../loop';
import { STAND_STILL } from '../onfoot';
import { placePilot } from '../onfoot/placePilot';
import { TOSSED, lyingOn } from '../onfoot/tossed';
import { hands } from '../players/hands.checks';
import { applyHit, driveOffer, stepRun, useOffer, type Run, type RunStep } from '../run';
import { apart } from './scout.checks';
import { skyOf } from './scoutFly';
import {
	byLowEave,
	facing,
	grabOf,
	grabRules as rules,
	holding,
	howOf,
	play,
	pointedOut,
	press,
	running,
	SAND,
	STILL,
	taken,
	upClose
} from './trooperGrab.checks';
import { GRAB } from './trooperGrab';
import { TROOPER } from './trooper';

const hurtOf = (run: Run) => run.pilotHurt?.damage ?? 0;
/** The Use pressed again and again, `hz` times a second. */
const mash = (hz: number) => (t: number) => (t % Math.round(60 / hz) === 0 ? press : STILL);
const hit = { victim: { kind: 'pilot' as const }, damage: 1 / 3, invid: 'scout' as const };

describe('a Shock Trooper takes hold of somebody up close (#4073)', () => {
	it('reaches first, then lifts them into the air in its claw, and the prompt says how to get out', () => {
		const { run, steps } = play(
			facing(4),
			4,
			() => STILL,
			(r) => howOf(r) === 'held'
		);
		expect(howOf(run)).toBe('held');
		const raised = steps.filter((s) => grabOf(s.run)?.phase === 'raise').length * STEP_MS;
		expect(raised, 'time to run').toBeGreaterThan(GRAB.raiseMs - 2 * STEP_MS);
		expect(useOffer(run, rules)).toBe('struggle');
		const up = play(run, 1).run;
		expect(up.foot!.position.y - run.scouts![0]!.position.y).toBeCloseTo(GRAB.hold.up, 1);
		expect(up.foot!.grounded).toBe(false);
		expect(hurtOf(up)).toBe(0);
	});

	it('walks in from close by to do it, and fires on nobody it is about to take', () => {
		const { run, steps } = play(
			facing(GRAB.lunge - 1),
			4,
			() => STILL,
			(r) => howOf(r) === 'held'
		);
		expect(howOf(run)).toBe('held');
		expect(steps.some((s) => s.run.discs?.length)).toBe(false);
	});

	it('never one outside its reach: out of its lunge it fires, and one who runs as it reaches is missed', () => {
		const far = play(facing(GRAB.lunge + 6), 1.5, () => STILL).steps;
		expect(far.some((s) => grabOf(s.run))).toBe(false);
		const reached = play(
			facing(4, Math.PI),
			3,
			() => STILL,
			(r) => grabOf(r)?.phase === 'raise'
		).run;
		expect(grabOf(reached)?.phase).toBe('raise');
		const ran = play(reached, 1.5, () => running).steps;
		expect(ran.some((s) => s.run.foot!.tossed || grabOf(s.run)?.phase === 'hold')).toBe(false);
		expect(ran.at(-1)!.run.scouts![0]!.trooper!.grabRestMs).toBeGreaterThan(0);
		// The very same reach takes one who stands there.
		expect(play(reached, 1.5).steps.some((s) => howOf(s.run) === 'held')).toBe(true);
	});

	it('not one on the Cyclone, nor over its head', () => {
		const bike = rules.drive!.standing![0]!;
		const on = facing(4);
		const ridden = {
			...on,
			drive: rules.drive!.code.boardCar(
				{ car: rules.drive!.cars[bike.id]!, runs: true } as never,
				on.cars,
				rules.drive!.tuning,
				on.clock
			)
		} as Run;
		const riding: Run = { ...ridden, drive: { ...ridden.drive!, x: SAND.x, y: SAND.y, z: SAND.z } };
		expect(play(riding, 2).steps.some((s) => grabOf(s.run))).toBe(false);
		const high = facing(4);
		const over = { ...high.foot!, position: { ...SAND, y: SAND.y + 3 }, grounded: false };
		expect(grabOf(stepRun({ ...high, foot: over }, STILL, rules).run)).toBeUndefined();
		expect(play(on, 2).steps.some((s) => howOf(s.run) === 'held')).toBe(true);
	});
});

describe('breaking free (#4073)', () => {
	it.each([4, 6, 10])(
		'pressed %i times a second, before the throw, unhurt, and theirs again',
		(hz) => {
			const from = taken();
			const { run, steps } = play(from, 4, mash(hz), (r) => !howOf(r));
			const free = steps.findIndex((s) => howOf(s.run) !== 'held');
			expect(free * STEP_MS).toBeGreaterThan(400);
			expect(free * STEP_MS).toBeLessThan(GRAB.windowMs);
			const hows = new Set(steps.map((s) => howOf(s.run)));
			expect([...hows]).toEqual(['held', 'dropped', undefined]);
			expect(hurtOf(run)).toBe(0);
			expect(run.foot!.grounded).toBe(true);
			// Away from it: it stands right before them.
			const away = { ...run, foot: { ...run.foot!, yaw: Math.PI } };
			const ran = play(away, 0.5, () => running).run;
			expect(apart(ran.foot!.position, run.foot!.position)).toBeGreaterThan(2);
			// It does not have them again at once, nor fire on them.
			expect(run.scouts![0]!.trooper!.fireRestMs).toBeGreaterThan(1000);
			expect(run.scouts![0]!.trooper!.grabRestMs).toBeGreaterThan(GRAB.restMs / 2);
		}
	);

	it('fills the ring a press at a time, and held down it is one press: thrown all the same', () => {
		const from = taken();
		const fill = (r: Run) => rules.scouts!.troopers!.struggleOf(r)!;
		const one = stepRun(from, press, rules).run;
		expect(fill(one) - fill(from)).toBeCloseTo(1 / GRAB.presses, 1);
		const { steps } = play(from, 4, (t) => holding(t === 0));
		expect(Math.max(...steps.map((s) => fill(s.run) ?? 0))).toBeLessThan(2 / GRAB.presses);
		expect(steps.some((s) => howOf(s.run) === 'thrown')).toBe(true);
	});

	it('goes when it is killed, too', () => {
		const from = taken();
		const dead = applyHit(
			from,
			{ victim: { kind: 'scout', id: 50 }, damage: TROOPER.health },
			rules
		).run;
		const { run, steps } = play(dead, 1.5);
		expect(howOf(steps[1]!.run)).toBe('dropped');
		expect(howOf(run)).toBeUndefined();
		expect(run.scouts![0]!.trooper).not.toHaveProperty('grab');
		expect(hurtOf(run)).toBe(0);
	});
});

describe('the throw (#4073)', () => {
	const thrown = (yaw = 0, more: Partial<Run> = {}): RunStep[] =>
		play({ ...taken(yaw), ...more }, 7).steps;

	it.each([
		['back', 0],
		['front', Math.PI]
	] as const)(
		'comes when the time is up: on their %s, down a while, up, and theirs again',
		(side, yaw) => {
			const steps = thrown(yaw);
			const at = steps.findIndex((s) => howOf(s.run) === 'thrown');
			expect(Math.abs(at * STEP_MS - GRAB.windowMs)).toBeLessThan(4 * STEP_MS);
			const down = steps.findIndex((s) => howOf(s.run) === 'down');
			expect(lyingOn(steps[down]!.run.foot!.tossed)).toBe(side);
			expect(apart(steps[down]!.run.foot!.position, steps[at]!.run.foot!.position)).toBeGreaterThan(
				5
			);
			const up = steps.findIndex((s, t) => t > down && !howOf(s.run));
			expect((up - down) * STEP_MS).toBeGreaterThan(TOSSED.lieMs);
			const { run } = steps[up]!;
			const ran = play(run, 0.5, () => running).run;
			expect(apart(ran.foot!.position, run.foot!.position)).toBeGreaterThan(2);
		}
	);

	it('takes exactly 1 of the pilot’s 3, once, as they land, and says so once', () => {
		const steps = thrown();
		const down = steps.findIndex((s) => howOf(s.run) === 'down');
		expect(hurtOf(steps[down - 1]!.run)).toBe(0);
		const after = steps.slice(down, down + Math.round((TOSSED.lieMs + GRAB.graceMs) / STEP_MS));
		for (const s of after) expect(hurtOf(s.run)).toBeCloseTo(1 / 3, 9);
		expect(steps.filter((s) => s.death?.pilot)).toHaveLength(1);
		expect(steps.some((s) => s.run.death.mia)).toBe(false);
	});

	it('takes it whatever hit them just before, and ends one with no more to lose', () => {
		const safe = { damage: 1 / 3, safeUntil: 1e9, healsAt: 1e9 };
		const steps = thrown(0, { pilotHurt: safe });
		expect(Math.max(...steps.map((s) => hurtOf(s.run)))).toBeCloseTo(2 / 3, 9);
		const last = thrown(0, { pilotHurt: { damage: 2 / 3, safeUntil: 0, healsAt: 1e9 } });
		expect(last.at(-1)!.run.death.mia).not.toBeNull();
		expect(last.some((s) => howOf(s.run) === 'down')).toBe(true);
	});

	it('nothing else hurts them, and no other takes them, till they can do something about it', () => {
		const steps = thrown(0, { scouts: [...taken().scouts!, upClose(4.5, 51)] });
		for (const s of steps.filter((x) => howOf(x.run))) {
			const more = applyHit(s.run, hit, rules).run;
			expect(hurtOf(more)).toBe(hurtOf(s.run));
		}
		const up = steps.findIndex((s, t) => t > 200 && !howOf(s.run));
		expect(up).toBeGreaterThan(0);
		expect(steps.slice(up, up + 60).some((s) => howOf(s.run))).toBe(false);
	});
});

describe('the Use near the bike (#4073)', () => {
	const beside = (run: Run): Run => {
		const bike = rules.drive!.cars[rules.drive!.standing![0]!.id]!;
		const { x, y, z } = run.foot!.position;
		const there = { ...run.cars!.find((c) => c.id === bike.id)!, x: x + 0.9, y, z };
		return { ...run, cars: [there] };
	};
	it('is the struggle’s while they are held, and gets on again after', () => {
		const from = beside(taken());
		expect(driveOffer(from, rules)).toBeNull();
		const { run, steps } = play(from, 4, mash(8), (r) => !howOf(r));
		expect(steps.some((s) => s.run.drive)).toBe(false);
		expect(run.foot!.grounded).toBe(true);
		const by = beside(run);
		const yaw = Math.PI / 2;
		const looking = { ...by, scouts: [], foot: { ...by.foot!, yaw, facing: yaw } };
		expect(driveOffer(looking, rules)).toBe('in');
		expect(stepRun(looking, press, rules).run.drive?.cls).toBe('cyclone');
	});

	it('leaves nothing behind of the last press: no hold and no tap of it goes on to something else', () => {
		const { run } = play(taken(), 4, mash(8), (r) => !howOf(r));
		expect(run.foot!.grounded).toBe(true);
		const after = play(run, 0.2).run;
		expect(after.tapOwed ?? false).toBe(false);
		expect(after.presses).toBeUndefined();
	});

	it('and a gun just fired turns nobody round in its claw', () => {
		const from = taken();
		const shot = play({ ...from, scouts: [], foot: { ...facing(4).foot! } }, 0.1, () =>
			hands({ shoot: () => true })
		).run;
		expect(shot.blaster).toBeDefined();
		const spun = hands({ foot: () => ({ ...STAND_STILL, turn: 0.05 }) });
		const held = { ...shot, scouts: from.scouts!, foot: from.foot! };
		const { run } = play(held, 1, () => spun);
		expect(run.foot!.yaw).not.toBeCloseTo(from.foot!.yaw, 1);
		expect(run.foot!.facing).toBeCloseTo(from.foot!.facing, 9);
	});

	it('and no other press does anything meanwhile: no shot, no drop', () => {
		const all = hands({ shoot: () => true, drop: () => true, missile: () => true });
		const { steps } = play(taken(), 1, () => all);
		expect(steps.every((s) => howOf(s.run) === 'held')).toBe(true);
		expect(steps.some((s) => s.blaster?.shot)).toBe(false);
	});
});

describe('thrown over a low eave (#4220)', () => {
	/** Till they are thrown, and then till they are up again. */
	const thrown = (watched = false) => {
		const { run, house } = byLowEave(watched);
		const up = play(
			run,
			8,
			() => STILL,
			(r) => howOf(r) === 'thrown'
		).run;
		expect(howOf(up)).toBe('thrown');
		const { steps } = play(up, 4);
		// The case it is: over the lot in the air, as high as the eave, and down on the ground.
		const { lot } = rules.scouts!.world.layout.buildings[house]!;
		const over = steps.some(({ run: { foot } }) => {
			const { x, y, z } = foot!.position;
			return !foot!.grounded && y > 2 && x > lot.x0 && x < lot.x1 && z > lot.z0 && z < lot.z1;
		});
		expect(over, 'over the lot').toBe(true);
		expect(steps.at(-1)!.run.foot!.position.y).toBeLessThan(0.5);
		return steps;
	};
	const toRoof = (steps: readonly RunStep[], id: number) =>
		steps.filter((s) => s.run.scouts!.find((o) => o.id === id)?.flight?.to.roof !== undefined)
			.length;

	it('nobody is on the roof, and the one that threw them does not fly up there', () => {
		expect(toRoof(thrown(), 50)).toBe(0);
	});

	it('nor does a Scout that sees it from further off', () => {
		expect(toRoof(thrown(true), 51)).toBe(0);
	});
});

describe('told where somebody is by one that sees them, beside a low house (#4260)', () => {
	const { run: near, house } = byLowEave();
	const { layout, world } = rules.scouts!.world;
	const { lot } = layout.buildings[house]!;
	const eave = (r: Run) => {
		const { x, y, z } = r.foot!.position;
		return y > 2 && x > lot.x0 && x < lot.x1 && z > lot.z0 && z < lot.z1;
	};
	/** Told of them as they are in `run`: each step's one, till it has had time to get there. */
	const sent = (run: Run, ...lead: Lead) => {
		const { steps } = play(pointedOut(run, ...lead), 6);
		const ones = steps.map((s) => s.run.scouts!.find((o) => o.id === 53)!);
		expect(ones[0]!.told, 'told').toMatchObject({ by: 52, phase: 'go' });
		expect(ones[0]!.alert, 'and only told').toMatchObject({ state: 'heard', sees: false });
		return { steps, up: ones.findIndex((s) => s.flight?.to.roof === house), ones };
	};
	type Lead = Parameters<typeof pointedOut> extends [Run, ...infer L] ? L : never;
	const LEADS: Lead[] = [
		['soldier', 'scout', [-12, -8]],
		['soldier', 'shockTrooper', [-50, -20]],
		// It has its Scouts stand round the house, and sends the rest there.
		['royalCommand', 'shockTrooper', [-50, -20]]
	];

	it.each(LEADS)('thrown over its eave: by a %s, a %s does not fly up there', (...lead) => {
		const { run } = play(
			near,
			10,
			() => STILL,
			(r) => howOf(r) === 'thrown' && eave(r)
		);
		expect(eave(run), 'over the lot, as high as the eave').toBe(true);
		const { steps, up } = sent(run, ...lead);
		expect(steps.at(-1)!.run.foot!.position.y, 'down on the ground').toBeLessThan(0.5);
		expect(up).toBe(-1);
	});

	it.each(LEADS)('standing on its roof: by a %s, a %s does', (...lead) => {
		const roof = skyOf(layout, world).roof(house)!;
		const { x, z } = roof.free({ x: lot.x1 - 3, z: (lot.z0 + lot.z1) / 2 });
		const run = placePilot({ ...near, scouts: [] }, rules, { x, y: roof.surface(x, z), z }, 0);
		const { up, ones } = sent(run, ...lead);
		expect(up).toBeGreaterThanOrEqual(0);
		expect(ones[up]!.alert.sees, 'before it sees them itself').toBe(false);
	});
});
