import { describe, expect, it } from 'vitest';
import { baseMeters, METERS } from './meters';
import { reaches, supplyWanted, type Supply, type SupplyKind } from './supplies';

describe('picking one up', () => {
	const at = (kind: SupplyKind): Supply => ({ id: 0, kind, x: 10, y: 0, z: 10, yaw: 0 });

	it('is within reach of the pilot on foot, a step or two away', () => {
		expect(reaches(at('fuel'), { x: 11, y: 0, z: 10 }, true)).toBe(true);
		expect(reaches(at('fuel'), { x: 14, y: 0, z: 10 }, true)).toBe(false);
	});

	it('is within reach of the machine on its legs, a stride wider', () => {
		expect(reaches(at('fuel'), { x: 15, y: 5, z: 10 }, false)).toBe(true);
		expect(reaches(at('fuel'), { x: 30, y: 5, z: 10 }, false)).toBe(false);
	});

	it('not from high above: a fighter overhead never takes one', () => {
		expect(reaches(at('fuel'), { x: 10, y: 60, z: 10 }, false)).toBe(false);
	});

	it('is wanted only while its bar is short of full, so a full bar leaves it lying', () => {
		const m = baseMeters(METERS);
		expect(supplyWanted('fuel', m, 1)).toBe(false);
		expect(supplyWanted('fuel', { ...m, fuel: { level: 4, max: 10 } }, 1)).toBe(true);
		expect(supplyWanted('missiles', { ...m, missiles: { level: 2, max: 3 } }, 1)).toBe(true);
		expect(supplyWanted('shield', m, 1)).toBe(false);
		expect(supplyWanted('shield', m, 0.6)).toBe(true);
	});

	it('is always wanted for the other kind of missile: taking it is the swap (#445)', () => {
		const m = baseMeters(METERS);
		expect(supplyWanted('missiles', m, 1)).toBe(false);
		expect(supplyWanted('dumbfire', m, 1)).toBe(true);
		const dumb = { ...m, bay: 'dumbfire' as const };
		expect(supplyWanted('dumbfire', dumb, 1)).toBe(false);
		expect(supplyWanted('missiles', dumb, 1)).toBe(true);
	});
});
