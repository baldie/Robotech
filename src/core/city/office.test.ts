import { describe, expect, it } from 'vitest';
import { createInteriors, INNER_DOOR, SKIN, type Interior, type XZ } from './interior';
import { ITEM_SIZES, itemSize, itemTriangles } from './kits';
import { reachOf } from './budget';
import { macrossCity } from './levels';
import {
	AISLE,
	drawnTriangles,
	DRAWN_FLOOR_TRIANGLES,
	FLOOR_TRIANGLES,
	OFFICE_REACH_ALL,
	OFFICE_SLACK,
	officeDrawReach,
	officeReach,
	floorArea,
	GROUP_CAP,
	LOUNGES,
	furnishOfficeFloor,
	furnishOffices,
	overlaps,
	officePlanned,
	planOfficeFloor,
	planOfficeWithin,
	siteOf
} from './office';
import { MAX_BOX_SPOTS } from './furnish';
import { OFFICE_GROUPS } from './officeGroups';
import type { Placement } from './dressing';
import { obstacle, walkable } from './walkable.checks';

// The grid city (#664's avenue off): the buildings and spots below were picked in it.
const city = macrossCity(5, { avenue: false, hull: false });
const interiors = createInteriors(city, 64);
/** A spread of buildings: small, tall, every plan. */
const SAMPLE = [0, 1, 2, 50, 120, 361, 373, 500, 768];
/**
 * A floor's furniture, furnished once for every test that reads it (#472):
 * furnishing is deterministic, which the first test holds with fresh calls.
 */
const furnished = new Map<string, Placement[]>();
function furnishedFloor(inside: Interior, k: number): Placement[] {
	const key = `${inside.id}/${k}`;
	if (!furnished.has(key)) furnished.set(key, furnishOfficeFloor(inside, k));
	return furnished.get(key)!;
}

/** Every doorway on a floor, as the point just each side of it. */
function doorways(inside: Interior, k: number): XZ[] {
	const floor = inside.floors[k]!;
	const site = siteOf(inside, floor);
	const out: XZ[] = [];
	for (const w of site.walls) {
		const l = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]);
		const u: XZ = [(w.b[0] - w.a[0]) / l, (w.b[1] - w.a[1]) / l];
		const n: XZ = [-u[1], u[0]];
		for (const g of w.gaps) {
			const m = (g.from + g.to) / 2;
			const c: XZ = [w.a[0] + u[0] * m, w.a[1] + u[1] * m];
			const off = w.thickness / 2 + 0.45;
			for (const s of w.kind === 'outer' ? [] : [1, -1])
				out.push([c[0] + n[0] * off * s, c[1] + n[1] * off * s]);
			if (w.kind === 'outer') {
				// The inside of a street door.
				const inward: XZ = [n[0], n[1]];
				const mid: XZ = [
					floor.outline.reduce((s, q) => s + q[0], 0) / floor.outline.length,
					floor.outline.reduce((s, q) => s + q[1], 0) / floor.outline.length
				];
				const sgn = Math.sign((mid[0] - c[0]) * inward[0] + (mid[1] - c[1]) * inward[1]);
				out.push([c[0] + inward[0] * sgn * (SKIN + 0.5), c[1] + inward[1] * sgn * (SKIN + 0.5)]);
			}
		}
	}
	return out;
}

