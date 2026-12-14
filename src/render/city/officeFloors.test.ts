import { describe, expect, it } from 'vitest';
import { cityLayout } from '../../core/city/simCity';
import { checkOfficeFloors, kindOf, oneOfEachKind } from './officeFloors.checks';

// One building of each kind (#1380); every building of a few cities in officeFloors.sweep.test.
const layout = cityLayout('', 5);
const sample = oneOfEachKind(layout);

describe('the floors the office view asks for (#1380), one building of each kind', () => {
	it('samples the prefabs and the landmark towers among the kinds', () => {
		const kinds = sample.map((id) => kindOf(layout, id));
		expect(kinds.some((k) => k.startsWith('towers:'))).toBe(true);
		expect(kinds.filter((k) => k.includes(':')).length).toBeGreaterThan(3);
	});

	it('are floors the inside has, planned intact and wrecked without a throw', () => {
		expect(checkOfficeFloors(layout, sample)).toBeGreaterThan(0);
	});
});
