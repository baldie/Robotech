/**
 * Window dolls (#1483): one or two protoculture dolls a run behind a
 * third-floor window (#2008), reachable by today's Battloid arm, the same for the
 * same city, glinting to the Veritech and never on foot; the other dolls
 * where they were.
 */
import { describe, expect, it } from 'vitest';
import { createMode, defaultBattloidTuning, tapForm, type ModeState } from '../guardian/guardian';
import { defaultReachTuning, reachOffer } from '../guardian/reach';
import { createReachFinder, windowTarget } from '../guardian/reachTargets';
import { dollsShown, glintsNow } from '../guardian/windowCut';
import { EXPERIMENTS } from '../experiments';
import { GLINT_MS } from '../mission/glint';
import { createProtoculture } from '../onfoot/protoculture';
import { interiorFor } from './interior';
import { groundAt, macrossCity } from './levels';
import { pickupsFor, protocultureCounts } from './protoculture';
import {
	glintAt,
	WINDOW_DOLLS,
	WINDOW_GLINT,
	windowDolls,
	windowGlints,
	windowDollsKnown,
	warmWindowDolls,
	type WindowDoll
} from './windowDolls';

const SEEDS = [3, 8, 21];
const cities = SEEDS.map((seed) => macrossCity(seed));

const battloid = (): ModeState => ({
	...tapForm(createMode()),
	form: 'battloid',
	progress: 1,
	stand: 1,
	grounded: true
});

/** The pickups' world as the protoculture reads it: the city's insides, built as asked. */
const worldOf = (layout: ReturnType<typeof macrossCity>) => ({
	layout,
	interior: (id: number) => interiorFor(layout, id),
	at: () => [] as number[]
});

describe('window dolls (#1483)', () => {
	it('one or two a run, on a third floor (#2008), just behind one of its panes', () => {
		for (const layout of cities) {
			const dolls = windowDolls(layout);
			expect(dolls.length).toBeGreaterThanOrEqual(1);
			expect(dolls.length).toBeLessThanOrEqual(2);
			for (const d of dolls) {
				const inside = interiorFor(layout, d.building);
				expect(d.floor).toBe(2);
				expect(d.y).toBeCloseTo(inside.floors[2]!.y, 6);
				// Its pane is on that storey: the hand goes to a third-floor window.
				expect(d.window.y).toBeGreaterThan(inside.floors[2]!.y);
				expect(d.window.y).toBeLessThan(inside.floors[2]!.ceiling);
				// In from the glass by about the inset: just behind it, not across the room.
				const w = d.window;
				const depth = (w.x - d.x) * w.out[0] + (w.z - d.z) * w.out[1];
				expect(depth).toBeGreaterThan(0.6);
				expect(depth).toBeLessThan(WINDOW_DOLLS.inset + WINDOW_DOLLS.slack);
			}
		}
	});

	it("is reachable by today's arm: a Battloid on the street facing the window is offered it", () => {
		for (const layout of cities) {
			const dolls = windowDolls(layout);
			expect(dolls.length).toBeGreaterThan(0);
			const finder = createReachFinder(layout, () => ({
				placed: () => null,
				rubble: () => [],
				windows: () => dolls
			}));
			for (const d of dolls) {
				const w = d.window;
				// Stood 8 m out from the glass, past the graze's 7 m, nose to the wall.
				const x = w.x + w.out[0] * 8,
					z = w.z + w.out[1] * 8;
				const soles = groundAt(layout, x, z);
				const at = { x, y: soles + defaultBattloidTuning.footHeight, z };
				const nose = { x: -w.out[0], y: 0, z: -w.out[1] };
				const offer = reachOffer(
					battloid(),
					at,
					soles,
					nose,
					finder(at, defaultReachTuning.arm, () => true),
					defaultReachTuning
				);
				expect(offer?.id).toBe(d.id);
				expect(offer?.window?.pane).toBe(w.pane);
			}
		}
	});

	it('the same seed gives the same windows; a new game a new city, new windows', () => {
		const again = macrossCity(SEEDS[0]!);
		expect(windowDolls(cities[0]!).length).toBeGreaterThan(0);
		const strip = (ds: readonly WindowDoll[]) => ds.map((d) => [d.id, d.window.pane, d.x, d.z]);
		expect(strip(windowDolls(again))).toEqual(strip(windowDolls(cities[0]!)));
		const panes = new Set(cities.map((c) => windowDolls(c)[0]!.window.pane));
		expect(panes.size).toBeGreaterThan(1);
	});

	it('a death keeps them: the run starting over in the same city has the same, all back', () => {
		const layout = cities[0]!;
		const p = createProtoculture(worldOf(layout), { windows: true });
		const before = p.windows().map((d) => d.id);
		expect(before.length).toBeGreaterThan(0);
		p.mirror([before[0]!]);
		expect(p.collected.size).toBe(1);
		p.reset();
		expect(p.windows().map((d) => d.id)).toEqual(before);
		expect(p.collected.size).toBe(0);
	});

	it('every other doll stays where it was, and none share a building with a window doll', () => {
		const layout = cities[1]!;
		const holders = [...protocultureCounts(layout).keys()].slice(0, 4);
		const on = createProtoculture(worldOf(layout), { windows: true });
		const off = createProtoculture(worldOf(layout));
		for (const id of holders) {
			expect(on.in(id)).toEqual(pickupsFor(layout, interiorFor(layout, id)));
			expect(on.in(id)).toEqual(off.in(id));
		}
		expect(on.windows().length).toBeGreaterThan(0);
		for (const d of on.windows()) {
			expect(protocultureCounts(layout).has(d.building)).toBe(false);
			// On foot, the window doll is its building's pickup, to walk to as any other.
			expect(on.in(d.building).map((p) => p.id)).toEqual([d.id]);
		}
		expect(off.windows()).toEqual([]);
	});

	it('ships on, with no toggle (#1778 verdict A, #1863)', () => {
		expect(EXPERIMENTS.some((e) => e.param === 'windowdolls')).toBe(false);
	});
});

