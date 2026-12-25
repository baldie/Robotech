/**
 * The world's moved cars, shared between the players in a room (#2489).
 *
 * Each page steps its own run (the relay phases, core/net/mp/room), so a car
 * one player drove off in stood where it was parked for everyone else. Now:
 *
 * - **A driven car is its driver's**, as a Veritech is (multiplayer spec
 *   section 7.4). It rides their pose (`Pose.car`): where the pose is, the car
 *   is, so it is drawn on the same smoothed track as they are. First in wins:
 *   the room takes a second claim off the pose the others see, and the page
 *   that lost gets its pilot out (core/run `sharedCars`).
 * - **It seats two** (#2490), each seat first in wins. A passenger's page
 *   carries them along the driver's track, a fixed step at a time; their pose
 *   says only which seat they hold. Left alone in it, the car is theirs, from
 *   where its driver left it (#2552). The driver's page says how, as for a car
 *   nobody is in; the passenger's is a trip behind, so its word counts once it
 *   has caught up with that (`behind`). A hit from a page that has not heard
 *   of them yet counts too, until they change the car themselves (#2600).
 * - **A car nobody drives is the room's**: where each moved car stands, with a
 *   count of its changes (`rev`). A page that changes one (its driver got out
 *   of it, it was shoved, shot, or carried) says so until the room says it
 *   back; a change made by a page that had not heard of the last one is
 *   refused. Every seat is told of each change once, a new seat of every car,
 *   and one car more now and then in case a snapshot was lost.
 * - **Each page's run holds them** as its own moved cars (the `cars` act), so
 *   the street, the pilot's feet and the view need no second list.
 *
 * A car's name on the wire is where the city parked it (`carKey`), never its
 * index: a phone's city parks fewer cars in its jams than a desktop's, so past
 * the street's own cars an index means another car there.
 */
import type { CarSeat, Drive, MovedCar, ParkedCar } from '../../drive';
import type { RunAct } from '../acts';
import type { RemotePlayer } from './client';
import { createPoseTrack, type PoseTrack } from './interp';
import {
	drawnFaded,
	type CarDown,
	type CarRide,
	type CarUp,
	type Pose,
	type SeatId,
	type SharedCar
} from './messages';

/** What of a page's run and rules its cars are read from. */
export interface CarWorld {
	readonly drive?: Drive | null | undefined;
	readonly cars?: readonly MovedCar[] | undefined;
	/** The city's drivable cars, by id (`rules.drive.cars`). */
	readonly stock: readonly ParkedCar[];
}

/** Cars a room keeps at most: past every car a city parks (about 680), so only a stranger's nonsense meets it. */
export const CARS_MOST = 1024;
/** Cars a snapshot tells one seat of at most: a joiner hears of a busy city over a few. */
export const CARS_A_SNAP = 16;
/** Cars a page's message carries up at most: with six records and a pose, inside the server's payload cap (4 KB: a fourth went past it with `mid`, #2992). */
export const CARS_UP = 3;
/** A car told again to everyone every this many snapshots (one a second). */
export const CARS_AGAIN = 20;

/** A car's name on every page: where the city parked it, to 10 cm on plan and a metre up (a deck over a street). */
export function carKey(car: Pick<ParkedCar, 'x' | 'y' | 'z'>): number {
	const part = (v: number, per: number, half: number) =>
		Math.min(2 * half - 1, Math.max(0, Math.round(v * per) + half));
	return (part(car.x, 10, 5e4) * 1e5 + part(car.z, 10, 5e4)) * 1e3 + part(car.y, 1, 500);
}

/** The names of a city's cars, both ways, made once a list. */
interface Names {
	readonly keys: readonly number[];
	readonly ids: ReadonlyMap<number, number>;
}
const named = new WeakMap<readonly ParkedCar[], Names>();
function namesOf(stock: readonly ParkedCar[]): Names {
	let names = named.get(stock);
	if (!names) {
		const keys = stock.map(carKey);
		named.set(stock, (names = { keys, ids: new Map(keys.map((k, id) => [k, id])) }));
	}
	return names;
}

/** The name of car `id` in this city, or undefined when it parks no such car. */
export function carName(stock: readonly ParkedCar[], id: number): number | undefined {
	return namesOf(stock).keys[id];
}

