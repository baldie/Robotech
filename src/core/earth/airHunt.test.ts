// The Invid up after the Alpha Fighter (#4364): who takes off, what each does up there, and
// how it ends. Whole waves are airHunt.sweep.test.ts's, and a shared world net/airHunt.test.ts's.
import { describe, expect, it } from 'vitest';
import { STEP_MS } from '../loop';
import { startRun } from '../net/start';
import { hands } from '../players/hands.checks';
import { stepRun, type Run, type RunRules } from '../run';
import { end, fly, jetOf, LEVEL, phaseOf, press, rolledOut, rulesOf } from './alphaFlight.checks';
import {
	aloft,
	circling,
	cloud,
	enforcer,
	gap,
	go,
	harm,
	isUp,
	mended,
	one,
	over,
	plan,
	royal,
	rules,
	scout,
	soldier,
	straight,
	trooper,
	ups,
	weaving
} from './airHunt.checks';
import { RIDE, STILL } from './invidWaves.checks';
import { SCOUT } from './scout';

const HIGH = { x: 0, y: 160, z: -300 };

describe('with a jet up (#4364)', () => {
	it('Scouts and Shock Troopers take off after it, one after another', () => {
		const start = over(HIGH, [...cloud(6), trooper(7, { x: 60, z: -420 })]);
		const off: number[] = [];
		const run = go(start, 9, circling(200, 160), (step, t) => {
			for (const s of ups(step.run)) if (isUp(s) && !off.includes(s.id)) off.push(s.id);
			return t ? mended(step) : undefined;
		});
		expect([...off].sort()).toEqual([1, 2, 3, 4, 5, 6, 7]);
		// Not as one: some are still on their feet as the first leaves the ground.
		const first = go(start, 9, circling(200, 160), mended, (r) => ups(r).some(isUp));
		expect(ups(first).every(isUp)).toBe(false);
		// Up where it is, and quicker than any of them goes on the ground.
		const high = ups(run).filter((s) => s.position.y > 60);
		expect(high.length).toBeGreaterThanOrEqual(5);
		expect(Math.max(...high.map((s) => s.speed))).toBeGreaterThan(SCOUT.speed.chase * 4);
	}, 20_000);

	it('a Shock Trooper about to dig in stays up, and goes up', () => {
		const digs = trooper(1, { x: 60, z: -420 });
		const start = over(HIGH, [{ ...digs, trooper: { ...digs.trooper!, phase: 'dig' } }]);
		const run = go(start, 6, circling(200, 160), mended, (r) => isUp(one(r, 1)));
		expect(isUp(one(run, 1))).toBe(true);
	}, 20_000);

	it('Soldiers and Enforcers stay on the ground', () => {
		const start = over(HIGH, [
			{ ...soldier(1, { x: 0, z: -350 }), flyMs: 1 },
			{ ...enforcer(2, { x: 120, z: 0 }), flyMs: 1 }
		]);
		go(start, 15, circling(260, 120), (step) => {
			for (const s of ups(step.run)) expect(s.flight, `${s.kind}`).toBeUndefined();
			return mended(step);
		});
	}, 20_000);

	it('a Soldier points at it, and the others go by that', () => {
		const start = over({ x: 0, y: 120, z: -150 }, [
			soldier(1, { x: 0, z: -360 }),
			...[6, 13].map((id) => scout(id, { x: id * 2, z: -380 }))
		]);
		let calls = 0;
		let sent = 0;
		go(start, 6, circling(180, 120), (step) => {
			calls += step.scouts?.calls?.length ?? 0;
			if (ups(step.run).some((s) => s.told?.phase === 'go' && s.told.at.y > 60)) sent++;
			return mended(step);
		});
		expect(calls).toBeGreaterThan(0);
		expect(sent).toBeGreaterThan(0);
	}, 20_000);

	it('nobody goes up after it till its wheels leave the ground, and then they do', () => {
		const out = rolledOut(rules);
		const { x, z } = out.craft.position;
		const start = { ...out, scouts: [scout(1, { x: x + 90, z }), scout(2, { x: x - 90, z })] };
		const on = go(start, 6, undefined, (step) => {
			for (const s of ups(step.run)) expect(s.wing).toBeUndefined();
			return mended(step);
		});
		const flies = over({ x, y: 90, z: z - 60 }, on.scouts!);
		const up = go(flies, 5, circling(150, 90, 0.5, { x, z }), mended);
		expect(ups(up).every(isUp)).toBe(true);
	}, 20_000);
});

