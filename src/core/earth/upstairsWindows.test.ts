import { describe, expect, it } from 'vitest';
import type { Pane } from '../city/glass';
import { createInteriors } from '../city/interior';
import { citySim } from '../city/simCity';
import { cityRulesData } from '../net';
import { buildCityRules } from '../net/cityRules';
import { startRun } from '../net/start';
import * as onFoot from '../onfoot';
import { placePilot } from '../onfoot/placePilot';
import { code, hands } from '../players/hands.checks';
import { stepRun, type Run } from '../run';

// One jump puts the rider on a broken upstairs window's sill, and from there they walk on
// out or back in (#4506). The edge that keeps somebody off a long drop held them on it.
const SEARCH = '?biome=earth&cityseed=5';
const data = cityRulesData(SEARCH, { seed: 5, lowPower: false, arrival: false });
const sim = citySim(SEARCH, 5, { lowPower: false, graze: data.graze });
const rules = buildCityRules(data, code, { sim });
const { buildings } = sim.layout;
const insides = createInteriors(sim.layout, buildings.length);
const base: Run = { ...startRun(rules, { from: 'deck', speed: 0, stages: [] }), scouts: [] };

interface Window {
	readonly pane: Pane;
	/** The floor inside it (m). */
	readonly floor: number;
	readonly name: string;
}
const bottom = (p: Pane) => p.y - p.height / 2;
/** Every window of a building, by the storey it is on: tall enough to stand in, clear of the floor's inner walls. */
const windowsOf = (id: number): Window[] => {
	const { lot, prefab, parts } = buildings[id]!;
	const { floors } = insides.interiorFor(id);
	return rules
		.windows!.all.filter(
			(p) => p.x > lot.x0 - 1 && p.x < lot.x1 + 1 && p.z > lot.z0 - 1 && p.z < lot.z1 + 1
		)
		.flatMap((pane, i) => {
			const f = floors.filter((q) => q.y < bottom(pane) + 0.05).at(-1);
			// A storey of its own: a window over a double-height shop has no floor by it.
			if (!f || bottom(pane) - f.y > 1.3 || pane.height < 1.49) return [];
			const name = `${prefab?.id ?? parts[0]!.facade} ${id}.${i}`;
			return [{ pane, floor: f.y, name }];
		});
};
const all = buildings.flatMap((_, id) => windowsOf(id));
const upstairs = all.filter((w) => w.floor > 1);
const downstairs = all.filter((w) => w.floor < 1 && !w.pane.shop);
/** One in `n` of them, from all over town, with every home that has one upstairs. */
const some = (list: readonly Window[], n: number) => list.filter((_, i) => i % n === 0);

/** 1: going in from outside. -1: going out from the room. */
type Side = 1 | -1;
/** How far past the outer face of the window's wall (m), the way they go. */
const past = ({ pane: p }: Window, side: Side, run: Run) => {
	const { x, z } = run.foot!.position;
	return -((x - p.x) * p.out[0] + (z - p.z) * p.out[1]) * side;
};
/** How far along the wall from its middle (m). */
const along = ({ pane: p }: Window, run: Run) =>
	Math.abs((run.foot!.position.x - p.x) * p.along[0] + (run.foot!.position.z - p.z) * p.along[1]);
/** Broken before the run began, or never glazed. */
const open = (p: Pane) => !!p.open || !!base.broken?.includes(p.id);
/** The pilot `off` metres short of the glass, `aside` along the wall, soles at `y`, facing it. */
function stand(w: Window, side: Side, off: number, y: number, broken = true, aside = 0): Run {
	const p = w.pane;
	const [ox, oz] = [p.out[0] * side, p.out[1] * side];
	const at = { x: p.x + ox * off + p.along[0] * aside, y, z: p.z + oz * off + p.along[1] * aside };
	const run = broken ? { ...base, broken: [...(base.broken ?? []), p.id] } : base;
	return placePilot(run, rules, at, Math.atan2(-ox, -oz));
}
/** Forward held, and one jump at step `jump`, till they are `far` past it or 1.7 s are up. */
function go(w: Window, side: Side, run: Run, far: number, jump = -1): Run {
	for (let t = 0; t < 100 && past(w, side, run) < far; t++)
		run = stepRun(
			run,
			hands({ foot: () => ({ ...onFoot.STAND_STILL, forward: 1, jump: t === jump }) }),
			rules
		).run;
	return run;
}
/** Steps into the run-up at which the one jump is tried. */
const JUMPS = [0, 6, 12, 18] as const;

describe('a broken upstairs window of the Earth town (#4506)', () => {
	it('is walked out of from its sill, in houses, shops and homes', () => {
		const tried = some(upstairs, 30);
		expect(new Set(tried.map((w) => w.name.split(' ')[0])).size).toBeGreaterThan(2);
		const stuck = tried.filter(
			(w) => past(w, -1, go(w, -1, stand(w, -1, 0.17, bottom(w.pane)), 0.8)) < 0.8
		);
		expect(stuck.map((w) => w.name)).toEqual([]);
	});

	it('is walked into from its sill', () => {
		const stuck = some(upstairs, 30).filter(
			(w) => past(w, 1, go(w, 1, stand(w, 1, -0.17, bottom(w.pane)), 0.7)) < 0.7
		);
		expect(stuck.map((w) => w.name)).toEqual([]);
	});

	it('never strands on its sill somebody who jumped at it from the room', () => {
		const stranded: string[] = [];
		let through = 0;
		for (const w of some(upstairs, 70))
			for (const jump of JUMPS) {
				const run = go(w, -1, stand(w, -1, 1.6, w.floor), 0.8, jump);
				if (past(w, -1, run) >= 0.8) through++;
				else if (run.foot!.grounded && run.foot!.position.y > w.floor + 0.5)
					stranded.push(`${w.name} at ${jump}`);
			}
		expect(stranded).toEqual([]);
		expect(through).toBeGreaterThan(15);
	});

	it('leaves its wall solid beside it, and a whole window shut', () => {
		const wrong: string[] = [];
		for (const w of some(upstairs, 70))
			for (const jump of JUMPS) {
				const shut = go(w, -1, stand(w, -1, 1.6, w.floor, false), 0.1, jump);
				if (!open(w.pane) && past(w, -1, shut) > 0) wrong.push(`${w.name}: whole`);
				const aside = w.pane.width / 2 + 0.3;
				const beside = go(w, -1, stand(w, -1, 1.6, w.floor, true, aside), 0.1, jump);
				// An inner wall there may shove them along to the window itself, and out of that.
				if (past(w, -1, beside) > 0 && along(w, beside) > w.pane.width / 2)
					wrong.push(`${w.name}: beside`);
			}
		expect(wrong).toEqual([]);
	});

	it('leaves the ground floor’s ways through, in and out', () => {
		for (const side of [1, -1] as const) {
			const tried = some(downstairs, 40);
			const through = tried.filter((w) =>
				Array.from({ length: 16 }, (_, i) => i * 2).some(
					(jump) =>
						past(w, side, go(w, side, stand(w, side, 1.6, side === 1 ? 0 : w.floor), 0.8, jump)) >=
						0.8
				)
			);
			expect(through.length / tried.length, `side ${side}`).toBeGreaterThan(0.8);
		}
	});
});
