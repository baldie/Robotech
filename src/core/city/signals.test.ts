import { describe, expect, it } from 'vitest';
import { BLACKOUT, Blackout } from './blackout';
import { dressCity, type Placement } from './dressing';
import type { ItemRef } from './kits';
import { macrossCity } from './levels';
import { EXPERIMENTS } from '../experiments';
import { UTILITY_POLE_ITEM } from './streetProps';
import {
	cycleAspect,
	facesAlongX,
	isSignal,
	pickSignalsRunning,
	SIGNAL_CHAR,
	SIGNALS,
	signalAspect,
	type Aspect
} from './signals';

const at = (item: ItemRef, x: number, z: number, yaw = 0, y = 0): Placement => ({
	item,
	x,
	y,
	z,
	yaw,
	scale: 1,
	prop: -1
});

const HALF = SIGNALS.greenMs + SIGNALS.amberMs;
const CYCLE = 2 * HALF;

/** Every aspect a signal shows over one cycle, sampled each 100 ms. */
const overCycle = (p: Placement, from = 0) => {
	const out: Aspect[] = [];
	for (let t = from; t < from + CYCLE; t += 100) out.push(cycleAspect(p, t));
	return out;
};

describe('signals still running (#2406)', () => {
	it('runs green, amber, then red, and back, by the clock', () => {
		const p = at('megaprops/signal', 0, 0, Math.PI / 2);
		expect(cycleAspect(p, 0)).toBe('green');
		expect(cycleAspect(p, SIGNALS.greenMs - 1)).toBe('green');
		expect(cycleAspect(p, SIGNALS.greenMs)).toBe('amber');
		expect(cycleAspect(p, HALF - 1)).toBe('amber');
		expect(cycleAspect(p, HALF)).toBe('red');
		expect(cycleAspect(p, CYCLE - 1)).toBe('red');
		expect(cycleAspect(p, CYCLE)).toBe('green');
		const seen = overCycle(p);
		for (const a of ['red', 'amber', 'green'] as const) expect(seen).toContain(a);
		expect(seen).not.toContain('off');
	});

	it('gives the cross street red while one way runs, and never both green', () => {
		const alongX = at('megaprops/signal', 40, 40, Math.PI / 2);
		const alongZ = at('megaprops/signal', 40, 40, 0);
		expect(facesAlongX(alongX.yaw)).toBe(true);
		expect(facesAlongX(alongZ.yaw)).toBe(false);
		for (let t = 0; t < CYCLE; t += 100) {
			const a = cycleAspect(alongX, t);
			const b = cycleAspect(alongZ, t);
			expect(a === 'red' || b === 'red', `t ${t}: ${a} / ${b}`).toBe(true);
			expect(a === 'red' && b === 'red', `t ${t}`).toBe(false);
		}
	});

	it('is the same for the same place and time (stateless), and steps down the street', () => {
		const a = at('megaprops/signal', 0, 0, Math.PI / 2);
		const b = at('megaprops/signal', 0, 0, (3 * Math.PI) / 2);
		expect(overCycle(a)).toEqual(overCycle(b));
		// A crossing further along starts its cycle later: the green wave.
		const later = at('megaprops/signal', SIGNALS.waveMps * 2, 0, Math.PI / 2);
		expect(cycleAspect(later, 2000)).toBe(cycleAspect(a, 0));
		expect(cycleAspect(later, SIGNALS.greenMs + 2000)).toBe('amber');
	});

	it('blinks amber at 1 Hz once it begins to fall', () => {
		const p = at('megaprops/signal', 0, 0, Math.PI / 2);
		const downAt = 5000;
		expect(signalAspect(p, 4999, { downAt })).toBe(cycleAspect(p, 4999));
		expect(signalAspect(p, 5000, { downAt })).toBe('amber');
		expect(signalAspect(p, 5000 + SIGNALS.blinkMs - 1, { downAt })).toBe('amber');
		expect(signalAspect(p, 5000 + SIGNALS.blinkMs, { downAt })).toBe('off');
		expect(signalAspect(p, 5000 + 2 * SIGNALS.blinkMs, { downAt })).toBe('amber');
		expect(SIGNALS.blinkMs * 2).toBe(1000);
	});

	it('goes dark when its block loses power, fallen or standing', () => {
		const p = at('megaprops/signal', 0, 0, Math.PI / 2);
		expect(signalAspect(p, 999, { darkAt: 1000 })).toBe(cycleAspect(p, 999));
		expect(signalAspect(p, 1000, { darkAt: 1000 })).toBe('off');
		for (let t = 2000; t < 4000; t += 100)
			expect(signalAspect(p, t, { downAt: 1500, darkAt: 1000 })).toBe('off');
	});

	it('draws each aspect in its own char, dark as a dead street lamp (-1)', () => {
		expect(SIGNAL_CHAR.off).toBe(-1);
		const lit = [SIGNAL_CHAR.red, SIGNAL_CHAR.amber, SIGNAL_CHAR.green];
		expect(new Set(lit).size).toBe(3);
		for (const c of lit) expect(c).toBeLessThan(-1.5);
	});

	it('knows both kits’ signals and nothing else', () => {
		expect(isSignal('megaprops/signal')).toBe(true);
		expect(isSignal('lights/signal')).toBe(true);
		expect(isSignal('megaprops/crossing')).toBe(false);
		expect(isSignal('megaprops/lamp')).toBe(false);
	});

	it('faces the dressed city’s signals along a street, so they run', () => {
		const placements = dressCity(macrossCity(5), { lowPower: false });
		const signals = placements.filter((p) => isSignal(p.item));
		expect(signals.length).toBeGreaterThan(0);
		// Each is a running signal: all three aspects over a cycle.
		for (const p of signals.slice(0, 20))
			expect(new Set(overCycle(p))).toEqual(new Set(['red', 'amber', 'green']));
	});

	it('is an Experimental toggle, off by default', () => {
		expect(pickSignalsRunning('')).toBe(false);
		expect(pickSignalsRunning('?signals=on')).toBe(true);
		expect(pickSignalsRunning('?signals=off')).toBe(false);
		const entry = EXPERIMENTS.find((e) => e.param === 'signals');
		expect(entry?.issue).toBe(2406);
		expect(entry?.options[0]?.value).toBeNull();
		expect(entry?.options[1]?.value).toBe('on');
	});
});

