// What the Invid do about what they notice (#4059), in the real Earth town with nobody about.
import { describe, expect, it } from 'vitest';
import { COLONY_CODE } from '../../../src/core/earth/colony';
import { withCuriosity } from '../../../src/core/earth/colony/attend';
import { CURIOUS_REFERENCE } from '../../../src/core/earth/colony/curiosity';
import { box } from '../../../src/core/collision/proxy';
import { LAYER } from '../../../src/core/world/layers';
import { placePilot } from '../../../src/core/onfoot/placePilot';
import type { Run, RunRules, RunStep } from '../../../src/core/run';
import type { Scout } from '../../../src/core/earth/scout';
import {
	beginScene,
	playOn,
	playScene,
	SCENES,
	STREET,
	tableOf,
	tallyOf,
	type CuriousScene
} from './colony.curious';
import { injected, playOn as play, shots } from './colony.inject';
import { beginRun, make, rulesFor } from './runner';
import { PLACEHOLDERS } from './v2/colony.scene';
import { worldOf } from './v2/unobserved';

const plain = (v: unknown) => JSON.parse(JSON.stringify(v)) as unknown;
const last = (steps: readonly RunStep[]): Run => steps.at(-1)!.run;
const one = (steps: readonly RunStep[], id = 1): Scout[] =>
	steps.map(({ run }) => run.scouts!.find((s) => s.id === id)!);
const off = (s: Scout, x = STREET.x, z = 0) => Math.hypot(s.position.x - x, s.position.z - z);
const without = <K extends string>(s: Scout, ...keys: K[]) =>
	Object.fromEntries(Object.entries(s).filter(([k]) => !(keys as string[]).includes(k)));
const evidenceOf = (steps: readonly RunStep[]) => steps.map(({ run }) => run.colony!.sealed);

const smoke = playScene(SCENES.smoke);

/** Nothing that leads, chases, strikes or commands was touched by any of it. */
function harmless(steps: readonly RunStep[]) {
	for (const { run, scouts, orders } of steps) {
		for (const s of run.scouts!) {
			expect(s.alert).toMatchObject({ state: 'unaware', at: null });
			expect([s.claw, s.told, s.discs, s.soldier?.point, s.soldier?.laser]).toEqual([
				null,
				...[undefined, undefined],
				...(s.soldier ? [null, null] : [undefined, undefined])
			]);
		}
		expect([scouts?.spotted, scouts?.calls, orders]).toEqual([undefined, undefined, undefined]);
	}
}

describe('smoke down the street', () => {
	it('gets a look, then a visit, then no more, however long it hangs', () => {
		const t = tallyOf(smoke, 1);
		expect(t.chose).toMatchObject({ glance: 1, inspect: 1, withdraw: 0 });
		expect(t.ended).toEqual({ done: 2 });
		const me = one(smoke);
		expect(Math.min(...me.map((s) => off(s)))).toBeLessThan(7);
		// The smoke is there still, in plain view, and it is about its rounds again.
		const done = smoke.findIndex(
			(s) => s.curious?.[0]?.ended && !s.run.scouts![0]!.attention?.focus
		);
		expect(done).toBeGreaterThan(0);
		expect(last(smoke).colony!.patches).toHaveLength(1);
		expect(me.slice(done + 1).every((s) => !s.attention?.focus)).toBe(true);
		expect(off(me.at(-1)!)).toBeGreaterThan(15);
		harmless(smoke);
	});

	it('is noticed on the next tick and not before, and says what it could have done', () => {
		const first = smoke.findIndex((s) => s.curious?.[0]?.focus);
		// Sealed at the end of the step of ledger tick 5, which is the fifth.
		expect(first).toBe(5);
		const [told] = smoke[first]!.curious!;
		expect(told).toMatchObject({ chose: 'glance', by: 'direct', doing: 'glance', hold: null });
		expect(told!.options!.map((o) => [o.does, o.feasible])).toEqual([
			...[['carry on', true] as const, ['glance', true] as const],
			...[['inspect', true] as const, ['withdraw', false] as const]
		]);
		const walk = smoke.filter((s) => s.curious?.[0]?.doing === 'inspect' && s.curious[0].executed);
		const went = walk.reduce((n, s) => n + Math.hypot(...Object.values(s.curious![0]!.moved)), 0);
		expect(went).toBeGreaterThan(18);
	});

	it('is the very same with the missing player anywhere else', () => {
		const other = playScene(SCENES.smoke, {
			...{ table: CURIOUS_REFERENCE, placeholder: PLACEHOLDERS[1] }
		});
		expect(plain(worldOf(last(other)))).toEqual(plain(worldOf(last(smoke))));
	});

	it('goes on the same from JSON, in the middle of the walk', () => {
		const half = beginScene(SCENES.smoke);
		const at = last(playOn(SCENES.smoke, half.run, half.rules, 0, 200));
		expect(at.scouts![0]!.attention?.doing?.does).toBe('inspect');
		const on = playOn(SCENES.smoke, plain(at) as Run, half.rules, 200, SCENES.smoke.ticks);
		expect(plain(last(on))).toEqual(plain(last(smoke)));
		expect(plain(on.map((s) => s.curious))).toEqual(plain(smoke.slice(200).map((s) => s.curious)));
	});
});