/** The id in this city of the car named `key`, or undefined when it parks no such car. */
export function carId(stock: readonly ParkedCar[], key: number): number | undefined {
	return namesOf(stock).ids.get(key);
}

/** To the millimetre, and an angle to a ten-thousandth: as the parked craft crosses (core/net/mp/parked). */
const mm = (n: number) => Math.round(n * 1000) / 1000 || 0;
const tenk = (n: number) => Math.round(n * 10000) / 10000 || 0;
const turn = (a: number) => tenk(Math.atan2(Math.sin(a), Math.cos(a)));

/** A driven car on its driver's pose, or undefined for a car this city does not have. */
export function rideOf(drive: Drive, stock: readonly ParkedCar[]): CarRide | undefined {
	const key = namesOf(stock).keys[drive.id];
	if (key === undefined) return undefined;
	const t = drive.tilt;
	return {
		key,
		seat: drive.seat,
		// The springs' lean and the ground's tilt as one: the page that draws it only turns the body.
		pitch: tenk(drive.pitch + (t?.pitch ?? 0)),
		roll: tenk(drive.roll + (t?.roll ?? 0)),
		lift: mm(t?.lift ?? 0),
		health: tenk(drive.health),
		dead: drive.dead,
		blown: !!drive.blown
	};
}

/** A shared world's car (#2434) as whoever sits in its `seat` rides it; undefined for one this city does not have. */
export function packRide(
	car: MovedCar,
	seat: CarSeat,
	stock: readonly ParkedCar[]
): CarRide | undefined {
	const key = namesOf(stock).keys[car.id];
	if (key === undefined) return undefined;
	const { pitch, roll, lift, health, dead, blown } = packCar(key, car);
	return { key, seat, pitch, roll, lift, health, dead, blown };
}

/** The car a pose sits in, as the room keeps it. */
function carOf(pose: Pose, car: CarRide): SharedCar {
	return {
		key: car.key,
		x: mm(pose.x),
		y: mm(pose.y),
		z: mm(pose.z),
		heading: turn(2 * Math.atan2(pose.qy, pose.qw)),
		pitch: car.pitch,
		roll: car.roll,
		lift: car.lift,
		health: car.health,
		dead: car.dead,
		blown: car.blown
	};
}

/** The end of a driver's track (#2552): `car` as they left it, a snapshot after the `last` pose heard of them in it. */
function endOf(last: Pose, car: SharedCar): Pose {
	const { key, x, y, z, heading, pitch, roll, lift, health, dead, blown } = car;
	return {
		...last,
		tick: last.tick + 3,
		...{ x, y, z, qx: 0, qy: Math.sin(heading / 2), qz: 0, qw: Math.cos(heading / 2) },
		car: { key, seat: 'driver', pitch, roll, lift, health, dead, blown }
	};
}

/** A run's moved car as the wire packs it. */
function packCar(key: number, c: MovedCar): SharedCar {
	const mid = mm(c.tilt?.mid ?? 0);
	return {
		key,
		x: mm(c.x),
		y: mm(c.y),
		z: mm(c.z),
		heading: turn(c.heading),
		pitch: tenk(c.tilt?.pitch ?? 0),
		roll: tenk(c.tilt?.roll ?? 0),
		lift: mm(c.tilt?.lift ?? 0),
		...(mid ? { mid } : {}),
		health: tenk(c.health),
		dead: c.dead,
		blown: !!c.blown
	};
}

/** The shared car as a run holds one, held by whoever sits in it. */
function movedCar(id: number, c: SharedCar, e: Seats & { readonly speed?: number }): MovedCar {
	const by = holderOf(e);
	const free = freeOf(e);
	const { pitch, roll, lift, mid } = c;
	const level = !pitch && !roll && !lift && !mid;
	return {
		id,
		x: c.x,
		y: c.y,
		z: c.z,
		heading: c.heading,
		health: c.health,
		dead: c.dead,
		...(level ? {} : { tilt: { pitch, roll, lift, ...(mid ? { mid } : {}) } }),
		...(c.blown ? { blown: true as const } : {}),
		...(by === null ? {} : { drivenBy: by }),
		...(by !== null && free ? { seatFree: free } : {}),
		...(by !== null && e.speed ? { speed: e.speed } : {})
	};
}

