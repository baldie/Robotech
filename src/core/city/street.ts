/**
 * The street's breakables in the run (#2425; multiplayer spec section 10,
 * phase 4a item 3): what every car, pole, tree and crate has been through, as
 * plain records by prop id (`Run.street`), stepped on the fixed tick after the
 * rest of `stepRun`. The page draws and sounds what the step says (`RunStep.street`)
 * and decides nothing.
 *
 * - **What hits it** (`stepStreet`) is read off the step, in the order the page
 *   used to ask its render kit: a driven car's bumps, a moved car's blast, the
 *   player's rounds (trees stop them, cars take them), a slam, a scrape, the
 *   burner, a thrown foe, the missiles, whoever runs over it (and the speed
 *   that costs, #413), the foes' landings and fire, the Destroid's rounds and
 *   the machine's own feet.
 * - **The rules** of each prop stay in core/city/breakables, carBlast and
 *   audio/carAlarm. `StreetSim` runs the three over one run's record.
 * - **One street, many runs.** A `StreetSim` is made once a city and holds
 *   where the props stand. `stand(run.street)` puts it, and the world's `gone`
 *   boxes, where that run left them: `stepRun` does it first, so a step depends
 *   on its run and nothing else.
 *
 * Burning trees' puffs (treeFire), a block's lamps dying (blackout) and the
 * hazard lights (hazards) are looks: the views work them out from `down`,
 * `trips` and `alarms` here.
 *
 * Its own module, in the city's chunk with core/net/cityRules, never the boot's.
 */
import { CRUSH, outOf, type Fell } from '../earth/enforcerBody';
import { buried } from '../earth/scout';
import type { InvidKind } from '../earth/tremors';
import {
	CAR_ALARM,
	CAR_ALARM_SHARE,
	CarAlarms,
	hasCarAlarm,
	pickCarAlarm,
	QUIET
} from '../audio/carAlarm';
import type { AlarmState, Sounding } from '../audio/carAlarm';
import { propsOnHatch } from '../beacon/hatch';
import { stompGlass } from '../body/stomp';
import type { Box } from '../collision/proxy';
import { VERITECH } from '../combat/damage';
import type { CarCondition, MovedCar } from '../drive';
import { lightFuse, type Fuse } from '../drive/fuse';
import { FOE_LOOKS } from '../foes/pods';
import { footfallThudAt, landingThud } from '../guardian/view';
import type { Shot } from '../gun/gun';
import type { Vec3 } from '../math';
import type { BlasterShot } from '../onfoot/blaster';
import type { FootWorld } from '../onfoot/world';
import { machineBody } from '../playerMode';
import type { Run, RunRules, RunStep } from '../run';
import { carsOf, furnitureOf, postsOf } from '../world/city';
import { breakThroughStreet } from '../worldStep';
import { standingPosts } from './biome';
import { isTransformerPole } from './blackout';
import {
	BREAKABLES,
	breakKindOf,
	Breakables,
	crossing,
	distanceTo,
	isPanel,
	reachOf,
	WHOLE_STREET,
	type BreakCause,
	type BreakKind,
	type BreakState,
	type ByProp,
	type GoneWhy
} from './breakables';
import { massOf, slamOf, type Body } from './breakThrough';
import { CAR_BLAST, CarDamage, pickCarBlast, WHOLE_CARS, type DamageState } from './carBlast';
import { crushAt, pickShotCrush, type ShotCrush } from './crushPose';
import type { Placement } from './dressing';
import { shut } from './kits';
import { goodsPlacements } from './evacuationGoods';
import { pickBreakables, pickTreeFire } from './pick';
import type { CitySim } from './simCity';

/** A utility pole's transformer that popped (#1055): which, and when it began to fall. */
export interface Trip {
	readonly pole: number;
	readonly at: number;
}

/** The street this run (#2425): plain data by prop id, serialisable. */
export interface Street {
	/** What is broken, breaking, worn or gone. */
	readonly breaks: BreakState;
	/** What the parked cars have taken, and their fuses (#479, #1853). */
	readonly damage: DamageState<number>;
	/** The car alarms (#430). */
	readonly alarms: AlarmState<number>;
	/** The power cuts (#1055), in order. */
	readonly trips: readonly Trip[];
	/** When the beacon was planted whose strike's hatch had its props taken away (#1129, #3077); absent: none has. */
	readonly hatch?: number;
}