describe('the window glint (#1483)', () => {
	const dolls = windowDolls(cities[0]!);
	const rules = { reach: { targets: () => [], windows: () => dolls } };
	const at = (foot: unknown, form: 'fighter' | 'guardian' | 'battloid') => ({
		foot,
		mode: { ...createMode(), form }
	});

	it('shows in all three Veritech modes, and not on foot', () => {
		expect(dolls.length).toBeGreaterThan(0);
		for (const form of ['fighter', 'guardian', 'battloid'] as const)
			expect(glintsNow(at(null, form), rules, () => true)).toHaveLength(dolls.length);
		expect(
			glintsNow(at({ position: { x: 0, y: 0, z: 0 } }, 'battloid'), rules, () => true)
		).toEqual([]);
		// The dolls in their rooms too: drawn from the Veritech, the building's own on foot.
		expect(dollsShown(at(null, 'fighter'), rules, () => true)).toHaveLength(dolls.length);
		expect(
			dollsShown(at({ position: { x: 0, y: 0, z: 0 } }, 'battloid'), rules, () => true)
		).toEqual([]);
	});

	it('only for those still to take', () => {
		expect(dolls.length).toBeGreaterThan(0);
		expect(windowGlints(dolls, new Set([dolls[0]!.id]), false)).toHaveLength(dolls.length - 1);
	});

	it('on the glass, inside its pane, out of the wall', () => {
		expect(dolls.length).toBeGreaterThan(0);
		for (const d of dolls) {
			const g = glintAt(d);
			const w = d.window;
			expect(Math.abs(g.y - w.y)).toBeLessThanOrEqual(w.height / 2);
			const out = (g.x - w.x) * w.out[0] + (g.z - w.z) * w.out[1];
			expect(out).toBeGreaterThan(0);
			expect(out).toBeLessThan(0.8);
		}
	});

	it('flashes (#1840): a short burst in held cel steps, dark between, about once a second', () => {
		const g = WINDOW_GLINT;
		expect(g.shape).toBe('round');
		// One burst a period, then dark: not a glow that never goes out.
		const ms = Array.from({ length: g.periodMs }, (_, t) => g.flash(t));
		const burst = g.steps[g.steps.length - 1]![0];
		expect(ms.slice(0, burst).every((v) => v > 0)).toBe(true);
		expect(ms.slice(burst).every((v) => v === 0)).toBe(true);
		expect(burst).toBeLessThanOrEqual(GLINT_MS);
		// Held steps, as the star's cel animation: a few distinct sizes, one at the full peak.
		expect(new Set(ms.filter((v) => v > 0)).size).toBe(g.steps.length);
		expect(Math.max(...ms)).toBe(1);
		// It repeats on the sim clock, and reads the same before zero.
		expect(g.flash(g.periodMs * 7 + 100)).toBe(g.flash(100));
		expect(g.flash(-g.periodMs + 100)).toBe(g.flash(100));
		// About once a second.
		expect(g.periodMs).toBeGreaterThanOrEqual(800);
		expect(g.periodMs).toBeLessThanOrEqual(1500);
	});

	it('never flashes more than 3 times a second (WCAG 2.3.1)', () => {
		const g = WINDOW_GLINT;
		expect(g.maxPerSecond).toBeLessThanOrEqual(3);
		// Count dark-to-lit edges over every one-second window, a millisecond at a time.
		const lit = Array.from({ length: 5000 }, (_, t) => g.flash(t) > 0);
		const edges = lit.map((on, t) => on && !lit[t - 1] && t > 0);
		for (let t0 = 1; t0 + 1000 <= lit.length; t0 += 50) {
			const n = edges.slice(t0, t0 + 1000).filter(Boolean).length;
			expect(n).toBeLessThanOrEqual(g.maxPerSecond);
		}
	});

	it('is larger (#1840): about twice the old 1.8 m and 30 px, to catch the eye', () => {
		expect(WINDOW_GLINT.size).toBeGreaterThanOrEqual(3.5);
		expect(WINDOW_GLINT.minPx).toBeGreaterThanOrEqual(60);
	});

	it('a window doll target goes through its pane', () => {
		expect(dolls.length).toBeGreaterThan(0);
		const t = windowTarget(dolls[0]!);
		expect(t.through).toBe('window');
		expect(t.window?.pane).toBe(dolls[0]!.window.pane);
	});
});