/** The seats in a car, each the player in it or null (#2490). */
type Seats = Readonly<Record<CarSeat, SeatId | null>>;
const CAR_SEATS: readonly CarSeat[] = ['driver', 'passenger'];
/** Whose the car is: its driver's, or a passenger's alone in it. */
const holderOf = (e: Seats): SeatId | null => e.driver ?? e.passenger;
/** The seat nobody holds in a car somebody is in. */
const freeOf = (e: Seats): CarSeat | undefined => CAR_SEATS.find((seat) => e[seat] === null);

function sameCar(a: SharedCar, b: SharedCar): boolean {
	return (
		a.x === b.x &&
		a.y === b.y &&
		a.z === b.z &&
		a.heading === b.heading &&
		a.pitch === b.pitch &&
		a.roll === b.roll &&
		a.lift === b.lift &&
		a.mid === b.mid &&
		a.health === b.health &&
		a.dead === b.dead &&
		a.blown === b.blown
	);
}

/** A passenger's ticks past which their word on a car left to them counts, caught up or not: a 2 s stall, and their ride's catching up after it (#2675). */
const LEFT_MOST = 240;

/** A car as it was left, to a passenger still in it (#2552) or one getting in unheard of (#2574). */
interface Left {
	readonly car: SharedCar;
	/** This page's own pilot left it, and the room may not have heard how. */
	readonly own?: true;
	/** The passenger's tick when their word was first held back; null before. */
	from: number | null;
}

type Place = Pick<SharedCar, 'x' | 'y' | 'z'>;
/** One place, but for the wire's rounding. */
const samePlace = (a: Place, b: Place) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) < 0.003;

/** Whether `car` has come to where, and to the harm, `left` was left in: harm only grows. */
const caughtUp = (car: SharedCar, left: SharedCar): boolean =>
	samePlace(car, left) &&
	car.health <= left.health &&
	(car.dead || !left.dead) &&
	(car.blown || !left.blown);

/** Whether a word on a car changes nothing of it: the same place, the same harm. */
const unchanged = (a: SharedCar, b: SharedCar): boolean =>
	samePlace(a, b) && a.health === b.health && a.dead === b.dead && a.blown === b.blown;

/** Whether a passenger's word on the car at their `tick` is from before its driver left it; done with once it is not. */
function behind(e: { left: Left | null }, car: SharedCar, tick: number): boolean {
	const { left } = e;
	if (!left) return false;
	left.from ??= tick;
	if (!caughtUp(car, left.car) && tick - left.from < LEFT_MOST) return true;
	e.left = null;
	return false;
}

/** One car as the room, or a page's copy of it, has it. */
interface Entry {
	car: SharedCar;
	rev: number;
	/** The seat that changed it last. */
	by: SeatId;
	/** The players in it (#2490), or null. */
	driver: SeatId | null;
	passenger: SeatId | null;
	/** How it was left, until a passenger's page has caught up (#2552): kept with nobody in it, for one getting in (#2574). */
	left: Left | null;
}

/** A page's copy of one: its driver's track too, which their passenger rides. */
interface PageEntry extends Entry {
	track: PoseTrack | null;
	/** The newest pose on it. */
	last: Pose | null;
	/** The holder's tick of the pose it was last read from, and how fast it went since the one before (m/s). */
	at: number;
	speed: number;
}

export interface RoomCars {
	join(seat: SeatId): void;
	/** A seat let go: the car it drove stands where it was, nobody in it (spec section 6.3). */
	leave(seat: SeatId): void;
	/** A seat's pose heard: the pose as the others may see it. */
	pose(seat: SeatId, pose: Pose): Pose;
	/** The cars a seat changed. */
	up(seat: SeatId, cars: readonly CarUp[]): void;
	/** What to tell a seat in this snapshot. */
	down(seat: SeatId): readonly CarDown[];
	/** One more car told to everyone again, in case a snapshot was lost. */
	again(): void;
	readonly count: number;
}

