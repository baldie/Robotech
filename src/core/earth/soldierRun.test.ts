// A Soldier in a run of the Earth town (#3424): who comes in which wave, and what a crowd with one does.
import { describe, expect, it } from 'vitest';
import { TIERS } from '../combat/damage';
import { buildCityRules } from '../net/cityRules';
import { startRun } from '../net/start';
import { BLASTER } from '../onfoot/blaster';
import { placePilot } from '../onfoot/placePilot';
import { code, hands } from '../players/hands.checks';
import { applyHit, stepRun, type Run, type RunRules, type RunStep } from '../run';
import type { Vec3 } from '../math';
import { scoutAt, scoutUp, type Scout } from './scout';
import { apart, at, dataOf, townOf } from './scout.checks';
import { SOLDIER, soldierAt } from './soldier';
import { fromSky } from './skyfall';
import { blown, HEARS, noisesOf } from './soldierStep';
import { invidCount, soldierCount } from './waveCounts';

const OPEN = '&saddlegun=off';
const { sim, world } = townOf(5, OPEN);
const rulesFor = (words: string): RunRules =>
	buildCityRules(dataOf(5, `${OPEN}${words}`), code, { sim });
const begin = (r: RunRules): Run => startRun(r, { from: 'deck', speed: 0, stages: [], draw: 3 });
const STILL = hands();
const isSoldier = (s: Scout) => s.kind === 'soldier';
const EAST = Math.PI / 2;
const rules = rulesFor('');

function play(run: Run, seconds: number, r = rules, each: (s: RunStep) => Run | void = () => {}) {
	const steps: RunStep[] = [];
	for (let t = 0; t < seconds * 60 && !run.death.mia; t++) {
		const step = stepRun(run, STILL, r);
		steps.push(step);
		run = each(step) ?? step.run;
	}
	return { run, steps };
}
/** The pilot stood in the main street, `off` m from a Soldier with `scouts` between, their backs to them. */
function met(off: number, scouts: readonly Scout[] = [], soldier = true): Run {
	const run = placePilot(begin(rules), rules, { x: 0, y: 0, z: 0 }, -EAST);
	const chief = soldierAt(world, { x: -off, z: 0 }, EAST, 50);
	return { ...run, scouts: [...scouts, ...(soldier ? [chief] : [])] };
}
/** Six Scouts between them, all looking the other way: none has seen anybody. */
const backs = () =>
	[-24, -28, -32].flatMap((x, k) =>
		[-3, 3].map((z, i) => scoutAt(world, { x, z }, -EAST, k * 2 + i + 1))
	);
const kill = (run: Run, id: number): Run =>
	applyHit(run, { victim: { kind: 'scout', id }, damage: TIERS.grunt }, rules).run;

describe('who comes (#3424)', () => {
	it('has one Soldier in wave 3 by default, in a Scout’s place, never more than two in any, and none with ?bigger=off (#4358)', () => {
		const first = (wave: number, words: string) =>
			begin(rulesFor(`&at=street&at=chase&wave=${wave}${words}`));
		const counts = Array.from({ length: 40 }, (_, k) => soldierCount(k));
		expect(counts.slice(0, 5)).toEqual([0, 0, 1, 0, 1]);
		expect(Math.max(...counts)).toBe(2);
		for (const wave of [2, 3, 5, 9]) {
			const run = begin(rulesFor(`&at=chase&wave=${wave}`));
			expect(run.scouts, `wave ${wave}`).toHaveLength(invidCount(wave - 1));
			expect(run.scouts!.filter(isSoldier)).toHaveLength(soldierCount(wave - 1));
			expect(new Set(run.scouts!.map((s) => s.id)).size).toBe(run.scouts!.length);
		}
		expect(first(3, '&bigger=off').scouts!.some(isSoldier)).toBe(false);
	});

	it('Meet one now puts one in the first wave with Scouts to lead, and none of them counts for the score', () => {
		const run = begin(rulesFor('&at=chase&bigger=soldier'));
		expect(run.waves!.index).toBe(0);
		expect(run.scouts!.filter(isSoldier)).toHaveLength(1);
		const guests = run.scouts!.filter((s) => s.guest);
		expect(guests.length).toBeGreaterThan(2);
		expect(run.scouts!.filter((s) => !s.guest)).toHaveLength(invidCount(0));
		const r = rulesFor('&at=chase&bigger=soldier');
		const dead = guests.reduce((now, s) => kill(now, s.id), run);
		expect(play(dead, 0.1, r).run.waves!.kills ?? 0).toBe(0);
	});

	it('is worth more than a Scout, and goes down to a few shots of the hand blaster', () => {
		const r = rulesFor('&at=chase&wave=3');
		let run = begin(r);
		const chief = run.scouts!.find(isSoldier);
		expect(chief).toBeDefined();
		const shot = { victim: { kind: 'scout' as const, id: chief!.id }, damage: BLASTER.damage };
		let shots = 0;
		while (scoutUp(run.scouts!.find(isSoldier)!) && shots < 99) {
			run = applyHit(run, shot, r).run;
			shots++;
		}
		expect(shots).toBeGreaterThan(2);
		expect(shots).toBeLessThan(6);
		const after = play(run, 0.1, r).run.waves!;
		expect(after.kills).toBe(1);
		expect(after.scouts ?? 0).toBe(0);
	});
});

