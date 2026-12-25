import { describe, expect, it } from 'vitest';
import { seeded } from '../breach/random';
import { cityLayout } from '../city/layout';
import { baseMeters, gunBar, METERS, raiseMax } from '../meters/meters';
import { bayCandidates } from './bays';
import {
	createHangar,
	pickSpare,
	placeBay,
	riseOf,
	rising,
	SPARE,
	spareMeters,
	spareStaged,
	underAttack,
	untouched
} from './spare';

const layout = cityLayout(7);
const bays = bayCandidates(layout);
const flat = (a: { x: number; z: number }, b: { x: number; z: number }) =>
	Math.hypot(a.x - b.x, a.z - b.z);

describe('the parked Veritech and its spare (#451)', () => {
	it('is on by default (#619); ?spare=off is the kill switch', () => {
		expect(pickSpare('')).toBe(SPARE);
		expect(pickSpare('?spare=on')).toBe(SPARE);
		expect(pickSpare('?spare=off')).toBeNull();
		expect(pickSpare('?spare=0')).toBeNull();
		expect(spareStaged('')).toBe(false);
		// The capture's staging is on too.
		expect(pickSpare('?spare=bay')).toBe(SPARE);
		expect(spareStaged('?spare=bay')).toBe(true);
		expect(spareStaged('?spare=on')).toBe(false);
	});

	it('waits for its pilot by default (#674); ?sparewait=off brings it up as #451 had it', () => {
		expect(SPARE.waits).toBe(true);
		expect(pickSpare('?sparewait=off')).toEqual({ ...SPARE, waits: false });
		expect(pickSpare('?sparewait=on')).toBe(SPARE);
		expect(pickSpare('?spare=off&sparewait=off')).toBeNull();
		expect(untouched(createHangar())).toBe(false);
		expect(untouched({ ...createHangar(), untouched: true })).toBe(true);
		expect(untouched(null)).toBe(false);
	});

	it('waits with its engines cold by default (#730); ?sparethrust=on lets it idle as #674 had it', () => {
		expect(SPARE.cold).toBe(true);
		expect(pickSpare('?sparethrust=on')).toEqual({ ...SPARE, cold: false });
		expect(pickSpare('?sparethrust=off')).toBe(SPARE);
		expect(pickSpare('?sparewait=off&sparethrust=on')).toEqual({
			...SPARE,
			waits: false,
			cold: false
		});
		expect(pickSpare('?spare=off&sparethrust=on')).toBeNull();
	});

	it('holds one spare a run, and no attack yet', () => {
		const h = createHangar();
		expect(h.spares).toBe(1);
		expect(h.bay).toBeNull();
		expect(underAttack(h, 0)).toBe(false);
		expect(rising(h, 0)).toBe(false);
	});

	it('sounds the alert from the first round at the machine, for a while after the last', () => {
		const h = { ...createHangar(), firedAt: 10_000 };
		expect(underAttack(h, 10_000)).toBe(true);
		expect(underAttack(h, 10_000 + SPARE.alertMs - 1)).toBe(true);
		expect(underAttack(h, 10_000 + SPARE.alertMs)).toBe(false);
	});

	it('opens bays only at intersections, clear of cars, lamps and pylons, off the boulevard', () => {
		expect(bays.length).toBeGreaterThan(10);
		const ground = layout.props.filter((p) => p.y <= 0.5);
		for (const b of bays) {
			expect(layout.streets.some((s) => s.axis === 'z' && s.at === b.x)).toBe(true);
			expect(layout.streets.some((s) => s.axis === 'x' && s.at === b.z)).toBe(true);
			const nearest = Math.min(...ground.map((p) => flat(p, b)));
			expect(nearest).toBeGreaterThanOrEqual(SPARE.clearOfProps);
			for (const s of layout.streets.filter((s) => s.median > 0))
				expect(s.at).not.toBe(s.axis === 'z' ? b.x : b.z);
		}
	});

	it('puts the bay on the far side of where the machine was lost, clear of the intruder', () => {
		const rnd = seeded(41);
		for (const wreck of [bays[0]!, bays[Math.floor(bays.length / 2)]!, bays.at(-1)!]) {
			const intruder = { x: wreck.x + 300, y: 50, z: wreck.z };
			const at = placeBay(bays, wreck, intruder, rnd)!;
			expect(bays).toContain(at);
			const d = flat(at, wreck);
			expect(d).toBeGreaterThanOrEqual(SPARE.near);
			expect(d).toBeLessThanOrEqual(SPARE.far);
			expect(flat(at, intruder)).toBeGreaterThanOrEqual(SPARE.clearOfIntruder);
		}
	});

	it('comes up under nobody else in the world (#3031)', () => {
		for (const wreck of [bays[0]!, bays.at(-1)!]) {
			const alone = placeBay(bays, wreck, null, seeded(41))!;
			const at = placeBay(bays, wreck, null, seeded(41), SPARE, [alone])!;
			expect(flat(at, alone)).toBeGreaterThanOrEqual(SPARE.clearOfIntruder);
			expect(flat(at, wreck)).toBeGreaterThanOrEqual(SPARE.near);
		}
	});

	it('is the seed’s pick: the same seed, the same bay', () => {
		const wreck = bays[3]!;
		expect(placeBay(bays, wreck, null, seeded(9))).toEqual(placeBay(bays, wreck, null, seeded(9)));
	});

	it('falls back on the furthest bay it can find, and none with no candidates', () => {
		const near = [
			{ x: 0, y: 0, z: 0 },
			{ x: 100, y: 0, z: 0 }
		];
		expect(placeBay(near, { x: -10, y: 0, z: 0 }, null, seeded(1))).toEqual(near[1]);
		expect(placeBay([], { x: 0, y: 0, z: 0 }, null, seeded(1))).toBeNull();
	});

	it('opens the doors, then pushes the machine up from the dark onto its stops', () => {
		const bay = { at: { x: 0, y: 0, z: 0 }, atMs: 1000 };
		const shut = riseOf(bay, 1000);
		expect(shut).toMatchObject({ doors: 0, rise: 0, up: false });
		expect(shut.sink).toBeCloseTo(SPARE.depth, 9);
		const open = riseOf(bay, 1000 + SPARE.doorsMs);
		expect(open.doors).toBeCloseTo(1, 9);
		expect(open.rise).toBe(0);
		const half = riseOf(bay, 1000 + SPARE.doorsMs + SPARE.riseMs / 2);
		expect(half.rise).toBeGreaterThan(0.5);
		expect(half.up).toBe(false);
		const up = riseOf(bay, 1000 + SPARE.doorsMs + SPARE.riseMs);
		expect(up).toMatchObject({ doors: 1, rise: 1, sink: 0, up: true });
		const h = { ...createHangar(), bay };
		expect(rising(h, 1000 + SPARE.doorsMs)).toBe(true);
		expect(rising(h, 1000 + SPARE.doorsMs + SPARE.riseMs)).toBe(false);
	});

	it('comes up nearly empty, but keeps the protoculture ticks', () => {
		const base = baseMeters(METERS);
		// Two protoculture ticks on every bar, a salvo spent, some gun charge used.
		const run = {
			missiles: { ...raiseMax(base.missiles, 2), level: 2 },
			bay: 'dumbfire' as const,
			gun: { ...raiseMax(base.gun, 2), level: 4 },
			gunIdleMs: 0
		};
		const spare = spareMeters(run, METERS);
		expect(spare.missiles).toEqual({ level: 0, max: METERS.missiles.base + 2 });
		expect(spare.bay).toBe(base.bay);
		expect(spare.gun).toEqual({ level: METERS.gun.base + 2, max: METERS.gun.base + 2 });
	});

	it('comes up with the gun charged to the pilot’s capacity, and a lost level shrinks it (#1981)', () => {
		const base = baseMeters(METERS);
		const run = { ...base, gun: { ...raiseMax(base.gun, 1), level: 2 } };
		// Capacity 2 bought: six ticks on the pilot, none on the machine.
		const spare = spareMeters(run, METERS, 6);
		expect(spare.gun.max).toBe(METERS.gun.base + 1);
		expect(gunBar(spare, 6)).toEqual({ level: METERS.gun.base + 7, max: METERS.gun.base + 7 });
		// A level lost (co-op death, #1822 Q3): the spare's bar is the smaller one.
		expect(gunBar(spare, 3)).toEqual({ level: METERS.gun.base + 4, max: METERS.gun.base + 4 });
	});
});