describe('in the air a Scout', () => {
	const behind = (many = 1) =>
		Array.from({ length: many }, (_, k) =>
			aloft(scout(k + 1, { x: 0, z: -420 }), { x: (k - many / 2) * 12, y: 155, z: -380 })
		);

	it('catches a jet that dawdles, and claws it', () => {
		let struck = 0;
		const run = go(over(HIGH, behind(3), 0, 60), 12, straight(0.1), (step) => {
			if (step.alphaFlight?.hurt) struck++;
		});
		expect(struck).toBeGreaterThan(0);
		expect(harm(run) > 0 || !run.alphaFlight).toBe(true);
	}, 20_000);

	it('goes after one that opens up, and is outrun', () => {
		const run = go(over(HIGH, behind(3), 0, 120), 8, straight(1));
		for (const s of ups(run)) expect(plan(s.position, { x: 0, z: -380 })).toBeGreaterThan(350);
		expect(harm(run)).toBe(0);
		expect(Math.min(...ups(run).map((s) => gap(s.position, run.craft.position)))).toBeGreaterThan(
			250
		);
	}, 20_000);

	it('shows its claw a good while before it lands', () => {
		let up = 0;
		const held: number[] = [];
		go(over(HIGH, behind(1), 0, 60), 15, straight(0.1), (step) => {
			const { claw } = one(step.run, 1);
			if (claw?.phase === 'raise') up += STEP_MS;
			if (step.alphaFlight?.hurt) held.push(up);
			if (!claw) up = 0;
			return mended(step);
		});
		expect(held.length).toBeGreaterThan(0);
		expect(Math.min(...held)).toBeGreaterThanOrEqual(SCOUT.claw.raiseMs - 2 * STEP_MS);
	}, 20_000);

	it('comes down dead when it is shot down', () => {
		const [s] = behind();
		const dead = { ...s!, health: { ...s!.health, left: 0 } };
		const run = go(over(HIGH, [dead]), 9, circling(200, 160));
		expect(one(run, 1)).toMatchObject({ fell: true });
		expect(one(run, 1).wing).toBeUndefined();
		expect(one(run, 1).position.y).toBeLessThan(8);
	}, 20_000);
});

describe('in the air a Shock Trooper', () => {
	const pair = [
		aloft(trooper(1, { x: 0, z: -420 }), { x: 90, y: 150, z: -60 }),
		aloft(trooper(2, { x: 0, z: -400 }), { x: -90, y: 170, z: 0 })
	];
	/** How much they hurt a jet flown like this in 14 s, and how many bursts they let go. */
	const fought = (pilot: Parameters<typeof go>[2]) => {
		let hurt = 0;
		let shots = 0;
		let near = Infinity;
		go(over(HIGH, pair, 0, 110), 14, pilot, (step) => {
			hurt += harm(step.run);
			shots += step.scouts?.fired?.length ?? 0;
			for (const s of ups(step.run))
				near = Math.min(near, gap(s.position, step.run.craft.position));
			return mended(step);
		});
		return { hurt, shots, near };
	};

	it('leads a jet that flies straight, and hits it', () => {
		const { hurt, shots } = fought(straight(0.45));
		expect(shots).toBeGreaterThan(3);
		expect(hurt).toBeGreaterThan(0.3);
	}, 20_000);

	it('misses far more of one that does not', () => {
		const still = fought(straight(0.45));
		const jinks = fought(weaving(0.45));
		expect(jinks.shots).toBeGreaterThan(3);
		expect(jinks.hurt).toBeLessThan(still.hurt / 2);
	}, 30_000);

	it('keeps up with it and holds off from it, where a Scout closes in', () => {
		const hovers = go(over(HIGH, pair, 0, 60), 12, circling(120, 160, 0), mended);
		for (const s of ups(hovers)) {
			expect(gap(s.position, hovers.craft.position)).toBeGreaterThan(45);
			expect(gap(s.position, hovers.craft.position)).toBeLessThan(260);
			expect(s.position.y).toBeGreaterThan(90);
		}
	}, 20_000);
});