describe('off', () => {
	it('with the evidence alone they sense it, and go on to the last field as if it were not there', () => {
		const quiet = playScene({ ...SCENES.smoke, script: [], ticks: 400 }, {});
		const sensed = playScene({ ...SCENES.smoke, ticks: 400 }, {});
		expect(one(sensed).some((s) => s.senses)).toBe(true);
		expect(one(sensed).map((s) => without(s, 'senses'))).toEqual(one(quiet).map((s) => ({ ...s })));
		expect(sensed.every((s) => !s.curious && !s.run.scouts![0]!.attention)).toBe(true);
	});

	it('with nothing to notice, curiosity changes nothing at all', () => {
		const scene = { ...SCENES.pair, script: [], ticks: 400 };
		const plainly = playScene(scene, {});
		const curious = playScene(scene);
		expect(curious.map((s) => s.run)).toEqual(plainly.map((s) => s.run));
	});

	it('is refused where there is no evidence, or a table that is not right', () => {
		const rules = rulesFor(make({ scenario: 'stand', town: 5, rng: 1, scouts: 1 }));
		const none = withCuriosity(rules);
		expect(none.rules).toBe(rules);
		expect(none.why).toContain('evidence');
		const { rules: kept } = beginScene(SCENES.smoke, {});
		const bad = withCuriosity(kept, { table: { id: 'no' } });
		expect(bad.rules).toBe(kept);
		expect(bad.why).toBeTruthy();
	});
});

describe('again and again', () => {
	const steps = playScene(SCENES.repeat);
	const at = (from: number, to: number) => tallyOf(steps.slice(from, to), 1);

	it('it cares less each time, for one elsewhere as at first, and for the first again after a long quiet', () => {
		const novel = SCENES.repeat.script.map(
			({ tick }) => steps[tick]?.curious?.[0]?.focus?.novel ?? 0
		);
		expect(novel[0]).toBe(1);
		expect(novel[1]).toBeLessThan(1);
		expect(novel[2]).toBeLessThan(novel[1]!);
		expect(at(5, 205).chose['carry on']).toBe(0);
		expect(at(805, 1005).executed).toBe(0);
		expect(at(1099, 1300).asked).toBeGreaterThan(0);
		expect(steps[1100]!.curious![0]!.focus!.novel).toBe(1);
		expect(steps[4000]!.curious![0]).toMatchObject({ chose: 'glance', focus: { novel: 1 } });
		harmless(steps);
	});
});

describe('two ways at once', () => {
	const steps = playScene(SCENES.two);
	it('its mind goes over to the stronger one, once, and it knows both for a while', () => {
		const foci = one(steps).map((s) => s.attention?.focus?.since);
		const first = one(steps)[10]!.attention!.focus!;
		const then = one(steps)[60]!.attention!;
		expect(first.where).not.toEqual(then.focus!.where);
		expect(then.before?.where).toEqual(first.where);
		expect(new Set(foci.filter((f) => f !== undefined)).size).toBe(2);
		harmless(steps);
	});
});