describe('the blackout reaches the signals (#2406)', () => {
	it('cuts a signal near a popped pole, later the further it stands', () => {
		const pole = at(UTILITY_POLE_ITEM, 0, 0);
		const near = at('megaprops/signal', 10, 5, Math.PI / 2);
		const far = at('megaprops/signal', 40, 10, Math.PI / 2);
		const out = at('megaprops/signal', BLACKOUT.reach + 5, 0, Math.PI / 2);
		const above = at('megaprops/signal', 5, 0, Math.PI / 2, BLACKOUT.rise + 2);
		const blackout = new Blackout([pole, near, far, out, above]);
		expect(blackout.cutAt(near, SIGNALS.lampSpacingM)).toBeUndefined();
		expect(blackout.trip(pole, 2000)).toBe(true);
		const tNear = blackout.cutAt(near, SIGNALS.lampSpacingM)!;
		const tFar = blackout.cutAt(far, SIGNALS.lampSpacingM)!;
		expect(tNear).toBeGreaterThan(2000);
		expect(tFar).toBeGreaterThan(tNear);
		expect(blackout.cutAt(out, SIGNALS.lampSpacingM)).toBeUndefined();
		expect(blackout.cutAt(above, SIGNALS.lampSpacingM)).toBeUndefined();
		// A new run: power back.
		blackout.reset();
		expect(blackout.cutAt(near, SIGNALS.lampSpacingM)).toBeUndefined();
	});

	it('a second pole the first one fed cuts the signals near it too (#2543)', () => {
		const a = at(UTILITY_POLE_ITEM, 0, 0);
		const b = at(UTILITY_POLE_ITEM, 40, 0);
		const s = at('megaprops/signal', 80, 0, Math.PI / 2);
		const blackout = new Blackout([a, b, s]);
		blackout.trip(a, 0);
		expect(blackout.cutAt(s, SIGNALS.lampSpacingM)).toBeUndefined();
		blackout.trip(b, 5000);
		expect(blackout.cutAt(s, SIGNALS.lampSpacingM)).toBeGreaterThan(5000);
	});

	it('takes the earliest of two pops', () => {
		const a = at(UTILITY_POLE_ITEM, 0, 0);
		const b = at(UTILITY_POLE_ITEM, BLACKOUT.reach + 10, 0);
		const s = at('megaprops/signal', 50, 0, Math.PI / 2);
		const blackout = new Blackout([a, b, s]);
		blackout.trip(b, 9000);
		const fromB = blackout.cutAt(s, SIGNALS.lampSpacingM)!;
		expect(blackout.trip(a, 1000)).toBe(true);
		const both = blackout.cutAt(s, SIGNALS.lampSpacingM)!;
		expect(both).toBeLessThan(fromB);
		expect(both).toBe(1000 + Math.ceil(50 / SIGNALS.lampSpacingM) * BLACKOUT.stepMs);
	});
});
