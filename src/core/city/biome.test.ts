import { describe, expect, it } from 'vitest';
import { rotateVector } from '../math';
import { defaultGrazeTuning } from '../collision/graze';
import { cityProxies, citySpawn, createCityGraze } from './biome';
import { pickBiome, pickCitySeed } from './pick';
import { CITY, cityLayout } from './layout';

const city = cityLayout(7);

describe('pickBiome', () => {
	it('is space unless the URL asks for the city', () => {
		expect(pickBiome('')).toBe('space');
		expect(pickBiome('?biome=space')).toBe('space');
		expect(pickBiome('?biome=nonsense')).toBe('space');
		expect(pickBiome('?biome=city')).toBe('city');
		expect(pickBiome('?intro=0&biome=CITY')).toBe('city');
	});
});

describe('pickCitySeed', () => {
	it('takes ?cityseed=, else the fallback', () => {
		expect(pickCitySeed('?cityseed=42', () => 9)).toBe(42);
		expect(pickCitySeed('', () => 9)).toBe(9);
		expect(pickCitySeed('?cityseed=abc', () => 9)).toBe(9);
	});
});

describe('citySpawn', () => {
	it('starts over the boulevard at the far end, high above the roofs, nose on the window wall', () => {
		const pose = citySpawn(city);
		const boulevard = city.streets.find((s) => s.median > 0)!;
		expect(pose.position.z).toBeCloseTo(boulevard.at, 6);
		expect(pose.position.x).toBeLessThan(CITY.x0 + 300);
		expect(pose.position.y).toBeGreaterThan(180);
		expect(pose.position.y).toBeLessThan(CITY.ceiling - CITY.girderDepth - 60);
		const nose = rotateVector(pose.orientation, { x: 0, y: 0, z: 1 });
		expect(nose.x).toBeCloseTo(1, 6);
	});

	it('has debug poses down in the street and by the window wall', () => {
		const street = citySpawn(city, '?at=street').position;
		expect(street.y).toBeLessThan(25);
		const boulevard = city.streets.find((s) => s.median > 0)!;
		expect(Math.abs(street.z - boulevard.at)).toBeLessThan(boulevard.width / 2 - 4);
		expect(Math.abs(street.z - boulevard.at)).toBeGreaterThan(boulevard.median / 2 + 3);
		const window = citySpawn(city, '?at=window').position;
		expect(window.x).toBeGreaterThan(CITY.x1 - CITY.esplanade - 300);
		expect(window.x).toBeLessThan(CITY.x1 - 100);
	});
});

describe('the city collision', () => {
	const proxies = cityProxies(city);
	const graze = createCityGraze(city, defaultGrazeTuning);
	const state = (x: number, y: number, z: number) => ({
		position: { x, y, z },
		orientation: { x: 0, y: Math.SQRT1_2, z: 0, w: Math.SQRT1_2 },
		speed: 100
	});

	it('has a box for every building part, the hold and the walkways', () => {
		const parts = city.buildings.reduce((n, b) => n + b.parts.length, 0);
		expect(proxies.length).toBe(parts + city.bridges.length + 6);
	});

	it('slides a craft off a building it flies into', () => {
		const tall = city.buildings.find((b) => b.parts[0]!.y1 > 40)!.parts[0]!;
		const cz = (tall.z0 + tall.z1) / 2;
		const before = state(tall.x0 - 20, 20, cz);
		const into = state(tall.x0 + 2, 20, cz);
		const result = graze(before, into, 16);
		expect(result.contact).not.toBeNull();
		expect(result.state.position.x).toBeLessThanOrEqual(tall.x0 - defaultGrazeTuning.radius + 1e-6);
	});

	it('lets a craft fly free through the airspace', () => {
		const y = CITY.ceiling - CITY.girderDepth - 100;
		const result = graze(state(0, y, 0), state(3, y, 0), 16);
		expect(result.contact).toBeNull();
	});

	it('keeps the craft under the ceiling and above the street', () => {
		const high = graze(state(0, 400, 0), state(0, CITY.ceiling + 5, 0), 16);
		expect(high.state.position.y).toBeLessThan(CITY.ceiling - CITY.girderDepth);
		const boulevard = city.streets.find((s) => s.median > 0)!;
		const low = graze(state(0, 10, boulevard.at + 14), state(0, -3, boulevard.at + 14), 16);
		expect(low.state.position.y).toBeGreaterThanOrEqual(defaultGrazeTuning.radius - 1e-6);
	});
});
