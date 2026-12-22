import { describe, expect, it } from 'vitest';
import { KIT_MODEL, modelRack, pickRepairKit, rackKits } from './kitModel';

describe('pickRepairKit (#756)', () => {
	it('is the model by default, the old code box with ?repairkit=old', () => {
		expect(pickRepairKit('')).toBe('model');
		expect(pickRepairKit('?repair=on')).toBe('model');
		expect(pickRepairKit('?repairkit=old')).toBe('old');
		expect(pickRepairKit('?repairkit=OLD')).toBe('old');
		expect(pickRepairKit('?repairkit=anything')).toBe('model');
	});
});

describe('modelRack (#756): one kit model drawn at a time, for the lobbies’ cap', () => {
	const racks = [
		{ x: 0, y: 0, z: 0 },
		{ x: 30, y: 0, z: 0 },
		{ x: 500, y: 0, z: 0 }
	];
	const up = [true, true, true];
	it('is the nearest standing rack within reach', () => {
		expect(modelRack(racks, up, { x: 25, y: 1, z: 0 }, false)).toBe(1);
		expect(modelRack(racks, up, { x: 2, y: 1, z: 0 }, false)).toBe(0);
	});
	it('is none past reach, none while a kit is carried, and never a fallen depot’s', () => {
		expect(modelRack(racks, up, { x: 250, y: 1, z: 0 }, false)).toBe(-1);
		expect(modelRack(racks, up, { x: 0, y: 1, z: KIT_MODEL.reach + 1 }, false)).toBe(-1);
		expect(modelRack(racks, up, { x: 2, y: 1, z: 0 }, true)).toBe(-1);
		expect(modelRack(racks, [false, true, true], { x: 2, y: 1, z: 0 }, false)).toBe(1);
	});
});

describe('rackKits (#925): a rack holds one kit, in either look', () => {
	const racks = [
		{ x: 0, y: 0, z: 0 },
		{ x: 30, y: 0, z: 0 }
	];
	const up = [true, true];
	const eye = { x: 2, y: 1, z: 0 };
	it('draws no rack’s kit while one is held, in both looks', () => {
		expect(rackKits(racks, up, [true, true], eye, true, 'old')).toEqual([false, false]);
		expect(rackKits(racks, up, [true, true], eye, true, 'model')).toEqual([false, false]);
	});
	it('the code box stands on every stocked, standing rack', () => {
		expect(rackKits(racks, up, [true, true], eye, false, 'old')).toEqual([true, true]);
		expect(rackKits(racks, [true, false], [true, true], eye, false, 'old')).toEqual([true, false]);
	});
	it('a rack whose kit lies dropped draws none: the model moves to the next rack in reach', () => {
		expect(rackKits(racks, up, [false, true], eye, false, 'old')).toEqual([false, true]);
		expect(rackKits(racks, up, [true, true], eye, false, 'model')).toEqual([true, false]);
		expect(rackKits(racks, up, [false, true], eye, false, 'model')).toEqual([false, true]);
		expect(rackKits(racks, up, [false, false], eye, false, 'model')).toEqual([false, false]);
	});
});
