// The Earth town's middle blocks (#2912) as they are lived in: walked into and up,
// seen into, brought down, their fences run through. homes.sweep.test.ts lays many towns.
import { describe, expect, it } from 'vitest';
import { isPanel } from '../city/breakables';
import { daylightAt, daylightIn } from '../city/daylight';
import { createInteriors, type XZ } from '../city/interior';
import { glazingOf, intoWindow } from '../city/windowSight';
import { STAND_STILL } from '../onfoot/pilot';
import { placePilot } from '../onfoot/placePilot';
import { hands } from '../players/stepWorld.checks';
import { stepRun, type Run, type RunRules } from '../run';
import { away, begin, play, rules, rulesFor, sim, world } from './flowers.checks';
import { homeOpening } from './homeInterior';
import { HOME_HOLES, HOME_IDS, HOME_PLANS, isHurt, kindOf, windowFate } from './homePlans';
import { checkHomes, homesOf } from './homes.checks';
import { scoutAt } from './scout';
import { at } from './scout.checks';

const { layout } = sim;
const homes = homesOf(layout.buildings);
const interiors = createInteriors(layout, homes.length + 1);
const insideOf = (building: number) => interiors.interiorFor(building);

/** `run` walked at `to` until it is within half a metre of it, or for `seconds`. */
function walkTo(run: Run, [x, z]: XZ, seconds = 8, r: RunRules = rules): Run {
	for (let t = 0; t < seconds * 60; t++) {
		const p = run.foot!.position;
		if (Math.hypot(x - p.x, z - p.z) < 0.5) break;
		const off = Math.atan2(x - p.x, z - p.z) - run.foot!.yaw;
		const turn = Math.atan2(Math.sin(off), Math.cos(off));
		const foot = () => ({ ...STAND_STILL, forward: 1, turn });
		run = stepRun(run, hands({ foot }), r).run;
	}
	return run;
}

describe("the Earth town's middle (#2912)", () => {
	it('is four blocks of worn homes and their yards', () => {
		expect(checkHomes(5)).toEqual([]);
		expect(checkHomes(1)).toEqual([]);
	});

	it('hurts no two alike: each badly hurt one has a hole of its own', () => {
		const hurt = HOME_IDS.filter(isHurt);
		expect(hurt).toHaveLength(7);
		const holes = hurt.map((id) => {
			const r = HOME_HOLES[id]!;
			const { body } = HOME_PLANS[kindOf(id)];
			// How much of the house is open, and where in it.
			const share = ((r.x1 - r.x0) * (r.z1 - r.z0)) / ((body.x1 - body.x0) * (body.z1 - body.z0));
			return `${kindOf(id)} ${share.toFixed(2)}`;
		});
		expect(new Set(holes).size).toBe(hurt.length);
		for (const id of HOME_IDS) expect(!!HOME_HOLES[id], id).toBe(isHurt(id));
	});

	it('leaves no home looking new: some of its windows broken, the others boarded', () => {
		for (const id of HOME_IDS) {
			const fates = HOME_PLANS[kindOf(id)].storeys.flatMap((s) =>
				s.windows.map((w) => windowFate(id, w))
			);
			expect(new Set(fates).size, id).toBe(2);
		}
	});
});

describe('going in (#2912)', () => {
	it('is by the front door of every one, on foot', () => {
		for (const h of homes) {
			const inside = insideOf(h.building);
			const door = inside.doors.find((d) => !d.back)!;
			const mid: XZ = [(door.a[0] + door.b[0]) / 2, (door.a[1] + door.b[1]) / 2];
			const off = (d: number): XZ => [mid[0] + door.out[0] * d, mid[1] + door.out[1] * d];
			// From out before its porch, straight up its step and over the sill.
			const [x, z] = off(3.2);
			const run = placePilot(away(begin()), rules, at(x, z), 0);
			const end = walkTo({ ...run, scouts: [] }, off(-1.2)).foot!.position;
			expect(Math.hypot(end.x - off(-1.2)[0], end.z - off(-1.2)[1]), h.id).toBeLessThan(0.6);
			expect(end.y, h.id).toBeCloseTo(inside.floors[0]!.y, 1);
		}
	}, 30_000);

	it('goes on up the stair of every one that has an upstairs', () => {
		const tall = homes.filter((h) => insideOf(h.building).floors.length > 1);
		expect(tall.length).toBe(7);
		for (const h of tall) {
			const { stair, floors } = insideOf(h.building);
			const [flight] = stair.flights;
			const { from, to } = flight!;
			const y = floors[0]!.y;
			let run = placePilot(away(begin()), rules, at(stair.door[0], stair.door[1], y), 0);
			run = { ...run, scouts: [] };
			run = walkTo(run, from);
			run = walkTo(run, to);
			expect(run.foot!.position.y, h.id).toBeGreaterThan(floors[1]!.y - 0.6);
		}
	}, 30_000);

	it('is into daylight: by the windows, and full under a hole in the roof', () => {
		for (const h of homes) {
			const inside = insideOf(h.building);
			const light = daylightIn(inside)!;
			const top = inside.floors.length - 1;
			const { x0, x1, z0, z1 } = h.b.parts.at(-1)!;
			const all: number[] = [];
			for (let x = x0 + 0.8; x < x1 - 0.5; x += 0.8)
				for (let z = z0 + 0.8; z < z1 - 0.5; z += 0.8) all.push(daylightAt(light, x, z, 0));
			expect(Math.max(...all), h.id).toBeGreaterThan(0.25);
			const open = homeOpening(h.b, h.id);
			if (!open) continue;
			const under = daylightAt(light, (open.x0 + open.x1) / 2, (open.z0 + open.z1) / 2, top);
			expect(under, `${h.id}, under its hole`).toBeGreaterThan(0.3);
		}
	});
});

