// Thrown off the Cyclone (#4093), played through `stepRun`: a Scout's claw, a hard crash
// and a wheelie gone over each end in the tuck and roll, and the bike on its side.
import { describe, expect, it } from 'vitest';
import { box, type Box } from '../collision/proxy';
import { CYCLONE_FLAT_OUT, lies, type MovedCar } from '../drive';
import { STEP_MS } from '../loop';
import { startRun } from '../net/start';
import * as onFoot from '../onfoot';
import { hands, use } from '../players/hands.checks';
import {
	applyHit,
	driveOffer,
	pilotInvincible,
	stepRun,
	type Run,
	type RunInput,
	type RunRules
} from '../run';
import { CHANGE, rulesOf } from './armourSkid.checks';
import { SCOUT } from './scout';
import {
	bikeOf,
	clawing,
	EAST,
	GAS,
	OPEN,
	play,
	riding,
	ridingAt,
	standing,
	STILL,
	sunkIn,
	thrownFrom,
	thrownRules,
	wall
} from './thrown.checks';
import { townOf } from './scout.checks';

const rules = thrownRules();
const OFF = thrownRules('&thrown=off');
const speedOf = (r: Run) => Math.hypot(r.drive!.vx, r.drive!.vz);

/** Off it, rolled, up on their feet with the bike whole on its side: what every way of being thrown ends in. */
function endsWell(from: Run, seen: ReturnType<typeof play>, r: RunRules, it: string) {
	const t = thrownFrom(seen);
	expect(t, `${it}: thrown`).not.toBeNull();
	const { after, up, ms, went, at } = t!;
	expect(after[0]!.drive).toMatchObject({ out: true, thrown: true, bike: true });
	expect(up, `${it}: up again`).toBeGreaterThan(10);
	expect(ms, `${it}: before the claw's safety is over`).toBeLessThan(SCOUT.claw.invincibleMs);
	for (const [k, { run }] of after.entries())
		expect(sunkIn(run, r), `${it}: ${k} in a wall`).toBeLessThan(0.03);
	const end = after.at(-1)!.run;
	expect(end.foot!.grounded).toBe(true);
	expect(end.foot).not.toHaveProperty('tumble');
	expect(end.death.mia).toBeNull();
	const [was, bike] = [(seen[at - 1]?.run ?? from).drive!, bikeOf(end, r)!];
	expect(lies(bike.tilt), `${it}: on its side`).toBe(true);
	for (const gone of ['vx', 'vz', 'vy', 'loose', 'downs']) expect(bike).not.toHaveProperty(gone);
	expect(bike).toMatchObject({ health: was.health, dead: false });
	return { ...t!, end, bike, went };
}