export function createRoomCars(): RoomCars {
	const entries = new Map<number, Entry>();
	/** The car each player is in, and the seat they hold in it. */
	const riding = new Map<SeatId, CarRide>();
	/** The cars each seat has still to be told of. */
	const due = new Map<SeatId, Set<number>>();
	let turnOf = 0;
	const tell = (key: number) => {
		for (const keys of due.values()) keys.add(key);
	};
	/** `out`: they got out of it, rather than left the world. */
	const release = (seat: SeatId, out: boolean) => {
		const was = riding.get(seat);
		if (!was) return;
		riding.delete(seat);
		const e = entries.get(was.key)!;
		e[was.seat] = null;
		if (holderOf(e) !== null) {
			// Its driver is still in it (#2490): it rides their pose.
			if (was.seat === 'passenger' || !out) return;
			// Left to its passenger: everyone is told how (#2552).
		}
		// Theirs until now, whether or not they changed it; one whose page never caught up left it as told.
		if (!e.left) e.by = seat;
		// One getting in now may not have heard how it was left (#2574).
		e.left = { car: e.car, from: null };
		e.rev++;
		tell(was.key);
	};
	return {
		join(seat) {
			due.set(seat, new Set(entries.keys()));
		},
		leave(seat) {
			release(seat, false);
			due.delete(seat);
		},
		pose(seat, pose) {
			const ride = pose.car;
			const was = riding.get(seat);
			if (was?.key !== ride?.key || was?.seat !== ride?.seat) release(seat, true);
			if (!ride) return pose;
			let e = entries.get(ride.key);
			const by = e?.[ride.seat] ?? null;
			const taken = e ? by !== null && by !== seat : entries.size >= CARS_MOST;
			if (taken) {
				const rest: { -readonly [K in keyof Pose]: Pose[K] } = { ...pose };
				delete rest.car;
				return rest;
			}
			const car = carOf(pose, ride);
			if (!e)
				entries.set(
					ride.key,
					(e = { car, rev: 1, by: seat, driver: null, passenger: null, left: null })
				);
			e[ride.seat] = seat;
			if (ride.seat === 'driver') e.left = null;
			// Where it stands is its holder's word: a passenger's page is behind the driver's.
			if (holderOf(e) === seat && !behind(e, car, pose.tick)) {
				// A passenger who changed nothing leaves the last change its maker's, who may not have heard of them (#2600).
				if (ride.seat === 'driver') Object.assign(e, { car, by: seat });
				else if (!unchanged(car, e.car)) Object.assign(e, { car, by: seat, rev: e.rev + 1 });
			}
			riding.set(seat, ride);
			return pose;
		},
		up(seat, cars) {
			for (const { rev, ...car } of cars) {
				const e = entries.get(car.key);
				if (!e) {
					if (entries.size >= CARS_MOST) continue;
					entries.set(car.key, {
						car,
						rev: 1,
						by: seat,
						driver: null,
						passenger: null,
						left: null
					});
				} else {
					// Somebody's: only the driver who just left it to them says how (#2552); and a page that
					// had not heard of a passenger, of a hit on it, until that passenger changes it (#2600).
					const leaver = e.left !== null && e.by === seat;
					const unheard =
						e.driver === null && e.passenger !== seat && (e.by === seat || rev === e.rev);
					if (holderOf(e) !== null && !leaver && !unheard) continue;
					// Heard already, or from a page that missed the last change: it is told how the car stands.
					if (sameCar(e.car, car) || (rev < e.rev && e.by !== seat)) {
						due.get(seat)?.add(car.key);
						continue;
					}
					Object.assign(e, { car, by: seat, rev: e.rev + 1 });
					if (e.left) e.left = { ...e.left, car };
					else if (holderOf(e) !== null) e.left = { car, from: null };
				}
				tell(car.key);
			}
		},
		down(seat) {
			const keys = due.get(seat);
			if (!keys?.size) return [];
			const out: CarDown[] = [];
			for (const key of keys) {
				if (out.length >= CARS_A_SNAP) break;
				keys.delete(key);
				const e = entries.get(key)!;
				// A driven one rides its driver's pose, and is told once they are out.
				if (holderOf(e) === null || e.left) out.push({ ...e.car, rev: e.rev, by: e.by });
			}
			return out;
		},
		again() {
			if (!entries.size) return;
			turnOf = (turnOf + 1) % entries.size;
			tell([...entries.keys()][turnOf]!);
		},
		get count() {
			return entries.size;
		}
	};
}

