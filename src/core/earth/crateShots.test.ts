// One shot, one crate (#4291): fired through `stepRun` at a barricade's row in the
// town, and by the street's own rules at a stack.
import { describe, expect, it } from 'vitest';
import { shotLandings } from '../audio/shotLand';
import { offBox } from '../city/breakables';
import type { Placement } from '../city/dressing';
import { itemSize } from '../city/kits';
import { StreetSim, type Street } from '../city/street';
import { buildCityRules } from '../net/cityRules';
import { startRun } from '../net/start';
import { SHOULDER } from '../onfoot/camera';
import { PILOT } from '../onfoot';
import { placePilot } from '../onfoot/placePilot';
import { code, go, hands, two } from '../players/stepWorld.checks';
import { seatOf } from '../players/world';
import { stepRun, type Run, type RunStep } from '../run';
import { barricadesOf } from './debris.checks';
import { openingStores } from './opening';
import { dataOf, townOf } from './scout.checks';

const { sim } = townOf(5);
const { layout, dressing } = sim;
const rules = buildCityRules(dataOf(5), code, { sim });
const start = startRun(rules, { from: 'deck', speed: 0, stages: [] });
const SHOOT = hands({ shoot: () => true });
const STILL = hands();

/** The rows of crates, each with what stands on the ground in it, end to end. */
const rows = barricadesOf(sim)
	.map((all) => ({ all, foot: all.filter((p) => p.y < 0.1) }))
	.filter(({ foot }) => foot.some((p) => p.item.includes('crate')) && foot.length > 3);
const idOf = (p: Placement) => dressing.indexOf(p);
const goneOf = (run: Run) => run.street!.breaks.gone;
/** What stands on the very spot `p` does, itself with it. */
const stackOf = (all: readonly Placement[], p: Placement) =>
	all.filter((q) => Math.hypot(q.x - p.x, q.z - p.z) < 0.02 && q.y >= p.y);

/** `run` on foot 4 m before the middle of `p`, aimed at it. */
function aimed(run: Run, p: Placement): Run {
	const [sin, cos] = [Math.sin(p.yaw), Math.cos(p.yaw)];
	const off = 4;
	// The reticle is over the right shoulder.
	const at = {
		x: p.x - sin * off - cos * SHOULDER.right,
		y: 0,
		z: p.z - cos * off + sin * SHOULDER.right
	};
	const placed = placePilot(run, rules, at, p.yaw);
	const up = p.y + (itemSize(p.item)[1] * p.scale) / 2;
	const pitch = Math.atan2(up - (PILOT.height - 0.12 + SHOULDER.up), off);
	return { ...placed, foot: { ...placed.foot!, pitch }, scouts: [] };
}
/** One shot from there, and time for all it does. */
function shoot(run: Run, p: Placement): RunStep[] {
	let next = aimed(run, p);
	const steps: RunStep[] = [];
	for (let t = 0; t < 40; t++) {
		const step = stepRun(next, t ? STILL : SHOOT, rules);
		steps.push(step);
		next = step.run;
	}
	const to = steps[0]!.blaster!.shot!.to;
	expect(offBox(p, to), 'the shot lands on it').toBeLessThan(0.1);
	return steps;
}

describe('a shot at a row of crates (#4291)', () => {
	it('there are rows to shoot at', () => {
		expect(rows.length).toBeGreaterThan(0);
	});

	it('breaks the middle one alone, in its own shots, then another alone', () => {
		for (const { all, foot } of rows) {
			const mid = Math.floor(foot.length / 2);
			let run = start;
			const down = new Set<Placement>();
			for (const p of [foot[mid]!, foot[mid - 2]!]) {
				const { shots } = p.barricade!;
				for (let n = 1; n <= shots; n++) {
					expect(goneOf(run)[idOf(p)]).toBeUndefined();
					run = shoot(run, p).at(-1)!.run;
				}
				for (const q of stackOf(all, p)) down.add(q);
				for (const q of all) {
					expect(goneOf(run)[idOf(q)], `${q.item} at ${q.x}, ${q.z}`).toBe(
						down.has(q) ? 'heap' : undefined
					);
					expect(run.street!.breaks.wounds[idOf(q)]).toBeUndefined();
				}
			}
		}
	});

	it('is heard where it lands, on the shot that breaks it too, and its breaking after', () => {
		for (const { foot } of rows) {
			const p = foot.find((q) => q.item.includes('crate'))!;
			let run = start;
			for (let n = 1; n <= p.barricade!.shots; n++) {
				const steps = shoot(run, p);
				const shot = steps[0]!.blaster!.shot!;
				expect(shotLandings(steps[0]!, layout, dressing, rules)).toEqual([
					{ event: 'timber', at: shot.to, delayMs: shot.travelMs }
				]);
				const broke = steps.flatMap((s) => s.street?.broke ?? []).map((b) => b.id);
				if (n < p.barricade!.shots) expect(broke).toEqual([]);
				else expect(broke).toContain(idOf(p));
				run = steps.at(-1)!.run;
			}
		}
	});
});