describe('a Scout’s claw on the open Cyclone (#4093)', () => {
	it.each([5.5, 14, 30, CYCLONE_FLAT_OUT])(
		'at %d m/s knocks its rider off, away from it',
		(speed) => {
			for (const side of [2.4, -2.4]) {
				const from = clawing(ridingAt(rules, speed), rules, side);
				const near = play(from, 88, STILL, rules);
				// Its claw could be round again from here: it is gone.
				const seen = [...near, ...play({ ...near.at(-1)!.run, scouts: [] }, 40, STILL, rules)];
				const { at, end, dz, dx, went } = endsWell(from, seen, rules, `${speed} by ${side}`);
				expect(at, 'on the step it lands').toBe(0);
				const first = seen[0]!.run;
				expect(first.pilotHurt!.damage, 'what a claw costs').toBeCloseTo(SCOUT.claw.damage, 6);
				expect(pilotInvincible(first)).toBe(true);
				expect(end.pilotHurt!.damage, 'and no more').toBeLessThanOrEqual(SCOUT.claw.damage + 1e-6);
				// The bike's right, heading east, is -z.
				expect(dz * side, 'away from it').toBeGreaterThan(0);
				expect(dx, 'the way they were going').toBeGreaterThan(0);
				expect(went).toBeGreaterThan(2);
				expect(went).toBeLessThan(10);
			}
		}
	);

	it('goes further the faster the bike went', () => {
		const went = [6, 20, 50].map((v) => {
			const t = thrownFrom(play(clawing(ridingAt(rules, v), rules), 150, STILL, rules));
			expect(t, `${v}`).not.toBeNull();
			return t!.went;
		});
		expect(went[0]).toBeGreaterThan(2);
		expect(went[1]!).toBeGreaterThan(went[0]! + 0.7);
		expect(went[2]!).toBeGreaterThan(went[1]! + 0.7);
	});

	it('only shoves them slower than that or standing, as with ?thrown=off at any speed', () => {
		for (const [speed, r] of [
			[0, rules],
			[4, rules],
			[14, OFF]
		] as const) {
			const seen = play(clawing(ridingAt(r, speed), r), 30, STILL, r);
			expect(thrownFrom(seen), `${speed}`).toBeNull();
			const first = seen[0]!.run;
			expect(first.pilotHurt!.damage).toBeCloseTo(SCOUT.claw.damage, 6);
			expect(first.drive!.vz).toBeGreaterThan(SCOUT.claw.knock.bike - 0.1);
			expect(seen.at(-1)!.run.drive).not.toBeNull();
		}
		const faster = play(clawing(ridingAt(rules, 5.2), rules), 1, STILL, rules);
		expect(thrownFrom(faster), 'just faster').not.toBeNull();
	});

	it('is MIA the third time, as today', () => {
		const run = clawing(ridingAt(rules, 14), rules);
		const hurt = (damage: number) =>
			play({ ...run, pilotHurt: { damage, safeUntil: 0, healsAt: 1e9 } }, 1, STILL, rules);
		expect(hurt(1 / 3)[0]!.drive?.thrown, 'the second').toBe(true);
		const [step] = hurt(2 / 3);
		expect(step!.run.death.mia).not.toBeNull();
		expect(step!.drive?.thrown).toBeUndefined();
		expect(step!.run.foot).not.toHaveProperty('tumble');
		// It is the bike they were lost on.
		expect(step!.run.drive).not.toBeNull();
	});

	it('is a Scout’s alone, and never somebody’s in the armour, changing, or in the opening', () => {
		const run = ridingAt(rules, 14);
		const { x, z } = run.drive!;
		const hit = (r: Run, more: object) =>
			applyHit(
				r,
				{
					victim: { kind: 'pilot' },
					damage: 0.1,
					source: { x, y: 0, z: z - 2.4 },
					invid: 'scout',
					...more
				},
				rules
			).run;
		expect(hit(run, {}).drive, 'its claw').toBeNull();
		expect(hit(run, { light: true }).drive, 'its small pink discs').not.toBeNull();
		expect(hit(run, { invid: 'soldier' }).drive, 'a Soldier').not.toBeNull();
		let changing = stepRun(run, hands({ transform: () => true }), rules).run;
		changing = play(changing, 5, STILL, rules).at(-1)!.run;
		expect(changing.drive!.armour!.k).toBeGreaterThan(0);
		expect(hit(changing, {}).drive, 'changing').not.toBeNull();
		expect(hit({ ...run, opening: {} as never }, {}).drive, 'the opening').not.toBeNull();
	});
});