describe('office interiors (#317)', () => {
	it('are the same every visit, and different floor to floor', () => {
		const inside = interiors.interiorFor(361);
		expect(furnishOffices(inside)).toEqual(furnishOffices(interiors.interiorFor(361)));
		const a = furnishOfficeFloor(inside, 2).map((p) => p.item);
		const b = furnishOfficeFloor(inside, 3).map((p) => p.item);
		expect(a).not.toEqual(b);
	});

	it('use only items the kits have, each on its floor', () => {
		// Plain checks, one expect at the end: an expect a placement is most of the time (#472).
		const bad: string[] = [];
		for (const id of SAMPLE.slice(0, 4)) {
			const inside = interiors.interiorFor(id);
			inside.floors.forEach((floor, k) => {
				for (const p of furnishedFloor(inside, k)) {
					if (!ITEM_SIZES[p.item]) bad.push(`${id}/${k} ${p.item}: not in a kit`);
					if (!(p.y >= floor.y && p.y < floor.ceiling))
						bad.push(`${id}/${k} ${p.item}: y ${p.y} off its floor`);
				}
			});
		}
		expect(bad).toEqual([]);
	});

	it('leave every doorway, street door and the stair reachable on foot', () => {
		let checked = 0;
		for (const id of SAMPLE) {
			const inside = interiors.interiorFor(id);
			for (let k = 0; k < Math.min(inside.floors.length, 6); k++) {
				const bare = walkable(inside, k, []);
				const full = walkable(inside, k, furnishedFloor(inside, k));
				const start = inside.stair.door;
				const bareSeen = bare.reach(bare.near(start));
				const fullSeen = full.reach(full.near(start));
				for (const d of doorways(inside, k)) {
					const b = bare.near(d);
					// Only what the bare floor reaches: the skeleton is #217's to hold.
					if (b < 0 || !bareSeen[b]) continue;
					const f = full.near(d);
					expect(f >= 0 && fullSeen[f] === 1, `building ${id} floor ${k} door at ${d}`).toBe(true);
					checked++;
				}
			}
		}
		expect(checked).toBeGreaterThan(100);
	});

	it('keep the spine, the core door and every doorway bare', () => {
		const bad: string[] = [];
		for (const id of SAMPLE) {
			const inside = interiors.interiorFor(id);
			for (let k = 0; k < Math.min(inside.floors.length, 6); k++) {
				const floor = inside.floors[k]!;
				const site = siteOf(inside, floor);
				for (const p of furnishedFloor(inside, k)) {
					if (!obstacle(p, floor) || p.item.startsWith('office/wall-')) continue;
					for (const d of site.discs) {
						const off = Math.hypot(p.x - d.c[0], p.z - d.c[1]);
						if (!(off > d.r - 0.05)) bad.push(`${id}/${k} ${p.item}: ${off} m in a ${d.r} m disc`);
					}
				}
			}
		}
		expect(bad).toEqual([]);
	});

	it('stand at a pilot’s scale: desks at desk height, nothing a door would not pass', () => {
		const top = (id: string) => itemSize(`office/${id}`)[1];
		expect(top('desk')).toBeGreaterThan(0.7);
		expect(top('desk')).toBeLessThan(0.8);
		expect(top('table-square')).toBeGreaterThan(0.7);
		expect(top('chair')).toBeLessThan(1.25);
		for (const id of ['chair', 'chair-plain', 'armchair', 'pedestal', 'cabinet-mid', 'copier'])
			expect(top(id), id).toBeLessThan(INNER_DOOR.height);
		// The cladding fits the storey.
		expect(top('wall-a-4')).toBeCloseTo(3.7, 2);
	});

	it('mix rooms: offices, meeting rooms, break areas and bare ones across a building', () => {
		const inside = interiors.interiorFor(361);
		const all = furnishOffices(inside);
		const has = (item: string) => all.some((p) => p.item === `office/${item}`);
		for (const item of ['desk', 'chair', 'table-square', 'pedestal-drawer', 'paper', 'cup'])
			expect(has(item), item).toBe(true);
		expect(has('table-long') || has('table-high') || has('rug') || has('rug-wide')).toBe(true);
		// Most sections are filled (#356), but not every floor is at its budget.
		const loads = SAMPLE.flatMap((id) => {
			const b = interiors.interiorFor(id);
			return b.floors.map((f, k) =>
				furnishedFloor(b, k).reduce((n, p) => n + drawnTriangles(p.item, floorArea(f.outline)), 0)
			);
		});
		expect(Math.min(...loads)).toBeLessThan(FLOOR_TRIANGLES * 0.8);
	});

	it('hold each floor under its triangle budget', () => {
		for (const id of SAMPLE) {
			const inside = interiors.interiorFor(id);
			inside.floors.forEach((f, k) => {
				const t = furnishedFloor(inside, k).reduce(
					(n, p) => n + drawnTriangles(p.item, floorArea(f.outline)),
					0
				);
				// Cladding and what stands against the walls come before the budget's check.
				expect(t, `${id}/${k}`).toBeLessThan(FLOOR_TRIANGLES + 12_000);
			});
		}
	});

	it('keeps a big break floor an office: a lounge or two a room, other furniture besides', () => {
		let checked = 0;
		const over: string[] = [];
		for (const id of SAMPLE) {
			const inside = interiors.interiorFor(id);
			inside.floors.forEach((_, k) => {
				const { placements, stamps } = planOfficeFloor(inside, k, 'break');
				const rooms = new Map<string, number>();
				for (const st of stamps)
					if (LOUNGES.has(st.group)) rooms.set(st.room, (rooms.get(st.room) ?? 0) + 1);
				for (const [r, n] of rooms) if (n > GROUP_CAP) over.push(`${id}/${k}/${r}: ${n}`);
				if (placements.length > 60) {
					checked++;
					const kinds = new Set(placements.map((p) => p.item));
					expect(kinds.size).toBeGreaterThan(6);
				}
			});
		}
		expect(over).toEqual([]);
		expect(checked).toBeGreaterThan(0);
	});

	it('stamps the pack’s own Group prefabs, each a kit item at its offset (#356)', () => {
		const bad: string[] = [];
		for (const t of OFFICE_GROUPS)
			for (const p of t.pieces) if (!ITEM_SIZES[p.item]) bad.push(`${t.name}: ${p.item}`);
		expect(bad).toEqual([]);
		expect(OFFICE_GROUPS.map((t) => t.name)).toHaveLength(15);
		// Across a sample of floors every use gets its own arrangements.
		const seen = new Set<string>();
		for (const id of SAMPLE)
			for (const use of ['desks', 'meeting', 'break', 'private', 'lobby'] as const) {
				const inside = interiors.interiorFor(id);
				for (let k = 0; k < Math.min(inside.floors.length, 3); k++)
					for (const st of planOfficeFloor(inside, k, use).stamps) seen.add(st.group);
			}
		for (const g of ['desk_01', 'desk_05', 'table_03', 'table_04', 'table_01', 'cabinet_01'])
			expect(seen.has(g), g).toBe(true);
	});

	it('furnishes a lobby from the venues: lounges of two sofas facing a table, and plants (#1313)', () => {
		const items = new Map<string, number>();
		const bad: string[] = [];
		let lounges = 0;
		for (const id of SAMPLE) {
			const inside = interiors.interiorFor(id);
			for (let k = 0; k < Math.min(inside.floors.length, 3); k++) {
				const { placements, stamps } = planOfficeFloor(inside, k, 'lobby');
				lounges += stamps.filter((st) => st.group === 'lounge').length;
				for (const p of placements) items.set(p.item, (items.get(p.item) ?? 0) + 1);
				const sofas = placements.filter((p) => p.item === 'venue/sofa');
				for (const t of placements.filter((p) => p.item === 'venue/coffee-table')) {
					// Its two sofas, each in front of it, facing it.
					const facing = sofas.filter((s) => {
						const d = Math.hypot(t.x - s.x, t.z - s.z);
						if (d > 1.7) return false;
						return (Math.sin(s.yaw) * (t.x - s.x) + Math.cos(s.yaw) * (t.z - s.z)) / d > 0.9;
					});
					if (facing.length !== 2) bad.push(`${id}/${k}: a table with ${facing.length} sofas`);
				}
			}
		}
		expect(bad).toEqual([]);
		expect(lounges).toBeGreaterThan(0);
		expect(items.get('venue/sofa')).toBe(lounges * 2);
		expect(
			(items.get('venue/planter') ?? 0) + (items.get('venue/potted-tree') ?? 0)
		).toBeGreaterThan(0);
	});

	it('gives a lobby a venue front desk where one fits, the office pack’s where none does (#1313)', () => {
		const desks = new Map<string, number>();
		const bad: string[] = [];
		for (const id of SAMPLE) {
			const inside = interiors.interiorFor(id);
			for (let k = 0; k < Math.min(inside.floors.length, 3); k++) {
				const { placements, stamps } = planOfficeFloor(inside, k, 'lobby');
				const front = placements.filter(
					(p) =>
						p.item === 'venue/desk-curved' ||
						p.item === 'venue/desk-long' ||
						p.item === 'office/reception'
				);
				for (const p of front) desks.set(p.item, (desks.get(p.item) ?? 0) + 1);
				// One front desk to a floor, its stamp's footprint holding the desk.
				if (front.length > 1) bad.push(`${id}/${k}: ${front.length} front desks`);
				const stamp = stamps.find((s) => s.group === 'reception');
				if (front.length !== (stamp ? 1 : 0)) bad.push(`${id}/${k}: a desk with no stamp`);
				const desk = front[0];
				if (!desk || !stamp || desk.item === 'office/reception') continue;
				const [w, , d] = itemSize(desk.item);
				if (!(stamp.f.hw * 2 >= w && stamp.f.hd * 2 >= d))
					bad.push(`${id}/${k}: ${desk.item} wider than its stamp`);
				// The receptionist's chair behind it, on the side away from the visitors.
				const off = (p: Placement) => Math.hypot(p.x - desk.x, p.z - desk.z);
				const chair = placements
					.filter((p) => p.item === 'office/chair' && off(p) < w / 2 + 1.5)
					.sort((a, b) => off(a) - off(b))[0];
				if (!chair) bad.push(`${id}/${k}: ${desk.item} with no chair`);
				else if (
					Math.sin(desk.yaw) * (chair.x - desk.x) + Math.cos(desk.yaw) * (chair.z - desk.z) >
					0
				)
					bad.push(`${id}/${k}: ${desk.item}'s chair on the visitors' side`);
			}
		}
		expect(bad).toEqual([]);
		expect(
			(desks.get('venue/desk-curved') ?? 0) + (desks.get('venue/desk-long') ?? 0)
		).toBeGreaterThan(0);
	});

	it('leaves an aisle between sections and keeps every stamp off the walls and the stair (#356)', () => {
		const tight: string[] = [];
		const stuck: string[] = [];
		for (const id of SAMPLE) {
			const inside = interiors.interiorFor(id);
			inside.floors.forEach((floor, k) => {
				const site = siteOf(inside, floor);
				const stamps = planOfficeFloor(inside, k).stamps.filter((st) => !st.wall);
				stamps.forEach((a, i) => {
					if (!site.fits(a.f, null, 0.55)) stuck.push(`${id}/${k} ${a.group}`);
					for (const b of stamps.slice(i + 1))
						if (overlaps(a.f, b.f, AISLE - 0.01)) tight.push(`${id}/${k} ${a.group}~${b.group}`);
				});
			});
		}
		expect(tight).toEqual([]);
		expect(stuck).toEqual([]);
	});

	it('leaves no floor a stockroom: at most MAX_BOX_SPOTS boxes, each maybe with one on top (#354)', () => {
		const crowded: string[] = [];
		for (const id of SAMPLE) {
			const inside = interiors.interiorFor(id);
			inside.floors.forEach((_, k) => {
				const n = furnishedFloor(inside, k).filter(
					(p) => p.item === 'office/carton' || p.item === 'office/carton-small'
				).length;
				if (n > MAX_BOX_SPOTS * 2) crowded.push(`${id}/${k}: ${n}`);
			});
		}
		expect(crowded).toEqual([]);
	});

	it('clads a wall in one run a stretch, its skirting unbroken from end to end (#417)', () => {
		// Every panel end is a doorway's edge, the face of the wall it runs
		// into, or a column: never another panel (a joint in the skirting) and
		// never short of the wall's end (a bare strip).
		const bad: string[] = [];
		let panels = 0;
		for (const id of SAMPLE) {
			const inside = interiors.interiorFor(id);
			inside.floors.forEach((floor, k) => {
				const site = siteOf(inside, floor);
				for (const p of furnishedFloor(inside, k)) {
					if (!p.item.startsWith('office/wall-')) continue;
					panels++;
					// The panel's length is its x: yaw takes x to (cos, -sin).
					const u: XZ = [Math.cos(p.yaw), -Math.sin(p.yaw)];
					const half = (itemSize(p.item)[0] / 2) * (p.stretch ?? 1);
					const own = site.walls.find((w) => {
						if (w.kind !== 'partition' && w.kind !== 'spine') return false;
						const d: XZ = [w.b[0] - w.a[0], w.b[1] - w.a[1]];
						const l = Math.hypot(d[0], d[1]);
						const off = (p.x - w.a[0]) * -u[1] + (p.z - w.a[1]) * u[0];
						const at = ((p.x - w.a[0]) * d[0] + (p.z - w.a[1]) * d[1]) / l;
						return (
							Math.abs(off) < 0.01 &&
							Math.abs(Math.abs(d[0] * u[0] + d[1] * u[1]) - l) < 0.01 &&
							at > 0 &&
							at < l
						);
					});
					if (!own) {
						bad.push(`${id}/${k} ${p.item} on no wall`);
						continue;
					}
					const ow: XZ = [own.b[0] - own.a[0], own.b[1] - own.a[1]];
					const ol = Math.hypot(ow[0], ow[1]);
					for (const e of [-1, 1]) {
						const end: XZ = [p.x + u[0] * half * e, p.z + u[1] * half * e];
						const s = ((end[0] - own.a[0]) * ow[0] + (end[1] - own.a[1]) * ow[1]) / ol;
						const atDoor = own.gaps.some(
							(g) => Math.abs(s - g.from) < 0.02 || Math.abs(s - g.to) < 0.02
						);
						const atWall = site.walls.some((v) => {
							if (v === own) return false;
							const d = segDistance(end, v.a, v.b);
							return d > v.thickness / 2 - 0.03 && d < Math.max(v.thickness, 0.33) / 2 + 0.03;
						});
						const atColumn = floor.columns.some(
							(c) => Math.max(Math.abs(c[0] - end[0]), Math.abs(c[1] - end[1])) < 0.33
						);
						// A wall's own free end: the spine's, open onto the stair (#533).
						const atEnd = s < 0.02 || s > ol - 0.02;
						if (!atDoor && !atWall && !atColumn && !atEnd)
							bad.push(
								`${id}/${k} ${p.item} ends ${s.toFixed(2)} m along a ${ol.toFixed(2)} m wall`
							);
					}
				}
			});
		}
		expect(panels).toBeGreaterThan(20);
		expect(bad).toEqual([]);
	});
});

