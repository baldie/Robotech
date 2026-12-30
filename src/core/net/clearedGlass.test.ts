/**
 * Going through a broken window (#3389), in Macross City and the Earth town
 * alike: the last of its glass is knocked out, said once, and gone for the run.
 * On the rules both a page and a server build (core/net/cityRules).
 */
import { describe, expect, it } from 'vitest';
import { Panes, type Pane } from '../city/glass';
import { citySim, type CitySim } from '../city/simCity';
import * as onFoot from '../onfoot';
import { placePilot } from '../onfoot/placePilot';
import { createWorld, joinWorld, stepWorld } from '../players/world';
import { afoot, calm, code, hands, sim as macross } from '../players/stepWorld.checks';
import { stepRun, type Run, type RunRules, type RunStep } from '../run';
import { buildCityRules } from './cityRules';
import { cityRulesData } from './rules';
import { startRun } from './start';

const SEARCH = '?biome=earth&cityseed=5&scout=off';
const data = cityRulesData(SEARCH, { seed: 5, lowPower: false, arrival: false });
const town = citySim(SEARCH, 5, { lowPower: false, graze: data.graze });
const townRules = buildCityRules(data, code, { sim: town });

interface Place {
	readonly sim: CitySim;
	readonly rules: RunRules;
	readonly begin: () => Run;
}
const PLACES: Record<string, Place> = {
	'Macross City': { sim: macross, rules: calm, begin: () => afoot(calm) },
	'the Earth town': {
		sim: town,
		rules: townRules,
		begin: () => startRun(townRules, { from: 'deck', speed: 0, stages: [] })
	}
};

/** Windows a pilot in the street can jump through, one a building, spread over the place. */
function windowsOf({ sim }: Place, most: number): Pane[] {
	const panes = sim.roam.panes ?? new Panes(sim.layout);
	const found = sim.layout.buildings.flatMap((b, id) => {
		if (b.prefab || b.depot) return [];
		const low = panes
			.ofBuilding(id)
			.filter((p) => p.y - p.height / 2 - p.ground < 1.2 && p.width > 1 && p.height > 1);
		return low.length ? [low[Math.floor(low.length / 2)]!] : [];
	});
	const every = Math.max(1, Math.floor(found.length / most));
	return found.filter((_, k) => k % every === 0).slice(0, most);
}

const RUN = { ...onFoot.STAND_STILL, forward: 1, sprint: true };
/** Metres before the glass a jump starts, and how long it is run. */
const OFF = 2.5;
const TICKS = 60;

/** A run and jump at `pane`, `aside` m along the wall from its middle: from the street, or from the room. */
function jump(place: Place, run: Run, pane: Pane, from: 'street' | 'room', aside = 0): RunStep[] {
	const s = from === 'street' ? 1 : -1;
	const [ox, oz] = [pane.out[0] * s, pane.out[1] * s];
	const at = {
		x: pane.x + ox * OFF + pane.along[0] * aside,
		y: pane.ground + 0.05,
		z: pane.z + oz * OFF + pane.along[1] * aside
	};
	let now = placePilot(run, place.rules, at, Math.atan2(-ox, -oz));
	const steps: RunStep[] = [];
	for (let t = 0; t < TICKS; t++) {
		const step = stepRun(now, hands({ foot: () => ({ ...RUN, jump: t === 10 }) }), place.rules);
		steps.push(step);
		now = step.run;
	}
	return steps;
}
/** Metres the pilot ended past the glass, away from where they set off. */
const past = (steps: RunStep[], pane: Pane, from: 'street' | 'room') => {
	const p = steps.at(-1)!.run.foot!.position;
	const d = (p.x - pane.x) * pane.out[0] + (p.z - pane.z) * pane.out[1];
	return from === 'street' ? -d : d;
};
/** Metres from the window's middle, along the wall, where they last came through the wall's line. */
const crossedAt = (steps: RunStep[], pane: Pane, from: 'street' | 'room') => {
	let t = steps.length - 1;
	while (t > 0 && past(steps.slice(0, t), pane, from) > 0) t--;
	const p = steps[t]!.run.foot!.position;
	return (p.x - pane.x) * pane.along[0] + (p.z - pane.z) * pane.along[1];
};
const said = (steps: RunStep[]) => steps.flatMap((s) => (s.glass?.cleared ?? []).map((p) => p.id));

