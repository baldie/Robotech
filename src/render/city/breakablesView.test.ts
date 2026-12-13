// Car hazard lights (#807) in the breakables kit: inert unless switched on.
import { describe, expect, it, vi } from 'vitest';
import type { Placement } from '../../core/city/dressing';
import { createBreakablesKit } from './breakablesView';
import type { CityProps } from './props';

const car = { item: 'car2/boxy', x: 0, y: 0, z: 0, yaw: 0, scale: 1 } as unknown as Placement;

function fakeProps(placements: Placement[] = [car]) {
	return {
		root: {} as CityProps['root'],
		placements,
		ready: Promise.resolve(),
		setPoser: vi.fn(),
		setSwing: vi.fn(),
		setCharrer: vi.fn(),
		setTinter: vi.fn(),
		setHazard: vi.fn(),
		setGone: vi.fn(),
		setCleared: vi.fn(),
		rubbleOf: vi.fn((p: Placement) =>
			p.item.startsWith('rivercars/') ? ('rivercars/rubble-a' as const) : null
		),
		refresh: vi.fn(),
		dispose: vi.fn()
	};
}

/** Dents the car, then runs a second and a half of frames; how often its item was written. */
function rampage(hazards: boolean) {
	const props = fakeProps();
	const kit = createBreakablesKit(props, { lowPower: false, alarms: true, hazards });
	kit.hit('stomp', { x: 0, y: 0, z: 0 });
	for (let i = 0; i < 90; i++) {
		kit.step(16);
		kit.frame();
	}
	return { props, kit };
}

describe('car hazard lights in the breakables kit (#807)', () => {
	it('does nothing with the toggle off: no hazard is ever set, the alarm sounds as before', () => {
		const { props, kit } = rampage(false);
		expect(kit.alarms?.sounding).toBe(1);
		expect(props.setHazard).not.toHaveBeenCalled();
	});

	it('with it on, lights the dented car and writes its item again as the lamps blink', () => {
		const { props, kit } = rampage(true);
		expect(kit.alarms?.sounding).toBe(1);
		expect(props.setHazard).toHaveBeenCalledOnce();
		const hazard = props.setHazard.mock.calls[0]![0] as (p: Placement) => number;
		expect([0, 1]).toContain(hazard(car));
		const blinks = props.refresh.mock.calls.filter(([items]) =>
			(items as Set<string>).has(car.item)
		);
		// 1.5 s at about 1.6 blinks a second: on, off, on, off...
		expect(blinks.length).toBeGreaterThanOrEqual(3);
	});
});

describe('a blown River City car leaves rubble, nothing else (#1044, answer 7)', () => {
	const river = {
		item: 'rivercars/sedan',
		x: 0,
		y: 0,
		z: 0,
		yaw: 0,
		scale: 1
	} as unknown as Placement;
	const fire = {
		ignite: vi.fn(),
		frame: vi.fn(),
		reset: vi.fn(),
		dispose: vi.fn(),
		meshes: [],
		triangles: 0
	};

	function blow(gone: Set<Placement> | null, placements: Placement[]) {
		const props = fakeProps(placements);
		const kit = createBreakablesKit(props, { lowPower: false, alarms: true, blast: fire, gone });
		kit.hit('dumbfire', { x: 0, y: 0.5, z: 0 });
		const blasts = kit.step(16);
		kit.frame();
		return { props, kit, blasts };
	}

	it('takes the car out of the world, draws its rubble and lays no charred tint', () => {
		const gone = new Set<Placement>();
		const { props, kit, blasts } = blow(gone, [river]);
		expect(blasts).toHaveLength(1);
		expect(gone.has(river)).toBe(true);
		expect(kit.rubble).toBe(true);
		expect(props.setTinter).not.toHaveBeenCalled();
		const hidden = props.setGone.mock.calls[0]![0] as (p: Placement) => boolean;
		expect(hidden(river)).toBe(true);
		const wrote = props.refresh.mock.calls.flatMap(([items]) => [...(items as Set<string>)]);
		expect(wrote).toContain('rivercars/sedan');
		expect(wrote).toContain('rivercars/rubble-a');
		// Nothing solid left: no hit, run-through or round finds it again.
		expect(
			kit.through({ x: -5, y: 0.5, z: 0 }, { x: 5, y: 0.5, z: 0 }, { reach: 1, below: 1, above: 2 })
		).toEqual([]);
		expect(kit.alarms?.sounding ?? 0).toBe(0);
	});

	it('a new run brings it back whole', () => {
		const gone = new Set<Placement>();
		const { kit } = blow(gone, [river]);
		kit.reset();
		expect(gone.size).toBe(0);
	});

	it('the old cars (`?cars=old`) still burn out to a charred wreck that stays (#479)', () => {
		const { props, kit } = blow(null, [car]);
		expect(kit.rubble).toBe(false);
		expect(props.setTinter).toHaveBeenCalledOnce();
		expect(props.setGone).not.toHaveBeenCalled();
	});
});