function segDistance(p: XZ, a: XZ, b: XZ): number {
	const d: XZ = [b[0] - a[0], b[1] - a[1]];
	const l2 = d[0] * d[0] + d[1] * d[1];
	const t = l2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1]) / l2)) : 0;
	return Math.hypot(p[0] - a[0] - d[0] * t, p[1] - a[1] - d[1] * t);
}

describe('a floor planned a slice at a time (#795)', () => {
	it('is the plan made at once, whether it finishes in slices or is finished at once', () => {
		const at = interiors.interiorFor(373);
		const k = Math.min(1, at.floors.length - 1);
		const once = planOfficeFloor(at, k).placements;

		// One slice a call: a clock that has always run out.
		const sliced = createInteriors(city, 64).interiorFor(373);
		let calls = 0;
		while (!planOfficeWithin(sliced, k, 0, () => 1)) calls++;
		expect(calls).toBeGreaterThan(3);
		expect(officePlanned(sliced, k)).toBe(true);
		expect(furnishOfficeFloor(sliced, k)).toEqual(once);

		// Begun in slices, then asked for whole.
		const begun = createInteriors(city, 64).interiorFor(373);
		expect(planOfficeWithin(begun, k, 0, () => 1)).toBe(false);
		expect(planOfficeWithin(begun, k, 0, () => 1)).toBe(false);
		expect(furnishOfficeFloor(begun, k)).toEqual(once);
		expect(planOfficeWithin(begun, k, 0, () => 1)).toBe(true);
	});
});