describe('something else comes first', () => {
	it('a blow: it goes after that as it always does, and never comes back to the smoke', () => {
		const steps = playScene(SCENES.danger);
		const me = one(steps);
		expect(me[149]!.attention?.doing?.does).toBe('inspect');
		const hit = me[150]!;
		expect(hit.alert).toMatchObject({ state: 'heard', shot: true, at: { x: STREET.x - 80, z: 0 } });
		for (const s of me.slice(150))
			expect([s.attention?.focus, s.attention?.doing]).toEqual([undefined, undefined]);
		// The same lead, for as long, as one that was never curious and is hit there and then.
		const before = beginScene(SCENES.danger);
		const at150 = last(playOn(SCENES.danger, before.run, before.rules, 0, 150));
		const { attention, senses, ...dull } = at150.scouts![0]!;
		expect([!!attention, !!senses]).toEqual([true, true]);
		const { rules } = beginScene(SCENES.danger, {});
		// It drops what it was about there and then, so it has its way to work out.
		const free = { ...dull, mind: { ...dull.mind, thinkMs: 0, dwellMs: 0 } };
		const other = playOn(SCENES.danger, { ...at150, scouts: [free] }, rules, 150, 500);
		expect(me.slice(150).map((s) => without(s, 'attention', 'senses'))).toEqual(
			one(other).map((s) => without(s, 'senses'))
		);
	});

	it('an order: it waits on that with the smoke in sight, and goes to look once its leader is gone', () => {
		const steps = playScene(SCENES.order);
		const me = one(steps);
		const under = steps.flatMap((s, t) => (s.run.scouts![0]!.told ? [t] : []));
		expect(under.length).toBeGreaterThan(40);
		for (const t of under.slice(0, -1)) {
			const [told] = steps[t + 1]!.curious!;
			expect(told?.executed ?? false, `tick ${t}`).toBe(false);
		}
		// It has its mind on the smoke all the while, and does nothing about it.
		expect(steps[50]!.curious![0]).toMatchObject({
			...{ hold: 'order', doing: null },
			focus: { family: 'seen', asked: 0 }
		});
		expect(tallyOf(steps, 1).held.order).toBeGreaterThan(40);
		expect(me.some((s) => s.told?.phase === 'lost')).toBe(true);
		expect(tallyOf(steps.slice(under.at(-1)! + 1), 1).chose.inspect).toBe(1);
		expect(me.every((s) => s.alert.state === 'unaware')).toBe(true);
	});

	it('a way that shuts: it gives up, and does not try that again', () => {
		const { rules, run } = beginScene(SCENES.smoke);
		const now = last(playOn(SCENES.smoke, run, rules, 0, 180));
		const { x, z } = now.scouts![0]!.position;
		expect(now.scouts![0]!.attention?.doing?.does).toBe('inspect');
		// Low enough to see over, too high to climb, and too wide to fly over at once.
		const scouts = rules.scouts!;
		const { world } = scouts.world;
		const wall = (dx: number, dz: number, w: number, d: number) => ({
			box: box({ x: x + dx, y: 1.25, z: z + dz }, { x: w, y: 1.25, z: d }),
			layers: LAYER.STRUCTURE
		});
		const walls = [wall(5, 0, 1, 8), wall(-5, 0, 1, 8), wall(0, 7, 6, 1), wall(0, -7, 6, 1)];
		const shut: RunRules = {
			...rules,
			scouts: {
				...scouts,
				world: { ...scouts.world, world: { ...world, boxes: [...world.boxes, ...walls] } }
			}
		};
		const grounded = { ...now, scouts: now.scouts!.map((s) => ({ ...s, flyMs: 1e6 })) };
		const steps = playOn(SCENES.smoke, grounded, shut, 180, 900);
		const t = tallyOf(steps, 1);
		expect(t.ended.failed).toBe(1);
		expect(t.chose.inspect).toBe(0);
		harmless(steps);
	});
});

describe('two sets of weights', () => {
	const keen = tableOf('keen', { glance: 0, probe: 1, stretch: 0, habit: 0 });
	const dull = tableOf('dull', { glance: 0, probe: 0, alarm: 0, habit: 1 });
	const flash: CuriousScene = { ...SCENES.repeat, ticks: 300 };
	it.each([
		['smoke', { ...SCENES.smoke, ticks: 500 }, 5],
		['flashes', flash, 5],
		['smoke, another town', { ...SCENES.smoke, ticks: 500 }, 11]
	] as const)('move it elsewhere on the same evidence: %s', (_, scene, town) => {
		const [a, b] = [keen, dull].map((table) => playScene(scene, { town, table }));
		expect(evidenceOf(a!)).toEqual(evidenceOf(b!));
		const start = a!.findIndex((s) => s.curious?.[0]?.chose);
		expect(b!.findIndex((s) => s.curious?.[0]?.chose)).toBe(start);
		// To the last field the same until they choose, and with the same to go by.
		expect(plain(a![start - 1]!.run)).toEqual(plain(b![start - 1]!.run));
		expect([a![start]!.curious![0]!.chose, b![start]!.curious![0]!.chose]).toEqual([
			'inspect',
			'carry on'
		]);
		const [p, q] = [one(a!), one(b!)];
		const gap = Math.max(...p.map((s, k) => off(s, q[k]!.position.x, q[k]!.position.z)));
		expect(gap).toBeGreaterThan(5);
	});
});

