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
		setCharrer: vi.fn(),
		setTinter: vi.fn(),
		setHazard: vi.fn(),
		setGone: vi.fn(),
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
