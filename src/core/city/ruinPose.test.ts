// `?shotruin=` (#1315): a building brought to a ruin stage by the rounds a gun lands.
import { describe, expect, it } from 'vitest';
import { cityLayout } from './layout';
import { macrossCity } from './levels';
import { RUIN, Ruins } from './ruin';
import { nearestBuilding, pickShotRuin, roundsTo, wallPoint } from './ruinPose';

const layout = cityLayout(7);

describe('?shotruin= (#1315)', () => {
	it('reads a building and a stage', () => {
		expect(pickShotRuin('')).toBeNull();
		expect(pickShotRuin('?shotruin=near:wounded')).toEqual({ building: 'near', stage: 'wounded' });
		expect(pickShotRuin('?shotruin=12:rubble')).toEqual({ building: 12, stage: 'rubble' });
		expect(pickShotRuin('?shotruin=12:gone')).toBeNull();
		expect(pickShotRuin('?shotruin=x:wounded')).toBeNull();
	});

	it('finds the building nearest a spot', () => {
		const b = layout.buildings[3]!;
		const mid = { x: (b.lot.x0 + b.lot.x1) / 2, z: (b.lot.z0 + b.lot.z1) / 2 };
		expect(nearestBuilding(layout, mid)).toBe(3);
	});

	for (const [stage, want] of [
		['wounded', 'wounded'],
		['rumbling', 'rumbling'],
		['rubble', 'rumbling']
	] as const)
		it(`lands just the rounds that bring it to ${stage}`, () => {
			const ruins = new Ruins(layout);
			const id = 3;
			const at = wallPoint(layout, id)!;
			// As main.ts does: past the last leg's floor (#1632) at once.
			if (stage !== 'wounded') ruins.waive(id);
			const n = roundsTo(ruins.health(id), stage);
			for (let k = 0; k < n; k++) ruins.hit('round', at, 0);
			ruins.step(0);
			expect(ruins.stage(id)).toBe(want);
			// Its neighbours untouched: a round harms only what it hits.
			expect(ruins.health(id + 1).hp).toBe(ruins.health(id + 1).max);
			expect(roundsTo(ruins.health(id), stage)).toBe(0);
		});

	it('lands on the building asked for, not a neighbour sharing its wall (#1619)', () => {
		const city = macrossCity(5);
		const ruins = new Ruins(city);
		// Building 539 of city 5 (the first window doll's) shares its first part's wall with 538.
		const at = wallPoint(city, 539)!;
		expect(ruins.near(at, 2)[0]!.id).toBe(539);
	});

	it('falls and settles as ever once finished off', () => {
		const ruins = new Ruins(layout);
		ruins.waive(3);
		const at = wallPoint(layout, 3)!;
		for (let k = 0; k < roundsTo(ruins.health(3), 'rubble'); k++) ruins.hit('round', at, 0);
		ruins.step(0);
		ruins.step(RUIN.rumbleS + 0.01);
		expect(ruins.stage(3)).toBe('fallen');
	});
});
