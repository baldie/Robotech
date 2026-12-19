import { describe, expect, it } from 'vitest';
import {
	BOOST_THRUST,
	DIAMOND_SLOTS,
	BURNER,
	pickBurner,
	plumeShape,
	stepThrust,
	thrustTarget,
	type PlumeShape
} from './plume';

const look = BURNER.veritech;
const lit = (shape: PlumeShape) => shape.diamonds.filter((d) => d.brightness > 0);

describe('thrustTarget', () => {
	it('maps the throttle below boost and boost to full', () => {
		expect(thrustTarget(0, false)).toBe(0);
		expect(thrustTarget(1, false)).toBeCloseTo(0.75);
		expect(thrustTarget(0.5, false)).toBeCloseTo(0.375);
		expect(thrustTarget(0.2, true)).toBe(BOOST_THRUST);
		expect(BOOST_THRUST).toBe(1);
	});

	it('clamps a throttle outside 0..1', () => {
		expect(thrustTarget(-1, false)).toBe(0);
		expect(thrustTarget(3, false)).toBeCloseTo(0.75);
	});
});

describe('stepThrust', () => {
	it('eases toward the target without overshoot', () => {
		let t = 0;
		for (let i = 0; i < 10; i++) {
			const next = stepThrust(t, 1, 16, 0.15);
			expect(next).toBeGreaterThan(t);
			expect(next).toBeLessThanOrEqual(1);
			t = next;
		}
		expect(stepThrust(0.5, 0.5, 16, 0.15)).toBe(0.5);
	});

	it('holds still on a zero step and jumps on a zero time constant', () => {
		expect(stepThrust(0.2, 1, 0, 0.15)).toBe(0.2);
		expect(stepThrust(0.2, 1, 16, 0)).toBe(1);
	});
});

describe('plumeShape', () => {
	it('shows no flame, exit glow or diamonds at zero thrust, and grows monotonically with throttle (#2097)', () => {
		for (const group of ['main', 'vernier', 'boost', 'foot'] as const) {
			const off = plumeShape(0, group, look);
			expect(off.length, group).toBe(0);
			expect(off.brightness, group).toBe(0);
			expect(off.glow, group).toBe(0);
			expect(lit(off), group).toHaveLength(0);
		}
		const steps = [0, 0.05, 0.15, 0.3, 0.5, 1].map((throttle) =>
			plumeShape(thrustTarget(throttle, false), 'main', look)
		);
		for (let i = 1; i < steps.length; i++) {
			expect(steps[i]!.length).toBeGreaterThan(steps[i - 1]!.length);
			expect(steps[i]!.brightness).toBeGreaterThan(steps[i - 1]!.brightness);
			expect(steps[i]!.glow).toBeGreaterThan(steps[i - 1]!.glow);
		}
	});

	it('shows no diamonds at idle, a few at cruise and the most at boost', () => {
		const idle = lit(plumeShape(0, 'main', look));
		const cruise = lit(plumeShape(thrustTarget(0.5, false), 'main', look));
		const boost = lit(plumeShape(BOOST_THRUST, 'main', look));
		expect(idle).toHaveLength(0);
		expect(cruise.length).toBeGreaterThan(0);
		expect(boost.length).toBeGreaterThan(cruise.length);
		expect(boost.length).toBeLessThanOrEqual(DIAMOND_SLOTS);
	});

	it('always returns every slot, so the renderer can keep a fixed buffer', () => {
		for (const thrust of [0, 0.3, 0.7, 1]) {
			expect(plumeShape(thrust, 'main', look).diamonds).toHaveLength(DIAMOND_SLOTS);
		}
	});

	it('grows longer and brighter with thrust', () => {
		const low = plumeShape(0.3, 'main', look);
		const high = plumeShape(1, 'main', look);
		expect(high.length).toBeGreaterThan(low.length);
		expect(high.brightness).toBeGreaterThan(low.brightness);
		expect(high.glow).toBeGreaterThan(low.glow);
	});

	it('places diamonds in order down the plume and inside it', () => {
		const shape = plumeShape(1, 'main', look);
		const on = lit(shape);
		for (let i = 1; i < on.length; i++) expect(on[i]!.offset).toBeGreaterThan(on[i - 1]!.offset);
		for (const d of on) {
			expect(d.offset).toBeGreaterThan(0);
			expect(d.offset).toBeLessThan(shape.length);
			expect(d.size).toBeGreaterThan(0);
		}
	});

	it('fades the diamonds with distance from the nozzle', () => {
		const on = lit(plumeShape(1, 'main', look));
		for (let i = 1; i < on.length; i++) {
			expect(on[i]!.brightness).toBeLessThanOrEqual(on[i - 1]!.brightness);
		}
	});

	it('spreads the diamonds out as thrust rises (cell spacing grows with pressure)', () => {
		const a = lit(plumeShape(0.5, 'main', look));
		const b = lit(plumeShape(1, 'main', look));
		expect(b[0]!.offset).toBeGreaterThan(a[0]!.offset);
	});

	it('keeps the boost-only nozzles dark below boost and lights them at boost', () => {
		const cruise = plumeShape(0.75, 'boost', look);
		expect(cruise.brightness).toBe(0);
		expect(cruise.glow).toBe(0);
		expect(lit(cruise)).toHaveLength(0);
		const boost = plumeShape(1, 'boost', look);
		expect(boost.brightness).toBeGreaterThan(0);
		expect(lit(boost).length).toBeGreaterThan(0);
	});

	it('runs the verniers at a fraction of the main thrust', () => {
		const main = plumeShape(1, 'vernier', look);
		const full = plumeShape(1, 'main', look);
		expect(main.length).toBeLessThan(full.length);
		expect(main.brightness).toBeLessThan(full.brightness);
	});

	it('draws the look’s diamonds, and none for a look that has none', () => {
		expect(lit(plumeShape(1, 'main', look))).toHaveLength(look.diamonds);
		expect(lit(plumeShape(1, 'main', { ...look, diamonds: 0 }))).toHaveLength(0);
	});
});