describe('two of them', () => {
	const steps = playScene(SCENES.pair);
	it('the one that saw nothing has nothing of it by itself, and what the other does is no event', () => {
		expect(tallyOf(steps, 1).chose.inspect).toBe(1);
		const second = one(steps, 2);
		// It has its own look at the smoke only once its own eyes are on it.
		const own = second.findIndex((s) => s.senses);
		const upTo = own < 0 ? second.length : own;
		expect(upTo).toBeGreaterThan(20);
		// Till then all it has is that the first looks at something (#4297).
		const had = second.slice(0, upTo).flatMap((s) => s.attention?.focus?.family ?? []);
		expect(new Set(had)).toEqual(new Set(['shown']));
		expect(evidenceOf(steps).flat()).toHaveLength(1);
		harmless(steps);
	});

	it('muted, neither goes by the other in any choice', () => {
		const muted = playScene(SCENES.pair, { table: CURIOUS_REFERENCE, mute: true });
		for (const id of [1, 2]) expect(tallyOf(muted, id).social).toBe(0);
		expect(tallyOf(steps, 2).social).toBeGreaterThan(0);
		for (const s of [...one(muted), ...one(muted, 2)])
			expect(s.attention?.focus?.family).not.toBe('shown');
		for (const s of muted)
			for (const t of s.curious ?? [])
				for (const o of t.options ?? []) expect(o.cues.company ?? 0).toBe(0);
		expect(evidenceOf(muted)).toEqual(evidenceOf(steps));
	});
});

describe('the others of them', () => {
	it('a Soldier standing turns to a noise, and neither points, aims nor goes', () => {
		const steps = playScene(SCENES.noise);
		const id = last(steps).scouts!.length;
		expect(one(steps, 1).every((s) => !s.attention)).toBe(true);
		const told = steps[100]!.curious!.find((t) => t.id === id)!;
		expect(told).toMatchObject({ kind: 'soldier', focus: { family: 'heard' } });
		harmless(steps);
		// Stood where it is, for the look alone.
		const { rules, run } = beginScene(SCENES.noise);
		const soldier = run.scouts!.at(-1)!;
		const place = rules.scouts!.world.places.rounds[soldier.mind.next]!;
		const there = { ...soldier, position: { x: place.x, y: 0, z: place.z } };
		const near = { x: place.x + 30, y: 1, z: place.z + 30 };
		const scene: CuriousScene = {
			...SCENES.noise,
			ticks: 60,
			script: [{ ...SCENES.noise.script[0]!, tick: 3, at: near }]
		};
		const alone = beginScene(scene);
		const played = playOn(scene, { ...alone.run, scouts: [there] }, alone.rules, 0, 60);
		const turned = played.filter((s) => s.curious?.[0]?.executed);
		expect(turned.length).toBeGreaterThan(20);
		for (const s of turned) expect(Math.hypot(...Object.values(s.curious![0]!.moved))).toBe(0);
		harmless(played);
	});

	it('a shot the old paths answer is no second one: no focus, and nothing done about it', () => {
		const c = make({ scenario: 'stand', town: 5, rng: 1, scouts: 3, soldiers: 1 });
		const evident = injected(rulesFor(c));
		const { rules } = withCuriosity(evident, { tells: true });
		const [on, no] = [rules, evident].map((r) => {
			const run = beginRun(c, r);
			// Behind the first of them, where it feels the gun and sees nobody.
			const { position: p, heading } = run.scouts![0]!;
			const at = { x: p.x - Math.sin(heading) * 15, y: 0, z: p.z - Math.cos(heading) * 15 };
			return play(placePilot(run, r, at, heading), r, shots(1), 120);
		});
		const fired = on!.findIndex((s) => s.blaster?.shot);
		const felt = on![fired]!.run.scouts![0]!;
		expect(felt.senses).toMatchObject([{ echo: true }]);
		expect(felt.alert).toMatchObject({ state: 'heard' });
		on!.forEach(({ run, curious }, t) => {
			// The one path there was has it, and the other adds nothing to it.
			const { attention, senses, ...first } = run.scouts![0]!;
			void senses;
			expect([attention?.focus, attention?.doing], `tick ${t}`).toEqual([undefined, undefined]);
			expect(first).toEqual(without(no![t]!.run.scouts![0]!, 'senses'));
			for (const o of curious ?? []) {
				const { alert } = run.scouts!.find((s) => s.id === o.id)!;
				if (o.executed) expect([alert.state, alert.sees]).toEqual(['unaware', false]);
			}
		});
	});

	it('another wave, or another by its id, has nothing of it', () => {
		const { rules, run } = beginScene(SCENES.smoke);
		const now = last(playOn(SCENES.smoke, run, rules, 0, 30));
		expect(now.scouts![0]!.attention).toBeDefined();
		const wave = (index: number) => ({ index }) as unknown as NonNullable<Run['waves']>;
		const step: RunStep = { run: { ...now, waves: wave(2) }, contact: null, hit: null };
		const next = COLONY_CODE.sealed({ ...now, waves: wave(1) }, step, rules).run;
		expect(next.scouts![0]).not.toHaveProperty('attention');
		const fresh = { ...run.scouts![0]!, position: { x: 300, y: 0, z: 300 } };
		const swapped = last(playOn(SCENES.smoke, { ...now, scouts: [fresh] }, rules, 30, 32));
		expect(swapped.scouts![0]).not.toHaveProperty('attention');
	});
});