/** A street nothing has touched: a new run's, but for the cars the evacuation left on fire (`StreetSim.start`). */
export const WHOLE: Street = {
	breaks: WHOLE_STREET,
	damage: WHOLE_CARS,
	alarms: QUIET,
	trips: []
};

/** What the street did this step, for the eye and the ear. Each part absent for nothing. */
export interface StreetStep {
	/** Props that began to break, in order (#225). */
	readonly broke?: readonly { readonly id: number; readonly kind: BreakKind }[];
	/** Cars a round or a missile rang on (#479), once a hit. */
	readonly rang?: readonly number[];
	/** Where rounds struck cars (#890). */
	readonly sparks?: readonly Vec3[];
	/** Poles whose transformer popped (#1055). */
	readonly pops?: readonly number[];
	/** Cars that blew up (#479), where, and which Invid set each off (#3571), if any. */
	readonly blasts?: readonly { readonly id: number; readonly at: Vec3; readonly who?: InvidKind }[];
	/** Cars the player moved and left that were run over or stamped on (#2879), by their drive ids, where each stands. */
	readonly crushed?: readonly { readonly id: number; readonly at: Vec3 }[];
	/** Alarms finished off (#430): each one bleats. */
	readonly choked?: readonly Sounding<number>[];
	/** The speed the machine lost to what it ran over, m/s (#413): the jolt. */
	readonly lost?: number;
}

export interface StreetOptions {
	readonly lowPower: boolean;
	/** Shot trees fall and burn (#480); `?treefire=off` is false. */
	readonly treeFire?: boolean;
	/** Cars blow up under fire (#479); `?carblast=off` is false. */
	readonly blast?: boolean;
	/** Car alarms (#430); `?caralarm=off` is false. */
	readonly alarms?: boolean;
	/** The city's seed (#1327): with a car's prop id, whether it has an alarm. */
	readonly seed?: number;
	/** The share of cars with an alarm: CAR_ALARM_SHARE unless a test fits them all. */
	readonly alarmShare?: number;
	/** The world's `gone` (core/world World.gone): the boxes that have left it, kept in step by `stand`. */
	readonly gone?: Set<Placement>;
	/** The drivable cars (#810) in the order their ids count (core/drive `drivablePlacements`). */
	readonly drivable?: readonly Placement[];
	/** The foot world's boxes that break: each one's prop (core/world/city). */
	readonly posts?: ReadonlyMap<Box, Placement>;
	/** The cars standing on fire as the city loads (#2486, `carsOnFire`). */
	readonly alight?: readonly Placement[];
	/** `?shotcrush=` (#1335, capture only; `sim`): a stomp on the street on the run's first step. */
	readonly crush?: ShotCrush | null;
}

/** Shots one bolt of the saddle gun is to a barricade's piece (#4291); the hand blaster's is one. */
const SADDLE_COUNTS = 2;

/** Which run's record each world's `gone` stands at: two streets may share one world. */
const stoodAt = new WeakMap<Set<Placement>, ByProp<GoneWhy>>();

/** `list` as a field of the step, or nothing for an empty one. */
const said = <K extends string, T>(key: K, list: readonly T[]) =>
	(list.length ? { [key]: list } : {}) as { readonly [k in K]?: readonly T[] };

/** What dents a car by weight alone. Fire and blasts wear a left car's health down instead (core/run `movedStruck`). */
const CRUSHES: ReadonlySet<BreakCause> = new Set(['slam', 'scrape', 'stomp', 'landing']);

/** Feet come down hard: where, a metre over the soles, and how hard. */
export interface FootHit {
	readonly cause: 'landing' | 'stomp';
	readonly at: Vec3;
	readonly strength: number;
}

/** Each foe's heavy landing this step: what the props and the glass round its feet take. */
export function foeLandings(step: RunStep): FootHit[] {
	const out: FootHit[] = [];
	for (const e of step.events ?? []) {
		if (e.kind !== 'land') continue;
		const strength = stompGlass(e);
		const y = e.at.y - (FOE_LOOKS[e.who.model].stand ?? 0) + 1;
		if (strength > 0) out.push({ cause: 'landing', at: { ...e.at, y }, strength });
	}
	return out;
}

