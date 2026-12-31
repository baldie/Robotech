// Drivable cars (#810), drawn: the car the pilot drives and every car moved
// this run, where core says each is (core/drive, `run.drive` and `run.cars`).
// Render only reads: core takes the parked car off the street
// (core/city/street, as it does the Destroid's hatch's, #1129), and this draws the same kit item, painted the same (its placement keeps its
// spot, so carTint gives the same paint), as its own thin instances: one
// draw call per part of each kind of car moved, none before the first.
//
// The driven car is drawn where the pilot is drawn between steps (main.ts
// lerps the pilot, who sits in it), its body tilted as between steps too
// (#2676, drive `bodyBetween`), so it never stutters at a high refresh.
//
// Its door is as core says (#1333, `doorOpen`): getting in shuts one left
// open, so a moved car is drawn as the kit's shut cut of its item.
//
// A dead car (core `dead`: it came dented, or it died under the pilot) is the
// street's wreck: the same settle core/city/breakables gives a parked car a
// hit crushes (`crumple`, `carSettle`), seeded by its id, and the same look
// (#1335, `wreckOf`: glass broken, wheels gone, body charcoal). One that dies
// while watched settles over the street's own time for it, on the run's clock.
// It settles on top of the ground's tilt below, and whoever sits in it, on this
// page or another, is posed by the same stance (#2568, `stance`, `drawn`).
//
// The driven car leans on its springs (#1342): core eases `roll` and `pitch`
// on the fixed step and this only turns the body by them, about its middle at
// the road, raised by half what the lean drops its low side, so the wheels stay
// on the road (a couple of centimetres of tyre either way at the most).
//
// Every moved car sits on the ground under its four wheels (#2331): core's
// `tilt` (drive/drive `groundTilt`), driven or parked, turns the body to the
// wheels' plane and lifts it to that plane's height, on top of the springs.
//
// The driven car's tailpipe smokes while it pulls (#1334): core's `gas` on
// the drive record, read here, laid into core/smoke/carExhaust's pool on the
// run's clock and drawn in the cel puff look every smoke shares (#1303); a
// van's heavier than a car's. One mesh, hidden (no draw call) while no puff is up.
//
// A damaged car smokes from under its bonnet (#1497): core's health on the
// drive record and each moved car (and a street car a hit crushed, as the
// city's `wrecked` says), read here into core/smoke/carSmoke's level, laid
// into its pool on the run's clock for the few damaged cars nearest the eye:
// a wisp after one hit, thick by the last, a wreck's dark smoke for good. One
// more mesh, hidden while no puff is up.
//
// The driven car casts in a fine shadow map of its own (#2766, drivenCaster.ts);
// every other moved car casts with the street's props.
//
// A car with someone at the wheel lights the tunnel's road ahead of it (#2461, headlights.ts).
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { Scene } from '@babylonjs/core/scene';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { Placement } from '../../core/city/dressing';
import { carSettle, crumple, wreckOf, type BrokenState } from '../../core/city/breakables';
import { isCarItem } from '../../core/city/carPaint';
import { seeded } from '../../core/breach/random';
import { shut } from '../../core/city/kits';
import {
	bodyTilt,
	drivableCars,
	engineOn,
	lies,
	rollShift,
	runsLoose,
	type CarTilt,
	type Drive,
	type MovedCar,
	type ParkedCar
} from '../../core/drive';
import { sinkAt } from '../../core/earth/softSand';
import { claimFx } from '../../core/city/fxBudget';
import { createCarExhaust, tailpipe } from '../../core/smoke/carExhaust';
import { carSmokeSources, createCarSmoke } from '../../core/smoke/carSmoke';
import { OVERDRAW_BUDGET } from '../../core/smoke/system';
import type { Vec3 } from '../../core/math';
import { playerFocus } from '../casters';
import { CITY_SMOKE_LOOK, createSmokeView } from '../smokeView';
import { HELD_ALPHA } from '../heldAlpha';
import type { CarFireView } from './carFireView';
import type { Tunnel } from '../../core/city/tunnel';
import { createHeadlights, type LitCar } from './headlights';
import { instanceMatrix, InstanceSet, loadKit, type KitItems } from './kitView';
import type { CityLook } from './looks';
import { createDrivenCaster } from './drivenCaster';
import { loadCyclone } from './cycloneModel';
import { shareRand } from './randModel';
import { createArmourFall, NOT_FELL, type Fell } from './armourFall';
import { createArmourLook, type Walker } from './cycloneArmour';
import type { Pilot } from '../../core/onfoot/pilot';
import type { Run, RunRules } from '../../core/run';
import { fromBike, mountSide, standsStill } from './legSwing';
import { createRideLook, type RideLook } from './rideLook';
import { createCycloneView, PARKED_LEAN, type CycloneView } from './cycloneView';

