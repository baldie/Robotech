// Car hazard lights (#807) in the breakables kit: on for every car alarm (#1779).
import { CAR_FUSE } from '../../core/drive/fuse';
import { describe, expect, it, vi } from 'vitest';
import type { Placement } from '../../core/city/dressing';
import { StreetSim, type StreetStep } from '../../core/city/street';
import { createBreakablesKit } from './breakablesView';
import type { CityProps } from './props';

const car = { item: 'rivercars/hatch', x: 0, y: 0, z: 0, yaw: 0, scale: 1 } as unknown as Placement;

function fakeProps(placements: Placement[] = [car]) {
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
		rubbleOf: vi.fn((p: Placement) =>
			p.item.startsWith('rivercars/') ? ('rivercars/rubble-a' as const) : null
		),
		refresh: vi.fn(),
		dispose: vi.fn()
	};
}

type KitOptions = Partial<Parameters<typeof createBreakablesKit>[1]>;

/**
 * Core's street over the same props (core/city/street) and the kit that draws
 * it, as main.ts steps them: `step` ticks core and shows the kit what it said.
 */
function streetKit(
	props: ReturnType<typeof fakeProps>,
	options: KitOptions = {},
	{ alarmShare = 1, gone = new Set<Placement>() } = {}
) {
	const kit = createBreakablesKit(props, { lowPower: false, ...options });
	const street = new StreetSim(props.placements, { lowPower: false, alarmShare, gone });
	let now = 0;
	street.stand(undefined, now);
	return {
		kit,
		street,
		step(ms: number): StreetStep {
			now += ms;
			const said = street.tick(now);
			kit.step(street.state, said, now);
			street.stand(street.state, now);
			return said;
		},
		/** A new run: core's street whole, the kit told. */
		reset() {
			now = 0;
			street.stand(undefined, now);
			kit.reset();
		}
	};
}

/** Dents the car, then runs a second and a half of frames; how often its item was written. */
function rampage(alarmShare = 1) {
	const props = fakeProps();
	const { kit, street, step } = streetKit(props, {}, { alarmShare });
	street.hit('stomp', { x: 0, y: 0, z: 0 });
	for (let i = 0; i < 90; i++) {
		step(16);
		kit.frame();
	}
	return { props, kit };
}