describe('a lump of concrete in a row (#4291)', () => {
	const lump = barricadesOf(sim)
		.flat()
		.find((p) => p.item === 'breakprops/barrier')!;

	it('takes two shots', () => {
		const first = shoot(start, lump);
		expect(goneOf(first.at(-1)!.run)[idOf(lump)]).toBeUndefined();
		expect(first.at(-1)!.run.street!.breaks.wounds[idOf(lump)]).toBe(1);
		const second = shoot(first.at(-1)!.run, lump);
		expect(goneOf(second.at(-1)!.run)[idOf(lump)]).toBe('heap');
	});

	it('counts two players’ shots together, and is gone for both', () => {
		const each = aimed(start, lump);
		let { world } = go(two(each, each), 1, { ada: SHOOT, ben: STILL }, rules);
		world = go(world, 30, { ada: STILL, ben: STILL }, rules).world;
		expect(goneOf(seatOf(world, 'ben'))[idOf(lump)]).toBeUndefined();
		world = go(world, 1, { ada: STILL, ben: SHOOT }, rules).world;
		world = go(world, 30, { ada: STILL, ben: STILL }, rules).world;
		for (const who of ['ada', 'ben'])
			expect(goneOf(seatOf(world, who))[idOf(lump)], who).toBe('heap');
	});
});

describe('crates on the street, by its rules (#4291)', () => {
	const stores = openingStores();
	const middle = (p: Placement) => ({
		x: p.x,
		y: p.y + (itemSize(p.item)[1] * p.scale) / 2,
		z: p.z
	});
	/** What is gone of `placements` once each hit is over. */
	function after(placements: readonly Placement[], hits: (s: StreetSim) => void): Placement[] {
		const street = new StreetSim(placements, { lowPower: false });
		street.stand(undefined, 0);
		hits(street);
		street.tick(5000);
		const { breaks }: Street = street.state;
		return placements.filter((_, id) => breaks.gone[id]);
	}

	it('one on another goes alone, and one under another brings it down', () => {
		const top = stores.find((p) => p.y > 0.5)!;
		const under = stores.find((p) => p.y === 0 && Math.abs(p.z - top.z) < 0.6)!;
		const pair = [
			{ ...under, x: 0, z: 0 },
			{ ...top, x: 0, z: 0 }
		];
		for (const cause of ['blaster', 'armour'] as const) {
			expect(after(pair, (s) => s.hit(cause, middle(pair[1]!)))).toEqual([pair[1]]);
			expect(after(pair, (s) => s.hit(cause, middle(pair[0]!)))).toEqual(pair);
		}
	});

	it('a shot on the edge of one takes only the nearer, side by side', () => {
		const row = [0, 1.02, 2.04].map((x) => ({ ...stores[0]!, x, z: 0, yaw: 0 }));
		const edge = { x: 0.53, y: 0.5, z: -0.5 };
		for (const cause of ['blaster', 'armour'] as const)
			expect(after(row, (s) => s.hit(cause, edge))).toEqual([row[1]]);
	});

	it('a blast still takes every one it reaches, a barricade’s too, and none past that', () => {
		const pieces = [0, 1.1, 2.2, 40].map((x) => ({
			...stores[0]!,
			x,
			z: 0,
			barricade: { id: 0, shots: 3 }
		}));
		expect(after(pieces, (s) => s.hit('missile', { x: 1, y: 0.5, z: 0 }))).toEqual(
			pieces.slice(0, 3)
		);
	});
});
