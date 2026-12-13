import { describe, expect, it } from 'vitest';
import { macrossCity } from './levels';
import { pickRoofPlant } from './pick';
import { PLANT_KINDS, plantFor, roofPlant } from './roofPlant';
import {
	expectBoxes,
	expectEveryItem,
	expectInside,
	expectReplaced,
	expectSteady,
	itemsOf,
	PLANT_BUDGET,
	plantCity,
	plantCost,
	shapesOf
} from './roofPlant.checks';

// The rooftop plant (#1215): one seeded city, a sample of its pieces of every
// kind (roofPlant.sweep.test.ts runs every piece of every seed of the sweep,
// and the frame budget over a grid of eyes).
describe('the rooftop plant (#1215)', () => {
	const seed = 5;
	const city = plantCity(seed);
	it('stands every piece inside the box of the roof prop it replaces, on its building', () => {
		expect(city.plant.pieces.length).toBeGreaterThan(300);
		// Every kind of prop, a few props of each, whole.
		const props = PLANT_KINDS.flatMap((kind) =>
			[...new Set(city.plant.pieces.filter((p) => p.kind === kind).map((p) => p.prop))].slice(0, 25)
		);
		expectInside(
			city,
			city.plant.pieces.filter((p) => props.includes(p.prop))
		);
	});
	it('replaces only roof plant, each with its pieces, and the shell leaves out just those', () => {
		expectReplaced(city);
		// Every vent and duct on a roof is replaced; about half the chillers.
		const onRoofs = (kind: string) =>
			city.layout.props.filter((p) => p.kind === kind && [...city.plant.replaced].includes(p));
		expect(onRoofs('vent').length).toBeGreaterThan(50);
		expect(onRoofs('duct').length).toBeGreaterThan(50);
		const chillers = city.layout.props.filter((p) => p.kind === 'chiller').length;
		const share = onRoofs('chiller').length / chillers;
		expect(share).toBeGreaterThan(0.35);
		expect(share).toBeLessThan(0.65);
	});
	it('draws every item and every shape of run', () => {
		expectEveryItem(itemsOf(city));
		const shapes = shapesOf(city);
		for (const s of [
			'duct/up/turbine',
			'duct/grille/grille',
			'duct/up/louvre',
			'pipe/cap',
			'pipe/down',
			'vent/ventilator'
		])
			expect(shapes.has(s), s).toBe(true);
		expect([...shapes].some((s) => s.startsWith('cabinets/'))).toBe(true);
	});
	it('leaves the ducts and vents off on low power, as the shell does', () => {
		const low = plantFor(city.plant.pieces, true);
		expect(low.length).toBeGreaterThan(0);
		expect(low.every((p) => p.kind === 'chiller')).toBe(true);
	});
	it('is the same for the same city, and none with the switch off', () => {
		expectSteady(seed, city.plant.pieces);
		expect(pickRoofPlant('')).toBe('kit');
		expect(pickRoofPlant('?roofplant=old')).toBe('old');
		expect(pickRoofPlant('?roofplant=OLD')).toBe('old');
	});
	it('moves no other roof: a prop dropped from the layout leaves every other prop its pieces', () => {
		const layout = macrossCity(seed);
		const first = city.plant.pieces[0]!.prop;
		const props = layout.props.map((p, i) => (i === first ? { ...p, kind: 'ac' as const } : p));
		const again = roofPlant({ ...layout, props }).pieces;
		const others = (list: typeof again) => list.filter((p) => p.prop !== first);
		expect(others(again)).toEqual(others(city.plant.pieces));
	});
	it('builds its far boxes as the kits table says', () => {
		expectBoxes();
	});
	it('stays inside its budget at the worst eyes of this city', () => {
		for (const lowPower of [false, true])
			for (const eye of [
				[0, 2, 0],
				[-480, 2, 380],
				[240, 2, 80],
				[0, 120, 0]
			] as [number, number, number][])
				expect(plantCost(city, eye, lowPower), `${eye.join(',')} ${lowPower}`).toBeLessThan(
					PLANT_BUDGET
				);
	});
});
