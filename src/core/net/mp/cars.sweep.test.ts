// The slower cases of cars.test.ts, moved out of the edit loop (#2713).
import { describe, expect, it } from 'vitest';
import { citySim } from '../../city/simCity';
import { drivableCars, type ParkedCar } from '../../drive';
import { drivingStock } from '../cityRules';
import { carKey } from './cars';

describe('a car on the wire (#2489)', () => {
	it('every street car has one name, the same on a phone and a desktop though their ids differ', () => {
		const cars = [false, true].map((lowPower) =>
			drivableCars(drivingStock(citySim('?biome=city', 5, { lowPower, graze: {} as never })))
		) as [ParkedCar[], ParkedCar[]];
		const names = cars.map((list) => new Map(list.map((c) => [carKey(c), c])));
		expect(names[0]!.size).toBe(cars[0].length);
		// A name on both is the same car.
		let both = 0;
		for (const [key, c] of names[0]!) {
			const other = names[1]!.get(key);
			if (!other) continue;
			both++;
			expect([other.item, other.x, other.z]).toEqual([c.item, c.x, c.z]);
		}
		expect(both).toBeGreaterThan(cars[1].length * 0.9);
	});
});
