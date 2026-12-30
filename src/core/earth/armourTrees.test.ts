// The armour's gun on a standing tree (#3988), fired through `stepRun` in the town.
import { describe, expect, it } from 'vitest';
import { shotLandings } from '../audio/shotLand';
import { breakKindOf, treeHealth } from '../city/breakables';
import { itemSize } from '../city/kits';
import type { Placement } from '../city/dressing';
import { ARMOUR, standsArmoured } from '../drive/armour';
import { buildCityRules } from '../net/cityRules';
import { startRun } from '../net/start';
import { placePilot } from '../onfoot/placePilot';
import { code, hands, use } from '../players/hands.checks';
import { stepRun, type Run, type RunStep } from '../run';
import { dataOf, townOf } from './scout.checks';
import { riderShots } from './shotMarks';

const { sim } = townOf(5);
const { layout, dressing } = sim;
const rules = buildCityRules(dataOf(5), code, { sim });
const STILL = hands();
const FIRE = hands({ fire: () => true });

const upright = (() => {
	const run = startRun(rules, { from: 'deck', speed: 0, stages: [] });
	const bike = run.cars![0]!;
	const beside = placePilot(run, rules, { x: bike.x, y: 0, z: bike.z - 0.9 }, 0);
	let on = stepRun(beside, use, rules).run;
	on = stepRun(on, hands({ transform: () => true }), rules).run;
	for (let ms = 0; ms < ARMOUR.changeMs + 100; ms += 1000 / 60) on = stepRun(on, STILL, rules).run;
	expect(standsArmoured(on.drive)).toBe(true);
	return on;
})();

/** In armour `off` metres from `p`, looking along `yaw`: at it, or `turned` from it. */
function before(p: Placement, off: number, yaw: number, turned = 0): Run {
	const [x, z] = [p.x - Math.sin(yaw) * off, p.z - Math.cos(yaw) * off];
	const look = yaw + turned;
	return {
		...upright,
		drive: { ...upright.drive!, x, y: p.y, z, heading: look, vx: 0, vz: 0 },
		foot: {
			...upright.foot!,
			position: { x, y: p.y, z },
			yaw: look,
			facing: look,
			pitch: 0
		},
		scouts: []
	};
}

/** The trigger held until `rounds` have gone: each step that fired one. */
function fired(run: Run, rounds: number): RunStep[] {
	const out: RunStep[] = [];
	for (let t = 0; t < 1200 && out.length < rounds; t++) {
		const step = stepRun(run, FIRE, rules);
		run = step.run;
		if (step.armour?.shot) out.push(step);
	}
	return out;
}

const trees = dressing.filter((p) => breakKindOf(p.item) === 'tree' && !p.left && p.y < 0.5);
const idOf = (p: Placement) => dressing.indexOf(p);
const health = (p: Placement) => treeHealth(itemSize(p.item)[1] * p.scale);
const isDown = (run: Run, p: Placement) => !!run.street!.breaks.down[idOf(p)];

/** Trees whose first round from 12 m stops at the tree and nothing nearer. */
const open = trees
	.flatMap((p) => {
		const yaw = [0, 1.57, 3.14, 4.71].find((a) => {
			const to = fired(before(p, 12, a), 1)[0]?.armour?.shot?.to;
			return !!to && Math.hypot(to.x - p.x, to.z - p.z) < 3;
		});
		return yaw === undefined ? [] : [{ p, yaw }];
	})
	.slice(0, 6);

describe("the armour's gun on a tree (#3988)", () => {
	it('fells it, burning, in the rounds the Veritech takes', () => {
		expect(open.length).toBe(6);
		for (const { p, yaw } of open) {
			const steps = fired(before(p, 12, yaw), health(p));
			expect(isDown(steps.at(-2)!.run, p)).toBe(false);
			expect(steps.at(-1)!.run.street!.breaks.down[idOf(p)]).toMatchObject({
				kind: 'tree',
				burning: true
			});
		}
	});

	it('the step says the round stopped on the tree: heard on it, the felling one too, and no hole', () => {
		for (const { p, yaw } of open)
			for (const step of fired(before(p, 12, yaw), health(p))) {
				const shot = step.armour!.shot!;
				expect(shot).toMatchObject({ lands: 'world', tree: true });
				expect(shot.from).toBeDefined();
				expect(shotLandings(step, layout, dressing, rules)).toEqual([
					{ event: 'treeHit', at: shot.to, delayMs: shot.travelMs }
				]);
				expect(riderShots(step)).toEqual([]);
			}
	});

	it('right up against a tree, it is hit by what is fired at it and by nothing fired away', () => {
		for (const { p, yaw } of open) {
			// Its muzzle is among the boughs here.
			const at = fired(before(p, 1.6, yaw), 1)[0]!;
			expect(at.run.street!.breaks.wounds[idOf(p)], p.item).toBe(1);
			for (const turned of [Math.PI, Math.PI / 2]) {
				const away = fired(before(p, 1.6, yaw, turned), 1)[0]!;
				expect(away.run.street!.breaks.wounds[idOf(p)], p.item).toBeUndefined();
			}
		}
	});

	it('a tree shields the car left behind it, until it is down', () => {
		const other = rules.drive!.cars.findIndex((c) => c.cls !== 'cyclone');
		/** `before`, with a car the player left 6 m past the tree. */
		const line = ({ p, yaw }: (typeof open)[number]): Run => ({
			...before(p, 12, yaw),
			cars: [
				{
					id: rules.drive!.cars[other]!.id,
					x: p.x + Math.sin(yaw) * 6,
					y: p.y,
					z: p.z + Math.cos(yaw) * 6,
					heading: yaw + Math.PI / 2,
					health: 3,
					dead: false
				}
			]
		});
		const booked = (steps: readonly RunStep[]) =>
			steps.some((s) => s.run.carStrikes?.length || s.run.cars![0]!.health < 3);
		for (const tree of open) {
			const steps = fired(line(tree), health(tree.p) + 40);
			const falls = steps.findIndex((s) => isDown(s.run, tree.p));
			expect(falls).toBe(health(tree.p) - 1);
			expect(booked(steps.slice(0, falls + 1))).toBe(false);
			expect(booked(steps)).toBe(true);
		}
	});
});
