// Car colours (#358): the tint is seeded, the mix is a street's, and only the
// body paint of the baked kit is ever tinted.
import { describe, expect, it } from 'vitest';
import {
	BARE_TAG,
	LAMP_TAG,
	PAINTS,
	WHEEL_TAG,
	carTint,
	isCarItem,
	isPaintedItem,
	paintIndex,
	paintTags,
	roofTop,
	roofVertices,
	wheelVertices
} from './carPaint';
import { KIT_IDS, type ItemRef } from './kits';
import { TINTED_SLOTS } from './slots';

const spots = Array.from({ length: 600 }, (_, i) => ({
	x: ((i * 37) % 211) - 100 + (i % 7) * 0.31,
	y: i % 5 === 0 ? 12 : 0,
	z: ((i * 59) % 197) - 90 + (i % 3) * 0.17
}));

describe('carTint', () => {
	it('is the same for the same car, every time', () => {
		const offenders = spots.filter((s) => carTint(s).join() !== carTint({ ...s }).join());
		expect(offenders).toEqual([]);
	});

	it('gives every channel a displayable value, lifted off pure black and white', () => {
		const offenders = spots.filter((s) =>
			carTint(s).some((v) => !(v > 0.05 && v < 1) || Number.isNaN(v))
		);
		expect(offenders).toEqual([]);
	});

	it('covers a street’s mix: every paint appears, whites, silvers and greys lead', () => {
		const seen = new Map<string, number>();
		for (const s of spots) {
			const name = PAINTS[paintIndex(s)]!.name;
			seen.set(name, (seen.get(name) ?? 0) + 1);
		}
		const missing = PAINTS.filter((p) => !seen.has(p.name)).map((p) => p.name);
		expect(missing).toEqual([]);
		const neutral = ['white', 'silver', 'grey'].reduce((n, k) => n + (seen.get(k) ?? 0), 0);
		expect(neutral / spots.length).toBeGreaterThan(0.45);
		expect(neutral / spots.length).toBeLessThan(0.65);
		// Several hues: reds, blues, greens, yellows, browns all stand.
		const hues = new Set(spots.map((s) => PAINTS[paintIndex(s)]!.name));
		expect(hues.size).toBe(PAINTS.length);
	});
});

describe('paintTags (#1043)', () => {
	const colours = [0.66, 0.98, 0.16, 1, 0.91, 0.88, 0.16, 0.2, 0.1, 0.1, 0.1, 1];
	it('tags a car’s lit lamps -1 (#807), and leaves the taxi’s body untinted (#1044)', () => {
		expect([...paintTags('rivercars/taxi', colours, [1, 0, 1, 0, 1, 0], 3)!]).toEqual([0, -1, 0]);
		expect(paintTags('rivercars/hatch', colours, null, 3)![1]).toBe(-1);
	});

	it('marks paint that keeps its colour BARE_TAG (#2415): the taxi’s body, every car’s accent', () => {
		// Slot codes: 3 glass, 4 body, 5 accent (core/city/slots SLOTS); the middle vertex is a lit lamp.
		const opaque = [0.5, 0.5, 0.5, 1, 0.5, 0.5, 0.5, 1, 0.5, 0.5, 0.5, 1];
		expect([...paintTags('rivercars/taxi', opaque, [4, 0, 5, 0, 3, 0], 3)!]).toEqual([
			BARE_TAG,
			BARE_TAG,
			0
		]);
		expect([...paintTags('rivercars/classic', opaque, [4, 0, 5, 0, 3, 0], 3)!]).toEqual([
			1,
			BARE_TAG,
			0
		]);
		expect([...paintTags('rivercars/classic', colours, [4, 0, 5, 0, 3, 0], 3)!]).toEqual([
			1,
			LAMP_TAG,
			0
		]);
	});

	it('tints nothing of any kit that names no tinted slot: every kit today but the cars and the relief', () => {
		for (const kit of KIT_IDS) {
			const item = `${kit}/x` as ItemRef;
			if (isCarItem(item) || kit === 'relief') continue;
			expect(TINTED_SLOTS[kit], kit).toBeUndefined();
			expect(isPaintedItem(item), kit).toBe(false);
			expect(paintTags(item, colours, [1, 0, 2, 0, 3, 0], 3), kit).toBeNull();
		}
	});

	it("tints the facade relief's trim, and only its trim (#1051)", () => {
		// Slot codes: 1 wall, 2 trim, 3 glass (core/city/slots SLOTS).
		expect(TINTED_SLOTS.relief).toEqual(['trim']);
		expect(isPaintedItem('relief/balcony')).toBe(true);
		expect([...paintTags('relief/balcony', colours, [1, 0, 2, 0, 3, 0], 3)!]).toEqual([0, 1, 0]);
	});
});

