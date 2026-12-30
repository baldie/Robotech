// The Regis (#3916): who she takes over, what it does while she speaks through it, and when she does.
import { describe, expect, it } from 'vitest';
import { seeded } from '../breach/random';
import { STEP_MS } from '../loop';
import type { Vec3 } from '../math';
import { applyHit, type Run, type RunRules } from '../run';
import { enforcerAt } from './enforcer';
import type { Told } from './invidOrders';
import { busy, chosen, QUIET, REGIS, spoken, type Regis, type RegisHears } from './regis';
import { handRules, play, stageOf, start, world } from './regis.checks';
import { cueOf } from './regisLines';
import { royalAt } from './royal';
import { scoutAt, scoutUp, type Scout } from './scout';
import { apart, at } from './scout.checks';
import { soldierAt } from './soldier';
import { trooperAt } from './trooper';

const PLAYER = at(0, 0);
const DOWN = [{ at: PLAYER, kind: 'scout' }] as const;
const scout = (id: number, x = -20, z = 0) => scoutAt(world, { x, z }, 0, id);
const soldier = (id: number, x = -20, z = 0) => soldierAt(world, { x, z }, 0, id);
const enforcer = (id: number, x = -30, z = 0) => enforcerAt(world, { x, z }, 0, id);
const trooper = (id: number, x = -20, z = 0): Scout => {
	const s = trooperAt(world, { x, z }, 0, id, true);
	return { ...s, trooper: { ...s.trooper!, phase: 'up' } };
};
const royal = (id: number, hue: 'pink' | 'green') =>
	royalAt(world, { x: -20, z: 6 }, 0, id, 0, hue);
const kindOf = (s: Scout | null) => (s ? (s.kind ?? 'scout') : 'nobody');

/** Who she takes of `invid`, by kind, in 1000 goes. */
function tally(invid: readonly Scout[], ears: readonly Vec3[] = [PLAYER]) {
	const rnd = seeded(7);
	const out: Record<string, number> = {};
	for (let k = 0; k < 1000; k++) {
		const who = kindOf(chosen({ sort: rnd(), which: rnd() }, invid, ears));
		out[who] = (out[who] ?? 0) + 1;
	}
	return out;
}