describe('car hazard lights in the breakables kit (#807)', () => {
	it('a car with no alarm (#1327) crumples silent and its lamps never light', () => {
		const quiet = rampage(0);
		const loud = rampage(1);
		expect(quiet.kit.alarms().length).toBe(0);
		const hazard = quiet.props.setHazard.mock.calls[0]![0] as (p: Placement) => number;
		expect(hazard(car)).toBe(0);
		// Only the crumple writes it, not the blink.
		const writes = (p: typeof quiet.props) =>
			p.refresh.mock.calls.filter(([items]) => (items as Set<string>).has(car.item)).length;
		expect(writes(quiet.props)).toBeLessThan(writes(loud.props) - 2);
	});

	it('lights the dented car and writes its item again as the lamps blink', () => {
		const { props, kit } = rampage();
		expect(kit.alarms().length).toBe(1);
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

describe('a crushed car is a wreck, read off core (#1335)', () => {
	it('its char rises from 0 to 1 as it settles, and its alarm still sounds', () => {
		const props = fakeProps();
		const { kit, street, step } = streetKit(props);
		const charrer = props.setCharrer.mock.calls.at(-1)![0] as (p: Placement) => number;
		expect(charrer(car)).toBe(0);
		street.hit('stomp', { x: 0, y: 0, z: 0 });
		const seen: number[] = [];
		for (let i = 0; i < 60; i++) {
			step(16);
			kit.frame();
			seen.push(charrer(car));
		}
		expect(seen.some((v) => v > 0 && v < 1)).toBe(true);
		expect(seen.at(-1)).toBe(1);
		expect(kit.alarms().length).toBe(1);
		// Drawn after its settle: the last frames of it wrote its item with the wreck at 1.
		const written = props.refresh.mock.calls.filter(([items]) =>
			(items as Set<string>).has(car.item)
		);
		expect(written.length).toBeGreaterThan(1);
	});

	it('a new run stands it up whole again', () => {
		const props = fakeProps();
		const { street, step, reset } = streetKit(props);
		const charrer = props.setCharrer.mock.calls.at(-1)![0] as (p: Placement) => number;
		street.hit('stomp', { x: 0, y: 0, z: 0 });
		for (let i = 0; i < 40; i++) step(16);
		expect(charrer(car)).toBe(1);
		reset();
		expect(charrer(car)).toBe(0);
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
		smoulder: vi.fn(),
		frame: vi.fn(),
		reset: vi.fn(),
		dispose: vi.fn(),
		meshes: [],
		triangles: 0
	};

	function blow(gone: Set<Placement>, placements: Placement[]) {
		const props = fakeProps(placements);
		const { kit, street, step, reset } = streetKit(props, { blast: fire }, { gone });
		street.hit('dumbfire', { x: 0, y: 0.5, z: 0 });
		// The blast empties it: it burns on its fuse (#1853), the fire drawn on it, then blows.
		expect(step(16).blasts).toBeUndefined();
		expect(street.isBurning(placements[0]!)).toBe(true);
		kit.frame();
		expect(fire.smoulder).toHaveBeenCalledWith(placements[0], placements[0]);
		const { blasts } = step(CAR_FUSE.ms);
		expect(street.isBurning(placements[0]!)).toBe(false);
		kit.frame();
		return { props, kit, street, blasts, reset };
	}

	it('takes the car out of the world and draws its rubble', () => {
		const gone = new Set<Placement>();
		const { props, kit, street, blasts } = blow(gone, [river]);
		expect(blasts).toHaveLength(1);
		expect(gone.has(river)).toBe(true);
		const hidden = props.setGone.mock.calls[0]![0] as (p: Placement) => boolean;
		expect(hidden(river)).toBe(true);
		const wrote = props.refresh.mock.calls.flatMap(([items]) => [...(items as Set<string>)]);
		expect(wrote).toContain('rivercars/sedan');
		expect(wrote).toContain('rivercars/rubble-a');
		// Nothing solid left: no hit, run-through or round finds it again.
		expect(
			street.through(
				{ x: -5, y: 0.5, z: 0 },
				{ x: 5, y: 0.5, z: 0 },
				{ reach: 1, below: 1, above: 2 }
			)
		).toEqual([]);
		expect(kit.alarms().length).toBe(0);
	});

	it('a new run brings it back whole', () => {
		const gone = new Set<Placement>();
		const { props, reset } = blow(gone, [river]);
		reset();
		const hidden = props.setGone.mock.calls[0]![0] as (p: Placement) => boolean;
		expect(hidden(river)).toBe(false);
		expect(gone.size).toBe(0);
	});
});

describe('a car on fire as the city loads (#2486)', () => {
	it('is drawn wrecked and burning before the first step, silent, and again in a new run', () => {
		const props = fakeProps();
		const smoulder = vi.fn();
		const blast = { smoulder, ignite: vi.fn(), frame: vi.fn(), reset: vi.fn() };
		const { start } = new StreetSim(props.placements, { lowPower: false, alight: [car] });
		const kit = createBreakablesKit(props, { lowPower: false, start, blast: blast as never });
		const charrer = props.setCharrer.mock.calls.at(-1)![0] as (p: Placement) => number;
		const drawn = () => {
			props.refresh.mockClear();
			smoulder.mockClear();
			const heard = kit.frame({ x: 0, y: 0, z: 0 });
			expect(charrer(car)).toBe(1);
			expect(props.refresh.mock.calls.some(([i]) => (i as Set<string>).has(car.item))).toBe(true);
			expect(smoulder).toHaveBeenCalledWith(car, car);
			expect(heard).toEqual([]);
		};
		drawn();
		kit.step(undefined, undefined, 5000);
		kit.reset();
		drawn();
	});
});

describe('the Destroid hatch clears the cars off its footprint, silently (#1129)', () => {
	const at = (item: string, x: number, z: number) =>
		({ item, x, y: 0, z, yaw: 0.3, scale: 1 }) as unknown as Placement;
	// A layout car, a River City sedan, a jammed van, and a car out of reach beside them.
	const parked = at('rivercars/hatch', 0, 0);
	const river = at('rivercars/sedan', 6, 0);
	const jammed = at('rivercars/van', -6, 3);
	const kerb = at('rivercars/hatch', 80, 0);
	const fire = {
		ignite: vi.fn(),
		smoulder: vi.fn(),
		frame: vi.fn(),
		reset: vi.fn(),
		dispose: vi.fn(),
		meshes: [],
		triangles: 0
	};
	const near = (all: readonly Placement[]) => all.filter((p) => Math.hypot(p.x, p.z) < 20);

	function cleared() {
		const props = fakeProps([parked, river, jammed, kerb]);
		// As core/net/cityRules passes it: the world's `gone`.
		const world = new Set<Placement>();
		return { props, world, ...streetKit(props, { blast: fire }, { gone: world }) };
	}

	it('takes every car on it, whole and dented, with no blast, alarm or wreck', () => {
		const { props, kit, street, step, world } = cleared();
		// One dented, its alarm going, and a round still in the air for another.
		street.hit('stomp', { x: 0, y: 0, z: 0 }, 0.2);
		step(16);
		kit.frame();
		street.shoot({ x: 6, y: 1, z: -40 }, { x: 6, y: 1, z: 40 }, 200, 99);
		const before = kit.alarms().length;
		expect(before).toBeGreaterThan(0);
		fire.ignite.mockClear();
		props.refresh.mockClear();
		expect(street.clear(near(street.placements))).toBe(3);
		step(16);
		kit.frame();
		// Not drawn, no rubble of theirs either: hidden by the cleared rule, written again.
		const hidden = props.setCleared.mock.calls[0]![0] as (p: Placement) => boolean;
		for (const p of [parked, river, jammed]) {
			expect(hidden(p)).toBe(true);
			expect(street.breaks.isCleared(p)).toBe(true);
			expect(world.has(p)).toBe(true);
		}
		expect(hidden(kerb)).toBe(false);
		expect(world.has(kerb)).toBe(false);
		const wrote = props.refresh.mock.calls.flatMap(([items]) => [...(items as Set<string>)]);
		expect(wrote).toEqual(
			expect.arrayContaining(['rivercars/hatch', 'rivercars/sedan', 'rivercars/van'])
		);
		// Silenced, never choked; the round lands on nothing; nothing blows.
		expect(kit.alarms().length).toBe(0);
		expect(kit.takeChoked()).toEqual([]);
		const blasts: unknown[] = [];
		for (let i = 0; i < 60; i++) {
			blasts.push(...(step(16).blasts ?? []));
			kit.frame();
		}
		expect(blasts).toEqual([]);
		expect(fire.ignite).not.toHaveBeenCalled();
		expect(kit.wrecks).toBe(0);
		// Nothing finds them again: no hit, no run-through, no dumbfire.
		expect(
			street.through(
				{ x: -10, y: 0.5, z: 0 },
				{ x: 10, y: 0.5, z: 0 },
				{ reach: 2, below: 1, above: 2 }
			)
		).toEqual([]);
		street.hit('dumbfire', { x: 0, y: 0.5, z: 0 });
		expect(step(16).blasts).toBeUndefined();
		expect(kit.alarms().length).toBe(0);
		// Taken once: asking again takes nothing more.
		expect(street.clear(near(street.placements))).toBe(0);
	});

	it('a new run puts them back', () => {
		const { street, step, reset, world } = cleared();
		street.clear(near(street.placements));
		step(16);
		expect(world.size).toBe(3);
		reset();
		expect(world.size).toBe(0);
		for (const p of [parked, river, jammed]) expect(street.breaks.isCleared(p)).toBe(false);
	});

	it('the rubble a blown car leaves still shows; a cleared car shows neither', () => {
		// The props' rule (render/city/props.ts): gone draws rubble, cleared draws nothing.
		const { props, kit, street, step, world } = cleared();
		street.hit('dumbfire', { x: 80, y: 0.5, z: 0 });
		step(16);
		step(CAR_FUSE.ms);
		expect(world.has(kerb)).toBe(true);
		street.clear(near(street.placements));
		step(16);
		kit.frame();
		const isCleared = props.setCleared.mock.calls[0]![0] as (p: Placement) => boolean;
		expect(isCleared(kerb)).toBe(false);
	});
});

describe('transformer pops in the breakables kit (#1055)', () => {
	const at = (item: Placement['item'], x: number, z: number) =>
		({ item, x, y: 0, z, yaw: 0, scale: 1, prop: -1 }) as Placement;
	const pole = at('jsprops/pole', 0, 0);
	const lamp = at('jsprops/light', 40, 0);
	const far = at('jsprops/light', 200, 0);

	function felled() {
		const props = fakeProps([pole, lamp, far]);
		const { kit, street, step, reset } = streetKit(props);
		street.hit('stomp', { x: 0, y: 0, z: 0 });
		const eye = { x: 0, y: 2, z: 0 };
		const heard: string[] = [];
		const pops = [];
		for (let i = 0; i < 60; i++) {
			step(16);
			heard.push(...kit.frame(eye).map((h) => h.event));
			pops.push(...kit.takePops());
		}
		const charrer = props.setCharrer.mock.calls.at(-1)?.[0] as
			((p: Placement) => number) | undefined;
		return { props, reset, heard, pops, charrer };
	}

	it('the pole pops once, high up; its street lamp fizzes and goes out, the far one stays lit', () => {
		const { heard, pops, charrer, props } = felled();
		expect(pops).toHaveLength(1);
		expect(pops[0]!.y).toBeGreaterThan(5);
		expect(heard.filter((e) => e === 'transformerPop')).toHaveLength(1);
		expect(heard.filter((e) => e === 'lampFizz')).toHaveLength(1);
		expect(charrer!(pole)).toBe(-1);
		expect(charrer!(lamp)).toBe(-1);
		expect(charrer!(far)).toBe(0);
		const written = props.refresh.mock.calls.flatMap(([items]) => [...(items as Set<string>)]);
		expect(written).toContain('jsprops/light');
	});

	it('a new run lights the street again', () => {
		const { reset, charrer, props } = felled();
		props.refresh.mockClear();
		reset();
		expect(charrer!(lamp)).toBe(0);
		expect([...(props.refresh.mock.calls[0]![0] as Set<string>)]).toContain('jsprops/light');
	});
});

describe('a car the player left, run over (#2879)', () => {
	it('crunches where it stands, not where the city parked it, once', () => {
		const props = fakeProps();
		const { kit, street } = streetKit(props);
		kit.step(street.state, { crushed: [{ id: 0, at: { x: 30, y: 0, z: 40 } }] }, 16);
		expect(kit.frame({ x: 0, y: 0, z: 0 })).toEqual([{ event: 'car', distance: 50 }]);
		expect(kit.frame({ x: 0, y: 0, z: 0 })).toEqual([]);
	});
});

describe('a crate breaking (#4291)', () => {
	const eye = { x: 0, y: 1, z: 4 };
	const heardFrom = (item: Placement['item']) => {
		const it = { ...car, item };
		const { kit, street, step } = streetKit(fakeProps([it, { ...it, x: 1.1 }]));
		street.hit('blaster', { x: 0, y: 0.3, z: 0.25 });
		const heard = [];
		for (let i = 0; i < 20; i++) {
			step(16);
			heard.push(...kit.frame(eye).map((h) => h.event));
		}
		return heard;
	};

	it('is heard once, as wood, for the one that went', () => {
		expect(heardFrom('breakprops/crate')).toEqual(['crate']);
	});

	it('is a prop’s crunch for anything else', () => {
		expect(heardFrom('breakprops/barrier')).toEqual(['prop']);
	});
});
