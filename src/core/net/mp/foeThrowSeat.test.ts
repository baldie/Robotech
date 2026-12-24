/**
 * A foe thrown out of the Battloid's grapple in a shared world, on the
 * thrower's own page (#2866): it flies on every tick from the throw to the
 * landing, though the room moves it and its word is ticks old, and it comes
 * down where the room says. A room that holds the world still mid-flight holds
 * it on the page too.
 */
import { describe, expect, it } from 'vitest';
import { createHealth } from '../../combat/damage';
import { defaultGrappleTuning as tuning, flightAt } from '../../guardian/grapple';
import type { Lead } from '../../guide/lead';
import { STEP_MS } from '../../loop';
import { sub, length, type Vec3 } from '../../math';
import * as onFootCode from '../../onfoot';
import {
	createWorld,
	joinWorld,
	playerIdOf,
	seatOf,
	stepWorld,
	withSeat,
	type PlayerId,
	type World
} from '../../players/world';
import { createRun, stepRun, type Run, type RunInput, type RunRules } from '../../run';
import { createLatch, latch, replayInput } from '../input';
import { OPEN_AIR } from '../predict.checks';
import { createPredictor } from '../predict';
import { viewOf, type View } from '../view';
import { record } from './script.checks';
import { createSharedRoom } from './sharedRoom.checks';
import type { SimOptions } from './sim';

const rules: RunRules = {
	...OPEN_AIR,
	foot: {
		tuning: onFootCode.PILOT,
		world: { near: () => OPEN_AIR.guardian!.ground },
		code: onFootCode
	}
};

/** A Battloid stood on the street. */
const stood = (() => {
	const hands = (hold: boolean): RunInput => ({
		launch: () => false,
		intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0.5, boost: false }),
		hold: () => hold
	});
	let run = createRun(rules, 'deck');
	for (let i = 0; i < 480; i++) run = stepRun(run, hands(i === 0), rules).run;
	expect(run.mode).toMatchObject({ form: 'battloid', stand: 1, grounded: true });
	return run;
})();
const { position: spot } = stood.craft;

const foeAt = (id: number, position: Vec3): Lead => ({
	id,
	travelled: 0,
	position,
	before: position,
	orientation: { x: 0, y: 1, z: 0, w: 0 },
	moving: false,
	health: createHealth('heavy'),
	role: 'armour'
});
const ahead = (z: number): Vec3 => ({ x: spot.x, y: spot.y - 2, z: spot.z + z });

/** Seat `i`'s: 60 m apart, the foe before the `thrower` alone, and another `skittle` m down the street. */
function placed(i: number, thrower = 0, skittle?: number): Run {
	const craft = { ...stood.craft, position: { ...spot, x: spot.x + (i - thrower) * 60 } };
	const escorts = skittle === undefined ? null : [foeAt(8, ahead(skittle))];
	return {
		...stood,
		craft,
		craftBefore: craft,
		foeSerial: 8,
		lead: foeAt(7, ahead(10)),
		...(escorts ? { waves: { index: 0, phase: 'fighting' as const, phaseMs: 0, escorts } } : {})
	};
}

const GRAB = 30;
/** The grab, and the mash that wins it. */
const mash = (tick: number) =>
	record(tick, { presses: tick >= GRAB && tick < GRAB + 48 && tick % 4 === 2 ? ['exit'] : [] });
const FLIGHT = Math.ceil(tuning.flightMs / STEP_MS - 1e-6);
const flies = (run: View | null) => run?.lead?.grappled?.phase === 'flying';
const apart = (a: Vec3, b: Vec3) => length(sub(a, b));

/** The most `at` strays from its arc over the first `ticks` of its flight, one tick along it at each. */
function strays(flight: readonly Lead[], ticks: number): number {
	const g = flight[0]!.grappled!;
	if (g.phase !== 'flying') throw new Error('not thrown');
	return Math.max(
		...flight
			.slice(0, ticks)
			.map((f, i) => apart(f.position, flightAt({ ...g, ms: (i + 1) * STEP_MS }, tuning)))
	);
}

const PIPES: readonly [string, SimOptions][] = [
	['a perfect pipe', {}],
	['a 100 ms pipe', { delay: 100 }]
];