describe('who the Regis takes over (#3916)', () => {
	it('is a Soldier most of the time there is one, and now and then something bigger', () => {
		const got = tally([scout(1), trooper(2), soldier(3), enforcer(4), scout(5)]);
		expect(Object.keys(got).sort()).toEqual(['enforcer', 'shockTrooper', 'soldier']);
		expect(got['soldier']).toBeGreaterThan(780);
		expect(got['soldier']).toBeLessThan(920);
		expect(tally([scout(1), soldier(2)])).toEqual({ soldier: 1000 });
	});

	it('is a Scout only with nothing bigger there', () => {
		expect(tally([scout(1), scout(2, -24)])).toEqual({ scout: 1000 });
		expect(tally([scout(1), trooper(2)])).toEqual({ shockTrooper: 1000 });
		expect(tally([scout(1), enforcer(2)])).toEqual({ enforcer: 1000 });
		// One in the middle of something she waits for, and takes no Scout meanwhile.
		const calls = soldier(2);
		const point = { phase: 'raise', ms: 0, at: PLAYER } as const;
		const raised = { ...calls, soldier: { ...calls.soldier!, point } };
		expect(tally([scout(1), raised])).toEqual({ nobody: 1000 });
	});

	it('is never a Royal Command Battloid, even with nobody else there', () => {
		expect(tally([royal(1, 'pink'), royal(2, 'green')])).toEqual({ nobody: 1000 });
		expect(tally([royal(1, 'pink'), scout(2), royal(3, 'green')])).toEqual({ scout: 1000 });
	});

	it('is one near enough to any player to be heard', () => {
		const far = -REGIS.reach - 5;
		expect(tally([scout(1), soldier(2, far)])).toEqual({ scout: 1000 });
		expect(tally([scout(1, far)])).toEqual({ nobody: 1000 });
		expect(tally([scout(1), soldier(2, far)], [PLAYER, at(far, 10)])).toEqual({ soldier: 1000 });
	});

	it('is never one in the middle of something', () => {
		const [s, big, dug, giant] = [scout(1), soldier(2), trooper(3), enforcer(4)];
		for (const free of [s, big, dug, giant]) expect(busy(free), kindOf(free)).toBe(false);
		const aims = { phase: 'aim', ms: 0, at: PLAYER } as const;
		const fired = (ms: number) => ({ phase: 'rest', ms, at: PLAYER }) as const;
		const rests = { ...big, soldier: { ...big.soldier!, laser: fired(900) } };
		expect(busy(rests), 'its laser arm down again').toBe(false);
		const all: Record<string, Scout> = {
			'a claw up': { ...s, claw: { phase: 'raise', ms: 0 } },
			'at a window': { ...s, mind: { ...s.mind, peek: 0 } },
			'thrown off its feet': { ...s, knocked: { vx: 1, vz: 0, ms: 500 } },
			down: { ...s, health: { ...s.health, left: 0 } },
			'a laser aimed': { ...big, soldier: { ...big.soldier!, laser: aims } },
			'its laser just fired': { ...big, soldier: { ...big.soldier!, laser: fired(100) } },
			'its discs growing': { ...s, discs: { gun: { heldMs: 10, gone: 0 }, restMs: 0 } },
			'under the ground': trooperAt(world, { x: -20, z: 0 }, 0, 3),
			'its guns lit': { ...dug, trooper: { ...dug.trooper!, gun: { heldMs: 10, gone: 0 } } },
			'its lights on': { ...giant, enforcer: { ...giant.enforcer!, phase: 'lights' } }
		};
		for (const [what, one] of Object.entries(all)) expect(busy(one), what).toBe(true);
	});
});

const rules = handRules();
const line = (run: Run) => {
	expect(run.regis?.speaks, 'she speaks').toBeTruthy();
	return run.regis!.speaks!;
};
/** One of them `off` up the street, the Regis just come into it. */
const held = (who: Parameters<typeof stageOf>[0], off = 25): Run => {
	const run = start(rules, [stageOf(who, off)]);
	line(run);
	return run;
};
const it0 = (run: Run) => run.scouts![0]!;

