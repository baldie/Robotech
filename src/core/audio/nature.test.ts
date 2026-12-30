// The Earth town's bushes and rocks (#3466), met through `stepRun`.
import { describe, expect, it } from 'vitest';
import type { Placement } from '../city/dressing';
import { itemSize } from '../city/kits';
import { CHANGE, riding, rulesOf, STILL, steps } from '../earth/armourSkid.checks';
import { at, townOf } from '../earth/scout.checks';
import { STEP_MS } from '../loop';
import { startRun } from '../net/start';
import { STAND_STILL } from '../onfoot/pilot';
import { placePilot } from '../onfoot/placePilot';
import { driving, hands, walking } from '../players/hands.checks';
import type { Run, RunInput, RunStep } from '../run';
import { FLOWER_CLIPS } from './flowers';
import {
	isBush,
	isRock,
	NATURE_IDLE,
	NATURE_SOUND,
	natureGain,
	naturePlay,
	onRock,
	rockShots,
	stepNature,
	type NatureHit,
	type NatureTake,
	type NatureTurns
} from './nature';
import { shotLandings } from './shotLand';

const SEED = 5;
const { layout, dressing } = townOf(SEED).sim;
const rules = rulesOf(SEED);
const SPRINT = hands({ foot: () => ({ ...STAND_STILL, forward: 1, sprint: true }) });
const CROUCHED = hands({ foot: () => ({ ...STAND_STILL, forward: 1, crouch: true }) });

/** The pilot `off` m short of `p`, facing it along `yaw`, nobody about. */
const facing = (p: { x: number; z: number }, off: number, yaw = 0): Run => ({
	...placePilot(
		startRun(rules, { from: 'deck', speed: 0, stages: [] }),
		rules,
		at(p.x - Math.sin(yaw) * off, p.z - Math.cos(yaw) * off),
		yaw
	),
	scouts: []
});

/** All that is met over `inputs`, with only `about` drawn. */
function heard(seen: readonly RunStep[], about: readonly Placement[] = dressing): NatureHit[] {
	let state = NATURE_IDLE;
	return seen.flatMap((step) => {
		const next = stepNature(state, step, about, rules, STEP_MS);
		state = next.state;
		return next.hits;
	});
}
const walk = (run: Run, ticks: number, input: RunInput = walking) =>
	steps(run, [[ticks, input]], rules);

/** The way in on `p` along +z is open: nothing else drawn within `by` m. */
const alone = (p: Placement, by: number) =>
	!dressing.some((o) => o !== p && Math.hypot(o.x - p.x, o.z - p.z) < by);
/** Straight through to the far side, both ways: no wall stands behind it. */
const open = (p: Placement) =>
	[0, Math.PI].every((yaw) => {
		const { x, z } = walk(facing(p, 3, yaw), 90).at(-1)!.run.foot!.position;
		return (x - p.x) * Math.sin(yaw) + (z - p.z) * Math.cos(yaw) > 2;
	});
const bushes = dressing
	.filter((p) => isBush(p.item) && alone(p, 5))
	.slice(0, 20)
	.filter(open)
	.slice(0, 6);
const boulders = dressing.filter((p) => p.item === 'nature/boulder' && alone(p, 9)).slice(0, 3);

