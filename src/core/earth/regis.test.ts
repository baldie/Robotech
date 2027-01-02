// The Regis (#3916): who she takes over, what it does while she speaks through it, and when she does.
import { describe, expect, it } from 'vitest';
import { seeded } from '../breach/random';
import { STEP_MS } from '../loop';
import type { Vec3 } from '../math';
import { applyHit, type Run, type RunRules } from '../run';
import { enforcerAt } from './enforcer';
import type { Told } from './invidOrders';
import {
	busy,
	chosen,
	QUIET,
	REGIS,
	spoken,
	type Regis,
	type RegisHears,
	type RegisPace
} from './regis';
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

describe('Flowers of Life two-second stationary requirement (#4528)', () => {
	const flowers = world.layout.flowers!;
	const patch = flowers[0]!;
	const spot = (dx = 0, dz = 0, y = 0): Vec3 => ({ x: patch.x + dx, y, z: patch.z + dz });
	const outside = at(patch.x + 12, patch.z);
	const watcher = scout(1, patch.x - 12, patch.z);
	const seesAt = (p: Vec3): Scout => ({
		...watcher,
		alert: { ...watcher.alert, state: 'spotted', at: p, sees: true }
	});
	const clipOf = (s: { readonly moment: Parameters<typeof cueOf>[0]; readonly line: number }) =>
		cueOf(s.moment).lines[s.line]!.clip;
	/** Step `spoken` one tick with only `regis_flower_2` eligible (`shelter` absent and `regis_flower_3` last spoken). */
	const tickFlower = (regis: Regis, wasPos: Vec3, nowPos: Vec3, wasSeen: boolean, nowSeen = true) =>
		spoken(
			{ ...regis, speaks: null, quietMs: 0, restMs: 0, museMs: 60_000 },
			{
				was: [wasSeen ? seesAt(wasPos) : watcher],
				now: [nowSeen ? seesAt(nowPos) : watcher],
				down: [],
				ears: [nowPos],
				wasEars: [wasPos],
				wave: { ...WAVE, index: -1 },
				layout: world.layout
			}
		);
	const onlyFlower2Ready = (): Regis => ({
		...ready,
		museMs: 60_000,
		lastClip: 'regis_flower_3'
	});

	it('never triggers while passing through or creeping across Flowers of Life', () => {
		let regis = onlyFlower2Ready();
		let prev = outside;
		const clips: string[] = [];
		// Walk continuously across the patch for > 3 seconds.
		for (let t = 0; t < 220; t++) {
			const next = spot(-2.5 + t * 0.025, 0);
			const out = tickFlower(regis, prev, next, t > 0);
			for (const s of out.said) if (s.kind === 'starts') clips.push(clipOf(s));
			regis = out.regis;
			prev = next;
		}
		expect(clips).not.toContain('regis_flower_2');

		// Slow creep (0.5 mm/tick = 3 cm/s) also exceeds the stop anchor tolerance and resets.
		regis = onlyFlower2Ready();
		prev = spot(0, 0);
		for (let t = 0; t < 200; t++) {
			const next = spot((t + 1) * 0.0005, 0);
			const out = tickFlower(regis, prev, next, true);
			for (const s of out.said) if (s.kind === 'starts') clips.push(clipOf(s));
			regis = out.regis;
			prev = next;
		}
		expect(clips).not.toContain('regis_flower_2');
	});

	it('cannot trigger after stopping for exactly two seconds, and triggers strictly after two seconds', () => {
		let regis = onlyFlower2Ready();
		const here = spot(0, 0);
		// Enter on tick 0 (moved into the patch: 0 ms stationary).
		let out = tickFlower(regis, outside, here, false, true);
		expect(out.said.filter((s) => s.kind === 'starts').map(clipOf)).not.toContain('regis_flower_2');
		regis = out.regis;

		// Stand stationary for exactly 120 ticks (120 * STEP_MS = 2000.0 ms).
		for (let t = 0; t < 120; t++) {
			out = tickFlower(regis, here, here, true, true);
			expect(
				out.said.filter((s) => s.kind === 'starts').map(clipOf),
				`stationary tick ${t + 1}`
			).not.toContain('regis_flower_2');
			regis = out.regis;
		}

		// Moving on tick 121 resets the timer and prevents triggering.
		const moved = tickFlower(regis, here, spot(0.2, 0), true, true);
		expect(moved.said.filter((s) => s.kind === 'starts').map(clipOf)).not.toContain(
			'regis_flower_2'
		);

		// Staying stationary one more tick (121 ticks = 2016.67 ms > 2000 ms) allows it.
		const pastTwo = tickFlower(regis, here, here, true, true);
		expect(pastTwo.said.filter((s) => s.kind === 'starts').map(clipOf)).toContain('regis_flower_2');
	});

	it('resets when moving inside the flowers or leaving, so several shorter stops cannot trigger it', () => {
		let regis = onlyFlower2Ready();
		const clips: string[] = [];
		const record = (out: ReturnType<typeof tickFlower>) => {
			for (const s of out.said) if (s.kind === 'starts') clips.push(clipOf(s));
			regis = out.regis;
		};

		// Three 1.5 s stops separated by small movements inside the same patch.
		let here = spot(0, 0);
		record(tickFlower(regis, outside, here, false, true));
		for (let stop = 0; stop < 3; stop++) {
			for (let t = 0; t < 90; t++) record(tickFlower(regis, here, here, true, true));
			const shifted = spot((stop + 1) * 0.25, 0);
			record(tickFlower(regis, here, shifted, true, true));
			here = shifted;
		}
		expect(clips).not.toContain('regis_flower_2');

		// Two 1.5 s stops at the exact same spot separated by leaving and re-entering the patch.
		regis = onlyFlower2Ready();
		here = spot(0, 0);
		record(tickFlower(regis, outside, here, false, true));
		for (let t = 0; t < 90; t++) record(tickFlower(regis, here, here, true, true));
		record(tickFlower(regis, here, outside, true, true));
		record(tickFlower(regis, outside, here, true, true));
		for (let t = 0; t < 90; t++) record(tickFlower(regis, here, here, true, true));
		expect(clips).not.toContain('regis_flower_2');
	});

	it('requires the seen player to be the one stationary in flowers (co-op) and cancels if they move while waiting', () => {
		const otherPatch = flowers[1]!;
		const pA: Vec3 = { x: otherPatch.x, y: 0, z: otherPatch.z };
		const pB = spot(0, 0);
		let regis = onlyFlower2Ready();
		// Player A stands stationary in patch 1 (unseen) for 2.5 s while Player B is outside.
		for (let t = 0; t < 150; t++) {
			regis = spoken(
				{ ...regis, speaks: null, quietMs: 0, restMs: 0, museMs: 60_000 },
				{
					was: [watcher],
					now: [watcher],
					down: [],
					ears: [pA, outside],
					wasEars: [pA, outside],
					wave: { ...WAVE, index: -1 },
					layout: world.layout
				}
			).regis;
		}
		// Player B steps into patch 0 and is seen: Player A's stationary time must not trigger for Player B.
		const entered = spoken(
			{ ...regis, speaks: null, quietMs: 0, restMs: 0, museMs: 60_000 },
			{
				was: [watcher],
				now: [seesAt(pB)],
				down: [],
				ears: [pA, pB],
				wasEars: [pA],
				wave: { ...WAVE, index: -1 },
				layout: world.layout
			}
		);
		expect(entered.said.filter((s) => s.kind === 'starts').map(clipOf)).not.toContain(
			'regis_flower_2'
		);
		// With `wasEars` carrying only seat 0 (as `stepWorld` passes), seat 1 still tracks stationary time cleanly.
		let coop = entered.regis;
		for (let t = 0; t < 120; t++) {
			const out = spoken(
				{ ...coop, speaks: null, quietMs: 0, restMs: 0, museMs: 60_000 },
				{
					was: [seesAt(pB)],
					now: [seesAt(pB)],
					down: [],
					ears: [pA, pB],
					wasEars: [pA],
					wave: { ...WAVE, index: -1 },
					layout: world.layout
				}
			);
			expect(out.said.filter((s) => s.kind === 'starts').map(clipOf)).not.toContain(
				'regis_flower_2'
			);
			coop = out.regis;
		}
		const coopPastTwo = spoken(
			{ ...coop, speaks: null, quietMs: 0, restMs: 0, museMs: 60_000 },
			{
				was: [seesAt(pB)],
				now: [seesAt(pB)],
				down: [],
				ears: [pA, pB],
				wasEars: [pA],
				wave: { ...WAVE, index: -1 },
				layout: world.layout
			}
		);
		expect(coopPastTwo.said.filter((s) => s.kind === 'starts').map(clipOf)).toContain(
			'regis_flower_2'
		);

		// If the player moves while Regis waits for a busy host, regis_flower_2 no longer fires.
		const busySoldier = {
			...soldier(2, patch.x - 12, patch.z),
			soldier: {
				...soldier(2, patch.x - 12, patch.z).soldier!,
				point: { phase: 'raise' as const, ms: 0, at: pB }
			}
		};
		const freeSoldier = soldier(2, patch.x - 12, patch.z);
		let r2 = onlyFlower2Ready();
		for (let t = 0; t < 121; t++) {
			r2 = spoken(
				{ ...r2, speaks: null, quietMs: 0, restMs: 0, museMs: 60_000 },
				{
					was: [
						{
							...busySoldier,
							alert: { ...busySoldier.alert, state: 'spotted', at: pB, sees: true }
						}
					],
					now: [
						{
							...busySoldier,
							alert: { ...busySoldier.alert, state: 'spotted', at: pB, sees: true }
						}
					],
					down: [],
					ears: [pB],
					wasEars: [pB],
					wave: { ...WAVE, index: -1 },
					layout: world.layout
				}
			).regis;
		}
		expect(r2.waits.some((w) => w.moment === 'flowers')).toBe(true);
		const movedAway = spoken(r2, {
			was: [
				{ ...freeSoldier, alert: { ...freeSoldier.alert, state: 'spotted', at: pB, sees: true } }
			],
			now: [
				{
					...freeSoldier,
					alert: { ...freeSoldier.alert, state: 'spotted', at: spot(0.5, 0), sees: true }
				}
			],
			down: [],
			ears: [spot(0.5, 0)],
			wasEars: [pB],
			wave: { ...WAVE, index: -1 },
			layout: world.layout
		});
		expect(movedAway.said.filter((s) => s.kind === 'starts').map(clipOf)).not.toContain(
			'regis_flower_2'
		);
	});
});

