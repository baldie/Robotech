import { describe, expect, it } from 'vitest';
import {
	SHIP_HITS,
	blinkOut,
	pickShipHits,
	shiverAt,
	shipHitOver,
	startShipHits,
	stepShipHits,
	stepWorldHits,
	worldHits,
	type ShipHit,
	type ShipHitState
} from './shipHits';
import { CITY } from './layout';

/** A seeded 0..1 stream, so a test sees many draws. */
function rng(seed: number) {
	let s = seed >>> 0;
	return () => {
		s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
		return s / 4294967296;
	};
}

/** Runs `seconds` of armed time in `dt` steps: when each hit fired (s). */
function run(
	seconds: number,
	random: () => number,
	opts: { dt?: number; blocked?: (t: number) => boolean } = {}
) {
	const dt = opts.dt ?? 0.1;
	let state: ShipHitState = startShipHits(random);
	const fired: number[] = [];
	for (let t = 0; t < seconds; t += dt) {
		const step = stepShipHits(
			state,
			dt,
			{ armed: true, blocked: opts.blocked?.(t) ?? false },
			random
		);
		state = step.state;
		if (step.fired) fired.push(t + dt);
	}
	return { fired, state };
}

describe('ship hits outside (#743)', () => {
	it('never fires in the first 30 s, whatever the draw', () => {
		for (const r of [() => 0, () => 0.999999, rng(1), rng(2)]) {
			const { fired } = run(SHIP_HITS.holdOffS, r);
			expect(fired).toEqual([]);
		}
		expect(SHIP_HITS.firstS[0]).toBeGreaterThanOrEqual(SHIP_HITS.holdOffS);
	});

	it('fires first within its window, then every 2 to 4 minutes', () => {
		for (let seed = 1; seed <= 20; seed++) {
			const { fired } = run(1500, rng(seed));
			expect(fired.length).toBeGreaterThan(4);
			expect(fired[0]!).toBeGreaterThanOrEqual(SHIP_HITS.firstS[0]);
			expect(fired[0]!).toBeLessThanOrEqual(SHIP_HITS.firstS[1] + 0.2);
			for (let i = 1; i < fired.length; i++) {
				const gap = fired[i]! - fired[i - 1]!;
				expect(gap).toBeGreaterThanOrEqual(120 - 0.2);
				expect(gap).toBeLessThanOrEqual(240 + 0.2);
			}
		}
	});

	it('holds while blocked (a collapse, a paused or dead run), and fires once it clears', () => {
		const random = rng(7);
		const clear = run(400, rng(7)).fired[0]!;
		// Blocked from 10 s before it was due until 20 s after.
		const { fired } = run(400, random, { blocked: (t) => t > clear - 10 && t < clear + 20 });
		expect(fired[0]!).toBeGreaterThanOrEqual(clear + 20 + SHIP_HITS.afterBlockS - 0.2);
		expect(fired[0]!).toBeLessThanOrEqual(clear + 20 + SHIP_HITS.afterBlockS + 0.3);
	});

	it('starts over, hold-off and all, when it is disarmed (left the city, MIA, a new run)', () => {
		const random = rng(3);
		let state = startShipHits(random);
		for (let i = 0; i < 1000; i++)
			state = stepShipHits(state, 0.1, { armed: true, blocked: false }, random).state;
		state = stepShipHits(state, 0.1, { armed: false, blocked: false }, random).state;
		expect(state.armedS).toBe(0);
		expect(state.hit).toBeNull();
		let fired = false;
		for (let i = 0; i < 299; i++) {
			const step = stepShipHits(state, 0.1, { armed: true, blocked: false }, random);
			state = step.state;
			fired ||= !!step.fired;
		}
		expect(fired).toBe(false);
	});

	it('a hit lands somewhere under the ceiling, and its effects run out', () => {
		const random = rng(11);
		let state = startShipHits(random);
		let hit = null;
		for (let i = 0; i < 2000 && !hit; i++) {
			const step = stepShipHits(state, 0.1, { armed: true, blocked: false }, random);
			state = step.state;
			hit = step.fired;
		}
		expect(hit).not.toBeNull();
		expect(hit!.x).toBeGreaterThan(CITY.x0);
		expect(hit!.x).toBeLessThan(CITY.x1);
		expect(hit!.z).toBeGreaterThan(CITY.z0);
		expect(hit!.z).toBeLessThan(CITY.z1);
		expect(hit!.seed).toBeGreaterThan(0);
		expect(hit!.seed).toBeLessThanOrEqual(1);
		expect(state.hit?.s).toBe(0);
		for (let i = 0; i < 100 && state.hit; i++)
			state = stepShipHits(state, 0.1, { armed: true, blocked: false }, random).state;
		expect(state.hit).toBeNull();
		expect(shipHitOver(SHIP_HITS.ripple.radius / SHIP_HITS.ripple.speed + 1)).toBe(true);
		expect(shipHitOver(0.1)).toBe(false);
	});

	it('the shiver is soft, about half a second, and far under a hit on the pilot', () => {
		expect(shiverAt(-0.1)).toBe(0);
		expect(shiverAt(0)).toBe(0);
		const peak = Math.max(...Array.from({ length: 100 }, (_, i) => shiverAt(i / 100)));
		expect(peak).toBeCloseTo(SHIP_HITS.shiver.peak, 3);
		expect(shiverAt(SHIP_HITS.shiver.seconds)).toBe(0);
		expect(shiverAt(SHIP_HITS.shiver.seconds + 1)).toBe(0);
		expect(SHIP_HITS.shiver.seconds).toBeGreaterThanOrEqual(0.4);
		expect(SHIP_HITS.shiver.seconds).toBeLessThanOrEqual(0.7);
		// A shield-down hit shakes 3 m of aim at a chase distance of about 18 m: 0.17 rad.
		expect(SHIP_HITS.shiver.peak).toBeLessThan(0.17 / 10);
	});

	it('the lights blink in a ripple out from the hit: near ones first, far ones later, none past the cluster', () => {
		const pick = 0; // a bay the hit picks
		const near = 50;
		const far = 400;
		const firstNear = firstOut(near, pick);
		const firstFar = firstOut(far, pick);
		expect(firstNear).not.toBeNull();
		expect(firstFar).not.toBeNull();
		expect(firstFar! - firstNear!).toBeCloseTo((far - near) / SHIP_HITS.ripple.speed, 1);
		// Off, then back on, then off again, then on for good.
		const seq = Array.from({ length: 200 }, (_, i) => blinkOut(i / 100, near, pick));
		const changes = seq.filter((v, i) => i > 0 && v !== seq[i - 1]).length;
		expect(changes).toBe(4);
		expect(seq.at(-1)).toBe(false);
		expect(firstOut(SHIP_HITS.ripple.radius + 1, pick)).toBeNull();
		// A bay the hit does not pick never blinks.
		expect(firstOut(near, 0.999)).toBeNull();
	});

	it('?shiphits=on turns it on; off by default', () => {
		// Standard since #919: on by default, off with the kill switch.
		expect(pickShipHits('')).toBe(true);
		expect(pickShipHits('?shiphits=on')).toBe(true);
		expect(pickShipHits('?shiphits=off')).toBe(false);
		expect(pickShipHits('?shiphits=0')).toBe(false);
	});
});

