import { describe, expect, it } from 'vitest';
import { box, type Box } from '../collision/proxy';
import {
	CYCLONE_FLAT_OUT,
	CYCLONE_SIZE,
	DRIVE,
	LAND_MIN,
	STILL,
	WHEELIE,
	createArmour,
	stepDrive,
	type Drive,
	type DriveTuning
} from '../drive';
import { ALPHA_HANGAR } from '../earth/alphaHangar';
import { spotFrom } from '../earth/garage';
import { RINGS } from '../earth/land';
import { townLayout } from '../earth/town';
import { fromMesa } from '../earth/passage';
import { STEP_MS } from '../loop';
import type { FootSurroundings } from '../onfoot/exit';
import {
	CYCLONE_RIDE,
	CYCLONE_TAKES_IDLE,
	cycloneRideCues,
	cycloneRoll,
	cycloneSurface,
	nextTake,
	pickCycloneSound
} from './cycloneRide';

const bikeAt = (overrides: Partial<Drive> = {}): Drive => ({
	id: 0,
	cls: 'cyclone',
	x: 0,
	y: 0,
	z: 0,
	heading: 0,
	health: 3,
	dead: false,
	vx: 0,
	vz: 0,
	vy: 0,
	steer: 0,
	seat: 'driver',
	roll: 0,
	pitch: 0,
	gas: 0,
	boost: 0,
	...overrides
});

describe('cycloneSurface on the Earth town (#3450)', () => {
	const layout = townLayout(42, true);

	it('distinguishes road, grass and sand along a ride from town to desert', () => {
		// Paved downtown main street asphalt right in the green middle of town.
		expect(cycloneSurface(layout, { x: 0, y: 0, z: 0 })).toBe('road');
		// Unpaved dirt road on the outskirts of main street: dirt/sand surface.
		expect(cycloneSurface(layout, { x: -240, y: 0, z: 0 })).toBe('sand');
		// Green yard off the main street (away from side streets and houses).
		expect(cycloneSurface(layout, { x: 40, y: 0, z: 25 })).toBe('grass');
		// Bare concrete / ruins ring between green and sand.
		expect(
			cycloneSurface(layout, {
				x: RINGS.spine + (RINGS.green[1] + RINGS.sand[0]) / 2,
				y: 0,
				z: 20
			})
		).toBe('road');
		// Firm sand out past the town.
		expect(cycloneSurface(layout, { x: RINGS.spine + RINGS.sand[1] + 20, y: 0, z: 0 })).toBe(
			'sand'
		);
		// On a dune in the desert: still sand.
		const dune = layout.land!.find((m) => m.kind === 'dune')!;
		expect(
			cycloneSurface(layout, {
				x: dune.box.center.x,
				y: dune.box.center.y + dune.box.half.y,
				z: dune.box.center.z
			})
		).toBe('sand');
	});

	it('treats the mesa tunnel, garage aprons, roofs and non-Earth layouts as road', () => {
		const tunnelSpot = fromMesa('town', -20, 0);
		expect(cycloneSurface(layout, { x: tunnelSpot.x, y: 0.12, z: tunnelSpot.z })).toBe('road');
		const garage = layout.garages![0]!;
		expect(cycloneSurface(layout, { x: garage.x, y: 0, z: garage.z })).toBe('road');
		// Elevated roof over a green yard is hard surface, not grass.
		expect(cycloneSurface(layout, { x: 40, y: 5, z: 25 })).toBe('road');
		// Non-Earth layout without land defaults to road.
		expect(cycloneSurface({ streets: [] }, { x: 0, y: 0, z: 0 })).toBe('road');
	});

	it('hears the Alpha Fighter’s hangar floor as a garage’s, in towns where it stands on grass (#4437)', () => {
		for (const seed of [2, 6, 10]) {
			const town = townLayout(seed, false, true, true, false, true);
			const { x, z, yaw } = town.hangar!;
			const far = ALPHA_HANGAR.deep / 2 - 1;
			for (const out of [-far, 0, far]) {
				const at = { ...spotFrom({ x, z, yaw }, 5, out), y: 0 };
				expect(cycloneSurface(town, at), `seed ${seed}, ${out} m out`).toBe('road');
			}
			// The town is as it was without it.
			expect(cycloneSurface({ ...town, hangar: undefined }, { x, y: 0, z })).toBe('grass');
		}
	});
});

