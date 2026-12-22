import { describe, expect, it } from 'vitest';
import { interiorFor } from '../city/interior';
import { cityLayout } from '../city/layout';
import { officePlanned } from '../city/office';
import { pickupsFor, protocultureCounts } from '../city/protoculture';
import { createInteriorStream } from '../city/stream';
import { createProtoculture } from './protoculture';
import { WARM_REACH, warmAround } from './warm';

const city = cityLayout(1);
const id = [...protocultureCounts(city).keys()][0]!;
const lot = city.buildings[id]!.lot;
const at = { x: (lot.x0 + lot.x1) / 2, z: (lot.z0 + lot.z1) / 2 };

function setup() {
	const stream = createInteriorStream(city, { load: 60, drop: 80, keep: 6 });
	stream.focus(at.x, at.z);
	while (stream.pending) stream.step(1000);
	let built = 0;
	const protoculture = createProtoculture(
		{
			at: () => [],
			interior: (i) => {
				built++;
				return interiorFor(city, i);
			},
			layout: city
		},
		{ offices: true }
	);
	return { stream, protoculture, built: () => built };
}

describe('warmAround (#675)', () => {
	it('works out the offices and the pickups of the buildings near, ahead, without building any', () => {
		const { stream, protoculture, built } = setup();
		for (let i = 0; i < 400; i++)
			if (!warmAround(stream, protoculture, at.x, 0, at.z, 50, { offices: true })) break;
		const inside = stream.peek(id)!;
		expect(officePlanned(inside, 0)).toBe(true);
		expect(protoculture.known(id)).toEqual(
			pickupsFor(city, interiorFor(city, id), { offices: true })
		);
		expect(built()).toBe(0);
		// And nothing is left to do: the next frame runs no slice.
		expect(warmAround(stream, protoculture, at.x, 0, at.z, 50, { offices: true })).toBe(0);
	});

	it('keeps to its budget: none spent, nothing done; a little, a slice', () => {
		const { stream, protoculture } = setup();
		let t = 0;
		const now = () => (t += 1);
		expect(warmAround(stream, protoculture, at.x, 0, at.z, 0, { offices: true, now })).toBe(0);
		expect(warmAround(stream, protoculture, at.x, 0, at.z, 1, { offices: true, now })).toBe(1);
		expect(protoculture.known(id)).toBeNull();
	});

	it('leaves the buildings out of reach alone', () => {
		const { stream, protoculture } = setup();
		const far = stream.held().filter((i) => stream.lotDistance(i, at.x, at.z) > WARM_REACH);
		for (let i = 0; i < 400; i++)
			if (!warmAround(stream, protoculture, at.x, 0, at.z, 50, { offices: true })) break;
		expect(far.length).toBeGreaterThan(0);
		for (const i of far) {
			expect(protoculture.known(i)).toBeNull();
			expect(officePlanned(stream.peek(i)!, 0)).toBe(false);
		}
	});
});