function firstOut(dist: number, pick: number): number | null {
	for (let i = 0; i < 400; i++) if (blinkOut(i / 100, dist, pick)) return i / 100;
	return null;
}

describe('a shared world’s ship hits (#3034)', () => {
	/** The clocks, ms, a page asking every `dt` hears one at, from `from` on. */
	const heard = (seed: number, dt: number, from = 0, to = 1_800_000) => {
		const due = worldHits(seed);
		const out: { at: number; hit: ShipHit }[] = [];
		for (let ms = from; ms < to; ms += dt) {
			const hit = due(ms);
			if (hit) out.push({ at: ms - hit.s * 1000, hit: { ...hit, s: 0 } });
		}
		return out;
	};

	it('are the same for every page, whatever its frame rate, and whenever it came in', () => {
		const all = heard(5, 1000 / 60);
		expect(all.length).toBeGreaterThan(6);
		const slow = heard(5, 1000 / 24);
		expect(slow.map((h) => h.hit)).toEqual(all.map((h) => h.hit));
		slow.forEach((h, i) => expect(h.at).toBeCloseTo(all[i]!.at, 3));
		// One who comes in later hears those still to come, and none of the ones gone by.
		const late = heard(5, 1000 / 60, 600_000);
		expect(late.map((h) => h.hit)).toEqual(all.filter((h) => h.at > 600_000).map((h) => h.hit));
		expect(heard(6, 1000 / 60)[0]!.at).not.toBeCloseTo(all[0]!.at, 0);
	});

	it('keep the pace of a run alone, and land over the hold', () => {
		for (const seed of [1, 2, 3, 4]) {
			const all = heard(seed, 1000 / 60);
			expect(all.length).toBeGreaterThan(6);
			const [lo, hi] = SHIP_HITS.gapS;
			expect(all[0]!.at / 1000).toBeGreaterThanOrEqual(SHIP_HITS.firstS[0]);
			expect(all[0]!.at / 1000).toBeLessThanOrEqual(SHIP_HITS.firstS[1]);
			for (let i = 1; i < all.length; i++) {
				const gap = (all[i]!.at - all[i - 1]!.at) / 1000;
				expect(gap).toBeGreaterThanOrEqual(lo - 0.01);
				expect(gap).toBeLessThanOrEqual(hi + 0.01);
			}
			for (const { hit } of all) expect(hit.x > CITY.x0 && hit.x < CITY.x1).toBe(true);
		}
	});

	it('one that lands while a page is held from it is missed there, not put off', () => {
		const hit: ShipHit = { x: 1, z: 2, seed: 0.5, s: 0 };
		const on = { armed: true, blocked: false };
		const fresh = startShipHits(() => 0);
		const landed = stepWorldHits(fresh, 0.1, on, hit);
		expect(landed.fired).toEqual(hit);
		expect(stepWorldHits(landed.state, 0.1, on, null).state.hit!.s).toBeCloseTo(0.1);
		for (const held of [
			{ armed: false, blocked: false },
			{ armed: true, blocked: true }
		]) {
			const out = stepWorldHits(fresh, 0.1, held, hit);
			expect(out.fired).toBeNull();
			expect(stepWorldHits(out.state, 600, on, null).fired).toBeNull();
		}
	});
});
