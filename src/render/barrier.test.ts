import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Vector3 } from '@babylonjs/core/Maths/math';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { EVENT_MS } from '../core/barrier/barrier';
import { citySim } from '../core/city/simCity';
import { buildSpaceRules, cityRulesData, spaceRulesData } from '../core/net';
import { buildCityRules } from '../core/net/cityRules';
import { createRun, stepRun, type Run, type RunInput, type RunRules } from '../core/run';
import { barrierAllowed, barrierFor, createBarrierView } from './barrier';
import { WORLD_GROUP } from './groups';

let engine: NullEngine;
beforeEach(() => {
	engine = new NullEngine();
});
afterEach(() => engine.dispose());

function scene() {
	const s = new Scene(engine);
	new FreeCamera('eye', new Vector3(0, 0, -3000), s);
	return s;
}

describe('the barrier view (#265)', () => {
	it('creates nothing in the city, and the barrier in space', () => {
		const s = scene();
		const before = [
			s.meshes.length,
			s.materials.length,
			s.onBeforeRenderObservable.observers.length
		];
		expect(barrierFor(s, true)).toBeNull();
		expect([
			s.meshes.length,
			s.materials.length,
			s.onBeforeRenderObservable.observers.length
		]).toEqual(before);
		expect(barrierFor(s, false)).not.toBeNull();
		expect(s.meshes.length).toBe(before[0]! + 2);
	});

	it('draws one disc and its bolts during an event, none when not allowed, and renders', () => {
		const s = scene();
		const view = createBarrierView(s);
		const [disc, bolts] = view.meshes;
		expect([disc!.renderingGroupId, bolts!.renderingGroupId]).toEqual([WORLD_GROUP, WORLD_GROUP]);
		expect(disc!.isEnabled()).toBe(false);
		expect(view.frame(16, false)).toBeNull();
		const seen = { disc: 0, bolts: 0, max: 0 };
		for (let t = 0; t < EVENT_MS; t += 16) {
			view.frame(16, true);
			if (disc!.isEnabled()) seen.disc++;
			if (bolts!.isEnabled()) seen.bolts++;
		}
		expect(seen.disc).toBeGreaterThan(60);
		expect(seen.bolts).toBeGreaterThan(10);
		expect(() => s.render()).not.toThrow();
		// Cut at first contact: hidden at once.
		view.frame(16, false);
		expect(disc!.isEnabled()).toBe(false);
		expect(bolts!.isEnabled()).toBe(false);
	});
});

describe('when the barrier may go (#2510)', () => {
	const SEED = 4242;
	const search = `?cityseed=${SEED}`;
	const spaceRules = buildSpaceRules(spaceRulesData(''), null);
	const still: RunInput = {
		launch: () => false,
		intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0.5, boost: false })
	};

	/** The city's rules as main.ts builds them: `arrival` through the ceiling, or a joined world's. */
	function cityRules(arrival: boolean): RunRules {
		const data = cityRulesData(search, { seed: SEED, lowPower: false, arrival });
		const sim = citySim(search, SEED, { lowPower: false, graze: data.graze });
		return buildCityRules(data, null, { sim });
	}

	/** The view framed as main.ts frames it, a minute of the run: its events' frames and crackles. */
	function minute(start: Run, rules: RunRules) {
		let crackles = 0;
		const view = createBarrierView(scene(), { onHit: () => crackles++ });
		let run = start;
		let allowed = 0;
		let drawn = 0;
		for (let t = 0; t < 3600; t++) {
			run = stepRun(run, still, rules).run;
			const may = barrierAllowed({ run, rules, spaceRules });
			if (may) allowed++;
			if (view.frame(1000 / 60, may)) drawn++;
		}
		return { allowed, drawn, crackles };
	}

	it('never in a joined world’s city: no bolt, no crackle, on a page that booted in space', () => {
		const rules = cityRules(false);
		// main.ts joins from the deck: no intro, no arrival, in free flight for good.
		const run = createRun(rules, 'deck');
		expect([run.intro, run.arrival, run.mission.phase]).toEqual([null, null, 'free-flight']);
		expect(minute(run, rules)).toEqual({ allowed: 0, drawn: 0, crackles: 0 });
	});

	it('never in the city the space run arrives in', () => {
		const rules = cityRules(true);
		const run = createRun(rules, 'arrival', 150);
		expect(barrierAllowed({ run, rules, spaceRules })).toBe(false);
	});

	it('in space: not on the title, then from the deck, on a replay after a city too', () => {
		const title = createRun(spaceRules, 'title');
		expect(barrierAllowed({ run: title, rules: spaceRules, spaceRules })).toBe(false);
		// main.ts goes back to `spaceRules` on a replay, its arrival's city still built.
		const deck = createRun(spaceRules, 'deck');
		expect(barrierAllowed({ run: deck, rules: spaceRules, spaceRules })).toBe(true);
	});

	it('not from first contact on (#67)', () => {
		const deck = createRun(spaceRules, 'deck');
		const run = { ...deck, mission: { ...deck.mission, phase: 'contact' as const } };
		expect(barrierAllowed({ run, rules: spaceRules, spaceRules })).toBe(false);
	});
});
