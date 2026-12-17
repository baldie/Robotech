import { describe, expect, it } from 'vitest';
import { STEP_MS } from '../loop';
import {
	createRepair,
	depotFell,
	emptyRacks,
	holdRepair,
	rackAt,
	REPAIR,
	repairFill,
	repairOffer,
	spareRepair,
	takeToolkit,
	type Rack
} from './repair';
import { HOLDS } from '../hold/hold';

const racks: Rack[] = [
	{ building: 4, at: { x: 100, y: 0, z: 0 } },
	{ building: 9, at: { x: -300, y: 0, z: 40 } }
];
const craft = { x: 0, y: 6, z: 0 };

describe('repairOffer (#446)', () => {
	it('offers a toolkit beside a standing rack, on its floor, and nothing in the machine', () => {
		const r = createRepair();
		expect(repairOffer(r, racks, { x: 101, y: 0, z: 1 }, craft, 1)).toBe('kit');
		expect(repairOffer(r, racks, { x: 110, y: 0, z: 0 }, craft, 1)).toBeNull();
		// From the roof over it: not the rack's floor.
		expect(repairOffer(r, racks, { x: 100, y: 9, z: 0 }, craft, 1)).toBeNull();
		expect(repairOffer(r, racks, null, craft, 1)).toBeNull();
		// A sound hull still lets a pilot take one, to keep.
		expect(repairOffer(r, racks, { x: 100, y: 0, z: 0 }, craft, 0)).toBe('kit');
	});

	it('offers none at a fallen depot: it is gone for the run', () => {
		const r = depotFell(createRepair(), racks, 4);
		expect(r.gone).toEqual([4]);
		expect(repairOffer(r, racks, { x: 100, y: 0, z: 0 }, craft, 1)).toBeNull();
		expect(repairOffer(r, racks, { x: -300, y: 0, z: 40 }, craft, 1)).toBe('kit');
		// A building that is no depot changes nothing.
		expect(depotFell(r, racks, 5)).toBe(r);
	});

	it('with a toolkit, offers the hold beside the damaged Veritech only', () => {
		const r = takeToolkit(createRepair());
		expect(r.toolkit).toBe(true);
		expect(repairOffer(r, racks, { x: 4, y: 0, z: 3 }, craft, 2)).toBe('repair');
		expect(repairOffer(r, racks, { x: 40, y: 0, z: 0 }, craft, 2)).toBeNull();
		// Nothing to mend: the press is Get in, and the toolkit is kept.
		expect(repairOffer(r, racks, { x: 4, y: 0, z: 3 }, craft, 0)).toBeNull();
		// One at a time: no second toolkit from a rack.
		expect(repairOffer(r, racks, { x: 100, y: 0, z: 0 }, craft, 2)).toBeNull();
	});
});

describe('holdRepair (#446)', () => {
	it('fills only while held beside the Veritech, keeps its place when let go, and spends the toolkit full', () => {
		let r = takeToolkit(createRepair());
		const steps = Math.ceil(HOLDS.repair / STEP_MS);
		// Half, then let go: the fill stops where it is.
		for (let i = 0; i < steps / 2; i++) r = holdRepair(r, 'repair', true, STEP_MS).repair;
		const half = repairFill(r);
		expect(half).toBeGreaterThan(0.45);
		expect(half).toBeLessThan(0.55);
		for (let i = 0; i < 50; i++) r = holdRepair(r, 'repair', false, STEP_MS).repair;
		expect(repairFill(r)).toBe(half);
		// Held away from it: nothing.
		expect(holdRepair(r, null, true, STEP_MS).repair).toBe(r);
		// Held again, it carries on and finishes.
		let done = false;
		for (let i = 0; i < steps && !done; i++) {
			const h = holdRepair(r, 'repair', true, STEP_MS);
			r = h.repair;
			done = h.done;
		}
		expect(done).toBe(true);
		expect(r.toolkit).toBe(false);
		expect(repairFill(r)).toBe(0);
	});

	it('takes the whole hold time: never sooner', () => {
		let r = takeToolkit(createRepair());
		let ms = 0;
		for (;;) {
			const h = holdRepair(r, 'repair', true, STEP_MS);
			r = h.repair;
			ms += STEP_MS;
			if (h.done) break;
		}
		expect(ms).toBeGreaterThanOrEqual(HOLDS.repair);
		expect(ms).toBeLessThan(HOLDS.repair + STEP_MS + 1e-9);
	});

	it('a spare comes up without a toolkit (David, #451)', () => {
		const r = takeToolkit(createRepair());
		expect(spareRepair(r).toolkit).toBe(false);
		const none = createRepair();
		expect(spareRepair(none)).toBe(none);
	});
});

describe('a rack holds one kit (#925)', () => {
	const pilot = { x: 100, y: 0, z: 1 };
	it('takes the kit from a rack, which then stands empty until the kit is spent', () => {
		const r = takeToolkit(createRepair(), 4);
		expect(r.rack).toBe(4);
		expect(emptyRacks(r)).toEqual([4]);
		const spent = holdRepair(
			{ ...r, heldMs: HOLDS.repair - STEP_MS },
			'repair',
			true,
			STEP_MS
		).repair;
		expect(spent.rack).toBeNull();
		expect(emptyRacks(spent)).toEqual([]);
	});
	it('offers nothing at a rack whose kit is out, in a hand or lying dropped', () => {
		const r = createRepair();
		expect(rackAt(r, racks, pilot)?.building).toBe(4);
		expect(repairOffer(r, racks, pilot, craft, 1)).toBe('kit');
		const out = emptyRacks(r, [4, null]);
		expect(out).toEqual([4]);
		expect(rackAt(r, racks, pilot, out)).toBeNull();
		expect(repairOffer(r, racks, pilot, craft, 1, REPAIR, out)).toBeNull();
		// Another rack's kit out leaves this one stocked.
		expect(repairOffer(r, racks, pilot, craft, 1, REPAIR, [9])).toBe('kit');
	});
});
