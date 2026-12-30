import { describe, expect, it } from 'vitest';
import { breakKindOf } from '../city/breakables';
import { itemSize } from '../city/kits';
import { Panes, type Pane } from '../city/glass';
import { streetProps } from '../city/street';
import { citySim } from '../city/simCity';
import { cityRulesData } from '../net';
import { buildCityRules } from '../net/cityRules';
import { startRun } from '../net/start';
import * as onFoot from '../onfoot';
import { BLASTER } from '../onfoot/blaster';
import { SHOULDER } from '../onfoot/camera';
import { placePilot } from '../onfoot/placePilot';
import { afoot, calm, code, hands } from '../players/stepWorld.checks';
import { stepEvents } from '../players/events';
import { scoutAt } from './scout';
import { stepRun, type Run, type RunInput, type RunRules, type RunStep } from '../run';

const SEARCH = '?biome=earth&cityseed=5';
const data = cityRulesData(SEARCH, { seed: 5, lowPower: false, arrival: false });
const sim = citySim(SEARCH, 5, { lowPower: false, graze: data.graze });
const rules = buildCityRules(data, code, { sim });
const begin = (): Run => startRun(rules, { from: 'deck', speed: 0, stages: [] });
const still = onFoot.STAND_STILL;

const press = hands({ shoot: () => true });
const RUN = { ...still, forward: 1, sprint: true };

function play(run: Run, ticks: number, input: (t: number) => RunInput, r: RunRules = rules) {
	const steps: RunStep[] = [];
	for (let t = 0; t < ticks; t++) {
		const step = stepRun(run, input(t), r);
		steps.push(step);
		run = step.run;
	}
	return steps;
}
/** One press, then `ticks` with the hands off it. */
const shootOnce = (run: Run, ticks: number, r?: RunRules) =>
	play(run, ticks, (t) => (t ? hands() : press), r);

/** The pilot `off` metres before `pane`, looking at its middle. */
function before(run: Run, pane: Pick<Pane, 'x' | 'y' | 'z' | 'out'>, off: number): Run {
	const [ox, oz] = pane.out;
	// The reticle is over the right shoulder: that far to the left, it is on the middle.
	const at = {
		x: pane.x + ox * off + oz * SHOULDER.right,
		y: 0,
		z: pane.z + oz * off - ox * SHOULDER.right
	};
	const placed = placePilot(run, rules, at, Math.atan2(-ox, -oz));
	const pitch = Math.atan2(pane.y - (onFoot.PILOT.height - 0.12 + SHOULDER.up), off);
	return { ...placed, foot: { ...placed.foot!, pitch } };
}

const all = sim.layout.buildings.flatMap((_, id) =>
	new Panes(sim.layout).ofBuilding(id).map((pane) => ({ id, pane }))
);
const gone = new Set(sim.brokenPanes.map((p) => p.id));
/** Whole ground-floor windows with open ground before them and a clear floor inside. */
const whole = all.filter(({ pane }) => pane.y < 3 && !pane.shop && !gone.has(pane.id));
const lotOf = (id: number) => sim.layout.buildings[id]!.lot;
const within = (id: number, p: { x: number; z: number }) => {
	const l = lotOf(id);
	return p.x > l.x0 && p.x < l.x1 && p.z > l.z0 && p.z < l.z1;
};