describe('pushing through a bush on Earth (#3466)', () => {
	it('is heard once as the pilot goes through, and again only once they have left it', () => {
		expect(bushes.length).toBeGreaterThan(3);
		for (const p of bushes) {
			const there = walk(facing(p, 3), 90);
			expect(heard(there, [p])).toEqual([
				{ kind: 'bush', at: { x: p.x, y: p.y, z: p.z }, force: expect.any(Number), delayMs: 0 }
			]);
			const back = walk(facing(p, 3, Math.PI), 90);
			expect(heard([...there, ...back], [p])).toHaveLength(2);
		}
	});

	it('is louder at a sprint than crouched, and nothing stood still among it', () => {
		const p = bushes[0]!;
		const force = (input: RunInput) => heard(walk(facing(p, 3), 110, input), [p])[0]!.force;
		expect(force(SPRINT)).toBeGreaterThan(force(walking));
		expect(force(walking)).toBeGreaterThan(force(CROUCHED));
		expect(heard(walk(facing(p, 0), 60, STILL), [p])).toEqual([]);
	});

	it('is heard from the Cyclone too, flat out', () => {
		let through = 0;
		for (const p of bushes) {
			const seen = walk(riding(rules, p.x, p.z - 6, 0, 30), 30, driving);
			if (!seen.some((s) => s.run.drive && s.run.drive.z > p.z + 1)) continue;
			through++;
			expect(heard(seen, [p])).toEqual([expect.objectContaining({ kind: 'bush', force: 1 })]);
		}
		expect(through).toBeGreaterThan(2);
	});

	it('is every bush and shrub, and none of the Flowers of Life', () => {
		const kinds = new Set(dressing.filter((p) => isBush(p.item)).map((p) => p.item));
		expect([...kinds].sort()).toEqual([
			'nature/bush-a',
			'nature/bush-b',
			'nature/desert-shrub-a',
			'nature/desert-shrub-b'
		]);
		for (const f of layout.flowers ?? []) {
			expect(heard(walk(facing(f, 3), 90)).filter((h) => h.kind === 'bush')).toEqual([]);
		}
	});
});

describe('stone on Earth (#3466)', () => {
	it('knocks once as the pilot runs into a boulder, and not for leaning on it', () => {
		expect(boulders.length).toBeGreaterThan(1);
		for (const p of boulders) {
			const seen = walk(facing(p, 5), 150);
			const hits = heard(seen, [p]);
			expect(hits).toHaveLength(1);
			expect(hits[0]).toMatchObject({ kind: 'rock', delayMs: 0 });
			expect(hits[0]!.force).toBeGreaterThan(0.1);
			// Set off already against it: only leant on.
			expect(heard(walk(seen.at(-1)!.run, 60), [p])).toEqual([]);
		}
	});

	it("knocks harder off the Cyclone's wheels, and off its armour", () => {
		for (const p of boulders) {
			const wheels = heard(walk(riding(rules, p.x, p.z - 8, 0, 20), 40, driving), [p]);
			expect(wheels[0]).toMatchObject({ kind: 'rock', force: 1 });
			const stood = steps(
				riding(rules, p.x, p.z - 6, 0, 0),
				[
					[1, CHANGE],
					[80, STILL],
					[120, SPRINT]
				],
				rules
			);
			expect(stood.at(-1)!.run.drive?.armour).toBeDefined();
			expect(heard(stood, [p])[0]).toMatchObject({ kind: 'rock' });
		}
	});

	it('knocks as they come down on top of one, and not as they walk on it', () => {
		const p = boulders[0]!;
		const top = p.y + itemSize(p.item)[1] * p.scale * 0.92;
		const on = facing(p, 0);
		const above = (up: number): Run => ({
			...on,
			foot: { ...on.foot!, position: at(p.x, p.z, top + up), grounded: up === 0 }
		});
		const down = walk(above(1.5), 60, STILL);
		expect(down.some((s) => s.foot?.landed)).toBe(true);
		expect(heard(down, [p])).toEqual([expect.objectContaining({ kind: 'rock' })]);
		expect(heard(walk(above(0), 20), [p])).toEqual([]);
	});

	it("takes the rider's shots in place of the concrete, when the bolt gets there", () => {
		let struck = 0;
		for (const p of dressing.filter((d) => isRock(d.item)).slice(0, 40)) {
			const run = facing(p, 7);
			const [step] = steps(run, [[1, hands({ shoot: () => true })]], rules);
			const shot = step!.blaster!.shot!;
			if (shot.lands !== 'world' || !onRock(dressing, shot.to, 0.05)) continue;
			struck++;
			expect(rockShots(step!, dressing)).toEqual([
				{ kind: 'rock', at: shot.to, force: 1, delayMs: shot.travelMs }
			]);
			expect(shotLandings(step!, layout, dressing, rules)).toEqual([]);
		}
		expect(struck).toBeGreaterThan(5);
	});

	it('is not the sand under an arch, which sounds as sand does', () => {
		const arch = dressing.find((p) => p.item === 'nature/rock-arch')!;
		const under = at(arch.x, arch.z, arch.y);
		expect(onRock(dressing, under, 0.3)).toBe(false);
		const shot = { from: at(0, 0), to: under, travelMs: 0, lands: 'world' };
		const step = { run: facing(arch, 0), blaster: { shot } } as unknown as RunStep;
		expect(rockShots(step, dressing)).toEqual([]);
		expect(shotLandings(step, layout, dressing, rules)).toHaveLength(1);
	});

	it('says nothing for riding past one without touching it, however close', () => {
		let [past, touched] = [0, 0];
		for (const p of dressing.filter((d) => isRock(d.item)).slice(0, 25))
			for (const speed of [12, 30])
				for (let side = -3; side <= 3; side += 0.4) {
					const seen = walk(riding(rules, p.x + side, p.z - 5, 0, speed), 40, driving);
					const met = seen.some((s) => (s.drive?.step?.bump ?? 0) >= NATURE_SOUND.rock.least);
					const landed = seen.some((s) => s.drive?.step?.landed);
					const knocks = heard(seen, [p]).filter((h) => h.kind === 'rock').length;
					if (met || landed) touched += knocks ? 1 : 0;
					else {
						past++;
						expect(knocks, `${p.item} at ${speed} m/s, ${side.toFixed(1)} m off`).toBe(0);
					}
				}
		expect(past).toBeGreaterThan(100);
		expect(touched).toBeGreaterThan(50);
	});

	it('says nothing for walking past one, brushing it or not', () => {
		for (const p of boulders)
			for (let side = 1.8; side <= 3.4; side += 0.2) {
				const seen = walk(facing({ x: p.x + side, z: p.z }, 5), 150);
				if (seen.some((s) => s.foot?.bump)) continue;
				expect(heard(seen, [p])).toEqual([]);
			}
	});

	it('hears nothing of being put somewhere, or of nobody there', () => {
		const p = boulders[0]!;
		const [far, here] = [facing(p, 40), facing(p, 2.4)].map((r) => walk(r, 1, STILL)[0]!);
		expect(heard([far!, here!, here!], [p])).toEqual([]);
		const gone = { ...here!, run: { ...here!.run, foot: null, drive: null } } as RunStep;
		expect(stepNature(NATURE_IDLE, gone, dressing, rules, STEP_MS)).toEqual({
			state: NATURE_IDLE,
			hits: []
		});
	});
});