describe('the one she is in (#3916)', () => {
	it.each(['soldier', 'trooper', 'enforcer', 'scout'] as const)(
		'a %s stands where it is till the line is over, does nothing else, and then carries on',
		(who) => {
			// A Soldier with nobody to send stands and looks, but from this far off it comes on.
			const begun = held(who, who === 'soldier' ? 50 : 25);
			const { lastsMs } = line(begun);
			const ticks = Math.ceil(lastsMs / STEP_MS - 1e-6);
			const first = it0(begun);
			const { run, said } = play(rules, begun, ticks, (step, t) => {
				const now = it0(step.run);
				expect(now.position, `tick ${t}`).toEqual(first.position);
				expect(now.speed).toBe(0);
				expect(now.alert.state).toBe('spotted');
				expect([step.scouts?.beams, step.scouts?.fired, step.scouts?.heavy?.lit]).toEqual([
					undefined,
					undefined,
					undefined
				]);
				if (t < ticks - 1) expect(line(step.run).ms).toBeCloseTo((t + 1) * STEP_MS, 3);
			});
			expect(said).toEqual([
				expect.objectContaining({ kind: 'over', who: first.id, tick: ticks - 1 })
			]);
			expect(run.regis!.speaks).toBeNull();
			// It had somebody in sight, and is after them again.
			let does = false;
			play(rules, run, 240, ({ run: r, scouts }) => {
				const s = it0(r);
				does ||=
					s.speed > 0 || !!scouts?.beams || !!scouts?.heavy || !!s.soldier?.laser || !!s.claw;
				does ||= (s.trooper?.gun.heldMs ?? null) !== null;
			});
			expect(does, 'carries on').toBe(true);
		}
	);

	it('turns to whoever she speaks of', () => {
		const begun = held('soldier');
		const back = { ...it0(begun), heading: -Math.PI / 2 };
		const { run } = play(rules, { ...begun, scouts: [back] }, 120);
		const { heading, position: p } = it0(run);
		expect(Math.sin(heading) * -p.x + Math.cos(heading) * -p.z).toBeGreaterThan(0.99 * -p.x);
	});

	it.each([
		['shot down', 'down'],
		['thrown off its feet', 'thrown']
	] as const)('%s, the line stops at once, and the event says so', (_, why) => {
		const begun = play(rules, held('scout'), 30).run;
		const { id } = it0(begun);
		const hit =
			why === 'down'
				? applyHit(begun, { victim: { kind: 'scout', id }, damage: 99 }, rules).run
				: { ...begun, scouts: [{ ...it0(begun), knocked: { vx: 2, vz: 0, ms: 400 } }] };
		const { run, said } = play(rules, hit, 1);
		expect(said).toEqual([
			expect.objectContaining({ kind: 'cut', why, who: id, what: 'scout', tick: 0 })
		]);
		expect(run.regis!.speaks).toBeNull();
		// Destroyed, she is gone longer than after any line.
		if (why === 'down') expect(run.regis!.quietMs).toBeGreaterThan(REGIS.quietMs[1]);
		else expect(run.regis!.quietMs).toBeLessThanOrEqual(REGIS.quietMs[1]);
	});

	it('is not shoved along by the others, and a Soldier’s Scouts keep the orders they have', () => {
		const begun = held('soldier');
		const chief = it0(begun);
		const told: Told = { by: chief.id, rank: 1, phase: 'go', ms: 0, at: at(40, 0), leave: [] };
		const { x, z } = chief.position;
		const by = { ...scout(2, x + 1, z), told };
		const { run } = play(rules, { ...begun, scouts: [chief, by] }, 90, ({ run: r }) => {
			expect(it0(r).position).toEqual(chief.position);
			expect(r.scouts![1]!.told).toMatchObject({ by: chief.id, phase: 'go' });
		});
		expect(apart(run.scouts![1]!.position, chief.position)).toBeGreaterThan(2);
		expect(run.regis!.speaks).not.toBeNull();
	});
});

const WAVE = { index: 0, fighting: true, seed: 11 };
const hears = (more: Partial<RegisHears> = {}): RegisHears => ({
	was: [],
	now: [],
	down: [],
	ears: [PLAYER],
	wave: { ...WAVE, index: -1 },
	...more
});
const sees = (s: Scout): Scout => ({
	...s,
	alert: { ...s.alert, state: 'spotted', at: PLAYER, sees: true }
});
/** Her with nothing to keep her from speaking. */
const ready: Regis = { ...QUIET, quietMs: 0, restMs: 0 };
const saidOf = (regis: Regis, of: RegisHears) => spoken(regis, of).said[0];