describe('placing the window dolls ahead of need, a slice a frame (#1619)', () => {
	/** A clock that says each slice spent the whole budget: one slice a call. */
	const ticking = () => {
		let t = 0;
		return () => (t += 10);
	};

	it('the same dolls placed at once, warmed a slice at a time, or finished part way', () => {
		const seed = SEEDS[1]!;
		const whole = windowDolls(macrossCity(seed), { offices: true });
		expect(whole.length).toBeGreaterThan(0);
		const fresh = macrossCity(seed);
		expect(windowDollsKnown(fresh, { offices: true })).toBeNull();
		const now = ticking();
		let frames = 1;
		while (!warmWindowDolls(fresh, { offices: true }, 5, now)) {
			expect(windowDollsKnown(fresh, { offices: true })).toBeNull();
			frames++;
		}
		// Spread over many frames, not one.
		expect(frames).toBeGreaterThan(10);
		expect(windowDollsKnown(fresh, { offices: true })).toEqual(whole);
		expect(windowDolls(fresh, { offices: true })).toBe(windowDollsKnown(fresh, { offices: true }));
		expect(warmWindowDolls(fresh, { offices: true }, 5, now)).toBe(true);
		// Asked for part way through: finished there and then, the same.
		const part = macrossCity(seed);
		warmWindowDolls(part, { offices: true }, 5, now);
		warmWindowDolls(part, { offices: true }, 5, now);
		expect(windowDollsKnown(part, { offices: true })).toBeNull();
		expect(windowDolls(part, { offices: true })).toEqual(whole);
		// Plain and office insides are placed apart.
		expect(windowDollsKnown(part)).toBeNull();
	});

	it('the protoculture warms them, and its window list is the same as placed at once', () => {
		const layout = macrossCity(SEEDS[2]!);
		const p = createProtoculture(worldOf(layout), { windows: true });
		expect(p.windowsKnown()).toBeNull();
		const now = ticking();
		while (!p.warmWindows(5, now));
		expect(p.windowsKnown()).toEqual(windowDolls(macrossCity(SEEDS[2]!)));
		expect(p.windows()).toBe(p.windowsKnown());
		// Off: nothing to warm, none known.
		const off = createProtoculture(worldOf(layout));
		expect(off.warmWindows(5, now)).toBe(true);
		expect(off.windowsKnown()).toEqual([]);
	});

	it('no one slice is anywhere near the whole placement', () => {
		// A count, not a stopwatch (#1714): with no budget each call is one step,
		// so the placement takes many calls, each a small part of the whole.
		const layout = macrossCity(SEEDS[1]!);
		const now = ticking();
		let slices = 1;
		while (!warmWindowDolls(layout, { offices: true }, 0, now)) slices++;
		expect(slices).toBeGreaterThan(10);
	});
});