for (const [name, place] of Object.entries(PLACES))
	describe(`a jump through a broken window in ${name} (#3389)`, () => {
		const windows = windowsOf(place, 10);
		const brokenAt = (pane: Pane): Run => ({ ...place.begin(), broken: [pane.id] });

		for (const from of ['street', 'room'] as const)
			it(`from the ${from}: clears that window once, and it stays clear`, () => {
				const tried = windows.map((pane) => {
					const first = jump(place, brokenAt(pane), pane, from);
					const after = first.at(-1)!.run;
					const out = past(first, pane, from) > 0.3;
					const inside = Math.abs(crossedAt(first, pane, from)) <= pane.width / 2;
					return { pane, first, after, through: out && inside, around: out && !inside };
				});
				const went = tried.filter((t) => t.through);
				// Something may stand in the way of the odd one: most let them through.
				expect(went.length).toBeGreaterThanOrEqual(Math.ceil(windows.length * 0.6));
				// Turned aside by the furniture and out by the door next to it (#3444): the glass stays.
				expect(tried.filter((t) => t.around).flatMap((t) => said(t.first))).toEqual([]);
				expect(went.map((t) => said(t.first))).toEqual(went.map((t) => [t.pane.id]));
				expect(went.map((t) => t.after.clearedPanes)).toEqual(went.map((t) => [t.pane.id]));
				// Still broken: a way in, and a round's way through, as before.
				expect(went.map((t) => t.after.broken)).toEqual(went.map((t) => [t.pane.id]));
				// Again, and from the other side: through it as before, and not a word.
				const again = went.flatMap((t) =>
					(['street', 'room'] as const).map((side) => {
						const steps = jump(place, t.after, t.pane, side);
						return { said: said(steps), kept: steps.at(-1)!.run.clearedPanes };
					})
				);
				expect(again.flatMap((a) => a.said)).toEqual([]);
				expect(again.map((a) => a.kept)).toEqual(went.flatMap((t) => [[t.pane.id], [t.pane.id]]));
			});

		it('leaves the glass to a jump beside it, and one at it that stops short', () => {
			const pane = windows.find(
				(p) => past(jump(place, brokenAt(p), p, 'street'), p, 'street') > 0.3
			);
			expect(pane).toBeDefined();
			const run = brokenAt(pane!);
			const beside = jump(place, run, pane!, 'street', pane!.width / 2 + 0.6);
			expect(said(beside)).toEqual([]);
			// Its first strides and the jump's push, not yet at the glass.
			const short = jump(place, run, pane!, 'street').slice(0, 12);
			expect(said(short)).toEqual([]);
			expect([beside, short].map((s) => s.at(-1)!.run.clearedPanes)).toEqual([
				undefined,
				undefined
			]);
			// ...and the same window, gone through, does lose it.
			expect(said(jump(place, run, pane!, 'street'))).toEqual([pane!.id]);
		});
	});

it('a window one player clears is clear for everybody, and everybody is told once (#3389)', () => {
	const place = PLACES['Macross City']!;
	const pane = windowsOf(place, 10).find(
		(p) => past(jump(place, { ...place.begin(), broken: [p.id] }, p, 'street'), p, 'street') > 0.3
	);
	expect(pane).toBeDefined();
	const [ox, oz] = pane!.out;
	const at = { x: pane!.x + ox * OFF, y: pane!.ground + 0.05, z: pane!.z + oz * OFF };
	const ada = placePilot(
		{ ...place.begin(), broken: [pane!.id] },
		place.rules,
		at,
		Math.atan2(-ox, -oz)
	);
	let world = joinWorld(createWorld(ada, 'ada'), 'ben', place.begin());
	const told: unknown[] = [];
	for (let t = 0; t < TICKS; t++) {
		const out = stepWorld(
			world,
			{ ada: hands({ foot: () => ({ ...RUN, jump: t === 10 }) }), ben: hands() },
			place.rules
		);
		world = out.world;
		for (const e of out.events)
			if (e.kind === 'glass' && (e.said as RunStep['glass'])?.cleared) told.push(e.who ?? 'world');
	}
	expect(world.clearedPanes).toEqual([pane!.id]);
	expect(told).toHaveLength(1);
});