describe('pickBurner', () => {
	it('draws the soft glow #90 chose, whatever else the query says', () => {
		for (const search of ['', '?burner=zzz', '?burner=a', '?burner=b']) {
			expect(pickBurner(search)).toBe(BURNER);
		}
	});

	it('draws no afterburners with ?burner=off, a debug switch', () => {
		expect(pickBurner('?burner=off')).toBeNull();
		expect(pickBurner('?burner=%20OFF%20')).toBeNull();
	});
});

describe('the foot nozzles (#398)', () => {
	it('show no plume at zero thrust (a parked Guardian), and grow out of it on boost', () => {
		const dark = plumeShape(0, 'foot', BURNER.veritech);
		expect(dark.length).toBe(0);
		expect(dark.brightness).toBe(0);
		expect(dark.glow).toBe(0);
		// Both foot and main nozzles go dark at zero thrust (#398, #2097).
		expect(plumeShape(0, 'main', BURNER.veritech).brightness).toBe(0);
		const walk = plumeShape(0.2, 'foot', BURNER.veritech);
		const boost = plumeShape(1, 'foot', BURNER.veritech);
		expect(walk.length).toBeGreaterThan(0);
		expect(boost.length).toBeGreaterThan(walk.length);
		expect(boost.brightness).toBeGreaterThan(walk.brightness);
	});

	it('flare as long as the look’s footLength says, the other nozzles unchanged (#785)', () => {
		const look = { ...BURNER.veritech, footLength: BURNER.veritech.length * 2 };
		expect(plumeShape(1, 'foot', look).length).toBeCloseTo(
			2 * plumeShape(1, 'foot', BURNER.veritech).length
		);
		expect(plumeShape(1, 'main', look).length).toBe(plumeShape(1, 'main', BURNER.veritech).length);
	});
});