describe('the Destroid hatch clears the cars off its footprint, silently (#1129)', () => {
	const at = (item: string, x: number, z: number) =>
		({ item, x, y: 0, z, yaw: 0.3, scale: 1 }) as unknown as Placement;
	// A layout car (the old kits'), a River City sedan, a jammed van, and a lamp post beside them.
	const parked = at('car2/boxy', 0, 0);
	const river = at('rivercars/sedan', 6, 0);
	const jammed = at('rivercars/van', -6, 3);
	const kerb = at('car2/boxy', 80, 0);
	const fire = {
		ignite: vi.fn(),
		frame: vi.fn(),
		reset: vi.fn(),
		dispose: vi.fn(),
		meshes: [],
		triangles: 0
	};
	const near = (all: readonly Placement[]) => all.filter((p) => Math.hypot(p.x, p.z) < 20);

	function cleared(river_: boolean) {
		const props = fakeProps([parked, river, jammed, kerb]);
		const gone = river_ ? new Set<Placement>() : null;
		const world = gone ?? new Set<Placement>();
		const kit = createBreakablesKit(props, {
			lowPower: false,
			alarms: true,
			hazards: true,
			blast: fire,
			gone,
			world
		});
		return { props, kit, world, gone };
	}

	for (const riverCars of [true, false])
		it(`takes every car on it, whole and dented, with no blast, alarm or wreck (${riverCars ? 'River City' : 'old'} cars)`, () => {
			const { props, kit, world } = cleared(riverCars);
			// One dented, its alarm going, and a round still in the air for another.
			kit.hit('stomp', { x: 0, y: 0, z: 0 }, 0.2);
			kit.step(16);
			kit.frame();
			kit.shoot({ x: 6, y: 1, z: -40 }, { x: 6, y: 1, z: 40 }, 200, 99);
			const before = kit.alarms!.sounding;
			expect(before).toBeGreaterThan(0);
			fire.ignite.mockClear();
			props.refresh.mockClear();
			expect(kit.clear(near)).toBe(3);
			// Not drawn, no rubble of theirs either: hidden by the cleared rule, written again.
			const hidden = props.setCleared.mock.calls[0]![0] as (p: Placement) => boolean;
			for (const p of [parked, river, jammed]) {
				expect(hidden(p)).toBe(true);
				expect(kit.isCleared(p)).toBe(true);
				expect(world.has(p)).toBe(true);
			}
			expect(hidden(kerb)).toBe(false);
			expect(world.has(kerb)).toBe(false);
			const wrote = props.refresh.mock.calls.flatMap(([items]) => [...(items as Set<string>)]);
			expect(wrote).toEqual(
				expect.arrayContaining(['car2/boxy', 'rivercars/sedan', 'rivercars/van'])
			);
			// Silenced, never choked; the round lands on nothing; nothing blows.
			expect(kit.alarms!.sounding).toBe(0);
			expect(kit.alarms!.takeChoked()).toEqual([]);
			const blasts: unknown[] = [];
			for (let i = 0; i < 60; i++) {
				blasts.push(...kit.step(16));
				kit.frame();
			}
			expect(blasts).toEqual([]);
			expect(fire.ignite).not.toHaveBeenCalled();
			expect(kit.wrecks).toBe(0);
			// Nothing finds them again: no hit, no run-through, no dumbfire.
			expect(
				kit.through(
					{ x: -10, y: 0.5, z: 0 },
					{ x: 10, y: 0.5, z: 0 },
					{ reach: 2, below: 1, above: 2 }
				)
			).toEqual([]);
			kit.hit('dumbfire', { x: 0, y: 0.5, z: 0 });
			expect(kit.step(16)).toEqual([]);
			expect(kit.alarms!.sounding).toBe(0);
			// Taken once: asking again takes nothing more.
			expect(kit.clear(near)).toBe(0);
		});

	it('a new run puts them back', () => {
		const { kit, world } = cleared(true);
		kit.clear(near);
		kit.reset();
		expect(world.size).toBe(0);
		for (const p of [parked, river, jammed]) expect(kit.isCleared(p)).toBe(false);
	});

	it('the rubble a blown car leaves still shows; a cleared car shows neither', () => {
		// The props' rule (render/city/props.ts): gone draws rubble, cleared draws nothing.
		const { props, kit, gone } = cleared(true);
		kit.hit('dumbfire', { x: 80, y: 0.5, z: 0 });
		kit.step(16);
		expect(gone!.has(kerb)).toBe(true);
		kit.clear(near);
		const isCleared = props.setCleared.mock.calls[0]![0] as (p: Placement) => boolean;
		expect(isCleared(kerb)).toBe(false);
	});
});