/** A box's triangles, a corner per vertex (render/city/kitView's layout), from `lo` to `hi`. */
function box(lo: readonly number[], hi: readonly number[]): number[] {
	const c = (i: number) => [
		i & 1 ? hi[0]! : lo[0]!,
		i & 2 ? hi[1]! : lo[1]!,
		i & 4 ? hi[2]! : lo[2]!
	];
	const faces = [
		[0, 1, 3, 2],
		[4, 6, 7, 5],
		[0, 4, 5, 1],
		[2, 3, 7, 6],
		[0, 2, 6, 4],
		[1, 5, 7, 3]
	];
	return faces.flatMap(([a, b, d, e]) => [a!, b!, d!, a!, d!, e!].flatMap(c));
}

describe('a car’s wheels (#1335)', () => {
	// A body up off the street, four wheels on it, and a lamp on the body.
	const body = box([-1, 0.25, -2], [1, 1.4, 2]);
	const wheels = [
		[-1, 1],
		[1, 1],
		[-1, -1],
		[1, -1]
	].flatMap(([x, z]) => box([x! - 0.1, 0, z! * 1.4 - 0.3], [x! + 0.1, 0.62, z! * 1.4 + 0.3]));
	const positions = [...body, ...wheels];
	const count = positions.length / 3;

	it('are the pieces on the ground: every wheel vertex, and nothing of the body', () => {
		const w = wheelVertices(positions, count);
		const bodyVerts = body.length / 3;
		expect([...w.slice(0, bodyVerts)].every((v) => v === 0)).toBe(true);
		expect([...w.slice(bodyVerts)].every((v) => v === 1)).toBe(true);
	});

	it('leaves a tall piece standing on the ground (a door left open to the kerb) alone', () => {
		const door = box([-1.2, 0, 0], [-1.1, 1.2, 1]);
		expect([...wheelVertices(door, door.length / 3)].every((v) => v === 0)).toBe(true);
	});

	it('are tagged in a car’s paint, beside its lamps and body, with its positions', () => {
		const colours = new Float32Array(count * 4).fill(1);
		colours[3] = 0; // the first vertex lit: a lamp
		const tags = paintTags('rivercars/sedan' as ItemRef, colours, null, count, positions)!;
		const bodyVerts = body.length / 3;
		expect(tags[0]).toBe(LAMP_TAG);
		expect([...tags.slice(bodyVerts)].every((v) => v === WHEEL_TAG)).toBe(true);
		// Without positions, as before: no wheels.
		const plain = paintTags('rivercars/sedan' as ItemRef, colours, null, count)!;
		expect([...plain].includes(WHEEL_TAG)).toBe(false);
	});
});

describe('a car’s roof glint (#2478)', () => {
	it('tags only paint within ROOF_DEPTH of the car’s highest paint', () => {
		// Vertices at height: roof 1.47, bonnet 1.0, a lamp at 1.47, an untagged glass at 1.47.
		const positions = [0, 1.47, 0, 0, 1.4, 0, 0, 1.0, 1.5, 0, 0.5, 2, 0, 1.47, 1, 0, 1.47, -1];
		const tags = [1, 2, 1, 2, -1, 0];
		const top = roofTop([{ positions, tags }]);
		expect(top).toBe(1.47);
		expect([...roofVertices(positions, tags, top)]).toEqual([1, 1, 0, 0, 0, 0]);
	});

	it('tags nothing when the car has no roof to find (a far hull, top Infinity)', () => {
		expect([...roofVertices([0, 0.82, 0, 0, 0.5, 0], [1, 1], Infinity)]).toEqual([0, 0]);
	});
});