describe("a thrown foe on its thrower's own page (#2866)", () => {
	/** What the page of seat `thrower` drew of the foe, a tick at a time from the throw on, and the room. */
	function drawn(pipe: SimOptions, thrower: number, skittle?: number) {
		let seated = 0;
		const h = createSharedRoom({
			rules,
			pipe,
			world: { start: () => placed(seated++, thrower, skittle) },
			alive: false,
			script: (i, tick) => (i === thrower ? mash(tick) : record(tick))
		});
		const page = h.pages[thrower]!;
		const foes: Lead[] = [];
		/** Where the room first had it down. */
		let down: Vec3 | null = null;
		// Read half way between ticks: on the tick itself, rounding shows one twice and skips the next.
		h.run(0.5);
		for (let t = 0; t < 180; t++) {
			h.run(1);
			if (flies(page.run) || foes.length) foes.push(page.run!.lead!);
			const there = h.inside.truth(page.mp.you!)?.lead;
			if (there?.grappled?.phase === 'stunned') down ??= there.position;
		}
		expect(foes.length).toBeGreaterThan(FLIGHT + 20);
		expect(foes[0]!.grappled).toMatchObject({ by: playerIdOf(page.mp.token!) });
		return { h, page, foes, down: down!, lands: h.inside.truth(page.mp.you!)!.lead! };
	}

	describe.each(PIPES)('on %s', (_, pipe) => {
		it.each([0, 1])('flies on every tick from the throw to the landing, seat %i', (thrower) => {
			const { h, page, foes, lands } = drawn(pipe, thrower);
			expect(strays(foes, FLIGHT)).toBeLessThan(1e-3);
			// Drawn from where it was to where it is, on every tick of it.
			for (let i = 1; i < FLIGHT; i++) expect(foes[i]!.before).toEqual(foes[i - 1]!.position);
			// Down, it lies where the room has it, and nothing moves it after.
			for (const f of foes.slice(FLIGHT)) expect(f.position).toEqual(lands.position);
			expect(foes.at(-1)!.grappled?.phase).toBe('stunned');
			expect(foes.at(-1)!.health).toEqual(lands.health);
			// The Battloid's own, shoved by the foe it stands against, were two before #2866.
			expect(page.client.drift!.corrections).toBeLessThanOrEqual(2);
			expect(page.client.drift!.cuts).toBe(0);
			expect(h.pages.map((p) => p.wrong)).toEqual([0, 0]);
		});

		it('flies on every tick until another foe stops it, where the room says', () => {
			const { page, foes, down, lands } = drawn(pipe, 0, 40);
			expect(page.run!.waves!.escorts[0]!.grappled?.phase).toBe('stunned');
			const stop = foes.findIndex((f) => apart(f.position, down) < 1e-6);
			expect(stop).toBeGreaterThan(15);
			expect(stop).toBeLessThan(FLIGHT - 5);
			expect(strays(foes, stop)).toBeLessThan(1e-3);
			// There it lies till the room's word of the stun, and of the two bodies pushed apart.
			const told = foes.findIndex((f) => f.grappled?.phase === 'stunned');
			expect(told).toBeGreaterThan(stop);
			for (const f of foes.slice(stop, told)) expect(apart(f.position, down)).toBeLessThan(1e-6);
			for (const f of foes.slice(told + 3)) expect(f.position).toEqual(lands.position);
		});
	});
});

describe('the world held still while a thrown foe is in the air (#2866)', () => {
	const ME = 'a';
	const DELAY = 6;

	/** `id` down, as the foes' fire leaves them. */
	function down(world: World, id: PlayerId): World {
		const run = seatOf(world, id);
		const mia = { atMs: run.clock, afoot: false, at: run.craft.position, from: null };
		return withSeat(world, id, { ...run, death: { ...run.death, mia } });
	}

	/**
	 * The thrower's page and the server of `ids`' world, a snapshot every third
	 * tick, `DELAY` ticks late. 20 ticks into the flight those in `lost` go down.
	 */
	function play(ids: readonly PlayerId[], lost: readonly PlayerId[]) {
		let world = createWorld(placed(0), ME);
		for (const id of ids.slice(1)) world = joinWorld(world, id, placed(1));
		const page = createPredictor(ME);
		page.begin(viewOf(world, ME, rules), rules);
		const words: { tick: number; view: View }[] = [];
		const latches = Object.fromEntries(ids.map((id) => [id, createLatch()]));
		const foes: Lead[] = [];
		let airborne = 0;
		for (let t = 0; t < 180; t++) {
			while (words.length && words[0]!.tick <= t - DELAY) {
				const { tick, view } = words.shift()!;
				page.take({ through: { tick }, view });
			}
			const { run } = page.step(mash(t), rules);
			if (flies(run) || foes.length) foes.push(run.lead!);
			const inputs: Record<PlayerId, RunInput> = {};
			for (const id of ids) {
				const r = id === ME ? mash(t) : record(t);
				latch(latches[id]!, r);
				inputs[id] = replayInput(latches[id]!, r);
			}
			world = stepWorld(world, inputs, rules).world;
			if (world.lead?.grappled?.phase === 'flying' && ++airborne === 20)
				for (const id of lost) world = down(world, id);
			if (t % 3 === 0) words.push({ tick: t, view: viewOf(world, ME, rules) });
		}
		return { foes, lead: world.lead! };
	}

	it.each([
		['a player alone', [ME]],
		['the last of two', [ME, 'b']]
	])('%s goes down: put back once where the server has it, and still from then on', (_, ids) => {
		const { foes, lead } = play(ids, ids);
		expect(lead.grappled).toMatchObject({ phase: 'flying' });
		expect(strays(foes, 20)).toBeLessThan(1e-3);
		const along = foes.map((f) => f.position.z);
		const back = along.findIndex((z, i) => i > 0 && z < along[i - 1]! - 1e-6);
		// The word of it is a few ticks behind, no more.
		expect(back).toBeGreaterThan(20);
		expect(back).toBeLessThan(20 + DELAY + 6);
		for (const f of foes.slice(back)) expect(f.position).toEqual(lead.position);
	});

	it('the thrower goes down and another plays on: it flies on to its landing', () => {
		const { foes, lead } = play([ME, 'b'], [ME]);
		expect(strays(foes, FLIGHT)).toBeLessThan(1e-3);
		for (const f of foes.slice(FLIGHT)) expect(f.position).toEqual(lead.position);
	});
});