describe('the hand blaster in the Earth town (#2896)', () => {
	it('shoots out a ground-floor window, and the pilot jumps in through it', () => {
		const tried = whole.slice(0, 12).map(({ id, pane }) => {
			const run = before(begin(), pane, 5);
			const jump = (r: Run) =>
				play(r, 90, (t) => hands({ foot: () => ({ ...RUN, tilt: 0, jump: t === 12 }) })).at(-1)!
					.run;
			const shot = shootOnce(run, 20);
			return {
				broke: shot.at(-1)!.run.broken!.includes(pane.id),
				told: shot.some((s) => s.glass?.broke.some((b) => b.pane.id === pane.id)),
				shut: within(id, jump(run).foot!.position),
				open: within(id, jump(shot.at(-1)!.run).foot!.position)
			};
		});
		expect(tried.map((t) => t.broke)).toEqual(tried.map(() => true));
		expect(tried.map((t) => t.told)).toEqual(tried.map(() => true));
		// Glass still in it, it is wall.
		expect(tried.map((t) => t.shut)).toEqual(tried.map(() => false));
		// Something may stand under the odd one inside: most let them in.
		expect(tried.filter((t) => t.open).length).toBeGreaterThanOrEqual(9);
	}, 20_000);

	it('breaks one from the inside, and only the one it was aimed at', () => {
		const { pane } = whole[0]!;
		const [ox, oz] = pane.out;
		const run = before(begin(), { ...pane, out: [-ox, -oz] }, 2);
		const now = shootOnce(run, 5).at(-1)!.run;
		expect(now.broken!.filter((id) => !gone.has(id))).toEqual([pane.id]);
	});

	it('flies in through a window already gone, to what is behind it', () => {
		const opens = all.filter(({ pane }) => pane.y < 3 && gone.has(pane.id)).slice(0, 6);
		let landed = 0;
		for (const { pane: open } of opens) {
			const run = before(begin(), open, 5);
			const shot = shootOnce(run, 1)[0]!.blaster?.shot;
			expect(shot).toBeDefined();
			// Past the glass, by more than the wall is thick.
			const deep = -((shot!.to.x - open.x) * open.out[0] + (shot!.to.z - open.z) * open.out[1]);
			expect(deep).toBeGreaterThan(0.5);
			if (shot!.lands === 'world') landed++;
		}
		expect(landed).toBeGreaterThanOrEqual(4);
	});

	it('breaks a crate with one shot', () => {
		const props = streetProps(sim);
		const id = props.findIndex((p) => breakKindOf(p.item) === 'heap');
		expect(id).toBeGreaterThanOrEqual(0);
		const crate = props[id]!;
		// From the side away from its house.
		const lot = sim.layout.buildings
			.map((b) => b.lot)
			.sort(
				(a, b) =>
					Math.hypot((a.x0 + a.x1) / 2 - crate.x, (a.z0 + a.z1) / 2 - crate.z) -
					Math.hypot((b.x0 + b.x1) / 2 - crate.x, (b.z0 + b.z1) / 2 - crate.z)
			)[0]!;
		const out: [number, number] =
			crate.x < lot.x0 ? [-1, 0] : crate.x > lot.x1 ? [1, 0] : crate.z < lot.z0 ? [0, -1] : [0, 1];
		const mid = { x: crate.x, y: itemSize(crate.item)[1] / 2, z: crate.z, out };
		const steps = shootOnce(before(begin(), mid, 3), 30);
		expect(steps.flatMap((s) => s.street?.broke ?? []).map((b) => b.id)).toContain(id);
		expect(steps.at(-1)!.run.street!.breaks.gone[id]).toBe('heap');
	});

	it('gives the pilot away a little with every shot, as an event of theirs', () => {
		const run = begin();
		const step = stepRun(run, press, rules);
		expect(step.blaster?.ping).toEqual({ at: step.run.foot!.position, reach: BLASTER.ping });
		expect(stepEvents('ada', run, step, rules).find((e) => e.kind === 'blaster')).toMatchObject({
			who: { player: 'ada' },
			at: step.run.foot!.position
		});
		// Not between shots, nor for a press it has no shot for.
		expect(play(step.run, 5, () => press).some((s) => s.blaster?.ping)).toBe(false);
	});

	it('overheats, waits, and costs the pilot nothing else', () => {
		const run = begin();
		const steps = play(run, 200, (t) => (t % 20 ? hands() : press));
		expect(steps.filter((s) => s.blaster?.shot).length).toBe(BLASTER.gun.base);
		expect(steps.flatMap((s) => s.blaster?.cue ?? [])[0]).toBe('overheat');
		const end = steps.at(-1)!.run;
		expect([end.meters, end.wallet]).toEqual([run.meters, run.wallet]);
		const cooled = play(end, 300, () => hands()).at(-1)!.run;
		expect(stepRun(cooled, press, rules).blaster?.shot).toBeDefined();
	});

	it('is one shot a press: the trigger held fires nothing', () => {
		const held = play(begin(), 60, () => hands({ fire: () => true }));
		expect(held.some((s) => s.blaster)).toBe(false);
		// And none with the hand on the suit's radar.
		const radar = hands({ shoot: () => true, foot: () => ({ ...still, radar: true }) });
		expect(play(begin(), 30, () => radar).some((s) => s.blaster?.shot)).toBe(false);
		expect(stepRun(begin(), press, rules).blaster?.shot).toBeDefined();
	});

	it('stings an Invid Scout, a little, and turns it to where the shot came from', () => {
		// On the main street, its back to the pilot, held where it stands.
		const world = rules.scouts!.world;
		const facing = (off: number, up = 1.2): Run => {
			const at = { x: -60, y: up, z: 0, out: [1, 0] as const };
			const run = before(begin(), at, off);
			return { ...run, scouts: [scoutAt(world, { x: -60, z: 0 }, -Math.PI / 2)] };
		};
		const run = facing(12);
		const [was] = run.scouts!;
		const step = stepRun(run, press, rules);
		const [now] = step.run.scouts!;
		expect(step.blaster?.shot?.lands).toBe('target');
		expect(step.blaster?.shot?.to.x).toBeGreaterThan(-60);
		const lost = was!.health.left - now!.health.left;
		expect(lost).toBeGreaterThan(0);
		// A whole charge is nowhere near enough to bring it down.
		expect(lost * BLASTER.gun.base).toBeLessThan(was!.health.max / 2);
		expect(now!.alert.at).toEqual(run.foot!.position);
		// Over its back, it is not touched.
		const over = stepRun(facing(12, 4.5), press, rules);
		expect(over.blaster?.shot?.lands).not.toBe('target');
		expect(over.run.scouts![0]!.health).toEqual(was!.health);
		// Nor is one already down in the way.
		const dead = { ...was!, health: { ...was!.health, left: 0 } };
		expect(stepRun({ ...run, scouts: [dead] }, press, rules).blaster?.shot?.lands).not.toBe(
			'target'
		);
	});

	it('is Earth’s only: on foot in Macross City the press does nothing at all', () => {
		expect(rules.blaster).toBe(BLASTER);
		expect(calm.blaster ?? null).toBeNull();
		const run = afoot(calm);
		const a = play(run, 30, () => press, calm).at(-1)!;
		const b = play(run, 30, () => hands(), calm).at(-1)!;
		expect(JSON.stringify(a)).toBe(JSON.stringify(b));
	});
});