/** The machine's own landing or footfall this step, the same; null for none. */
export function ownFeet(step: RunStep, rules: RunRules): FootHit | null {
	const feet = step.guardian;
	const tuning = rules.guardian?.tuning;
	if (!feet || !tuning) return null;
	const landed = feet.landed === null ? null : landingThud(feet.landed, tuning);
	if (!landed && !feet.footfall) return null;
	const { craft, mode } = step.run;
	// Its own soles (#966 section 2.4): Battloid's are lower than Guardian's.
	const at = { ...craft.position, y: craft.position.y - machineBody(step.run, tuning).below + 1 };
	return landed
		? { cause: 'landing', at, strength: (landed.sound - 0.55) / 0.45 }
		: { cause: 'stomp', at, strength: footfallThudAt(mode?.stand ?? 0).sound };
}

/** How far round its middle a Scout takes a fence with it, and from its soles up (m). */
const SCOUT_BODY: Body = { reach: 1.1, below: 0.2, above: 3 };
/** An Enforcer's feet (#3426): as wide as it stands. */
const ENFORCER_BODY: Body = { reach: 3, below: 0.2, above: 8 };

/** The street's rules over one run's record at a time (`stand`). */
export class StreetSim {
	readonly breaks: Breakables;
	private readonly damage: CarDamage<number> | null;
	private readonly alarms: CarAlarms<number> | null;
	private readonly gone: Set<Placement>;
	/** Every new run's street (#2486): whole, but the cars left on fire wrecked and burning. */
	readonly start: Street;
	private trips = WHOLE.trips;
	private hatch: number | undefined;
	/** Every piece of the town's barricades (#3270, core/earth/debris). */
	private readonly pieces: readonly Placement[];
	/** The record it stands at. */
	private at: Street;
	/** The run's clock it stands at, ms. */
	private now = 0;
	/** The cars the player moved and left that still stand whole (#2879), this step only (`step`). */
	private left: { readonly id: number; readonly at: Placement }[] = [];
	/** Those of them crushed this step. */
	private crushed: { id: number; at: Vec3 }[] = [];

	constructor(
		/** Every prop of the street, by id. */
		readonly placements: readonly Placement[],
		private readonly options: StreetOptions
	) {
		const { lowPower, treeFire = true, blast = true, alarms = true, seed = 0 } = options;
		this.breaks = new Breakables(placements, { lowPower, treeFire });
		this.damage = blast ? new CarDamage<number>() : null;
		this.alarms = alarms
			? new CarAlarms<number>(
					lowPower,
					// Its battery went years ago (#2893).
					(id) =>
						!placements[id]?.left && hasCarAlarm(seed, id, options.alarmShare ?? CAR_ALARM_SHARE)
				)
			: null;
		this.gone = options.gone ?? new Set();
		this.pieces = placements.filter((p) => p.barricade);
		this.start = this.at = this.startWith(options.alight ?? []);
		this.breaks.state = this.start.breaks;
		if (this.damage) this.damage.state = this.start.damage;
	}

	/**
	 * The street with `alight` on fire at the run's clock 0 (#2486): what a car the
	 * guns emptied is (`tick`, 'ignite'), its settle already over and nothing to hear.
	 */
	private startWith(alight: readonly Placement[]): Street {
		if (!alight.length) return WHOLE;
		const { breaks } = this;
		for (const p of alight) breaks.knock(p, p, -BREAKABLES.car.durMs[1]);
		// Said long ago, and drawn apart from the run's own falls: those stay as they were.
		const { down } = breaks.state;
		const ids = alight.map((p) => breaks.idOf(p));
		return {
			...WHOLE,
			breaks: { ...WHOLE.breaks, down },
			damage: this.damage
				? {
						...WHOLE.damage,
						taken: Object.fromEntries(ids.map((id) => [id, CAR_BLAST.hp])),
						fuses: ids.map((key) => ({ key, fuse: lightFuse(0) }))
					}
				: WHOLE.damage
		};
	}

	/** Stands the street, and the world's boxes, as a run left them at `clock`; undefined: as a run starts. */
	stand(street: Street | undefined, clock: number): void {
		this.now = clock;
		this.at = street ?? this.start;
		const { breaks, damage, alarms, trips, hatch } = this.at;
		this.breaks.state = breaks;
		if (this.damage) this.damage.state = damage;
		if (this.alarms) this.alarms.state = alarms;
		this.trips = trips;
		this.hatch = hatch;
		this.clearWorld();
	}

	/** The world's `gone` as this record has it: the one mirror of it, every ray's and contact's. */
	private clearWorld(): void {
		const { gone } = this.breaks.state;
		if (stoodAt.get(this.gone) === gone) return;
		this.gone.clear();
		for (const id of Object.keys(gone)) this.gone.add(this.placements[Number(id)]!);
		stoodAt.set(this.gone, gone);
	}