describe('cycloneRoll (#3450)', () => {
	it('is silent when stopped, airborne, folded into armour, or on a city car', () => {
		expect(cycloneRoll(null, 'road')).toBeNull();
		expect(cycloneRoll(bikeAt({ vx: 0.2 }), 'road')).toBeNull();
		expect(cycloneRoll(bikeAt({ vx: 20, air: true }), 'road')).toBeNull();
		expect(cycloneRoll(bikeAt({ vx: 20, cls: 'car' }), 'road')).toBeNull();
		expect(
			cycloneRoll(bikeAt({ vx: 15, armour: { ...createArmour(), up: true, k: 0.5 } }), 'road')
		).toBeNull();
		// Still on its wheels while braking down to transform (k === 0).
		expect(
			cycloneRoll(bikeAt({ vx: 15, armour: { ...createArmour(), up: true, k: 0 } }), 'road')
		).not.toBeNull();
	});

	it('rises in level and pitch with speed, adding wind at high speed on road', () => {
		const slow = cycloneRoll(bikeAt({ vx: 8 }), 'road', CYCLONE_FLAT_OUT)!;
		const mid = cycloneRoll(bikeAt({ vx: 26 }), 'road', CYCLONE_FLAT_OUT)!;
		const fast = cycloneRoll(bikeAt({ vx: CYCLONE_FLAT_OUT }), 'road', CYCLONE_FLAT_OUT)!;
		expect(slow.gain).toBeGreaterThan(0);
		expect(mid.gain).toBeGreaterThan(slow.gain);
		expect(fast.gain).toBeGreaterThan(mid.gain);
		expect(fast.rate).toBeGreaterThan(mid.rate);
		expect(mid.rate).toBeGreaterThan(slow.rate);
		expect(slow.wind).toBe(0);
		expect(fast.wind).toBeGreaterThan(0.8);
		expect(cycloneRoll(bikeAt({ vx: 20 }), 'sand')!.surface).toBe('sand');
	});

	it('has no tyre sound on grass at any speed: David had it removed (#4285)', () => {
		for (const vx of [1, 8, 20, CYCLONE_FLAT_OUT]) {
			expect(cycloneRoll(bikeAt({ vx }), 'grass')).toBeNull();
		}
	});
});

describe('cycloneRideCues and non-repeating takes (#3450)', () => {
	it('never repeats back-to-back takes for 2-take or 3-take pools', () => {
		for (const count of [2, 3]) {
			let last: number | undefined;
			const seen = new Set<number>();
			for (let pick = 0; pick < 30; pick++) {
				// Even with identical pick (e.g. even step intervals), nextTake must never repeat last.
				const t = nextTake(last, count, pick % 2 === 0 ? 0 : pick);
				expect(t).not.toBe(last);
				expect(t).toBeGreaterThanOrEqual(0);
				expect(t).toBeLessThan(count);
				seen.add(t);
				last = t;
			}
			expect(seen.size).toBe(count);
		}
	});

	it('leaves city cars untouched', () => {
		const res = cycloneRideCues(
			{
				in: { runs: true },
				out: true,
				step: { slide: 10, brake: 20, landed: 10, wheelieDown: true }
			},
			'road',
			CYCLONE_TAKES_IDLE,
			0
		);
		expect(res.cues).toEqual([]);
	});

	it('plays getOn and getOff in alternating takes, and skips getOff when thrown', () => {
		const a = cycloneRideCues({ in: { runs: true, bike: true } }, 'road', CYCLONE_TAKES_IDLE, 10);
		const b = cycloneRideCues({ in: { runs: true, bike: true } }, 'road', a.takes, 10);
		expect(a.cues[0]).toMatchObject({ kind: 'getOn' });
		expect(b.cues[0]).toMatchObject({ kind: 'getOn' });
		expect(a.cues[0]!.take).not.toBe(b.cues[0]!.take);

		const c = cycloneRideCues({ out: true, bike: true }, 'grass', b.takes, 10);
		const d = cycloneRideCues({ out: true, bike: true }, 'sand', c.takes, 10);
		expect(c.cues[0]).toMatchObject({ kind: 'getOff' });
		expect(d.cues[0]).toMatchObject({ kind: 'getOff' });
		expect(c.cues[0]!.take).not.toBe(d.cues[0]!.take);

		// Wheelie wipeout throws the rider off: no kickstand-down sound.
		const thrown = cycloneRideCues({ out: true, thrown: true, bike: true }, 'road', d.takes, 12);
		expect(thrown.cues).toEqual([]);
	});

	it('plays city tire squeals on road and scrubbing dirt slide off-road, respecting cooldown and armour skid', () => {
		const r1 = cycloneRideCues(
			{ bike: true, step: { slide: 0, brake: 18 } },
			'road',
			CYCLONE_TAKES_IDLE,
			4
		);
		const r2 = cycloneRideCues({ bike: true, step: { slide: 3.5 } }, 'road', r1.takes, 4);
		expect(r1.skid).toBe(true);
		expect(r1.cues[0]).toMatchObject({ kind: 'skidRoad' });
		expect(r2.cues[0]).toMatchObject({ kind: 'skidRoad' });
		expect((r1.cues[0] as { clip: string }).clip).not.toBe((r2.cues[0] as { clip: string }).clip);

		// Off-road: grass and sand play skidDirt (never skidRoad), alternating takes.
		const g1 = cycloneRideCues({ bike: true, step: { slide: 0, brake: 15 } }, 'grass', r2.takes, 6);
		const s2 = cycloneRideCues({ bike: true, step: { slide: 3 } }, 'sand', g1.takes, 6);
		expect(g1.cues[0]).toMatchObject({ kind: 'skidDirt', surface: 'grass' });
		expect(s2.cues[0]).toMatchObject({ kind: 'skidDirt', surface: 'sand' });
		expect(g1.cues[0]!.take).not.toBe(s2.cues[0]!.take);

		// Cooldown suppresses repeats, and armour boot-skid keeps its own scrape.
		expect(
			cycloneRideCues({ bike: true, step: { slide: 5, brake: 20 } }, 'road', s2.takes, 8, {
				skidding: true
			}).cues
		).toEqual([]);
		expect(
			cycloneRideCues(
				{ bike: true, step: { slide: 5, brake: 20, skid: true } },
				'road',
				s2.takes,
				8
			).cues
		).toEqual([]);
	});

	it('plays 3-take landing cue on drop or wheelie touchdown without repeating back to back', () => {
		let state = CYCLONE_TAKES_IDLE;
		let prevTake: number | undefined;
		const seen = new Set<number>();
		for (let i = 0; i < 9; i++) {
			const res = cycloneRideCues(
				{
					bike: true,
					step: i % 2 === 0 ? { slide: 0, landed: 4 + i } : { slide: 0, wheelieDown: true }
				},
				i % 3 === 0 ? 'road' : i % 3 === 1 ? 'grass' : 'sand',
				state,
				i
			);
			expect(res.land).toBe(true);
			expect(res.cues).toHaveLength(1);
			const cue = res.cues[0]!;
			expect(cue.kind).toBe('land');
			expect(cue.take).not.toBe(prevTake);
			seen.add(cue.take);
			prevTake = cue.take;
			state = res.takes;
		}
		expect(seen).toEqual(new Set([0, 1, 2]));
		// Harder drop is louder than a light drop.
		const soft = cycloneRideCues(
			{ bike: true, step: { slide: 0, landed: LAND_MIN } },
			'road',
			CYCLONE_TAKES_IDLE,
			0
		).cues[0]!;
		const hard = cycloneRideCues(
			{ bike: true, step: { slide: 0, landed: CYCLONE_RIDE.land.fullSpeed } },
			'road',
			CYCLONE_TAKES_IDLE,
			1
		).cues[0]!;
		expect(hard.gain).toBeGreaterThan(soft.gain);
	});

	it('respects the ?cyclonesound=off view kill switch', () => {
		expect(pickCycloneSound('')).toBe(true);
		expect(pickCycloneSound('?cyclonesound=on')).toBe(true);
		expect(pickCycloneSound('?cyclonesound=off')).toBe(false);
		expect(pickCycloneSound('?cyclonesound=0')).toBe(false);
		expect(pickCycloneSound('?cyclonesound=false')).toBe(false);
	});
});

