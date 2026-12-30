// Car hop (#2404), drawn: which cars hop, and that only their drawn matrices move.
import { describe, expect, it, vi } from 'vitest';
import type { Placement } from '../../core/city/dressing';
import { CAR_HOP } from '../../core/city/carHop';
import type { Nudge } from './kitView';
import { createCarHopView, hopMatrix } from './carHopView';
import type { CityProps } from './props';

const car = (x: number, item = 'rivercars/hatch') =>
	({ item, x, y: 0, z: 0, yaw: 0, scale: 1, prop: -1 }) as unknown as Placement;

function fakeProps(placements: Placement[]) {
	return {
		root: {} as CityProps['root'],
		placements,
		ready: Promise.resolve(),
		setPoser: vi.fn(),
		setSwing: vi.fn(),
		setNudge: vi.fn(),
		setCharrer: vi.fn(),
		setHazard: vi.fn(),
		setGone: vi.fn(),
		setCleared: vi.fn(),
		hung: { fell: vi.fn(), move: vi.fn(), settle: vi.fn(), reset: vi.fn() },
		rubbleOf: vi.fn(() => null),
		refresh: vi.fn(),
		dispose: vi.fn()
	};
}

/** An identity matrix in slot 0, at `p`. */
const placed = (p: Placement) =>
	new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, p.x, p.y, p.z, 1]);

describe('car hop view (#2404)', () => {
	it('hops the cars near a footfall, the nearest the most, and leaves the far ones and the trees', () => {
		const near = car(3);
		const far = car(60);
		const tree = { ...car(2), item: 'trees/oak' } as Placement;
		const props = fakeProps([near, far, tree]);
		const view = createCarHopView(props);
		view.kick({ x: 0, y: 0, z: 0 });
		view.step(100);
		expect(view.hops.at(near)!.lift).toBeGreaterThan(0);
		expect(view.hops.at(far)).toBeNull();
		expect(view.hops.at(tree)).toBeNull();
		// Its item written again while it hops.
		expect(props.refresh).toHaveBeenCalled();
		const nudge = props.setNudge.mock.calls[0]![0] as Nudge;
		const out = placed(near);
		nudge(near, out, 0);
		expect(out[13]).toBeGreaterThan(0);
		// A car that stands still is drawn as placed.
		const still = placed(far);
		nudge(far, still, 0);
		expect([...still]).toEqual([...placed(far)]);
	});

	it('skips a car that is not whole and parked, and stops one dented mid-hop', () => {
		const a = car(2);
		const b = car(4);
		const down = new Set<Placement>([b]);
		const props = fakeProps([a, b]);
		const view = createCarHopView(props, { still: (p) => !down.has(p) });
		view.kick({ x: 0, y: 0, z: 0 });
		expect(view.hops.at(b)).toBeNull();
		expect(view.hops.at(a)).not.toBeNull();
		down.add(a);
		view.step(16);
		expect(view.hops.at(a)).toBeNull();
	});

	it('hops at most a dozen cars for one footfall', () => {
		const cars = Array.from({ length: 30 }, (_, i) => car(i * 0.3));
		const view = createCarHopView(fakeProps(cars));
		view.kick({ x: 0, y: 0, z: 0 });
		expect(view.hops.size).toBe(CAR_HOP.most);
	});

	it('settles, writes the cars once more at rest, then writes nothing while all is still', () => {
		const a = car(2);
		const props = fakeProps([a]);
		const view = createCarHopView(props);
		view.kick({ x: 0, y: 0, z: 0 });
		for (let i = 0; i < 60; i++) view.step(16);
		expect(view.hops.size).toBe(0);
		const writes = props.refresh.mock.calls.length;
		for (let i = 0; i < 10; i++) view.step(16);
		expect(props.refresh.mock.calls.length).toBe(writes);
	});

	it('rolls about its own length and lifts its low side clear of the street', () => {
		const p = car(0);
		const out = placed(p);
		hopMatrix(out, 0, p, 0, 0.03);
		// Its x axis turned up, its y axis turned over, its length untouched.
		expect(out[1]).toBeCloseTo(Math.sin(0.03));
		expect(out[4]).toBeCloseTo(-Math.sin(0.03));
		expect([out[8], out[9], out[10]]).toEqual([0, 0, 1]);
		expect(out[13]).toBeGreaterThan(0);
	});
});