	/** The record as it stands: the same one while nothing on the street has changed. */
	get state(): Street {
		const breaks = this.breaks.state;
		const damage = this.damage?.state ?? WHOLE.damage;
		const alarms = this.alarms?.state ?? WHOLE.alarms;
		const was = this.at;
		if (
			breaks === was.breaks &&
			damage === was.damage &&
			alarms === was.alarms &&
			this.trips === was.trips &&
			this.hatch === was.hatch
		)
			return was;
		return (this.at = {
			breaks,
			damage,
			alarms,
			trips: this.trips,
			...(this.hatch === undefined ? {} : { hatch: this.hatch })
		});
	}

	/** Something hit near the street: breaks the props in reach, rippling out from `delayMs` on. How many it set going. */
	hit(cause: BreakCause, at: Vec3, strength = 1, delayMs = 0, weight = 1, who?: InvidKind): number {
		const due = this.now + delayMs;
		// A dented car this lands on, its alarm going: finished off (#430).
		if (this.alarms?.sounding)
			for (const p of this.breaks.brokenCarsNear(at, CAR_ALARM.finishReach[cause]))
				this.alarms.strike(this.breaks.idOf(p), due);
		// A missile on a car hurts it (#479); the dumbfire's blast blows it.
		const [reach, harm] =
			cause === 'missile'
				? [CAR_BLAST.missileReach, CAR_BLAST.missileDamage * weight]
				: cause === 'dumbfire'
					? [CAR_BLAST.dumbfireReach, CAR_BLAST.hp]
					: [0, 0];
		if (this.damage && reach)
			for (const p of this.breaks.carsNear(at, reach))
				this.damage.shoot(this.breaks.idOf(p), due, harm, undefined, who);
		if (CRUSHES.has(cause)) {
			const own = reachOf('car', cause, strength);
			this.crush((car) => distanceTo(car, at) <= own);
		}
		return this.breaks.hit(cause, at, this.now, strength, delayMs);
	}

	/**
	 * A round going from `from` to `to`, landing `delayMs` on (#479): the first
	 * car on its line takes `weight` of a round (the Veritech's, #638: 1/8).
	 */
	shoot(from: Vec3, to: Vec3, delayMs = 0, weight = 1, who?: InvidKind): void {
		if (!this.damage) return;
		const car = this.breaks.carOnLine(from, to, CAR_BLAST.pad);
		if (!car) return;
		// It lands on the car a share of the way along its flight.
		const t = car.t;
		this.damage.shoot(
			this.breaks.idOf(car.placement),
			this.now + delayMs * t,
			weight,
			{
				x: from.x + (to.x - from.x) * t,
				y: from.y + (to.y - from.y) * t,
				z: from.z + (to.z - from.z) * t
			},
			who
		);
	}

	/**
	 * Rounds fired from `from` (#480): each that strikes a standing tree on its
	 * way lands on the tree instead (`tree`), and wears it down; enough, and it
	 * falls away from the gun, burning. The rest pass unchanged. `close`: `Breakables.shoot`.
	 */
	shootTrees(from: Vec3, shots: readonly Shot[], close = false): readonly Shot[] {
		let out: Shot[] | null = null;
		shots.forEach((shot, i) => {
			if (shot.lands === 'target') return;
			const strike = this.breaks.shoot(from, shot.to, this.now, shot.travelMs, close);
			if (!strike) return;
			out ??= [...shots];
			out[i] = {
				to: strike.at,
				travelMs: shot.travelMs * strike.t,
				lands: 'world',
				tree: true
			};
		});
		return out ?? shots;
	}

	/**
	 * A mover's `body` going from `from` to `to` (#413): knocks over every whole
	 * prop it runs into, and dents every car the player left in its way (#2879).
	 * Their masses (kg).
	 */
	through(from: Vec3, to: Vec3, body: Body): number[] {
		// Walked or flown back onto a dented car whose alarm is going (#430).
		if (this.alarms?.sounding)
			for (const p of this.breaks.crossed(from, to, body, true))
				this.alarms.strike(this.breaks.idOf(p), this.now);
		const masses: number[] = [];
		for (const p of this.breaks.crossed(from, to, body))
			if (this.breaks.knock(p, from, this.now)) masses.push(massOf(p.item, p.scale));
		for (const car of this.crush((p) => crossing(p, from, to, body) !== null))
			masses.push(massOf(car.item, car.scale));
		return masses;
	}