describe('no consecutive Regis line repeats (#4528)', () => {
	const clipOf = (s: { readonly moment: Parameters<typeof cueOf>[0]; readonly line: number }) =>
		cueOf(s.moment).lines[s.line]!.clip;

	it('skips a repeat when the last spoken line is the only valid choice, and allows it again after another line', () => {
		const a = scout(1);
		const big = hears({ was: [a], now: [a], down: [{ at: PLAYER, kind: 'enforcer' }] });
		const first = spoken(ready, big);
		expect(first.said).toMatchObject([{ kind: 'starts', moment: 'bigDown' }]);
		expect(first.regis.lastClip).toBe('regis_loss_5');

		// Immediate second bigDown with no intervening line: skipped.
		const afterFirst: Regis = { ...first.regis, speaks: null, quietMs: 0, restMs: 0 };
		const repeat = spoken(afterFirst, big);
		expect(repeat.said).toEqual([]);

		// Same for other single-choice cues: torn, decoy, trooper.
		const tornH = hears({ was: [a], now: [a], torn: PLAYER });
		const t1 = spoken(ready, tornH);
		expect(t1.said).toMatchObject([{ kind: 'starts', moment: 'torn' }]);
		expect(spoken({ ...t1.regis, speaks: null, quietMs: 0, restMs: 0 }, tornH).said).toEqual([]);

		// Once any other line speaks, bigDown is valid again.
		const other = spoken(afterFirst, hears({ was: [a], now: [sees(a)] }));
		expect(other.said).toMatchObject([{ kind: 'starts', moment: 'spotted' }]);
		const again = spoken({ ...other.regis, speaks: null, quietMs: 0, restMs: 0 }, big);
		expect(again.said).toMatchObject([{ kind: 'starts', moment: 'bigDown' }]);
	});

	it('falls back to another waiting trigger when the highest-priority trigger would repeat lastClip', () => {
		const a = scout(1);
		// bigDown has higher priority than spotted, but regis_loss_5 was just spoken.
		const both = hears({
			was: [a],
			now: [sees(a)],
			down: [{ at: PLAYER, kind: 'enforcer' }]
		});
		const out = spoken({ ...ready, lastClip: 'regis_loss_5' }, both);
		expect(out.said).toMatchObject([{ kind: 'starts', moment: 'spotted' }]);
		expect(clipOf(out.said[0]!)).not.toBe('regis_loss_5');
	});

	it('never plays the same line twice in a row across any trigger, including after a cut or opening order', () => {
		const a = scout(1);
		// Opening SEARCH_ORDER sets lastClip to regis_lost_2; immediate 'lost' must never pick regis_lost_2.
		const lostH = hears({ was: [sees(a)], now: [a] });
		for (let seed = 1; seed <= 40; seed++) {
			const out = spoken(
				{ ...ready, lastClip: 'regis_lost_2' },
				{ ...lostH, wave: { ...WAVE, index: -1, seed } }
			);
			expect(out.said).toMatchObject([{ kind: 'starts', moment: 'lost' }]);
			expect(clipOf(out.said[0]!)).not.toBe('regis_lost_2');
		}
		// A line cut short still prevents immediate repeat.
		const cutRegis: Regis = {
			...ready,
			speaks: { who: 1, moment: 'bigDown', line: 0, at: PLAYER, ms: 100, lastsMs: 946 }
		};
		const ended = spoken(
			cutRegis,
			hears({ was: [{ ...a, knocked: { vx: 1, vz: 0, ms: 200 } }], now: [a] })
		);
		expect(ended.regis.lastClip).toBe('regis_loss_5');
		const next = spoken(
			{ ...ended.regis, quietMs: 0, restMs: 0 },
			hears({ was: [a], now: [a], down: [{ at: PLAYER, kind: 'enforcer' }] })
		);
		expect(next.said).toEqual([]);
	});
});