describe('a crowd with a Soldier (#3424)', () => {
	it('stops all at once at its call, turns, and goes: arm up, all stop, all turn, all go', () => {
		const { steps } = play(met(48, backs()), 7);
		const called = steps.findIndex((s) => s.scouts?.calls);
		expect(called).toBeGreaterThan(0);
		const at = (ms: number) => steps[called + Math.round((ms / 1000) * 60)]!.run.scouts!;
		const crowd = (all: readonly Scout[]) => all.filter((s) => !isSoldier(s));
		expect(at(0).find(isSoldier)!.soldier!.point?.phase).toBe('raise');
		expect(crowd(at(700)).every((s) => s.speed < 0.05)).toBe(true);
		expect(crowd(at(2400)).filter((s) => s.speed > 4).length).toBeGreaterThan(4);
		// Heard at every step, and never felt.
		expect(
			steps.some((s) => s.scouts?.walks) || play(met(75), 10).steps.some((s) => s.scouts?.walks)
		).toBe(true);
		expect(steps.some((s) => s.tremors)).toBe(false);
	});

	it('plays plainly differently from the same crowd without: they come, and from two sides', () => {
		const reach = (soldier: boolean) => {
			// Across the east suburban block (+98..+208) so flanking Scouts cut through yards on both sides.
			const anchor = 200;
			const run = placePilot(begin(rules), rules, { x: anchor, y: 0, z: 0 }, -EAST);
			const chief = soldierAt(world, { x: anchor - 88, z: 0 }, EAST, 50);
			const crowd = [-74, -78, -82].flatMap((dx, k) =>
				[-3, 3].map((z, i) => scoutAt(world, { x: anchor + dx, z }, -EAST, k * 2 + i + 1))
			);
			const { steps } = play({ ...run, scouts: [...crowd, ...(soldier ? [chief] : [])] }, 30);
			const sides = new Map<number, number>();
			let near = 0;
			for (const { run: nowRun } of steps) {
				const now = nowRun.scouts!.filter((s) => !isSoldier(s));
				// How wide of the street each is as it comes up to them.
				for (const { id, position: p } of now)
					if (p.x > anchor - 40 && Math.abs(p.z) > Math.abs(sides.get(id) ?? 0)) sides.set(id, p.z);
				near = Math.max(
					near,
					now.filter((s) => apart(s.position, { x: anchor, z: 0 }) < 30).length
				);
			}
			const wide = [...sides.values()];
			return {
				near,
				left: wide.filter((z) => z > 10).length,
				right: wide.filter((z) => z < -10).length
			};
		};
		const [led, alone] = [reach(true), reach(false)];
		expect(led.near - alone.near).toBeGreaterThan(2);
		expect(led.left).toBeGreaterThan(1);
		expect(led.right).toBeGreaterThan(1);
	});

	it('is dumb again when it is down: back to their rounds within two seconds', () => {
		const { run, steps } = play(met(48, backs()), 6);
		expect(steps.some((s) => s.scouts?.calls)).toBe(true);
		// The player is gone from there too, so nobody has them.
		const alone = placePilot(kill(run, 50), rules, { x: 0, y: 0, z: 560 }, 0);
		const after = play(alone, 2.2).run.scouts!.filter((s) => !isSoldier(s));
		expect(after.map((s) => s.alert.state)).toEqual(after.map(() => 'unaware'));
		expect(after.every((s) => !s.told)).toBe(true);
	});
});

describe('what a Soldier hears (#3424)', () => {
	/** One Soldier, the pilot 500 m off, and a mine about to go off this far from it. */
	const mined = (off: number): Run => {
		const run = placePilot(begin(rules), rules, { x: 0, y: 0, z: 560 }, 0);
		const chief = soldierAt(world, { x: 0, z: 0 }, EAST, 50);
		const mine = { id: 0, at: at(-off, 0), yaw: 0, setAt: run.clock, goesAt: run.clock };
		return { ...run, scouts: [chief], mines: { held: false, set: [mine], next: 1 } };
	};

	it('a mine going off in earshot, and goes to look; one further off it does not', () => {
		const { run, steps } = play(mined(40), 0.2);
		expect(steps.some((s) => s.mines?.blew?.length)).toBe(true);
		const { alert } = run.scouts![0]!;
		expect(alert.state).toBe('heard');
		expect(apart(alert.at!, { x: -40, z: 0 })).toBeLessThan(1);
		expect(play(run, 6).run.scouts![0]!.position.x).toBeLessThan(-4);
		const far = play(mined(HEARS.blast + 10), 0.2);
		expect(far.steps.some((s) => s.mines?.blew?.length)).toBe(true);
		expect(far.run.scouts![0]!.alert.state).toBe('unaware');
	});

	it('nothing yet, on its way down out of the sky', () => {
		const run = mined(40);
		// The last of it: ten metres up, in easy earshot.
		const chief = fromSky(run.scouts![0]!, 0);
		expect(chief.flight?.sky).toBeDefined();
		const falling = { ...run, scouts: [{ ...chief, position: at(0, 0, 10) }] };
		const step = { run: falling, mines: { blew: [at(-40, 0)] } } as unknown as RunStep;
		expect(blown(step).run.scouts![0]!.alert.state).toBe('unaware');
		expect(blown({ ...step, run }).run.scouts![0]!.alert.state).toBe('heard');
	});

	it('the hand blaster, by where it was fired from', () => {
		const step = { run: begin(rules), blaster: { shot: { from: at(3, 4) } } } as unknown as RunStep;
		expect(noisesOf(step, [])).toEqual([{ at: at(3, 4), reach: HEARS.shot }]);
	});
});