	/**
	 * Dents each car the player moved and left (#2879) that `under` picks: they
	 * are the run's own records, off the street's list (`clearMoved`), and are
	 * run over by the same rules where they stand. The cars it dented.
	 */
	private crush(under: (car: Placement, id: number) => boolean): Placement[] {
		const hit = this.left.filter(({ at, id }) => under(at, id));
		if (!hit.length) return [];
		this.left = this.left.filter((c) => !hit.includes(c));
		for (const { id, at } of hit) this.crushed.push({ id, at: { x: at.x, y: at.y, z: at.z } });
		return hit.map(({ at }) => at);
	}

	/**
	 * The cars of `run` a machine or a foe can run over where they were left
	 * (#2879), each as the prop it is drawn as, there. Not one dented already,
	 * one somebody is in, nor one in a Battloid's hands or in the air (#2356).
	 */
	private standingLeft(run: Run): { id: number; at: Placement }[] {
		const { drivable = [] } = this.options;
		const out: { id: number; at: Placement }[] = [];
		for (const c of run.cars ?? []) {
			const p = drivable[c.id];
			if (!p || c.dead || c.drivenBy !== undefined || c.id === run.drive?.id) continue;
			if (c.id === run.mode?.carry?.car || run.hurled?.some((h) => h.car === c.id)) continue;
			const item = c.doorOpen ? p.item : shut(p.item);
			out.push({ id: c.id, at: { ...p, item, x: c.x, y: c.y, z: c.z, yaw: c.heading } });
		}
		return out;
	}

	/** `run` with the cars crushed this step dented: they will not start again, as a parked one's (#1404). */
	private dented(run: Run): Run {
		if (!this.crushed.length || !run.cars) return run;
		const ids = new Set(this.crushed.map((c) => c.id));
		const cars = run.cars.map((c): MovedCar => (ids.has(c.id) ? { ...c, dead: true } : c));
		return { ...run, cars };
	}

	/**
	 * Takes props off the street, silently, whatever they are and whatever is
	 * left of them: those on the Destroid's hatch (#1129, #3077), and a car the
	 * player moved (#810), the run's own from then on. No fall, no blast, no
	 * alarm, no wreck counted. How many it took.
	 */
	clear(props: readonly Placement[]): number {
		const taken = props.filter((p) => !this.breaks.isCleared(p));
		if (!taken.length) return 0;
		this.breaks.clear(taken);
		for (const p of taken) {
			this.alarms?.silence(this.breaks.idOf(p));
			this.damage?.drop(this.breaks.idOf(p));
		}
		return taken.length;
	}

	/**
	 * The street on to `now`: the rounds and missiles due land on their cars, a
	 * fuse that has burnt down blows its car, and what is due to break does.
	 */
	tick(now: number): StreetStep {
		this.now = now;
		const rang: number[] = [];
		const sparks: Vec3[] = [];
		const blasts: { id: number; at: Vec3; who?: InvidKind }[] = [];
		const pops: number[] = [];
		for (const { key: id, kind, point, who } of this.damage?.frame(now) ?? []) {
			const p = this.placements[id]!;
			if (kind === 'blast') {
				// It goes, box and all, its alarm choked (#1044).
				this.alarms?.blow(id);
				this.breaks.blow(p);
				blasts.push({ id, at: { x: p.x, y: p.y + 1, z: p.z }, ...(who ? { who } : {}) });
				continue;
			}
			rang.push(id);
			if (point) sparks.push(point);
			// It dents once it has taken enough (#890), away from the hit; the round that empties
			// it (#1853) crumples it too, if it stood whole: it burns dented.
			if (kind === 'dent' || kind === 'ignite')
				this.breaks.knock(p, point ?? { x: p.x, y: p.y + 1, z: p.z }, now);
		}
		const broke = this.breaks.started(now).map(({ placement: p, kind }) => {
			const id = this.breaks.idOf(p);
			// A car's alarm starts as it crumples (#430).
			if (kind === 'car')
				this.alarms?.start(id, { x: p.x, y: p.y + CAR_ALARM.height * p.scale, z: p.z }, now);
			// A utility pole going over (#1055): its transformer pops, its street goes dark.
			if (isTransformerPole(p.item)) {
				pops.push(id);
				this.trips = [...this.trips, { pole: id, at: this.breaks.stateOf(p)!.at }];
			}
			return { id, kind };
		});
		this.alarms?.frame(now);
		this.breaks.stepHeaps(now);
		return {
			...said('broke', broke),
			...said('rang', rang),
			...said('sparks', sparks),
			...said('pops', pops),
			...said('blasts', blasts),
			...said('choked', this.alarms?.takeChoked() ?? [])
		};
	}