describe('Regis speech frequency reduction (~15%) and scripted cues (#4528)', () => {
	const BEFORE_4528: RegisPace = {
		quietMs: [25_000, 45_000],
		restMs: 10_000,
		museMs: 3000,
		firstMs: 15_000,
		goneMs: 60_000
	};

	it('reduces overall spoken line counts by approximately 15% over equivalent play sessions with zero consecutive repeats', () => {
		const a0 = scout(1, -20, 0);
		const b0 = soldier(2, -25, 5);
		const c0 = enforcer(3, -30, -5);
		const hunts = (s: Scout): Scout => ({
			...s,
			alert: { ...s.alert, state: 'heard', at: PLAYER }
		});
		const claws = (s: Scout): Scout => ({ ...s, claw: { phase: 'raise', ms: 0 } });
		const profiles = ['exploration', 'balanced', 'skirmish', 'heavy'] as const;
		const seeds = [1, 2, 3, 4, 5, 6];
		const ticks = 6 * 60 * 60; // 6 minutes per session, 24 equivalent sessions total

		let beforeTotal = 0;
		let afterTotal = 0;
		let consecutiveRepeats = 0;

		for (const profile of profiles) {
			for (const seed of seeds) {
				const rng = seeded(seed * 7919 + profiles.indexOf(profile) * 97 + 13);
				let oldR: Regis = {
					...QUIET,
					quietMs: BEFORE_4528.firstMs,
					restMs: BEFORE_4528.firstMs,
					museMs: BEFORE_4528.museMs
				};
				let newR: Regis = QUIET;
				let was = [a0, b0, c0];
				let state: 'idle' | 'search' | 'spotted' = 'idle';
				let nextStateTick = Math.floor(rng() * 60 * 15);
				let nextKillTick = Math.floor((15 + rng() * 35) * 60);
				let nextWaveTick = 60 * 90;
				let waveIdx = 0;
				let lastNewClip: string | null = null;

				for (let t = 0; t < ticks; t++) {
					if (t >= nextStateTick) {
						const r = rng();
						if (profile === 'exploration') {
							state = r < 0.45 ? 'idle' : r < 0.85 ? 'search' : 'spotted';
							nextStateTick = t + Math.floor((10 + rng() * 25) * 60);
						} else if (profile === 'balanced') {
							state = r < 0.2 ? 'idle' : r < 0.5 ? 'search' : 'spotted';
							nextStateTick = t + Math.floor((8 + rng() * 20) * 60);
						} else if (profile === 'skirmish') {
							state = r < 0.1 ? 'idle' : r < 0.35 ? 'search' : 'spotted';
							nextStateTick = t + Math.floor((5 + rng() * 14) * 60);
						} else {
							state = state === 'spotted' ? 'search' : 'spotted';
							nextStateTick = t + Math.floor((4 + rng() * 10) * 60);
						}
					}
					if (t >= nextWaveTick) {
						waveIdx++;
						nextWaveTick = t + Math.floor((75 + rng() * 30) * 60);
					}
					let down: RegisHears['down'] = [];
					if (t >= nextKillTick) {
						if (profile !== 'exploration')
							down = [{ at: PLAYER, kind: rng() < 0.2 ? 'enforcer' : 'scout' }];
						const gap =
							profile === 'heavy'
								? 8 + rng() * 12
								: profile === 'skirmish'
									? 14 + rng() * 20
									: 20 + rng() * 30;
						nextKillTick = t + Math.floor(gap * 60);
					}
					let now = [a0, b0, c0];
					if (state === 'search') now = [hunts(a0), hunts(b0), c0];
					else if (state === 'spotted')
						now = [rng() < 0.015 ? claws(sees(a0)) : sees(a0), sees(b0), c0];

					const h: RegisHears = {
						was,
						now,
						down,
						ears: [PLAYER],
						wasEars: [PLAYER],
						wave: { index: waveIdx, fighting: true, seed },
						layout: world.layout
					};
					const o = spoken(oldR, h, BEFORE_4528);
					for (const s of o.said) if (s.kind === 'starts') beforeTotal++;
					oldR = o.regis;

					const n = spoken(newR, h, REGIS);
					for (const s of n.said) {
						if (s.kind === 'starts') {
							afterTotal++;
							const clip = cueOf(s.moment).lines[s.line]!.clip;
							if (clip === lastNewClip) consecutiveRepeats++;
							lastNewClip = clip;
						}
					}
					newR = n.regis;
					was = now;
				}
			}
		}

		const reduction = (beforeTotal - afterTotal) / beforeTotal;
		expect(consecutiveRepeats).toBe(0);
		expect(reduction).toBeGreaterThanOrEqual(0.12);
		expect(reduction).toBeLessThanOrEqual(0.18);
	});

	it('preserves immediate fallen cue during normal restMs', () => {
		const a = scout(1);
		const fallen = hears({
			was: [a],
			now: [a],
			quarry: { at: PLAYER, hurt: [0.5, 1], fallen: true, alone: true, machine: () => null }
		});
		// During normal restMs she still speaks immediately when the player falls.
		expect(saidOf({ ...ready, restMs: REGIS.restMs }, fallen)).toMatchObject({
			kind: 'starts',
			moment: 'fallen'
		});
		// Only her goneMs (host shot down) silences it.
		expect(saidOf({ ...ready, restMs: REGIS.goneMs }, fallen)).toBeUndefined();
	});
});