describe('a Royal Command Battloid', () => {
	const chaser = () => aloft(royal(1, { x: 0, z: -460 }), { x: 0, y: 150, z: -430 });
	const chased = (pilot: Parameters<typeof go>[2], hue?: 'pink') => {
		let hurt = 0;
		let launched = 0;
		let far = 0;
		const from = hue ? aloft(royal(1, { x: 0, z: -460 }, hue), chaser().position) : chaser();
		const run = go(over(HIGH, [from], 0, 110), 14, pilot, (step) => {
			hurt += harm(step.run);
			launched += step.scouts?.launches?.length ?? 0;
			far = Math.max(far, gap(one(step.run, 1).position, step.run.craft.position));
			return mended(step);
		});
		return { run, hurt, launched, far };
	};

	it('chases it, and its missiles hit one that flies straight', () => {
		const { launched, hurt, far } = chased(straight(0.4));
		expect(far).toBeLessThan(420);
		expect(launched).toBeGreaterThanOrEqual(10);
		expect(hurt).toBeGreaterThan(0.5);
	}, 20_000);

	it('has most of them miss one that breaks hard', () => {
		const still = chased(straight(0.4));
		const breaks = chased(weaving(0.6, 2.2));
		expect(breaks.launched).toBeGreaterThanOrEqual(10);
		expect(breaks.hurt).toBeLessThan(still.hurt / 2);
	}, 30_000);

	it('still fires at nobody who has not fired, if it is the pink one', () => {
		const { launched, far } = chased(straight(0.4), 'pink');
		expect(launched).toBe(0);
		expect(far).toBeLessThan(420);
	}, 20_000);
});

describe('the Enforcer', () => {
	it('follows a jet that drifts low over it, and burns it, after its warning', () => {
		const e = enforcer(1, { x: 120, z: 0 });
		const from = { x: e.position.x + 30, y: 32, z: e.position.z + 30 };
		let lit = -1;
		let burnt = -1;
		go(over(from, [e], 0, 0), 14, undefined, (step, t) => {
			if (lit < 0 && step.scouts?.heavy?.lit) lit = t;
			if (burnt < 0 && harm(step.run) > 0) burnt = t;
			// Slowly along from the first light on: where it was then is no good.
			const on = lit < 0 ? 0 : ((t - lit) * 14) / 60;
			return over({ ...from, z: from.z - on }, step.run.scouts!, 0, 0);
		});
		expect(lit).toBeGreaterThanOrEqual(0);
		expect(burnt - lit).toBeGreaterThan(100);
	}, 20_000);

	it('sees one from far off, and never catches it going over at speed', () => {
		// It faces the way the jet comes from.
		const e = { ...enforcer(1, { x: 120, z: 0 }), heading: Math.PI };
		const start = over({ x: 120, y: 45, z: -400 }, [e], 0, 150);
		let hurt = 0;
		let seen = 0;
		go(start, 7, straight(0.7), (step) => {
			hurt += harm(step.run);
			const { alert, position } = one(step.run, 1);
			if (alert.sees) seen = Math.max(seen, gap(position, step.run.craft.position));
			return mended(step);
		});
		expect(seen).toBeGreaterThan(200);
		expect(hurt).toBe(0);
	}, 20_000);
});

