// Car hazard lights (#807) in the breakables kit: inert unless switched on.
import { describe, expect, it, vi } from 'vitest';
import type { Placement } from '../../core/city/dressing';
import { createBreakablesKit } from './breakablesView';
import type { CityProps } from './props';

const car = { item: 'car2/boxy', x: 0, y: 0, z: 0, yaw: 0, scale: 1 } as unknown as Placement;

function fakeProps() {
	return {
		root: {} as CityProps['root'],
		placements: [car],
		ready: Promise.resolve(),
		setPoser: vi.fn(),
		setCharrer: vi.fn(),
		setTinter: vi.fn(),
		setHazard: vi.fn(),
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