	/** Everything off the hatch the Destroid comes up through (#1129, #3077), once a strike. */
	private clearHatch(run: Run): void {
		const { strike, planted } = run.beacon ?? {};
		if (!strike?.cut || !planted || planted.clock === this.hatch) return;
		this.hatch = planted.clock;
		this.clear(propsOnHatch(this.placements, { at: strike.from, yaw: strike.cut.yaw }));
	}

	/** The cars the player moved (#810) are the run's own records now: off the street, and met where they stand (`standingLeft`). */
	private clearMoved(run: Run): void {
		const { drivable = [] } = this.options;
		const moved = [...(run.cars ?? []), ...(run.drive ? [run.drive] : [])]
			.map((c) => drivable[c.id])
			.filter((p) => p !== undefined);
		if (moved.length) this.clear(moved);
	}

	/** One fixed step (`stepStreet`). */
	step(was: Run, step: RunStep, rules: RunRules): RunStep {
		// As the step hands it on: a cutscene has put its cars' fuses back (#3202).
		const before = step.run.street;
		this.stand(before, was.clock);
		// Off the street before anything hits it: a car moved this step is met where it stands now.
		this.clearMoved(step.run);
		// ...and a gas pump that went up (#4019).
		const pumps = rules.pumps?.code.pumpsCleared(step, rules);
		if (pumps?.length) this.clear(pumps);
		this.left = this.standingLeft(step.run);
		this.crushed = [];
		const { crush } = this.options;
		if (crush && was.clock === 0)
			this.hit('stomp', crushAt(crush, step.run.foot?.position ?? step.run.craft.position));
		const worn = this.armourShot(step);
		if (worn) step = { ...step, armour: { ...step.armour, shot: worn } };
		const shots = this.takeHits(step, rules);
		// Running over a car, tree, light or sign breaks it and slows, never stops (#413).
		const crossed = breakThroughStreet(was, step.run, rules, (from, to, body) =>
			this.through(from, to, body)
		);
		this.takeFire(step, rules);
		this.trample(was, step.run);
		this.clearHatch(crossed.run);
		const ticked = this.tick(step.run.clock);
		// A car's blast hits the street round it (#479): its neighbours dent, one that took fire may go.
		for (const b of ticked.blasts ?? [])
			this.hit('missile', b.at, CAR_BLAST.knockStrength, 0, 1, b.who);
		const run = this.dented(crossed.run);
		this.left = [];
		const event = {
			...ticked,
			...said('crushed', this.crushed),
			...(crossed.lost ? { lost: crossed.lost } : {})
		};
		this.clearWorld();
		const street = this.state;
		const same = street === before && run === step.run;
		return {
			...step,
			run: same ? step.run : { ...run, street },
			...(shots === step.gun?.shots || !step.gun || !shots ? {} : { gun: { ...step.gun, shots } }),
			...(Object.keys(event).length ? { street: event } : {})
		};
	}

	/** The Cyclone's round in armour as a tree stopped it (#3988), worn down as by the Veritech's. Undefined: none did. */
	private armourShot({ armour }: RunStep): BlasterShot | undefined {
		const shot = armour?.shot;
		if (!shot) return undefined;
		const stopped = this.shootTrees(shot.from, [shot], true)[0]!;
		return stopped === shot ? undefined : { ...stopped, from: shot.from };
	}