describe('when she speaks (#3916)', () => {
	it('is as somebody is spotted, or lost, or one of hers goes down', () => {
		const [a, b] = [scout(1), scout(2, -26)];
		const cases = {
			spotted: hears({ was: [a, b], now: [sees(a), b] }),
			lost: hears({ was: [sees(a), b], now: [a, b] }),
			down: hears({ was: [a, b], now: [a, b], down: [{ at: at(-26, 0), kind: 'scout' }] })
		};
		for (const [moment, of] of Object.entries(cases))
			expect(saidOf(ready, of), moment).toMatchObject({ kind: 'starts', moment });
		// Another has them already, or still: that is no news.
		for (const of of [
			hears({ was: [a, sees(b)], now: [sees(a), sees(b)] }),
			hears({ was: [sees(a), sees(b)], now: [a, sees(b)] }),
			hears({ was: [a, b], now: [a, b] })
		])
			expect(saidOf(ready, of)).toBeUndefined();
	});

	it('is of a new wave once one of it is near enough, and not again', () => {
		const far = [scout(1, -200)];
		const near = [scout(1)];
		let regis: Regis = ready;
		const step = (now: readonly Scout[]) => {
			const out = spoken(regis, hears({ was: now, now, wave: WAVE }));
			regis = out.regis;
			return out.said.find((x) => x.moment === 'wave');
		};
		for (let t = 0; t < 600; t++) expect(step(far)).toBeUndefined();
		expect(step(near)).toMatchObject({ kind: 'starts', moment: 'wave' });
		regis = { ...regis, speaks: null, quietMs: 0, restMs: 0 };
		for (let t = 0; t < 600; t++) expect(step(near)).toBeUndefined();
		// One that comes while she speaks waits its turn.
		const of = hears({ was: near, now: near, down: DOWN });
		const speaks = spoken(ready, of).regis;
		expect(speaks.speaks).toMatchObject({ moment: 'down' });
		const next = spoken(speaks, hears({ was: near, now: near, wave: WAVE })).regis;
		expect(next.waits).toEqual([expect.objectContaining({ moment: 'wave' })]);
	});

	it('is not in her quiet spell, and what happened then goes unsaid', () => {
		const [a] = [scout(1)];
		const news = hears({ was: [a], now: [sees(a)] });
		const quiet = spoken({ ...ready, quietMs: 100, restMs: 100 }, news);
		expect(quiet.said).toEqual([]);
		let { regis } = quiet;
		for (let t = 0; t < 60; t++) {
			const out = spoken(regis, hears({ was: [sees(a)], now: [sees(a)] }));
			expect(out.said).toEqual([]);
			({ regis } = out);
		}
		expect(regis.quietMs).toBe(0);
		expect(saidOf(regis, news)).toBeDefined();
		// Of nothing urgent, till all her quiet is over.
		const falls = hears({ was: [a], now: [a], down: DOWN });
		expect(saidOf({ ...ready, quietMs: 100 }, falls)).toBeUndefined();
		expect(saidOf({ ...ready, quietMs: 100 }, news)).toMatchObject({ moment: 'spotted' });
	});

	it('waits a moment for a Soldier that is busy, then lets it go', () => {
		const calls = soldier(1);
		const point = { phase: 'raise', ms: 0, at: PLAYER } as const;
		const raised = { ...calls, soldier: { ...calls.soldier!, point } };
		const seen = spoken(ready, hears({ was: [raised], now: [sees(raised)] })).regis;
		const on = (now: Scout, ms: number) => {
			let regis = seen;
			for (let t = 0; t * STEP_MS < ms; t++)
				({ regis } = spoken(regis, hears({ was: [sees(now)], now: [sees(now)] })));
			return saidOf(regis, hears({ was: [sees(calls)], now: [sees(calls)] }));
		};
		expect(on(raised, 1500)).toMatchObject({ kind: 'starts', what: 'soldier' });
		expect(on(raised, cueOf('spotted').freshMs + 100)).toBeUndefined();
	});

	it('says no line again till the others for its moment have been, and holds it as long as it is', () => {
		const a = scout(1);
		const { lines } = cueOf('down');
		let regis: Regis = ready;
		const said: number[] = [];
		for (let k = 0; k < 15 * lines.length; k++) {
			const out = spoken(regis, hears({ was: [a], now: [a], down: DOWN }));
			expect(out.said).toMatchObject([{ kind: 'starts' }]);
			const { line: one, lastsMs } = out.regis.speaks!;
			expect(one).not.toBe(said.at(-1));
			expect(lastsMs).toBe(lines[one]!.ms);
			said.push(one);
			regis = { ...out.regis, speaks: null, quietMs: 0, restMs: 0 };
		}
		for (let k = 0; k < said.length; k += lines.length)
			expect(new Set(said.slice(k, k + lines.length)).size).toBe(lines.length);
	});

	it('cuts a calm line short for an urgent one, through the same Invid, and never the reverse', () => {
		const [a, b] = [scout(1), scout(2, -26)];
		const mid = (moment: 'idle' | 'attack' | 'spotted'): Regis => ({
			...ready,
			speaks: { who: 2, moment, line: 0, at: null, ms: 500, lastsMs: 2000 }
		});
		const news = hears({ was: [a, b], now: [sees(a), b] });
		const { said, regis } = spoken(mid('idle'), news);
		expect(said).toMatchObject([
			{ kind: 'cut', why: 'urgent', moment: 'idle', who: 2 },
			{ kind: 'starts', moment: 'spotted', who: 2 }
		]);
		expect(regis.speaks).toMatchObject({ moment: 'spotted', ms: 0 });
		// With nobody free to say it, what she was saying goes on.
		const point = { phase: 'raise', ms: 0, at: PLAYER } as const;
		const big = soldier(3);
		const calls = { ...big, soldier: { ...big.soldier!, point } };
		const only = { ...sees(calls), id: 2 };
		expect(spoken(mid('idle'), hears({ was: [calls], now: [only] })).said).toEqual([
			expect.objectContaining({ kind: 'cut', why: 'gone' })
		]);
		expect(spoken(mid('attack'), news).said).toEqual([]);
		const calm = hears({ was: [a, b], now: [a, b], down: DOWN });
		for (const m of ['idle', 'spotted'] as const) expect(spoken(mid(m), calm).said).toEqual([]);
	});
});