describe('furniture drawn indoors to twice its detail reach (#1861)', () => {
	it("draws the desk's clutter, the chairs and the screens twice as far as before", () => {
		// Before #1861: 12 m for a desk's small things, 19 m for chairs and screens.
		expect(officeDrawReach('office/mouse')).toBe(24);
		expect(officeDrawReach('office/cup')).toBe(24);
		expect(officeDrawReach('office/chair')).toBe(38);
		expect(officeDrawReach('office/monitor')).toBe(38);
		// The rest was already drawn across the floor; the plan's own reach is unchanged.
		expect(officeDrawReach('office/desk')).toBe(OFFICE_REACH_ALL);
		expect(officeReach('office/mouse')).toBe(12);
		expect(officeReach('office/chair')).toBe(19);
	});

	it("leaves the street's props at their reach", () => {
		expect(reachOf('megaprops/signal', false)).toBe(90);
		expect(reachOf('jsprops/sakura', false)).toBe(70);
		expect(reachOf('street/bench', false)).toBe(60);
		expect(reachOf('vending/machine', false)).toBe(160);
	});

	it('holds what a frame draws of a floor at the doubled reach under its line', () => {
		let worst = 0;
		for (const id of SAMPLE) {
			const inside = interiors.interiorFor(id);
			inside.floors.forEach((f, k) => {
				const list = furnishedFloor(inside, k);
				const xs = f.outline.map((p) => p[0]);
				const zs = f.outline.map((p) => p[1]);
				for (let x = Math.min(...xs); x <= Math.max(...xs); x += 4)
					for (let z = Math.min(...zs); z <= Math.max(...zs); z += 4) {
						let t = 0;
						for (const p of list) {
							const r = officeDrawReach(p.item) + OFFICE_SLACK;
							if ((p.x - x) ** 2 + (p.z - z) ** 2 < r * r) t += itemTriangles(p.item);
						}
						worst = Math.max(worst, t);
					}
			});
		}
		expect(worst).toBeLessThan(DRAWN_FLOOR_TRIANGLES);
	});
});