describe('when it lands', () => {
	/** The jet stood on the sand and shut down, its pilot put `hid` away, as far as the Invid saw no more. */
	const landed = (run: Run, at: { x: number; z: number }, hid: { x: number; z: number }): Run => {
		const stood = { ...run.craft, position: { x: at.x, y: 2.55, z: at.z }, speed: 0 };
		const jet = { ...jetOf(run)!, position: stood.position };
		const down: Run = {
			...run,
			craft: stood,
			craftBefore: stood,
			wheels: rolledOut(rules).wheels ?? null,
			alphaFlight: { phase: 'wheels' },
			alphaHangar: { ...run.alphaHangar!, jet }
		};
		const out = end(down, fly(down, rules, 300, press()));
		expect(out.foot, 'the pilot got out').toBeTruthy();
		const foot = { ...out.foot!, position: { x: hid.x, y: 0, z: hid.z } };
		return { ...out, foot, footBefore: foot };
	};

	it('they come down where they last had it and search there, and not where the pilot went', () => {
		const all = [
			...cloud(4).map((s, k) => aloft(s, { x: k * 14 - 20, y: 130, z: -380 })),
			aloft(trooper(9, { x: 60, z: -420 }), { x: 60, y: 140, z: -380 })
		];
		const up = go(over({ x: 20, y: 90, z: -400 }, all, 0, 60), 2, circling(60, 90, 0), mended);
		const at = { x: 20, z: -430 };
		const hid = { x: 20, z: 480 };
		let run = landed(up, at, hid);
		const looked = new Set<number>();
		run = go(run, 14, undefined, ({ run: now }) => {
			for (const s of ups(now)) {
				if (isUp(s) || s.wing || s.alert.state === 'unaware') continue;
				// Where they make for is where they had the jet.
				expect(plan(s.alert.at!, at), `${s.id}`).toBeLessThan(15);
				if (plan(s.position, at) < 45) looked.add(s.id);
			}
		});
		expect([...looked].sort()).toEqual([1, 2, 3, 4, 9]);
		for (const s of ups(run)) {
			expect(s.wing, `${s.id} is down`).toBeUndefined();
			expect(isUp(s), `${s.id} is down`).toBe(false);
			expect(s.position.y).toBeLessThan(3);
		}
		// On the ground each is as slow as it ever was.
		go(run, 5, undefined, ({ run: now }) => {
			for (const s of ups(now)) if (!s.kind) expect(s.speed).toBeLessThan(SCOUT.sand + 0.01);
		});
	}, 30_000);

	it('a whole crowd of them gets its feet down, none holding another off it', () => {
		const all = Array.from({ length: 14 }, (_, k) =>
			aloft((k % 5 ? scout : trooper)(k + 1, { x: k * 9 - 60, z: -430 }), {
				x: (k % 4) * 16 - 24,
				y: 120 + k * 5,
				z: -400 + Math.floor(k / 4) * 16
			})
		);
		const up = go(over({ x: 20, y: 90, z: -400 }, all, 0, 60), 1, circling(60, 90, 0), mended);
		const run = go(landed(up, { x: 20, z: -430 }, { x: 20, z: 480 }), 16);
		expect(ups(run)).toHaveLength(14);
		for (const s of ups(run)) expect(isUp(s) || !!s.wing, `${s.id} at ${s.position.y}`).toBe(false);
	}, 30_000);

	it('go back up after one that takes off again, as fast as ever', () => {
		const all = cloud(3).map((s, k) => aloft(s, { x: k * 14, y: 130, z: -380 }));
		const up = over({ x: 20, y: 90, z: -400 }, all, 0, 60);
		const run = go(landed(up, { x: 20, z: -430 }, { x: 20, z: 480 }), 10);
		const again = go(over(HIGH, run.scouts!), 7, circling(200, 160), mended);
		expect(ups(again).filter(isUp).length).toBe(3);
		for (const s of ups(again)) expect(s.speed).toBeGreaterThan(SCOUT.speed.chase * 3);
	}, 30_000);
});