	/** The player's own hits on the street, before anyone runs over it. The rounds as the trees left them. */
	private takeHits(step: RunStep, rules: RunRules): readonly Shot[] | undefined {
		const { run } = step;
		// What a driven car broke running into it (#1343).
		for (const s of [...(step.drive?.step?.smashed ?? []), ...(step.bolted?.smashed ?? [])])
			this.hit('ram', s.at, s.strength);
		// A driven or moved car whose fuse burnt down (#1853) blows as a street car does.
		for (const { at, who } of step.carBlasts ?? [])
			this.hit('missile', { x: at.x, y: at.y + 1, z: at.z }, CAR_BLAST.knockStrength, 0, 1, who);
		const gun = step.gun;
		// From the muzzle, not the seat's eye the gun's line starts at: what stands between stops nothing.
		const from = gun?.muzzle ?? gun?.from;
		const shots = from && gun?.shots.length ? this.shootTrees(from, gun.shots) : gun?.shots;
		// The hand blaster (#2896): a crate goes, and nothing heavier.
		const hand = step.blaster?.shot;
		// The saddle gun's bolt is for clearing the way (#3270): concrete goes at one, so a gap opens in time.
		const counts = step.blaster?.saddle ? SADDLE_COUNTS : 1;
		if (hand?.lands === 'world')
			this.breaks.hit('blaster', hand.to, this.now, 1, hand.travelMs, counts);
		// The Cyclone's guns, in armour (#2915): as the Veritech's, on what stands in the street,
		// but its round breaks only the crate it lands on (#4291).
		const { shot: round, bursts } = step.armour ?? {};
		if (round?.lands === 'world') this.hit('armour', round.to, 1, round.travelMs, VERITECH.round);
		if (round && round.lands !== 'target')
			this.shoot(round.from, round.to, round.travelMs, VERITECH.round);
		for (const b of bursts ?? [])
			if (!b.onTarget) this.hit('missile', b.at, 1, 0, VERITECH.missile);
		if (run.foot) return shots;
		if (step.contact) {
			const { cause, strength } = slamOf(step.contact.impactSpeed);
			this.hit(cause, step.contact.point, strength);
		}
		if (run.boost) this.hit('burner', run.craft.position);
		// A thrown foe into a building's face (#2355).
		const wallHit = rules.guardian?.tuning.grapple?.wallHit ?? 1;
		for (const s of step.slammed ?? []) if (s.wall) this.hit('slam', s.wall, wallHit);
		for (const shot of shots ?? [])
			if (shot.lands === 'world') this.hit('round', shot.to, 1, shot.travelMs, VERITECH.round);
		// A car on a round's line takes it (#479); a round a tree stopped never reaches the car behind.
		if (from)
			for (const shot of shots ?? [])
				if (shot.lands !== 'target') this.shoot(from, shot.to, shot.travelMs, VERITECH.round);
		for (const burst of step.missiles?.bursts ?? [])
			if (burst.dumb) this.hit('dumbfire', burst.at);
			else if (!burst.onTarget) this.hit('missile', burst.at, 1, 0, VERITECH.missile);
		return shots;
	}

	/** An Invid Scout on its feet walks straight through a yard's fence (#2912), and over it goes; a Shock Trooper (#3425) goes by under it; an Enforcer (#3426) treads down whatever is in its way, lamps and cars and all. */
	private trample(was: Run, run: Run): void {
		for (const s of run.scouts ?? []) {
			const from = was.scouts?.find((o) => o.id === s.id)?.position;
			// An Enforcer's wreck treads on nothing more.
			if (s.enforcer && s.health.left <= 0) continue;
			if (!from || s.flight?.phase === 'air' || buried(s)) continue;
			const body = s.enforcer ? ENFORCER_BODY : SCOUT_BODY;
			for (const p of this.breaks.crossed(from, s.position, body))
				if (s.enforcer || isPanel(p.item)) this.breaks.knock(p, from, this.now);
			if (s.enforcer) this.crush((p) => crossing(p, from, s.position, body) !== null);
		}
	}

	/** What stands where a killed Enforcer came down (#4461, earth/enforcerCrush): cars, lamps and trees go down. Not a Cyclone somebody left or was thrown off, or they would have nothing to ride. */
	private flattened(body: Fell, rules: RunRules): void {
		const { long, legs, under: below, over: above } = CRUSH;
		const reach = legs.half;
		const [from, to] = [reach, long - reach].map((z) => outOf(body, { x: 0, y: 0, z })) as [
			Vec3,
			Vec3
		];
		const wide = { reach, below, above };
		const bike = (id: number) => {
			const car = rules.drive?.cars[id];
			return !!car && !!rules.drive?.tuning.classes[car.cls].bike;
		};
		for (const p of this.breaks.crossed(from, to, wide))
			this.breaks.knock(p, body.position, this.now);
		this.crush((p, id) => !bike(id) && crossing(p, from, to, wide) !== null);
	}

	/** The foes' feet and fire, the Destroid's rounds, and the machine's own feet. */
	private takeFire(step: RunStep, rules: RunRules): void {
		for (const { cause, at, strength } of foeLandings(step)) this.hit(cause, at, strength);
		for (const shot of step.intruderFire?.shots ?? []) {
			if (shot.kind === 'pulse' && shot.lands !== 'none')
				this.hit('round', shot.to, 1, shot.travelMs);
			// Its fire blows up cars as the player's does (#479).
			this.shoot(shot.from, shot.to, shot.travelMs);
		}
		for (const at of step.intruderFire?.blasts ?? []) this.hit('missile', at);
		for (const at of step.beacon?.landed ?? []) this.hit('dumbfire', at);
		for (const at of step.mines?.blew ?? []) this.hit('missile', at);
		for (const body of step.scouts?.heavy?.fell ?? []) this.flattened(body, rules);
		const feet = ownFeet(step, rules);
		if (feet) this.hit(feet.cause, feet.at, feet.strength);
	}