/** A page's end (#2489): what the room says of the cars, and what its own run changed. */
export interface PageCars {
	/** A new seat: the room tells it of every car again. */
	reset(): void;
	/** Every seat in a snapshot, by their poses: who drives what now. A seat not in it drives nothing. */
	poses(players: readonly { readonly id: SeatId; readonly pose: Pose }[], you: SeatId | null): void;
	/** The cars a snapshot told of. */
	heard(cars: readonly CarDown[], you: SeatId | null): void;
	/** What the page's run has not heard, before its next step; null for nothing. */
	act(world: CarWorld): RunAct | null;
	/** After a step: the cars it changed, kept to send. */
	stepped(world: CarWorld): void;
	/** What to send up now: each change until the room says it back. */
	up(): readonly CarUp[];
}

export function createPageCars(): PageCars {
	const entries = new Map<number, PageEntry>();
	/** The fixed steps taken (ms): what a ridden car's track plays on, never the frame's clock. */
	let clock = 0;
	/** Each car as this page's run and the room last agreed: a run's car that differs was changed here. */
	const known = new Map<number, SharedCar>();
	/** Changed here, and not said back yet. */
	const pending = new Map<number, SharedCar>();
	/** The car this page's pilot is at the wheel of, or null. */
	let driving: number | null = null;
	/** The car the room has this page's pilot in, by its key. */
	let inside: number | undefined;
	const nobody = () => ({
		driver: null,
		passenger: null,
		left: null,
		track: null,
		last: null,
		at: -1,
		speed: 0
	});
	/**
	 * What to tell the pilot in the car itself (#2490), or null for nothing:
	 * its place on the driver's track, a step on, while they are carried (and
	 * after the driver is out, to the track's end: where they left it, at rest
	 * there when the room said how, #2552); or, for a seat another had first,
	 * the car as it is.
	 */
	const seated = (drive: Drive, e: PageEntry): MovedCar | null => {
		if (e[drive.seat] !== null) return movedCar(drive.id, e.car, e);
		if (drive.seat === 'driver') return null;
		// This page's shared cars name a driver by seat id (`MovedCar.drivenBy`).
		const driver = e.driver ?? (drive.drivenBy as SeatId | undefined);
		if (driver === undefined) {
			// Let go already, and only now told how it was left (#2574: the first word was lost): put there once.
			if (e.left && !caughtUp(packCar(e.car.key, drive), e.car))
				return movedCar(drive.id, e.car, { driver: e.by, passenger: null });
			e.left = null;
			return null;
		}
		const pose = e.track?.sample(clock);
		const car = pose?.car ? carOf(pose, pose.car) : e.car;
		if (e.driver === null && (e.left ? caughtUp(car, e.car) : sameCar(car, e.car))) {
			// Told how it was left, it is let go of a step after it got there: at rest, with no roll on past it.
			const rest = !e.left || (drive.x === e.car.x && drive.z === e.car.z);
			return movedCar(drive.id, e.car, rest ? e : { driver, passenger: null });
		}
		return movedCar(drive.id, car, { driver, passenger: null });
	};
	return {
		reset() {
			entries.clear();
			known.clear();
			pending.clear();
		},
		poses(players, you) {
			const inCar = new Map(players.map(({ id, pose }) => [id, pose.car]));
			for (const [key, e] of entries)
				for (const seat of CAR_SEATS) {
					const ride = e[seat] === null ? undefined : inCar.get(e[seat]);
					if (ride?.key !== key || ride.seat !== seat) e[seat] = null;
				}
			const mine = you === null ? undefined : inCar.get(you);
			inside = mine?.key;
			for (const { id, pose } of players) {
				if (id === you) continue;
				const ride = pose.car;
				if (!ride) continue;
				let e = entries.get(ride.key);
				// Theirs now: whatever this page did to it is past, but for how it left it to them (#2552).
				if (ride.seat === 'driver' || !e?.left?.own) pending.delete(ride.key);
				if (!e) {
					const car = carOf(pose, ride);
					e = { car, rev: 0, by: id, ...nobody() };
					entries.set(ride.key, e);
				}
				if (ride.seat === 'driver') {
					if (e.driver !== id) e.track = createPoseTrack();
					e.left = null;
					e.track!.push(pose);
					e.last = pose;
				}
				e[ride.seat] = id;
				// Its driver's word, in whatever order the seats come, this page's own included; else its passenger's.
				const led =
					ride.seat === 'passenger' &&
					((mine?.key === ride.key && mine.seat === 'driver') ||
						players.some((p) => p.pose.car?.key === ride.key && p.pose.car.seat === 'driver'));
				if (led) continue;
				const car = carOf(pose, ride);
				if (behind(e, car, pose.tick)) continue;
				if (e.by !== id || pose.tick < e.at) e.speed = 0;
				else if (pose.tick > e.at) {
					const m = Math.hypot(car.x - e.car.x, car.z - e.car.z);
					e.speed = mm((m * 60) / (pose.tick - e.at));
				}
				Object.assign(e, { car, by: id, at: pose.tick });
			}
		},
		heard(cars, you) {
			for (const { rev, by, ...car } of cars) {
				const e = entries.get(car.key);
				if (e && (holderOf(e) !== null || inside === car.key)) {
					// Left by its driver to a passenger (#2552), this page's pilot or another's.
					if (e.driver !== null || rev <= e.rev) continue;
					e.rev = rev;
					const mine = pending.get(car.key);
					// Not how this page's own pilot left it yet: that is on its way up.
					if (mine && by === you && !sameCar(mine, car)) continue;
					pending.delete(car.key);
					Object.assign(e, { car, left: { car, from: null }, speed: 0 });
					// The driver's last steps may never have been sent: their track ends where it stands.
					if (e.last) e.track!.push((e.last = endOf(e.last, car)));
					continue;
				}
				if (e && rev < e.rev) continue;
				const mine = pending.get(car.key);
				// Its own change said back is done with; an older one of its own is not. Anyone else's wins.
				const newer = mine !== undefined && by === you && !sameCar(mine, car);
				if (!newer) pending.delete(car.key);
				// Left by somebody: one getting in now may not have heard how (#2574).
				const left =
					newer && e?.left?.own ? e.left : e && (e.left || e.at >= 0) ? { car, from: null } : null;
				entries.set(car.key, { ...nobody(), car: left?.car ?? car, rev, by, left });
			}
		},
		act({ drive, cars, stock }) {
			clock += 1000 / 60;
			const { ids } = namesOf(stock);
			const out: MovedCar[] = [];
			for (const [key, e] of entries) {
				const id = ids.get(key);
				if (id === undefined) continue;
				if (drive?.id === id) {
					const car = seated(drive, e);
					if (car) out.push(car);
					continue;
				}
				const holder = holderOf(e);
				if (holder === null && pending.has(key)) continue;
				const local = cars?.find((c) => c.id === id);
				const now = local && packCar(key, local);
				// Burnt out here a trip before its passenger's page says so (#2552): a wreck stays one.
				const car = holder !== null && now?.blown ? { ...e.car, blown: true } : e.car;
				if (holder === null) {
					if (now && local.drivenBy === undefined) {
						// The same already, or changed here since: that is on its way up instead.
						const was = known.get(key);
						if (sameCar(now, e.car) || (was && !sameCar(now, was))) continue;
					}
				} else if (
					now &&
					local.drivenBy === holder &&
					local.seatFree === freeOf(e) &&
					(local.speed ?? 0) === e.speed &&
					sameCar(now, car)
				)
					continue;
				known.set(key, e.car);
				out.push(movedCar(id, car, e));
			}
			return out.length ? { kind: 'cars', cars: out } : null;
		},
		stepped({ drive, cars, stock }) {
			const { keys } = namesOf(stock);
			const now = drive?.seat === 'driver' ? drive.id : null;
			if (driving !== null && driving !== now) {
				// Just got out of it: it is as this page left it, not as it was before, for a passenger
				// in it (#2552) or one this page has yet to hear of (#2574).
				const key = keys[driving]!;
				const e = entries.get(key);
				const mine = cars?.find((c) => c.id === driving);
				if (mine && (e?.driver ?? null) === null && mine.drivenBy === undefined) {
					const car = packCar(key, mine);
					const how = { car, left: { car, from: null, own: true as const }, speed: 0 };
					if (e) Object.assign(e, how);
					else entries.set(key, { rev: 0, by: 0, ...nobody(), ...how });
					known.set(key, car);
					pending.set(key, car);
				}
			}
			driving = now;
			for (const c of cars ?? []) {
				// The one driven rides the pose; its old record here says only where it was left before.
				if (c.drivenBy !== undefined || c.id === drive?.id) continue;
				const key = keys[c.id];
				const e = key === undefined ? undefined : entries.get(key);
				if (key === undefined || (e && holderOf(e) !== null)) continue;
				const now = packCar(key, c);
				const was = known.get(key);
				if (was && sameCar(now, was)) continue;
				known.set(key, now);
				pending.set(key, now);
				// Changed since it was left (#2600): that is how it was left, to one getting in unheard of.
				if (e?.left) Object.assign(e, { car: now, left: { car: now, from: null, own: true } });
			}
		},
		up() {
			const out: CarUp[] = [];
			for (const [key, car] of pending) {
				if (out.length >= CARS_UP) break;
				out.push({ ...car, rev: entries.get(key)?.rev ?? 0 });
			}
			return out;
		}
	};
}