describe('what an Invid sees of who is in there (#2912)', () => {
	it('is what a broken window shows, and nothing through a boarded one', () => {
		const glazed = glazingOf(layout);
		const seen = { broken: 0, shut: 0 };
		for (const h of homes) {
			const inside = insideOf(h.building);
			const walls = glazed[h.building]!.at(-1)!;
			const panes = walls.panes!;
			expect(panes.length, h.id).toBeGreaterThan(2);
			// Straight in at the middle of every pane, from three metres out to one in.
			for (const p of panes) {
				const m = [(p.a[0] + p.b[0]) / 2, (p.a[1] + p.b[1]) / 2] as const;
				const y = (p.y0 + p.y1) / 2;
				const line = [3, -1].map((d) => [m[0] + p.out[0] * d, m[1] + p.out[1] * d] as const);
				const [e, t] = [line[0]!, line[1]!];
				expect(intoWindow(walls, e[0], y, e[1], t[0], y, t[1]), h.id).toBe(true);
				seen.broken++;
			}
			// A boarded one is glass to nobody: its wall has it, and it is not among the panes.
			const all = inside.floors.flatMap((f) => f.perimeter.flatMap((w) => w.glass)).length;
			const plan = HOME_PLANS[kindOf(h.id)];
			const boarded = plan.storeys.flatMap((s) =>
				s.windows.filter((w) => windowFate(h.id, w) === 'shut')
			);
			expect(panes.length, h.id).toBe(
				plan.doors.length + plan.storeys.flatMap((s) => s.windows).length - boarded.length
			);
			expect(all, h.id).toBeGreaterThan(0);
			seen.shut += boarded.length;
		}
		expect(seen.broken).toBeGreaterThan(60);
		expect(seen.shut).toBeGreaterThan(40);
	});
});

describe('bringing one down (#2912)', () => {
	it('falls as any building of the city does', () => {
		for (const h of [homes[0]!, homes.find((q) => isHurt(q.id))!]) {
			const r = rulesFor(`&shotruin=${h.building}:falling`);
			expect(r.ruins!.fallen(h.building), h.id).toBe(false);
			const steps = play(away(begin(r), r), 9000, undefined, r);
			const falls = steps.flatMap((s) => s.ruins?.events ?? []).filter((e) => e.kind === 'fall');
			expect(falls.length, h.id).toBeGreaterThan(0);
			expect(r.ruins!.fallen(h.building), h.id).toBe(true);
		}
	}, 30_000);

	it('starts with its fence: a Scout on its feet goes straight through one', () => {
		const panel = layout.yards!.find((p) => p.item === 'yards/privacy' && isPanel(p.item))!;
		const [ux, uz] = [Math.sin(panel.yaw), Math.cos(panel.yaw)];
		const from = at(panel.x - ux * 7, panel.z - uz * 7);
		const heading = Math.atan2(ux, uz);
		// One after somebody stood on the far side of it.
		const scout = scoutAt(world, from, heading);
		const run = placePilot(begin(), rules, at(panel.x + ux * 9, panel.z + uz * 9), 0);
		const broke = (scouts: Run['scouts']) =>
			play({ ...run, scouts: scouts! }, 5000).flatMap((s) => s.street?.broke ?? []).length;
		expect(broke([scout])).toBeGreaterThan(0);
		expect(broke([])).toBe(0);
	});
});
