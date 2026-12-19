// One record of what each city thing is attached to (#1762): a thing goes with
// its host by default, and the marks know a depot's mast is its depot's (#1748).
import { describe, expect, it } from 'vitest';
import { defaultGrazeTuning } from '../collision/graze';
import { depotsOf } from '../depot/depots';
import { depotMast } from '../depot/mast';
import { createHolePool, dropHoles, pushHole } from '../gun/holes';
import { acCity } from './acUnits.checks';
import { AcUnits } from './acUnits';
import { Attachments } from './attachments';
import { Glass } from './glass';
import { onBuilding } from './ruin';
import { citySim } from './simCity';

const sim = citySim('', 29, { lowPower: false, graze: defaultGrazeTuning });
const depot = depotsOf(sim.layout)[0]!;
const top = Math.max(...sim.layout.buildings[depot.building]!.parts.map((p) => p.y1));
const mast = depotMast(depot, top);

describe('attachment record (#1762)', () => {
	it('keeps each thing on its host, takes it when the host falls, and gives it back on a new run', () => {
		const rec = new Attachments(sim.layout);
		const anchor = { x: 0, y: 0, z: 0 };
		rec.attach({ id: 'ac-unit:0', kind: 'ac-unit', host: 3, surface: 'wall', anchor });
		rec.attach({ id: 'ac-unit:0', kind: 'ac-unit', host: 9, surface: 'roof', anchor });
		rec.attach({ id: 'glass:3', kind: 'glass', host: 3, surface: 'wall', anchor });
		rec.attach({ id: 'ac-unit:1', kind: 'ac-unit', host: null, surface: 'ground', anchor });
		expect(rec.hostOf('ac-unit:0')).toBe(3);
		expect(rec.of(3).map((a) => a.id)).toEqual(['ac-unit:0', 'glass:3']);
		expect(rec.of(3, 'glass').map((a) => a.id)).toEqual(['glass:3']);
		rec.fell(3);
		expect(rec.isGone('ac-unit:0')).toBe(true);
		expect(rec.isGone('glass:3')).toBe(true);
		expect(rec.isGone('ac-unit:1')).toBe(false);
		rec.reset();
		expect(rec.isGone('ac-unit:0')).toBe(false);
	});

	it('a thing moved off its host goes with where it lies instead', () => {
		const rec = new Attachments(sim.layout);
		const anchor = { x: 0, y: 0, z: 0 };
		rec.attach({ id: 'ac-unit:0', kind: 'ac-unit', host: 3, surface: 'wall', anchor });
		rec.move('ac-unit:0', null, 'ground', anchor);
		rec.fell(3);
		expect(rec.isGone('ac-unit:0')).toBe(false);
		rec.reset();
		rec.move('ac-unit:0', 5, 'roof', anchor);
		rec.fell(5);
		expect(rec.isGone('ac-unit:0')).toBe(true);
		expect(rec.get('ac-unit:0')?.surface).toBe('roof');
	});

	it('a mark on the depot mast goes when its depot falls (#1748)', () => {
		const rec = new Attachments(sim.layout);
		const onMast = { x: mast.x, y: (mast.y + mast.head) / 2, z: mast.z };
		// Its walls and roof alone stop a metre over the roof: the mast reaches far past.
		expect(onBuilding(sim.layout, depot.building, onMast)).toBe(false);
		expect(rec.carries(depot.building, onMast)).toBe(true);
		const pool = createHolePool(8);
		const mark = (at: { x: number; y: number; z: number }) =>
			pushHole(pool, { ...at, nx: 1, ny: 0, nz: 0, size: 0.1, born: 1, kind: 'hole' });
		const high = mark(onMast);
		const street = mark({ x: mast.x + mast.out.x * 60, y: 0.2, z: mast.z + mast.out.z * 60 });
		expect(dropHoles(pool, (m) => rec.carries(depot.building, m))).toBe(1);
		expect(high.born).toBe(-Infinity);
		expect(street.born).toBe(1);
		// Not another building's mark.
		const other = sim.layout.buildings.findIndex((_, id) => id !== depot.building);
		expect(rec.carries(other, onMast)).toBe(false);
	});

	it("the shared record takes a fallen building's glass and its air conditioners together", () => {
		const city = acCity(3);
		const rec = new Attachments(city.layout);
		const units = new AcUnits(city.layout, city.desktop, rec);
		const glass = new Glass(city.layout, { lowPower: false, attachments: rec });
		const host = city.desktop[0]!.building;
		expect(glass.shatter(host, 0, 4)).toBeGreaterThan(0);
		glass.reset();
		// Only the glass hears the fall: the units on its walls go too, through the record.
		glass.fell(host);
		for (const u of units.of(host)) expect(units.isGone(u)).toBe(true);
		expect(units.count).toBe(units.of(host).length);
		expect(glass.shatter(host, 0, 4)).toBe(0);
		units.reset();
		for (const u of units.of(host)) expect(units.isGone(u)).toBe(false);
		expect(units.count).toBe(0);
		expect(glass.shatter(host, 0, 4)).toBeGreaterThan(0);
	});

	it('updates cached AcUnits.count across wound, fell, and reset', () => {
		const city = acCity(3);
		const rec = new Attachments(city.layout);
		const units = new AcUnits(city.layout, city.desktop, rec);
		const host = city.desktop[0]!.building;
		expect(units.count).toBe(0);
		const wounded = units.wound(host, null, 1);
		expect(wounded).toBeGreaterThan(0);
		expect(units.count).toBe(wounded);
		// Re-reading returns the same cached count without drift.
		expect(units.count).toBe(wounded);
		const another = city.desktop.find((u) => u.building !== host)?.building;
		if (another !== undefined) {
			rec.fell(another);
			expect(units.count).toBe(wounded + units.of(another).length);
		}
		units.reset();
		expect(units.count).toBe(0);
	});
});