describe('riding hard into something solid (#4093)', () => {
	const into = (
		boxes: readonly Box[],
		speed: number,
		heading = EAST,
		input = STILL,
		ticks = 170
	) => {
		const r = standing(rules, boxes);
		const from = ridingAt(r, speed, heading);
		return { r, from, seen: play(from, ticks, input, r) };
	};

	it.each([17, 30, CYCLONE_FLAT_OUT])(
		'a wall at %d m/s throws them back off it, unhurt',
		(speed) => {
			const { r, from, seen } = into([wall(6)], speed, EAST, GAS);
			const { end, dx, at } = endsWell(from, seen, r, `${speed}`);
			expect(end.foot!.position.x).toBeLessThan(OPEN.x + 6);
			expect(dx, 'back off it').toBeLessThan(-1);
			expect(end.pilotHurt?.damage ?? 0).toBe(0);
			expect(pilotInvincible(seen[at]!.run), 'no safety either').toBe(false);
		}
	);

	it('not when slower, nor along it, nor with ?thrown=off', () => {
		const slow = into([wall(6)], 14);
		expect(slow.seen.some((s) => 'step' in (s.drive ?? {}) && s.drive!.step?.bump)).toBe(true);
		expect(thrownFrom(slow.seen)).toBeNull();
		// 60 degrees off head-on: it scrapes along.
		const scrape = into([wall(2, { half: 60 })], 40, EAST + Math.PI / 3, STILL, 12);
		expect(scrape.seen.some((s) => s.drive?.step?.bump)).toBe(true);
		expect(thrownFrom(scrape.seen)).toBeNull();
		expect(thrownFrom(into([wall(6)], 16.5).seen), 'just faster').not.toBeNull();
		const off = standing(OFF, [wall(6)]);
		const seen = play(ridingAt(off, 40), 100, STILL, off);
		expect(seen.some((s) => (s.drive?.step?.bump ?? 0) > 30)).toBe(true);
		expect(thrownFrom(seen)).toBeNull();
	});

	it('goes by the way it travels, not where its nose points', () => {
		const r = standing(rules, [wall(1)]);
		const run = ridingAt(r, 25);
		// Side on, sliding east into it.
		const drive = { ...run.drive!, heading: 0.35 };
		const seen = play({ ...run, drive }, 170, STILL, r);
		endsWell({ ...run, drive }, seen, r, 'broadside');
	});

	it('goes over a low thing and rolls on beyond it, where there is room', () => {
		const low = into([wall(6, { high: 1.1, thick: 0.6 })], 30);
		const { end } = endsWell(low.from, low.seen, low.r, 'a low wall');
		expect(end.foot!.position.x).toBeGreaterThan(OPEN.x + 7);
		// No room: a tall one right behind it.
		const shut = into([wall(6, { high: 1.1, thick: 0.6 }), wall(7.5)], 30);
		const back = endsWell(shut.from, shut.seen, shut.r, 'one with a wall behind');
		expect(back.end.foot!.position.x).toBeLessThan(OPEN.x + 6);
	});

	it('never leaves them up on their own bike, or on what they went over, at any angle', () => {
		const up: string[] = [];
		let thrown = 0;
		for (const high of [0.7, 1.1])
			for (const speed of [18, 30, 45])
				for (let deg = -40; deg <= 40; deg += 8) {
					const low = wall(3, { high, thick: 0.6, half: 40 });
					const { seen } = into([low], speed, EAST + (deg * Math.PI) / 180, STILL, 110);
					const t = thrownFrom(seen);
					if (!t) continue;
					thrown++;
					const top = Math.max(
						...t.after.filter((s) => s.run.foot!.grounded).map((s) => s.run.foot!.position.y)
					);
					if (top > 0.5) up.push(`${high} m at ${speed}, ${deg} degrees: ${top.toFixed(2)}`);
				}
		expect(thrown).toBeGreaterThan(40);
		expect(up).toEqual([]);
	});

	it('is a tree, a barricade and a parked car of the town’s too', () => {
		const { ground } = townOf(5, '&saddlegun=off');
		const trees = ground.standing
			.filter((s) => !s.plan && s.building === undefined && s.x1 - s.x0 < 1.5 && s.z1 - s.z0 < 1.5)
			.map((s) => ({ x: (s.x0 + s.x1) / 2, z: (s.z0 + s.z1) / 2 }));
		const barred = rulesOf(5);
		const barricades = townOf(5)
			.sim.dressing.filter((p) => p.barricade && p.y < 0.2)
			.map(({ x, z }) => ({ x, z }));
		const cars = rules.drive!.cars.filter((c) => c.seized).map(({ x, z }) => ({ x, z }));
		for (const [what, spots, r] of [
			['tree', trees, rules],
			['barricade', barricades, barred],
			['parked car', cars, rules]
		] as const) {
			let thrown = 0;
			for (const p of spots.slice(0, 14)) {
				for (const heading of [0, EAST, Math.PI, -EAST]) {
					const from = { x: p.x - Math.sin(heading) * 9, z: p.z - Math.cos(heading) * 9 };
					const run = riding(r, from.x, from.z, heading, 24);
					const seen = play(run, 170, STILL, r);
					const t = thrownFrom(seen);
					if (!t) continue;
					// What threw them is what they rode at.
					const d = seen[t.at - 1]?.run.drive;
					if (!d || Math.hypot(d.x - p.x, d.z - p.z) > 4) continue;
					thrown++;
					endsWell(run, seen, r, `${what} at ${p.x}, ${p.z} going ${heading}`);
				}
				if (thrown > 3) break;
			}
			expect(thrown, what).toBeGreaterThan(1);
		}
	});

	it('is nothing it breaks or rides over', () => {
		let broke = 0;
		for (const [, p] of [...rules.drive!.props!.entries()]
			.filter(([, p]) => p.y < 0.5)
			.slice(0, 14)) {
			const run = riding(rules, p.x - 5, p.z, EAST, 30);
			const seen = play(run, 12, STILL, rules);
			const at = seen.findIndex((s) => s.drive?.step?.smashed?.length);
			if (at < 0) continue;
			broke++;
			expect(seen[at]!.drive?.thrown, `${p.item}`).toBeUndefined();
		}
		expect(broke).toBeGreaterThan(2);
		expect(thrownFrom(into([wall(6)], 30).seen), 'as a wall does').not.toBeNull();
	});
});