/**
 * The run's moved cars as this page draws them (#2489): one another player
 * sits in is drawn on their track (100 ms back, smoothed), under their drawn
 * pilot, not where the last snapshot put it. Render only reads it.
 */
export function drawnCars(
	cars: readonly MovedCar[] | undefined,
	remotes: readonly RemotePlayer[],
	stock: readonly ParkedCar[]
): readonly MovedCar[] | undefined {
	if (!cars?.length || !remotes.some((r) => r.pose.car)) return cars;
	const { ids } = namesOf(stock);
	const drawn = new Map<number, Pose>();
	for (const { pose } of remotes) {
		const id = pose.car && ids.get(pose.car.key);
		// Its driver's track, never their passenger's, which is behind it (#2490).
		if (id !== undefined && (pose.car!.seat === 'driver' || !drawn.has(id))) drawn.set(id, pose);
	}
	return cars.map((c) => {
		const pose = drawn.get(c.id);
		if (!pose?.car) return c;
		const { pitch, roll, lift } = pose.car;
		return {
			...c,
			x: pose.x,
			y: pose.y,
			z: pose.z,
			heading: 2 * Math.atan2(pose.qy, pose.qw),
			tilt: { pitch, roll, lift }
		};
	});
}

/**
 * The cars to draw faded (#3049), by id: everybody in one is drawn so
 * themselves (`drawnFaded`), and this page's own pilot is not in it (`own`).
 */