export interface DriveView {
	/** The tailpipe's smoke, the damaged cars' and the headlights' light, for the city's list: each hidden while there is none. */
	readonly meshes: readonly Mesh[];
	/**
	 * This frame: `drive` and `cars` from the run, and the driven car's pose
	 * between steps (the pilot's, who sits in it), or null when not driving.
	 */
	frame(
		drive: Drive | null | undefined,
		cars: readonly MovedCar[] | undefined,
		pose: { position: Vec3; facing: number } | null,
		eye: Vec3,
		/** The run's clock (ms): a car that dies now squashes over the next few hundred ms of it. */
		clock?: number,
		/** The cars, by id, drawn faded (#3049): their driver's page has stalled, or dropped. */
		faded?: ReadonlySet<number>,
		/** Whoever rides, between steps: how the Cyclone in armour walks and looks (#2915). */
		walker?: Walker | null,
		/** First-person view (#3396): hides the player's own driven car or ridden Cyclone so it does not block the eye. */
		hideOwn?: boolean,
		/** How hurt whoever rides is (#4072, core pilotHarm), 0 .. 1: the smudges on the Cyclone's rider. */
		harm?: number
	): void;
	/**
	 * Once a frame, before `frame` and before the eye is placed: how far (m) the Cyclone's armour,
	 * lost with the pilot in it off the ground, has come down from where core has it, and how much further the eye comes (#4089). `clock`: the effects'.
	 */
	fell(run: Run, rules: Pick<RunRules, 'foot' | 'drive'>, clock: number): Fell;
	/**
	 * How `car`'s body stands at `clock` (#2568), dead or alive, as `frame` will
	 * draw it then: what this page's pilot sits by, who is posed first.
	 */
	stance(
		car: Pick<Drive, 'id' | 'dead' | 'roll' | 'pitch' | 'tilt' | 'wheelie'>,
		clock: number
	): CarTilt;
	/** How the car's body stood as last drawn (#2568), or null for one that was not: what another player in it sits by. */
	drawn(id: number): CarTilt | null;
	/**
	 * A car whose fuse burnt down (#1853, core's `carBlasts`): its fireball and
	 * burn-out, in the fire that burnt on it.
	 */
	blew(id: number, at: Vec3): void;
	/**
	 * Cyclone `id` came down at `speed` (m/s): its armour, whose knees bend (#3695, core's
	 * `RunStep.armour.landed`), or its wheels, and its rider folds (#4085, `DriveEvent.landed`).
	 */
	landed(id: number, speed: number): void;
	/** The pilot got on this Cyclone (#4086) from where they stood in `world`, or stepped off it: a leg over, where there is room (./legSwing). */
	gotOn(
		drive: Drive,
		from: Vec3,
		world: Parameters<typeof mountSide>[3],
		pilot: Parameters<typeof mountSide>[4],
		/** They came down onto it out of the air, this fast (m/s, #4263): into the saddle, with no leg swung over. */
		fell?: number
	): void;
	gotOff(id: number): void;
	/**
	 * Once a frame, before `frame`: whether a rider is drawn getting off a Cyclone (#4086), in place
	 * of the pilot on foot, `feet`. Null, or doing anything but standing or walking: on their own at once.
	 */
	leaving(feet: Pilot | null, cars: readonly MovedCar[] | undefined, clock: number): boolean;
	/** The hips of whoever is drawn getting off (#4086); null with nobody. */
	leavingHips(): ReturnType<CycloneView['hips']>;
	/** A cell went in the tank of the Cyclone the pilot stands at (#2897, #2910): `byHand`, their hand is drawn with it (#4083). */
	filled(byHand?: boolean): void;
	/** The tip of the gun of the Cyclone in armour, as last drawn (#2915); null with none. */
	muzzle(): Vec3 | null;
	/** The hips of whoever rides Cyclone `id`, as last drawn (#3436); null with nobody drawn on it. */
	hips(id: number): ReturnType<CycloneView['hips']>;
	/** Where a rider's knee is on the road, as last drawn (#4085); null with none. */
	knee(): Vec3 | null;
	/** Whether car `id` is drawn with a rider of its own (#2910, a Cyclone's), so the pilot is not drawn in it. */
	rides(id: number): boolean;
	/** Settles once the Cyclones' model is in, or has failed to be (#2910); null without any. */
	readonly ready: Promise<unknown> | null;
	dispose(): void;
}