	/** Where the car alarms sound now (#430): what the learned minds hear. */
	readonly sounding = (): readonly Sounding<number>[] => this.alarms?.list() ?? [];

	/** What still stands of the barricades (#3270): what the Cyclone's saddle gun aims at. Null: this street has none to clear. */
	readonly barricades = (): readonly Placement[] | null =>
		this.pieces.length
			? this.pieces.filter((p) => !this.isDown(p) && !this.breaks.goneBy(p))
			: null;

	/** Whether a prop is down, or set going. */
	isDown(p: Placement): boolean {
		return this.breaks.isBroken(p);
	}

	/** Whether a car stands as it was parked: on the street, not dented, not burning. */
	isWhole(p: Placement): boolean {
		return !this.breaks.goneBy(p) && !this.isDown(p) && !this.isBurning(p);
	}

	/** Whether a car is burning, its fuse lit (#1853): nobody gets in. */
	isBurning(p: Placement): boolean {
		return !!this.damage?.isBurning(this.breaks.idOf(p));
	}

	/** What the street holds of drivable car `id` (#810), for the drive's rules. */
	readonly condition = (id: number): CarCondition => {
		const p = this.options.drivable?.[id];
		if (!p || this.breaks.goneBy(p)) return 'gone';
		if (this.isBurning(p)) return 'burning';
		return this.isDown(p) ? 'dented' : 'whole';
	};

	/** The fuse drivable car `id` burns on while it is the street's (#2880), for the car that rams it. */
	readonly fuse = (id: number): Fuse | undefined => {
		const p = this.options.drivable?.[id];
		return p && this.damage?.fuseOf(this.breaks.idOf(p));
	};

	/**
	 * `world` as the pilot meets it with the street as it stands (#412, #1044,
	 * #1210): a post knocked down, a car blown, a crate broken or anything
	 * taken off the street (#3077) leaves no box, and a fallen tree lies where
	 * it fell (#485).
	 */
	standing(world: FootWorld): FootWorld {
		return standingPosts(
			world,
			this.options.posts ?? new Map(),
			(p) => {
				if (this.breaks.goneBy(p)) return true;
				const kind = breakKindOf(p.item);
				return (kind === 'pole' || kind === 'tree') && this.isDown(p);
			},
			(x, z, reach) => this.breaks.lyingNear(x, z, reach, this.now)
		);
	}
}

/**
 * The street's props in `sim`, by id (#2425): the dressing, the jams' cars,
 * what the shops left out, and the checkpoints' pieces. The page draws these
 * very objects first, then what nothing breaks (the alleys', the lanterns).
 */
export function streetProps(sim: CitySim): readonly Placement[] {
	return [
		...sim.dressing,
		...sim.evacuation.cars,
		...goodsPlacements(sim.evacuation.things),
		...sim.checkpointPieces
	];
}

/** The evacuation's cars that stand on fire (#336): where a car's smoke rises, the car it rises from. */
export function carsOnFire({ smokes, cars }: CitySim['evacuation']): Placement[] {
	const burning = smokes.filter((s) => s.kind === 'car');
	return cars.filter((c) => burning.some((s) => s.x === c.x && s.z === c.z));
}

/** `sim`'s street, by the query's switches; null with `?breakables=off`. `drivable`: the cars the drive counts. */
export function cityStreet(
	sim: CitySim,
	search: string,
	lowPower: boolean,
	drivable: readonly Placement[]
): StreetSim | null {
	if (!pickBreakables(search)) return null;
	const { world } = sim;
	return new StreetSim(streetProps(sim), {
		lowPower,
		treeFire: pickTreeFire(search),
		blast: pickCarBlast(search),
		alarms: pickCarAlarm(search),
		seed: sim.seed,
		...(world.gone ? { gone: world.gone } : {}),
		drivable,
		alight: carsOnFire(sim.evacuation),
		posts: new Map([...postsOf(world), ...carsOf(world), ...furnitureOf(world)]),
		crush: pickShotCrush(search)
	});
}