describe('how they sound (#3466)', () => {
	const kinds = ['bush', 'rock'] as const;

	it('never plays a take twice running', () => {
		for (const kind of kinds) {
			let turns: NatureTurns = {};
			let last = -1;
			const played = new Set<number>();
			for (let i = 0; i < 60; i++) {
				const next = naturePlay(turns, { kind, force: 1 }, 0, () => (i * 0.37) % 1);
				turns = next.turns;
				expect(next.play.take).not.toBe(last);
				last = next.play.take;
				played.add(last);
			}
			expect(played.size).toBe(3);
		}
	});

	it('lands each at its level, softer for less and further off, and never clips', () => {
		for (const kind of kinds)
			for (const [k, { lufs, peakDb }] of NATURE_SOUND[kind].takes.entries()) {
				const db = 20 * Math.log10(natureGain(kind, k, 1, 0));
				expect(lufs + db).toBeCloseTo(NATURE_SOUND[kind].lufs, 6);
				expect(peakDb + db).toBeLessThan(-6);
				expect(natureGain(kind, k, 0.2, 0)).toBeLessThan(natureGain(kind, k, 1, 0));
				expect(natureGain(kind, k, 1, 60)).toBeLessThan(natureGain(kind, k, 1, 5));
			}
	});

	it("is about 0.4 s, and a bush is none of David's Flowers of Life takes", () => {
		for (const kind of kinds)
			for (const { parts } of NATURE_SOUND[kind].takes as readonly NatureTake[]) {
				const long = Math.max(...parts.map((p) => p.delayS + p.take / p.rate));
				expect(long).toBeGreaterThan(0.24);
				expect(long).toBeLessThan(0.5);
				for (const p of parts) {
					expect(p.fadeS).toBeLessThan(p.take / p.rate);
					expect(Object.keys(FLOWER_CLIPS)).not.toContain(p.clip);
				}
			}
	});
});