/** No car drawn faded (#3049). */
const NONE: ReadonlySet<number> = new Set();
/** How far (m) from the bike's middle a knee meets the ground; how far off the land's own height it is still on it; and the steepest it lies across it (radians). */
const KNEE_OUT = 0.8;
const ON_LAND = 0.2;
const ACROSS = 0.3;
/** What a car that rolls about its floor is moved by. */
const NO_SHIFT: Vec3 = { x: 0, y: 0, z: 0 };

export function createDriveView(
	scene: Scene,
	look: CityLook,
	/** The drivable cars' placements, in id order (core/drive drivablePlacements). */
	placements: readonly Placement[],
	{
		lowPower = false,
		wrecked = () => false,
		fires = null,
		tunnel = null,
		cyclones = [],
		newArmour = true,
		newPipes = true,
		bigBoots = false,
		armourMoves = true,
		armourSalvo = true,
		armourFall = true,
		ridePose = true,
		pushOff = true,
		ground = null
	}: {
		lowPower?: boolean;
		/** A street car, by id, that a hit crushed where it was parked: it smokes as a dead one (#1497). */
		wrecked?: (id: number) => boolean;
		/** The city's car fires (#479): a burning car's fire (#1853) and its blast. Null with `?carblast=off`. */
		fires?: CarFireView | null;
		/** The road tunnel (#671), whose road the driven cars' headlights light (#2461). Null: a city without one. */
		tunnel?: Tunnel | null;
		/** The Earth town's Cyclones (#2894), as the rules count them, its spares (#2902) after it: drawn here. */
		cyclones?: readonly ParkedCar[];
		/** Whether they change into the armour of #3428 (./cycloneSwapModel `pickNewArmour`), or the form their maker gave them. */
		newArmour?: boolean;
		/** Whether they wear that armour's exhaust pipes (#4276, ./cyclonePipes `pickNewPipes`), or their own slim ones. */
		newPipes?: boolean;
		/** Whether their riders wear that armour's boots on them too (#4277, ./bigBoots `pickBigBoots`), or their own. */
		bigBoots?: boolean;
		/** Whether the armour has the four moves of #4087 (./armourMoves `pickArmourMoves`). */
		armourMoves?: boolean;
		/** Whether it braces and opens up for its missiles (#4088, ./armourSalvo `pickArmourSalvo`). */
		armourSalvo?: boolean;
		/** Whether it goes down on its knees when it is lost (#4089, ./armourFall `pickArmourFall`), or lies burnt out on its side at once. */
		armourFall?: boolean;
		/** Whether a rider works the Cyclone (#4085, ./rideLook `pickRidePose`), or sits still on it. */
		ridePose?: boolean;
		/** Whether they push off from a stop with their feet (#4086, ./rideLook `pickPushOff`). */
		pushOff?: boolean;
		/** The open land's height at (x, z), for how it lies across a rider's knee. Null: flat. */
		ground?: ((x: number, z: number) => number) | null;
	} = {}
): DriveView {
	let kit: KitItems | null = null;
	// Each car's size, by id, for where its tailpipe is.
	const sizes = drivableCars(placements);
	const exhaust = createCarExhaust({ lowPower, rnd: seeded(1334) });
	// Its share of the city's effects slice (#519).
	claimFx('carExhaust', lowPower, 2 * exhaust.capacity);
	const smoke = createSmokeView(scene, 'Car exhaust', exhaust.capacity, {
		...CITY_SMOKE_LOOK,
		key: look.key,
		haze: look.haze,
		hazeRange: look.hazeRange
	});
	// Damaged cars' bonnets (#1497): their share of the slice too.
	const damage = createCarSmoke({ lowPower, rnd: seeded(1497) });
	claimFx('carSmoke', lowPower, 2 * damage.capacity);
	const damageSmoke = createSmokeView(scene, 'Damaged car smoke', damage.capacity, {
		...CITY_SMOKE_LOOK,
		key: look.key,
		haze: look.haze,
		hazeRange: look.hazeRange
	});
	const cycloneFiles = cyclones.length ? loadCyclone(scene) : null;
	const armours = cyclones.length && newArmour ? shareRand(scene) : null;
	const armourFile = armours?.file ?? null;
	const bikes = cyclones.map((cyclone) => ({
		cyclone,
		view: createCycloneView(scene, look, cycloneFiles, armourFile, newPipes, bigBoots),
		armour: createArmourLook({ moves: armourMoves, salvo: armourSalvo }),
		ride: createRideLook({ pushes: pushOff }),
		/** Its rider getting off it this frame (#4086). */
		off: null as RideLook | null,
		/** Where it was last drawn; null while it is nowhere. */
		at: null as Vec3 | null
	}));
	const falls = armourFall ? createArmourFall() : null;
	const headlights = tunnel ? createHeadlights(scene, tunnel, look) : null;
	const budget = lowPower ? OVERDRAW_BUDGET.lowPower : OVERDRAW_BUDGET.desktop;
	/** The run's clock last frame, seconds; NaN before the first. */
	let lastS = Number.NaN;
	let disposed = false;
	void loadKit(scene, 'rivercars')
		.then((items) => {
			if (!disposed) kit = items;
		})
		.catch((e: unknown) => console.warn('Drivable cars: the car kit did not load', e));
	let set: InstanceSet | null = null;
	const caster = createDrivenCaster(scene);
	/** Writes where `p` stands this frame into slot `i`; false for a car not posed. */
	const poseInto = (p: Placement, out: Float32Array, i: number): boolean => {
		const q = poses.get(p);
		if (!q) return false;
		// On the ground under its wheels (#2331), on its springs (#1342) or, dead, its belly.
		const { pitch, roll, lift } = q.stance;
		const y = q.y + (p.rise ?? 0) + lift;
		// ...and an old car's list (#2893), as it was parked.
		const list = roll + (p.roll ?? 0);
		instanceMatrix(out, i, q.x, y, q.z, q.heading, p.scale, p.stretch, pitch, 1, list);
		return true;
	};
	/** The ids the set was built with. */
	let built = '';
	/** Whether the last frame had a moved car. */
	let any = false;
	const poses = new Map<
		Placement,
		{
			x: number;
			y: number;
			z: number;
			heading: number;
			dent: BrokenState | null;
			/** The ground's tilt (#2331), the springs' lean (#1342) and a wreck's settle, as one. */
			stance: CarTilt;
			/** Whoever is in it has stalled or dropped (#3049). */
			faded?: boolean;
		}
	>();
	/** Each dead car's squash, by id: from when it was first seen dead. */
	const dents = new Map<number, BrokenState>();
	/** Whether the run has been seen with each car alive, so a death is watched, not found. */
	const alive = new Set<number>();
	/** Each car's stance as last drawn, by id. */
	const stances = new Map<number, CarTilt>();
	const eye = new Vector3();
	let now = 0;
	/** Moves the clock to `clock`; a clock gone back is a new run (#3565): no wreck carried over. */
	const setNow = (clock: number) => {
		if (clock < now) {
			dents.clear();
			alive.clear();
		}
		now = clock;
	};
	/** Each car's placement drawn shut (#1333), made once per id so the poser's map keeps it. */
	const shutOnes = new Map<number, Placement>();
	/** The placement a moved car is drawn as: its own, or its shut cut once core says the door is shut. */
	const drawnAs = (id: number, doorOpen: boolean | undefined): Placement | undefined => {
		const p = placements[id];
		if (!p || doorOpen || shut(p.item) === p.item) return p;
		let q = shutOnes.get(id);
		if (!q) shutOnes.set(id, (q = { ...p, item: shut(p.item) }));
		return q;
	};
	const dentOf = (c: Pick<MovedCar, 'id' | 'dead'>): BrokenState | null => {
		if (!c.dead) {
			alive.add(c.id);
			return null;
		}
		let d = dents.get(c.id);
		if (!d) {
			// Watched dying: squash from now. Found dead (it came dented): squashed already.
			const start = alive.has(c.id) ? now : -1e9;
			d = {
				kind: 'car',
				at: start,
				dirX: 0,
				dirZ: 0,
				angle: 0,
				burning: false,
				...crumple(seeded(810_000 + c.id))
			};
			dents.set(c.id, d);
		}
		return d;
	};
	const stanceOf = (
		c: Pick<Drive, 'id' | 'dead' | 'roll' | 'pitch' | 'tilt' | 'wheelie'>
	): CarTilt => {
		const on = bodyTilt(c, sizes[c.id] ?? { hw: 0, hd: 0 });
		const dent = dentOf(c);
		if (!dent) return on;
		const down = carSettle(dent, now, placements[c.id]?.scale);
		return {
			pitch: on.pitch + down.pitch,
			roll: on.roll + down.roll,
			lift: on.lift + down.lift
		};
	};
	/** The tailpipe, this frame: the run's clock in seconds, the driven car where it is drawn. */
	const smokeFrame = (
		drive: Drive | null | undefined,
		cars: readonly MovedCar[] | undefined,
		pose: { position: Vec3; facing: number } | null,
		at: Vec3,
		clock: number
	) => {
		const s = clock / 1000;
		// A new run (the clock went back) or the first frame: no puff carried over.
		if (!(s >= lastS)) {
			exhaust.reset();
			damage.reset();
		}
		const dt = Number.isNaN(lastS) || s < lastS ? 0 : Math.min(s - lastS, 0.25);
		lastS = s;
		const size = drive ? sizes[drive.id] : undefined;
		const source =
			drive && size && !drive.dead && drive.gas > 0
				? {
						at: tailpipe({
							...(pose?.position ?? drive),
							heading: pose?.facing ?? drive.heading,
							hw: size.hw,
							hd: size.hd
						}),
						cls: drive.cls,
						gas: drive.gas,
						boost: drive.boost
					}
				: null;
		// The damaged cars nearest the eye, by their health in core (#1497).
		const hurt = carSmokeSources(drive, pose, cars, sizes, wrecked, at, damage.sources);
		if (hurt.length || damage.busy || damageSmoke.drawn) {
			damage.step(s, dt, hurt);
			damageSmoke.frame(damage.system, s, budget);
		}
		if (!source && !exhaust.busy && !smoke.drawn) return;
		exhaust.step(s, dt, source);
		smoke.frame(exhaust.system, s, budget);
	};
	/** Every car with someone at the wheel (#2461), its engine on: ours where it is drawn, and the other players'. */
	const lit = (
		drive: Drive | null | undefined,
		cars: readonly MovedCar[] | undefined,
		pose: { position: Vec3; facing: number } | null
	): LitCar[] => {
		const out: LitCar[] = [];
		const add = (id: number, at: Vec3, heading: number) => {
			const size = sizes[id];
			if (size) out.push({ x: at.x, y: at.y, z: at.z, heading, hw: size.hw, hd: size.hd });
		};
		if (drive && engineOn(drive))
			add(drive.id, pose?.position ?? drive, pose?.facing ?? drive.heading);
		for (const c of cars ?? [])
			if (c.drivenBy !== undefined && !c.dead && c.id !== drive?.id) add(c.id, c, c.heading);
		return out;
	};
	/** Whether the player's own ridden vehicle was hidden on the last frame (#3396). */
	let ownHidden = false;
	/** How the land lies over across a rider (radians, + their right side up): level on anything that is not the land itself. */
	const acrossAt = ({ x, y, z }: Vec3, heading: number): number => {
		if (!ground || Math.abs(ground(x, z) - y) > ON_LAND) return 0;
		const [rx, rz] = [Math.cos(heading) * KNEE_OUT, -Math.sin(heading) * KNEE_OUT];
		const rise = ground(x + rx, z + rz) - ground(x - rx, z - rz);
		return Math.max(-ACROSS, Math.min(ACROSS, Math.atan2(rise, 2 * KNEE_OUT)));
	};
	/** Each Cyclone this frame (#2894): under its rider, leant on its stand where it was left, on its side blown (#2902), or nowhere yet. */
	const bikeFrame = (
		drive: Drive | null | undefined,
		cars: readonly MovedCar[] | undefined,
		pose: { position: Vec3; facing: number } | null,
		eyeAt: Vec3,
		walker: Walker | null,
		hideOwn: boolean,
		harm: number
	) => {
		bikes.forEach((bike, k) => {
			const { cyclone, view } = bike;
			const ridden = drive?.id === cyclone.id ? drive : null;
			const alive = bike.armour(ridden, walker, now);
			const armour = falls ? falls.look(cyclone.id, alive) : alive;
			// A spare has no spot of its own to be drawn at before it is called up.
			const left = ridden ?? cars?.find((c) => c.id === cyclone.id) ?? (k ? null : cyclone);
			view.show(!!left && !(ridden && hideOwn));
			bike.at = left;
			if (!left) return;
			const wreck = 'blown' in left && !!left.blown;
			const loose = 'loose' in left && left.loose ? left : null;
			// Left in the storm's soft sand (#3445), it stays as deep as it was ridden.
			const at = (ridden && pose?.position) || { ...left, y: left.y - sinkAt(left) };
			const heading = (ridden && pose?.facing) ?? left.heading;
			const on = ('tilt' in left && left.tilt) || { pitch: 0, roll: 0, lift: 0 };
			const stance =
				armour?.fell !== undefined
					? on
					: wreck
						? // Blown on its side (#3378), it lies as any wreck: the view lays it down itself.
							lies(on)
							? { ...on, roll: 0, lift: 0 }
							: on
						: ridden && !ridden.dead
							? stanceOf(ridden)
							: // Rolling on by itself (#3816), it is up on its wheels.
								{ ...on, roll: on.roll + (loose ? 0 : PARKED_LEAN) };
			// Its feet stand it level: what is left of the bike's lean goes as it changes (#3298).
			const wheels = 1 - (armour?.k ?? 0);
			const { pitch, roll, lift, wheelie = 0 } = stance;
			const off = !ridden && !wreck ? bike.off : null;
			const ride =
				off ?? (ridePose ? bike.ride(ridden, now, ridden ? acrossAt(at, heading) : 0) : null);
			const running = ridden ? engineOn(ridden) : !!loose && runsLoose(loose);
			view.frame(
				{
					at,
					heading,
					steer: ridden?.steer ?? 0,
					stance: {
						pitch: pitch * wheels,
						roll: (roll + (ride?.roll ?? 0)) * wheels,
						lift: (lift + (ride?.lift ?? 0)) * wheels,
						wheelie: wheelie * wheels
					},
					ridden: !!ridden,
					leaving: !!off,
					harm,
					loose: !!loose,
					running,
					wreck,
					armour,
					ride
				},
				eyeAt,
				now
			);
		});
	};
	return {
		fell: (run, rules, clock) => falls?.at(run, rules, clock) ?? NOT_FELL,
		meshes: [smoke.mesh, damageSmoke.mesh, ...(headlights ? [headlights.mesh] : [])],
		ready: cycloneFiles ? Promise.allSettled([cycloneFiles, armourFile]) : null,
		rides: (id) => !!bikes.find((b) => b.cyclone.id === id)?.view.rides,
		muzzle() {
			if (ownHidden) return null;
			for (const { view } of bikes) {
				const at = view.muzzle();
				if (at) return at;
			}
			return null;
		},
		hips: (id) => bikes.find((b) => b.cyclone.id === id)?.view.hips() ?? null,
		knee() {
			for (const { view } of ownHidden ? [] : bikes) {
				const at = view.knee();
				if (at) return at;
			}
			return null;
		},
		landed(id, speed) {
			const bike = bikes.find((b) => b.cyclone.id === id);
			bike?.armour.landed(speed);
			bike?.ride.landed(speed);
		},
		gotOn(drive, from, world, pilot, fell) {
			const bike = bikes.find((b) => b.cyclone.id === drive.id);
			if (!ridePose || !bike) return;
			if (fell) return bike.ride.dropped(fromBike(from, drive), from.y - drive.y, fell);
			const side = mountSide(from, drive, bike.cyclone, world, pilot);
			if (side) bike.ride.gotOn(side);
		},
		gotOff(id) {
			if (ridePose) bikes.find((b) => b.cyclone.id === id)?.ride.gotOff();
		},
		leaving(feet, cars, clock) {
			for (const bike of bikes) {
				bike.off = null;
				const left = cars?.find((c) => c.id === bike.cyclone.id);
				if (!feet || !standsStill(feet) || !left || left.loose || left.dead)
					bike.ride.stopLeaving();
				else if (bike.view.rides)
					bike.off = bike.ride.leaving(clock, left, feet.position, acrossAt(left, left.heading));
			}
			return bikes.some((b) => b.off);
		},
		leavingHips: () => bikes.find((b) => b.off)?.view.hips() ?? null,
		filled(byHand = false) {
			const by = playerFocus(scene);
			if (!by) return;
			const away = ({ at }: (typeof bikes)[number]) =>
				at ? Math.hypot(at.x - by.x, at.z - by.z) : Infinity;
			const near = [...bikes].sort((a, b) => away(a) - away(b))[0];
			if (near?.at) near.view.fill(now, byHand);
		},
		frame(
			drive,
			cars,
			pose,
			at,
			clock = 0,
			faded = NONE,
			walker = null,
			hideOwn = false,
			harm = 0
		) {
			ownHidden = hideOwn;
			setNow(clock);
			smokeFrame(drive, cars, pose, at, clock);
			headlights?.frame(lit(drive, cars, pose));
			bikeFrame(drive, cars, pose, at, walker, hideOwn, harm);
			const ids = new Set<number>((cars ?? []).map((c) => c.id));
			if (drive) ids.add(drive.id);
			// A new run: every car back where it was parked (core/city/street puts them back).
			if (!ids.size && any) {
				dents.clear();
				alive.clear();
			}
			any = ids.size > 0;
			// Burning on a lit fuse (#1853): the fire on each car core says burns, the driven one where it is drawn.
			if (fires) {
				for (const c of cars ?? []) if (c.burning && drive?.id !== c.id) fires.smoulder(c.id, c);
				if (drive?.burning) fires.smoulder(drive.id, pose?.position ?? drive);
			}
			poses.clear();
			stances.clear();
			const drawn = new Map<number, Placement>();
			for (const c of cars ?? []) {
				if (drive?.id === c.id) continue;
				const p = drawnAs(c.id, c.doorOpen);
				if (!p) continue;
				drawn.set(c.id, p);
				const stance = stanceOf({ ...c, roll: 0, pitch: 0 });
				stances.set(c.id, stance);
				// Thrown, it spirals about its middle (#2886).
				const mid = c.tilt?.mid;
				const by = mid ? rollShift(c.heading, { ...stance, mid }) : NO_SHIFT;
				const [x, y, z] = [c.x + by.x, c.y + by.y, c.z + by.z];
				poses.set(p, {
					...{ x, y, z, heading: c.heading, dent: dentOf(c), stance },
					faded: faded.has(c.id)
				});
			}
			if (drive && !hideOwn) {
				const p = drawnAs(drive.id, drive.doorOpen);
				const pos = pose?.position ?? drive;
				if (p) {
					drawn.set(drive.id, p);
					const stance = stanceOf(drive);
					stances.set(drive.id, stance);
					poses.set(p, {
						x: pos.x,
						y: pos.y,
						z: pos.z,
						heading: pose?.facing ?? drive.heading,
						dent: dentOf(drive),
						stance
					});
				}
			}
			if (!kit) return;
			const key = [...drawn.entries()]
				.sort((a, b) => a[0] - b[0])
				.map(([id, p]) => `${id}:${p.item}`)
				.join(',');
			if (key !== built) {
				set?.dispose();
				set = null;
				built = key;
				if (drawn.size) {
					set = new InstanceSet(scene, kit, [...drawn.values()], {
						name: 'Driven cars',
						look,
						parent: null,
						shaded: true,
						reach: () => 1e6,
						// The street's props draw the same items: this set's own buffers.
						ownGeometry: true,
						// A dead car is the street's wreck (#1335): the char channel.
						charrable: isCarItem
					});
					// A wreck is drawn as one, whoever sits in it; else a faded car goes below zero (#3049).
					set.setCharrer((p) => {
						const q = poses.get(p);
						return wreckOf(q?.dent, now) || (q?.faded ? -HELD_ALPHA : 0);
					});
					set.setPoser(poseInto);
				}
			}
			const own = drive ? (drawn.get(drive.id) ?? null) : null;
			const casts = caster.frame(kit, own, poseInto);
			if (!set) return;
			set.setCastAside(casts ? own : null);
			eye.set(at.x, at.y, at.z);
			set.setEye(eye);
			set.updateFixed(eye);
		},
		stance(car, clock) {
			setNow(clock);
			return stanceOf(car);
		},
		drawn: (id) => stances.get(id) ?? null,
		blew(id, p) {
			fires?.ignite(p, id);
		},
		dispose() {
			disposed = true;
			smoke.dispose();
			damageSmoke.dispose();
			headlights?.dispose();
			for (const b of bikes) b.view.dispose();
			void cycloneFiles?.then(
				(files) => {
					files.cyclone.dispose();
					files.rider.dispose();
				},
				() => {}
			);
			armours?.release();
			caster.dispose();
			set?.dispose();
			set = null;
		}
	};
}