describe('stepDrive emits landed and wheelieDown for the Cyclone (#3450)', () => {
	const ground: Box = box({ x: 0, y: -1, z: 0 }, { x: 400, y: 1, z: 400 });
	const ledge: Box = box({ x: 0, y: 1, z: -20 }, { x: 20, y: 1, z: 20 });
	const world: FootSurroundings = { near: () => [ground, ledge] };

	it('emits landed once when dropping off a ledge, and not on flat ground', () => {
		let d = bikeAt({ z: -2, y: 2, vz: 18 });
		const landings: number[] = [];
		for (let i = 0; i < 120; i++) {
			const r = stepDrive(d, CYCLONE_SIZE, { ...STILL, gas: true }, world, STEP_MS);
			d = r.drive;
			if (r.event.landed) landings.push(r.event.landed);
		}
		expect(d.y).toBe(0);
		expect(landings).toHaveLength(1);
		expect(landings[0]!).toBeGreaterThanOrEqual(LAND_MIN);
	});

	it('emits wheelieDown once when the front wheel sets back down (Experimental wheelie)', () => {
		const tuning: DriveTuning = { ...DRIVE, wheelie: WHEELIE };
		const flat: FootSurroundings = { near: () => [ground] };
		let d = bikeAt({ vz: 26 });
		let downs = 0;
		// Pull back with gas held for 0.6 s to lift the front wheel well up.
		for (let i = 0; i < 36; i++) {
			const r = stepDrive(
				d,
				CYCLONE_SIZE,
				{ ...STILL, gas: true, forward: -1 },
				flat,
				STEP_MS,
				tuning
			);
			d = r.drive;
			if (r.event.wheelieDown) downs++;
		}
		expect(d.wheelie ?? 0).toBeGreaterThan(0.3);
		expect(downs).toBe(0);
		// Let go of the stick (gas still held) until the front wheel sets back down.
		for (let i = 0; i < 120; i++) {
			const r = stepDrive(
				d,
				CYCLONE_SIZE,
				{ ...STILL, gas: true, forward: 0 },
				flat,
				STEP_MS,
				tuning
			);
			d = r.drive;
			if (r.event.wheelieDown) downs++;
		}
		expect(d.wheelie ?? 0).toBe(0);
		expect(downs).toBe(1);
	});
});