describe('its laser in the town (#3424)', () => {
	it('puts down a pilot on foot who stands there for it', () => {
		const { run, steps } = play(met(12), 6);
		const beams = steps.flatMap((s) => s.scouts?.beams ?? []);
		expect(beams).toHaveLength(1);
		expect(beams[0]!.hit).toBe(true);
		expect(run.death.mia).not.toBeNull();
		expect(run.death.mia!.from).toEqual(run.scouts![0]!.position);
	});

	it('stops at a wall, breaks a window, and never starts a house coming down, however often', () => {
		// The nearest window of the town that faces open ground, somebody just behind its glass.
		const panes = rules.windows!.all;
		const found = panes
			.map((pane) => {
				const [ox, oz] = pane.out;
				const from: Vec3 = { x: pane.x + ox * 9, y: 0, z: pane.z + oz * 9 };
				return { pane, from };
			})
			.find(
				({ pane, from }) =>
					pane.y < 2.2 &&
					!sim.brokenPanes.some((p) => p.id === pane.id) &&
					apart(soldierAt(world, from, 0).position, from) < 0.05
			);
		expect(found).toBeDefined();
		const { pane, from } = found!;
		const yaw = Math.atan2(-pane.out[0], -pane.out[1]);
		const base = placePilot(begin(rules), rules, at(0, 0, 0), 0);
		// Its shot let go at that window, again and again.
		const aim = { x: pane.x, y: pane.y, z: pane.z };
		let run: Run = { ...base, scouts: [] };
		const beams: { pane?: string }[] = [];
		for (let n = 0; n < 40; n++) {
			const s = soldierAt(world, from, yaw, 50);
			const laser = { phase: 'aim' as const, ms: SOLDIER.laser.aimMs - 20, at: aim };
			run = { ...run, scouts: [{ ...s, soldier: { ...s.soldier!, laser } }] };
			const step = play(run, 0.1);
			beams.push(...step.steps.flatMap((x) => x.scouts?.beams ?? []));
			run = step.run;
		}
		expect(beams).toHaveLength(40);
		expect(beams[0]!.pane).toBe(pane.id);
		expect(run.broken).toContain(pane.id);
		expect(beams[1]!.pane).not.toBe(pane.id);
		expect(run.ruins).toEqual(base.ruins);
	});
});

describe('two of them with nobody about (#4119)', () => {
	it('that make for one stop do not hold each other off it', () => {
		// The furthest stop of the streets from the pilot, who stands out of sight of it.
		const stops = world.places.rounds
			.map((p, k) => ({ p, k }))
			.filter(({ p }) => p.plant === undefined && Math.hypot(p.x, p.z) < 110);
		const { p, k } = stops.reduce((a, b) =>
			apart(b.p, at(110, 0)) > apart(a.p, at(110, 0)) ? b : a
		);
		const two = [-2, 2].map((dx, i) => {
			const s = soldierAt(world, { x: p.x + dx, z: p.z }, 0, 50 + i);
			// On their feet all the while (#4163).
			return { ...s, flyMs: 1e9, mind: { ...s.mind, next: k } };
		});
		const run = { ...placePilot(begin(rules), rules, at(110, 0), EAST), scouts: two };
		const { steps } = play(run, 60);
		const seen = steps.flatMap((s) => s.run.scouts!);
		expect(seen.every((s) => s.alert.state === 'unaware')).toBe(true);
		for (const { id } of two) {
			const dwelt = seen.filter((s) => s.id === id && s.mind.dwellMs >= SOLDIER.dwellMs - 50);
			expect(new Set(dwelt.map((s) => s.mind.next)).size, `Soldier ${id}`).toBeGreaterThan(0);
		}
		for (const { run: now } of steps) {
			const [a, b] = now.scouts!;
			expect(apart(a!.position, b!.position)).toBeGreaterThan(3.5);
		}
	});
});