describe('hiding up there', () => {
	it('a Scout that lost it goes to where it last had it, not to where it is', () => {
		const s = aloft(scout(1, { x: 0, z: -430 }), { x: 0, y: 60, z: -300 });
		const seen = { x: 0, y: 60, z: -180 };
		const spotted = {
			...s,
			alert: { ...s.alert, state: 'heard' as const, at: seen },
			mind: { ...s.mind }
		};
		// The ground itself between them: the jet is down behind the far side of town.
		const start = over({ x: 0, y: 7, z: 420 }, [spotted], Math.PI / 2, 40);
		const held = start.craft;
		const run = go(start, 2.5, undefined, (step) => ({
			...step.run,
			craft: held,
			craftBefore: held,
			alphaFlight: { phase: 'fly' as const }
		}));
		expect(gap(one(run, 1).position, seen)).toBeLessThan(90);
	}, 20_000);
});

describe('with no jet up', () => {
	/** `run` on its own for `seconds` by `r`: everything about the Invid, twice a second. */
	const told = (
		r: RunRules,
		run: Run,
		seconds: number,
		hand = (t: number) => (t % 500 < 200 ? RIDE : STILL)
	) => {
		const out: string[] = [];
		for (let t = 0; t < seconds * 60; t++) {
			({ run } = stepRun(run, hand(t), r));
			if (t % 30 === 0) out.push(JSON.stringify([run.scouts, run.discs, run.swarm]));
		}
		return out;
	};
	/** The same rules, with nothing in them that could send anybody up. */
	const grounded = (r: RunRules): RunRules => {
		const { air: _, ...rest } = r.alphaHangar!;
		void _;
		return { ...r, alphaHangar: rest as NonNullable<RunRules['alphaHangar']> };
	};

	it('nothing about the Invid has changed: they do to the last digit what they did without this', () => {
		const kinds = new Set<string>();
		for (const wave of [5, 8]) {
			const waves = rulesOf(5, `&alphahives=on&at=chase&wave=${wave}`);
			expect(waves.alphaHangar!.air, 'the switch brings it').toBeDefined();
			const start = startRun(waves, { from: 'deck', speed: 0, stages: [] });
			expect(start.alphaFlight).toBeUndefined();
			for (const s of start.scouts!) kinds.add(s.kind ?? 'scout');
			expect(told(waves, start, 40)).toEqual(told(grounded(waves), start, 40));
		}
		expect([...kinds].sort()).toEqual(['royalCommand', 'scout', 'shockTrooper', 'soldier']);
	}, 60_000);

	it('nor with it on its wheels, its engine running, where one in the air changes everything', () => {
		const out = rolledOut(rules);
		const { x, z } = out.craft.position;
		const start: Run = {
			...out,
			scouts: [
				scout(1, { x: x + 60, z }),
				trooper(2, { x: x - 60, z }),
				soldier(3, { x, z: z + 50 }),
				enforcer(4, { x: 120, z: 0 }),
				royal(5, { x, z: z - 90 })
			]
		};
		expect(phaseOf(start)).toBe('wheels');
		// Its throttle shut it stays where it is, till they have it off its pilot.
		const shut = () => hands({ intent: () => LEVEL });
		expect(phaseOf(end(start, fly(start, rules, 3000)))).toBe('wheels');
		expect(told(rules, start, 12, shut)).toEqual(told(grounded(rules), start, 12, shut));
		const up = over(HIGH, start.scouts!);
		expect(told(rules, up, 3)).not.toEqual(told(grounded(rules), up, 3));
	}, 60_000);

	it('and only the switch brings any of it', () => {
		expect(rulesOf(5, '').alphaHangar).toBeFalsy();
		expect(rules.alphaHangar!.air).toBeDefined();
	});
});