/** A town of every kind, one losing and finding the player over and over: what she says, and that the rules hold. */
function busyTown(r: RunRules, ticks: number) {
	const begun = start(r, [stageOf('scout')]);
	const crowd = [
		scout(1, -30, 4),
		soldier(2, -34, -4),
		scout(3, -44, 5),
		enforcer(4, -56),
		scout(5, -38, 0)
	];
	return play(r, { ...begun, regis: ready, scouts: crowd }, ticks, ({ run }, t) => {
		const speaks = run.regis?.speaks;
		if (speaks) expect(run.scouts!.find((s) => s.id === speaks.who)?.kind).not.toBe('royalCommand');
		if (t % 400) return undefined;
		// They lose whoever they had.
		const blind = (s: Scout): Scout => ({
			...s,
			alert: { ...s.alert, state: 'unaware', at: null }
		});
		return { ...run, scouts: run.scouts!.map((s) => (scoutUp(s) ? blind(s) : s)) };
	});
}

it('she is in one at a time, with a quiet spell between, and the same seed and inputs go the same (#3916)', () => {
	const ticks = 60 * 100;
	const got = busyTown(rules, ticks);
	const starts = got.said.filter((s) => s.kind === 'starts');
	expect(starts.length).toBeGreaterThanOrEqual(2);
	got.said.forEach((s, k) => {
		const before = got.said[k - 1];
		// A start, its end, and nothing in between.
		if (k % 2) expect([s.who, s.line]).toEqual([before!.who, before!.line]);
		expect(s.kind === 'starts').toBe(k % 2 === 0);
		if (!before || k % 2) return;
		const quiet = (s.tick - before.tick) * STEP_MS;
		const { tone } = cueOf(s.moment);
		if (before.kind === 'cut' && before.why === 'urgent')
			expect([quiet, tone]).toEqual([0, 'urgent']);
		else expect(quiet).toBeGreaterThan(tone === 'urgent' ? REGIS.restMs - 1 : REGIS.quietMs[0]);
	});
	const again = busyTown(rules, ticks);
	expect(again.said).toEqual(got.said);
	expect(JSON.stringify(again.run.regis)).toBe(JSON.stringify(got.run.regis));
});