export function fadedCars(
	remotes: readonly RemotePlayer[],
	own: OwnCar | null,
	stock: readonly ParkedCar[]
): ReadonlySet<number> {
	const faded = new Set<number>();
	if (!remotes.some((r) => r.pose.car && drawnFaded(r))) return faded;
	const { ids } = namesOf(stock);
	const here = new Set<number | undefined>(own ? [own.id] : []);
	for (const r of remotes) {
		const id = r.pose.car && ids.get(r.pose.car.key);
		if (id === undefined) continue;
		if (drawnFaded(r)) faded.add(id);
		else here.add(id);
	}
	for (const id of faded) if (here.has(id)) faded.delete(id);
	return faded;
}

/** The car this page's own pilot sits in, where it is drawn this frame (#2490). */
export interface OwnCar {
	readonly id: number;
	readonly position: { readonly x: number; readonly y: number; readonly z: number };
	readonly facing: number;
}

/**
 * The other players as this page draws them (#2490): one in a car sits in the
 * car where it is drawn here, this page's own (`own`) or its driver's, not
 * where their own page, a trip behind, has it. Render only reads it.
 */
export function seatedRemotes(
	remotes: readonly RemotePlayer[],
	own: OwnCar | null,
	stock: readonly ParkedCar[]
): readonly RemotePlayer[] {
	if (!remotes.some((r) => r.pose.car)) return remotes;
	const ownKey = own ? namesOf(stock).keys[own.id] : undefined;
	return remotes.map((r) => {
		const { car } = r.pose;
		if (!car) return r;
		if (own && car.key === ownKey) {
			const { x, y, z } = own.position;
			const half = own.facing / 2;
			const at = { x, y, z, qx: 0, qy: Math.sin(half), qz: 0, qw: Math.cos(half) };
			return { ...r, pose: { ...r.pose, ...at } };
		}
		if (car.seat === 'driver') return r;
		const led = remotes.find((d) => d.pose.car?.key === car.key && d.pose.car.seat === 'driver');
		if (!led) return r;
		const { x, y, z, qx, qy, qz, qw } = led.pose;
		return { ...r, pose: { ...r.pose, x, y, z, qx, qy, qz, qw } };
	});
}