describe('the roll (#4093)', () => {
	const rolling = (r = rules) => play(clawing(ridingAt(r, 25), r), 12, STILL, r).at(-1)!.run;

	it('a wheelie gone over ends in it too', () => {
		const PULL = hands({ foot: () => ({ ...onFoot.STAND_STILL, forward: -1, gas: true }) });
		const from = ridingAt(rules, 25);
		const seen = play(from, 330, (t) => (t < 100 ? PULL : STILL), rules);
		endsWell(from, seen, rules, 'a wheelie');
		const off = thrownFrom(play(ridingAt(OFF, 25), 330, (t) => (t < 100 ? PULL : STILL), OFF))!;
		expect(off.up, 'and with ?thrown=off as before: no roll').toBe(0);
	});

	it('is theirs to look round in, and nothing else, however they press', () => {
		const wild = hands({
			foot: () => ({
				forward: -1,
				right: 1,
				turn: 0.05,
				tilt: 0.01,
				sprint: true,
				jump: true,
				crouch: true
			}),
			shoot: () => true,
			exit: () => true
		});
		const from = rolling();
		const [free, held] = [play(from, 100, STILL, rules), play(from, 100, wild, rules)];
		const up = free.findIndex((s) => !s.run.foot!.tumble);
		expect(up).toBeGreaterThan(20);
		for (let t = 0; t < up; t++) {
			const [a, b] = [free[t]!, held[t]!];
			expect(b.run.foot!.position, `tick ${t}`).toEqual(a.run.foot!.position);
			expect(b.blaster?.shot).toBeUndefined();
			expect(b.foot?.jumped).toBeUndefined();
			expect(driveOffer(b.run, rules)).toBeNull();
			expect(b.foot?.footfall ?? false).toBe(false);
		}
		expect(held[4]!.run.foot!.yaw).toBeCloseTo(from.foot!.yaw + 0.25, 5);
		// Pressed only while rolling: nothing comes of it after.
		const late = play(from, 100, (t) => (t < up ? wild : STILL), rules);
		expect(late.slice(up).some((s) => s.foot?.jumped || s.blaster?.shot || s.drive)).toBe(false);
		// What they hold as it ends runs them straight out of it.
		const run = hands({ foot: () => ({ ...onFoot.STAND_STILL, forward: 1 }) });
		const out = play(from, up + 20, run, rules);
		expect(Math.hypot(out.at(-1)!.run.foot!.vx, out.at(-1)!.run.foot!.vz)).toBeGreaterThan(4);
	});

	it('ends early at a wall, and always gives them back', () => {
		// The claw from the bike's right throws them left, at a wall 2.5 m off.
		const side = box(
			{ x: OPEN.x, y: 4, z: 3 },
			{ x: 60, y: 4, z: 0.5 },
			{ x: 0, y: 0, z: 0, w: 1 }
		);
		const r = standing(rules, [side]);
		const from = clawing(ridingAt(r, 20), r);
		const seen = play(from, 150, STILL, r);
		endsWell(from, seen, r, 'by a wall');
		for (const { run } of seen) expect(run.foot!.position.z).toBeLessThan(2.5 - 0.29);
	});

	it('never takes them off an edge they would not walk off', () => {
		// The street a deck 12 m up, its edge 4 m to the bike's left.
		const deck = box(
			{ x: OPEN.x, y: 11.5, z: -46 },
			{ x: 80, y: 0.5, z: 50 },
			{ x: 0, y: 0, z: 0, w: 1 }
		);
		const r = standing(rules, [deck]);
		for (const speed of [8, 25, 50]) {
			const run = ridingAt(r, speed);
			const up = {
				...run,
				drive: { ...run.drive!, y: 12 },
				foot: { ...run.foot!, position: { x: OPEN.x, y: 12, z: 0 } }
			};
			const at = clawing(up, r);
			const from = {
				...at,
				scouts: at.scouts!.map((s) => ({ ...s, position: { ...s.position, y: 12 } }))
			};
			const seen = play(from, 150, STILL, r);
			const t = thrownFrom(seen);
			expect(t, `${speed}`).not.toBeNull();
			for (const { run: now } of t!.after) expect(now.foot!.position.y).toBeGreaterThan(11.9);
			expect(t!.after.at(-1)!.run.foot).not.toHaveProperty('tumble');
		}
	});

	it('thrown in the air they fall first and roll where they land; over three storeys it kills', () => {
		const aloft = (y: number) => {
			const run = ridingAt(rules, 20);
			const drive = { ...run.drive!, y, vy: 0, air: true as const };
			const up = clawing({ ...run, drive }, rules);
			const scouts = up.scouts!.map((s) => ({ ...s, position: { ...s.position, y } }));
			const first = play({ ...up, scouts }, 1, STILL, rules);
			// The one that did it is gone.
			return [...first, ...play({ ...first[0]!.run, scouts: [] }, 200, STILL, rules)];
		};
		const seen = aloft(5);
		const t = thrownFrom(seen)!;
		expect(t).not.toBeNull();
		const down = t.after.findIndex((s) => s.run.foot!.grounded);
		expect(down * STEP_MS).toBeGreaterThan(600);
		expect(t.after[down]!.run.foot!.tumble, 'rolls where they land').toBeDefined();
		expect(t.after.at(-1)!.run.foot).not.toHaveProperty('tumble');
		expect(t.after.at(-1)!.run.death.mia).toBeNull();
		expect(aloft(20).at(-1)!.run.death.mia).not.toBeNull();
	});

	it('never strands the bike on a roof when a crash in the air hits its edge (#4448)', () => {
		// End-to-end from the run's own start with no debug switches: jump onto a low flat roof
		// in armour, fold in the air and hit the parapet.
		const shipped = rulesOf(5);
		const foot = (over: Partial<typeof onFoot.STAND_STILL>): RunInput =>
			hands({ foot: () => ({ ...onFoot.STAND_STILL, ...over }) });
		const inputs: readonly (readonly [number, RunInput])[] = [
			[1, foot({ turn: 0.32175 })],
			[42, foot({ forward: 1 })],
			[1, foot({ turn: 0.02585 })],
			[3, foot({ forward: 1 })],
			[1, foot({ turn: 0.10106 })],
			[3, foot({ forward: 1 })],
			[1, use],
			[1, CHANGE],
			[60, STILL],
			[1, foot({ turn: -0.64829 })],
			[28, foot({ forward: 1, sprint: true })],
			[1, foot({ turn: 1.47781 })],
			[67, foot({ forward: 1, sprint: true })],
			[1, foot({ turn: -2.80012 })],
			[85, foot({ forward: 1, sprint: true })],
			[1, foot({ turn: -2.80768 })],
			[25, foot({ forward: 1, sprint: true })],
			[1, foot({ forward: 1, sprint: true, jump: true, up: true })],
			[21, foot({ forward: 1, sprint: true, up: true })],
			[6, foot({ forward: 1, sprint: true })],
			[1, CHANGE],
			[330, STILL]
		];
		let run = startRun(shipped, { from: 'deck', speed: 0, stages: [] });
		const seen: ReturnType<typeof play> = [];
		for (const [ticks, input] of inputs) {
			const batch = play(run, ticks, input, shipped);
			seen.push(...batch);
			run = batch.at(-1)!.run;
		}
		expect(
			seen.some((s) => (s.drive?.step?.bump ?? 0) >= 15),
			'hit the parapet'
		).toBe(true);
		expect(thrownFrom(seen), 'not thrown off on the roof').toBeNull();
		expect(run.drive, 'stays on the Cyclone on the roof').not.toBeNull();
		expect(run.drive!.y).toBeGreaterThan(3.5);
		expect(driveOffer(run, shipped), 'Get off stays unavailable up there').toBeNull();

		// Pitched roof chimney hit in the air: bike comes to rest on the roof, so rider stays on.
		for (const vy of [-6, 0, 2]) {
			const base = riding(rules, 182.2, -58.5, 1.77, 24.6);
			const from = { ...base, drive: { ...base.drive!, y: 7, vy, air: true as const } };
			const steps = play(from, 200, STILL, rules);
			expect(thrownFrom(steps), `vy=${vy}: not thrown`).toBeNull();
			expect(steps.at(-1)!.run.drive, `vy=${vy}: stays on the bike`).not.toBeNull();
			expect(steps.at(-1)!.run.drive!.y, `vy=${vy}: up on the roof`).toBeGreaterThan(4);
		}
	});

	it('does not throw the rider off a perched Cyclone by a Scout’s claw or a wheelie (#4448)', () => {
		// Flat roof of building [-285..-266] x [-26..-10], top at y = 4.05.
		const roofRun = (r: RunRules, speed: number) => {
			const base = riding(r, -280, -18, EAST, speed);
			return {
				...base,
				drive: { ...base.drive!, y: 4.05 },
				foot: { ...base.foot!, position: { x: -280, y: 4.05, z: -18 } }
			};
		};
		// Scout's claw on a roof hurts and shoves, never separates them from the perched bike.
		const ridingRoof = roofRun(rules, 14);
		const hit = applyHit(
			ridingRoof,
			{
				victim: { kind: 'pilot' },
				damage: 0.1,
				source: { x: -280, y: 4.05, z: -20.4 },
				invid: 'scout'
			},
			rules
		).run;
		expect(hit.drive, 'clawed on a roof: stays on the bike').not.toBeNull();
		expect(hit.pilotHurt!.damage).toBeCloseTo(0.1, 6);

		// Wheelie gone over on a roof, both with throwing on and with ?thrown=off (wipeout).
		const PULL = hands({ foot: () => ({ ...onFoot.STAND_STILL, forward: -1, gas: true }) });
		for (const [label, r] of [
			['thrown on', rules],
			['thrown off', OFF]
		] as const) {
			const base = roofRun(r, 12);
			const near = {
				...base,
				drive: { ...base.drive!, wheelie: r.drive!.tuning.wheelie!.front.over - 0.02 }
			};
			const steps = play(near, 12, PULL, r);
			expect(thrownFrom(steps), `${label}: not thrown`).toBeNull();
			expect(steps.at(-1)!.run.drive, `${label}: stays on the bike`).not.toBeNull();
		}
	});

	it('thrown in the air near a wide deck’s edge still keeps them off the drop (#4448)', () => {
		// Wide 12 m deck (no building fence), low 1.1 m parapet at z = 1.2 with the edge at z = 4:
		// the bike rests > 2 m from the edge (not perched), while a hop over the parapet goes off it.
		const deck = box(
			{ x: OPEN.x, y: 11.5, z: -46 },
			{ x: 80, y: 0.5, z: 50 },
			{ x: 0, y: 0, z: 0, w: 1 }
		);
		const parapet = box(
			{ x: OPEN.x, y: 12.55, z: 1.2 },
			{ x: 40, y: 0.55, z: 0.3 },
			{ x: 0, y: 0, z: 0, w: 1 }
		);
		const r = standing(rules, [deck, parapet]);
		const base = riding(r, OPEN.x, -3, 0, 24);
		const from = {
			...base,
			drive: { ...base.drive!, y: 12.3, vy: -1, air: true as const },
			foot: { ...base.foot!, position: { x: OPEN.x, y: 12.3, z: -3 } }
		};
		const seen = play(from, 160, STILL, r);
		expect(
			seen.some((s) => (s.drive?.step?.bump ?? 0) >= 15),
			'hit the parapet'
		).toBe(true);
		const t = thrownFrom(seen);
		expect(t, 'thrown back onto the deck, not over the edge').not.toBeNull();
		for (const { run: now } of t!.after)
			expect(now.foot!.position.y, 'never hopped over the parapet off the deck').toBeGreaterThan(
				11.9
			);
		expect(t!.after.at(-1)!.run.foot!.position.y).toBeGreaterThan(11.9);
	});

	it('with no room to come off they stay on, and it plays as today', () => {
		const open = standing(rules, [wall(4)]);
		expect(thrownFrom(play(ridingAt(open, 30), 60, STILL, open)), 'with room').not.toBeNull();
		// A slot just wider than the bike.
		const slot = [-0.78, 0.78].map((z) =>
			box({ x: OPEN.x, y: 4, z }, { x: 60, y: 4, z: 0.5 }, { x: 0, y: 0, z: 0, w: 1 })
		);
		const r = standing(rules, [...slot, wall(4)]);
		const seen = play(ridingAt(r, 30), 60, STILL, r);
		expect(seen.some((s) => (s.drive?.step?.bump ?? 0) > 20)).toBe(true);
		expect(thrownFrom(seen)).toBeNull();
		expect(seen.at(-1)!.run.drive).not.toBeNull();
	});

	it('the bike lies where it skidded, with its missiles’ reload, and is got back on', () => {
		const from = clawing(ridingAt(rules, 25), rules);
		const seen = play({ ...from, tank: { level: 7, max: 10 } }, 200, STILL, rules);
		const end = seen.at(-1)!.run;
		expect(end.tank!.level).toBeGreaterThan(6.9);
		const bike: MovedCar = bikeOf(end, rules)!;
		expect(bike.x - from.drive!.x, 'it skids on').toBeGreaterThan(3);
		// Down smoothly, one way.
		let was = -1;
		for (const { run } of seen) {
			const roll = bikeOf(run, rules)!.tilt?.roll ?? 0;
			expect(roll).toBeGreaterThanOrEqual(was - 1e-6);
			was = roll;
		}
		const beside: Run = {
			...end,
			scouts: [],
			foot: { ...end.foot!, position: { x: bike.x, y: bike.y, z: bike.z - 0.9 }, yaw: 0 }
		};
		expect(driveOffer(beside, rules)).toBe('in');
		const on = play(beside, 60, (t) => (t ? STILL : use), rules).at(-1)!.run;
		expect(on.drive!.id).toBe(bike.id);
		expect(Math.abs(on.drive!.tilt!.roll)).toBeLessThan(0.02);
		expect(speedOf(on)).toBeLessThan(1);
	});

	it('is the same every time from the same start', () => {
		const from = clawing(ridingAt(rules, 25), rules);
		const [a, b] = [play(from, 120, STILL, rules), play(from, 120, STILL, rules)];
		expect(thrownFrom(a)).not.toBeNull();
		expect(a.map((s) => s.run.foot)).toEqual(b.map((s) => s.run.foot));
	});
});
