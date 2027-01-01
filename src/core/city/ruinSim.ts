/**
 * The buildings that come down, in the run (#454, #2425; multiplayer spec
 * section 10, phase 4a item 3): what every building has taken, the falls, the
 * torn shopfronts and the protoculture the falls threw out, as plain records
 * by building id (`Run.ruins`), stepped on the fixed tick after the street
 * (core/city/street). The page draws and sounds what the step says
 * (`RunStep.ruins`) and decides nothing.
 *
 * - **What harms them** (`takeHits`) is read off the step: the player's rounds,
 *   missiles and slams at the Veritech's share, a thrown foe, the foes' rounds
 *   and shells, the Destroid's rounds (never on the roof the beacon stands on)
 *   and every car that blows.
 * - **The rules** of a building's harm, its stages and its fall stay in
 *   core/city/ruin, a shopfront's in reliefRuin, the rubble's protoculture in
 *   ruinContents.
 * - **One city, many runs.** A `RuinSim` is made once a city. `stand(run.ruins,
 *   run.clock)` puts the world's boxes, the insides and the rubble where that
 *   run has them, whatever run stood there before: `stepRun` does it first.
 * - **Every pilot meets the same fall** (`open`): the shell of a sinking
 *   building stands for whoever is outside it or riding its roof, and is not
 *   there for whoever is inside, who drops through its floors onto the pile.
 *   It is asked with their feet, so it holds for any number of them.
 *
 * Its own module, in the city's chunk with core/net/cityRules, never the boot's.
 */
import type { Box } from '../collision/proxy';
import { VERITECH } from '../combat/damage';
import type { Vec3 } from '../math';
import { topAt } from '../mind/world';
import { FELLS, INVID_HARM, type Rumble } from '../earth/houseHarm';
import type { InvidKind } from '../earth/tremors';
import type { FootSurroundings } from '../onfoot/exit';
import type { FootWorld } from '../onfoot/world';
import type { PlayerId } from '../players/id';
import type { Run, RunRules, RunStep } from '../run';
import type { CityWorld } from '../world/city';
import {
	buildingDownAt,
	fallenBox,
	fellHarms,
	fellOn,
	invidCrushed,
	ON_ROOF,
	withinPlan,
	type FallenBox
} from '../worldStep';
import { standingPosts } from './biome';
import { slamOf } from './breakThrough';
import { CAR_BLAST } from './carBlast';
import { isStore } from './depotStores';
import type { Placement } from './dressing';
import { GONE_Y } from './fittings';
import type { Pickup } from './protoculture';
import { shopfrontsOf } from './relief';
import { NO_TEARS, ReliefDamage, type TearState } from './reliefRuin';
import {
	ALL_STAND,
	footprintOf,
	heightOf,
	ownersOf,
	partBoxes,
	pickDepotFall,
	pickRuinFloor,
	pickRuins,
	restoreBoxes,
	RUIN,
	rubbleShape,
	ruinedWorld,
	Ruins,
	saveBoxes,
	sinkBoxes,
	sinkPose,
	terraceBoxes,
	type RubbleShape,
	type RuinCause,
	type RuinEvent,
	type RuinOptions,
	type RuinState,
	type SavedBox
} from './ruin';
import { ruinPickups, scatterPickups } from './ruinContents';
import { nearestBuilding, pickShotRuin, roundsTo, wallPoint, type ShotRuin } from './ruinPose';
import type { CitySim } from './simCity';
import type { InteriorStream } from './stream';
import { roofOrGroundUnder } from './surface';

/** The buildings this run (#2425): plain data by building id, serialisable. */
export interface Ruined {
	/** Each building's harm and its fall. */
	readonly buildings: RuinState;
	/** The shopfronts torn (#1291). */
	readonly tears: TearState;
	/** The protoculture the falls threw out onto the rubble (#531), taken or not. */
	readonly thrown: readonly Pickup[];
}

/** A city nothing has harmed: a new run's, which carries no record at all. */
const WHOLE: Ruined = { buildings: ALL_STAND, tears: NO_TEARS, thrown: [] };

/** What the buildings did this step, for the eye and the ear. Each part absent for nothing. */
export interface RuinStep {
	/** Every building's change of stage, its tremors and its fall, in order. */
	readonly events?: readonly RuinEvent[];
	/** Shopfronts torn (#1291), by their places among the city's (core/city/relief `shopfrontsOf`). */
	readonly torn?: readonly number[];
}

export interface RuinSimOptions extends RuinOptions {
	/** `?shotruin=` (#1315, capture only; `sim`): a building brought to a ruin stage on the run's first step. */
	readonly shot?: ShotRuin | null;
}

/** How a hit on the city lands, each part as `Ruins.hit` has it. */
interface Blow {
	readonly strength?: number;
	readonly delayMs?: number;
	readonly weight?: number;
	readonly spare?: number;
	readonly by?: PlayerId | null;
	readonly spares?: boolean;
}

/** Where a building's boxes stand now: how far down, and as they were. */
interface Sunk {
	readonly drop: number;
	readonly was: readonly SavedBox[];
}

/** Which buildings each world's boxes are down for: two sims may share one world. */
const sunkIn = new WeakMap<CityWorld, Map<number, Sunk>>();
/** Where each world's footbridges that are down stood, by bridge (#4221): shared as `sunkIn` is. */
const bridgesDown = new WeakMap<CityWorld, Map<number, ReadonlyMap<Box, Vec3>>>();
/** What each foot world's insides were last closed and wrecked for: two sims may share one too. */
const shutIn = new WeakMap<InteriorStream, { closed: Set<number>; wrecked: Set<number> }>();

/** The buildings' rules over one run's record at a time (`stand`). */
export class RuinSim {
	readonly ruins: Ruins;
	private readonly tears: ReliefDamage;
	private thrown: readonly Pickup[] = [];
	/** The record it stands at, and the run's clock there (s). */
	private at: Ruined = WHOLE;
	private now = 0;
	private readonly boxes: readonly Box[];
	/** The pilot's terraces up each pile, and the shells no longer there for anyone. */
	private readonly terraces = new Map<number, readonly Box[]>();
	private readonly shells = new Set<Box>();
	/** The insides that close as their building falls. */
	private readonly insides = new Set<InteriorStream>();
	/** Each footbridge's boxes and the buildings it joins (#4221). */
	private readonly bridges: readonly { boxes: readonly Box[]; joins: readonly number[] }[];
	private readonly shapes = new Map<number, { shape: RubbleShape; box: FallenBox }>();

	constructor(
		readonly sim: Pick<CitySim, 'layout' | 'world' | 'stores'>,
		private readonly options: RuinSimOptions = {}
	) {
		this.ruins = new Ruins(sim.layout, options);
		this.tears = new ReliefDamage(() => shopfrontsOf(sim.layout));
		this.boxes = sim.world.boxes.map((e) => e.box);
		const owners = ownersOf(sim.layout);
		this.bridges = sim.layout.bridges.map((b, i) => ({
			boxes: sim.world.boxes.filter((e) => e.bridge === i).map((e) => e.box),
			joins: owners.bridge(b)
		}));
	}

	/** Stands the city's boxes, insides and rubble as a run left them at `clock` (ms); undefined: whole. */
	stand(ruined: Ruined | undefined, clock: number): void {
		this.now = clock / 1000;
		this.at = ruined ?? WHOLE;
		this.ruins.state = this.at.buildings;
		this.tears.state = this.at.tears;
		this.thrown = this.at.thrown;
		this.place();
	}

	/** The record as it stands: the same one while nothing has changed. */
	get state(): Ruined {
		const { ruins, tears, thrown, at } = this;
		if (ruins.state === at.buildings && tears.state === at.tears && thrown === at.thrown) return at;
		return (this.at = { buildings: ruins.state, tears: tears.state, thrown });
	}

	/** A fallen building's pile, and its plan and roofs as it stood: read once. */
	private shapeOf(id: number) {
		let s = this.shapes.get(id);
		if (!s) {
			const { layout } = this.sim;
			this.shapes.set(id, (s = { shape: rubbleShape(layout, id), box: fallenBox(layout, id)! }));
		}
		return s;
	}

	/** How far down building `id` is, m: Infinity once it is rubble. */
	private dropOf(id: number): number {
		const t = this.ruins.sinking(id, this.now);
		if (t === null) return Infinity;
		const { layout } = this.sim;
		return sinkPose(t, heightOf(layout.buildings[id]!), this.shapeOf(id).shape.seed).drop;
	}

	/** The world where the record has it: every box, every inside, the rubble to walk on. */
	private place(): void {
		const down = this.ruins.fallenIds();
		this.sink(down);
		const { layout } = this.sim;
		for (const id of [...this.terraces.keys()]) if (!down.includes(id)) this.terraces.delete(id);
		for (const id of down)
			if (!this.terraces.has(id)) this.terraces.set(id, terraceBoxes(this.shapeOf(id).shape));
		// The shells of what is rubble: gone for everyone. A sinking one's is `open`'s.
		this.shells.clear();
		for (const id of down)
			if (this.ruins.state.hurt[id]!.settled)
				for (const b of partBoxes(layout, this.boxes, id)) this.shells.add(b);
		for (const s of this.insides) this.shut(s, down);
	}

	/** Every fallen building's boxes as far down as it is, and every other's back as they were (#581). */
	private sink(down: readonly number[]): void {
		const { world, layout } = this.sim;
		let sunk = sunkIn.get(world);
		if (!sunk) sunkIn.set(world, (sunk = new Map()));
		for (const [id, { was }] of sunk) {
			if (down.includes(id)) continue;
			restoreBoxes(was);
			sunk.delete(id);
		}
		for (const id of down) {
			const drop = this.dropOf(id);
			const last = sunk.get(id);
			if (last?.drop === drop) continue;
			// Up again, for a run further back in its fall: its roof as it was first.
			if (last && last.drop > drop) restoreBoxes(last.was);
			const was = last?.was ?? saveBoxes(layout, this.boxes, id);
			sinkBoxes(layout, this.boxes, id, this.shapeOf(id).shape, drop);
			sunk.set(id, { drop, was });
		}
		this.dropBridges(down);
		// Keep `world.fallen` in step with `down` (#3634) so sight, shelter and tactics drop ghost buildings.
		const { fallen } = world;
		if (fallen) {
			if (!down.length) {
				if (fallen.size) fallen.clear();
			} else {
				for (const id of fallen) if (!down.includes(id)) fallen.delete(id);
				for (const id of down) fallen.add(id);
			}
		}
	}

	/**
	 * The footbridges (#4221): out of the world from the moment a building at
	 * either end starts down, as their drawing goes, and back once both stand.
	 * On their own and not with a building's boxes: with both ends down, one
	 * standing again must not bring the bridge with it. Straight down, their plan
	 * kept, so every grid they are on by plan still finds them once they are back.
	 */
	private dropBridges(down: readonly number[]): void {
		const { world } = this.sim;
		let gone = bridgesDown.get(world);
		if (!gone) bridgesDown.set(world, (gone = new Map()));
		if (!down.length && !gone.size) return;
		for (const [i, { boxes, joins }] of this.bridges.entries()) {
			const was = gone.get(i);
			if (joins.some((id) => down.includes(id))) {
				if (was) continue;
				gone.set(i, new Map(boxes.map((b) => [b, b.center])));
				for (const b of boxes) b.center = { ...b.center, y: GONE_Y };
			} else if (was) {
				for (const [b, center] of was) b.center = center;
				gone.delete(i);
			}
		}
	}

	/** One foot world's insides: a fallen building's closed (#454), a badly hurt one's wrecked (#531). */
	private shut(insides: InteriorStream, down: readonly number[]): void {
		let last = shutIn.get(insides);
		if (!last) shutIn.set(insides, (last = { closed: new Set(), wrecked: new Set() }));
		const { hurt } = this.ruins.state;
		const wrecked = this.ruins.hurtIds().filter((id) => hurt[id]!.wound);
		const back = (was: ReadonlySet<number>, now: readonly number[]) =>
			[...was].some((id) => !now.includes(id));
		if (back(last.closed, down) || back(last.wrecked, wrecked)) {
			insides.reopen();
			last.closed.clear();
			last.wrecked.clear();
		}
		for (const id of wrecked) {
			if (last.wrecked.has(id)) continue;
			insides.wreck(id);
			last.wrecked.add(id);
		}
		for (const id of down) {
			if (last.closed.has(id)) continue;
			insides.close(id);
			last.closed.add(id);
		}
	}

	/** One fixed step: this step's hits land in their time, and every building moves on through its stages. */
	step(was: Run, step: RunStep, rules: RunRules): RunStep {
		// As the step has them: a cutscene has put their times back (#3987).
		this.stand(step.run.ruins, was.clock);
		if (this.options.shot && was.clock === 0) this.shoot(this.options.shot, step.run);
		this.takeHits(step, rules);
		this.now = step.run.clock / 1000;
		const events = this.ruins.step(this.now);
		const torn = this.tears.step(this.now);
		let run = step.run;
		for (const { kind, building } of events)
			if (kind === 'fall') {
				const by = this.ruins.felledBy(building);
				const { box } = this.shapeOf(building);
				run = invidCrushed(buildingDownAt(run, rules, building, box, by), rules, box);
			} else if (kind === 'settle') this.scatter(building, run, rules);
		// Down in another player's step of this tick (#3033): it is over this one's head too.
		if (run.others)
			for (const id of this.ruins.fellIn(was.clock / 1000, this.now))
				run = fellOn(run, rules, id, this.shapeOf(id).box, this.ruins.felledBy(id));
		this.place();
		run = this.carsDown(this.beaconDown(run), events, rules);
		const ruined = this.state;
		if (ruined !== WHOLE && ruined !== was.ruins) run = { ...run, ruins: ruined };
		const said: RuinStep = {
			...(events.length ? { events } : {}),
			...(torn.length ? { torn } : {})
		};
		const killed =
			!step.run.death.mia && !!run.death.mia && !!run.noMachine && !step.run.drive && !run.drive;
		if (run === step.run && !events.length && !torn.length) return step;
		return {
			...step,
			run,
			...(events.length || torn.length ? { ruins: said } : {}),
			...(killed ? { pilotDown: { blast: true } } : {})
		};
	}

	/**
	 * A planted beacon whose building has come down (#3078) goes with it, as any
	 * loose thing does (#2721): down on the sinking roof, then lying on the
	 * rubble, its strike on its way or spent. Straight down, so the strike's plan
	 * holds. Every other beacon stays exactly where it was set down. It is the
	 * world's: only the step that moves the world moves it (#3139), or a page's
	 * own guess would count each tick of the fall as its player's doing.
	 */
	private beaconDown(run: Run): Run {
		if (run.others?.worldMoved) return run;
		return this.lowered(run, this.ruins.state, this.now);
	}

	/**
	 * The cars on a building's decks go down with it (#3969): the garage's roof
	 * car, and any left up there. From here they only start to fall, whenever
	 * the deck has sunk from under them; they come down as any car does
	 * (drive/impact `slideCars`). The world's, as the beacon is. On the step it
	 * settles too: the pile is not the shell that sank.
	 */
	private carsDown(run: Run, events: readonly RuinEvent[], rules: RunRules): Run {
		const { drive, foot } = rules;
		if (!drive || !foot || run.others?.worldMoved) return run;
		const plans = this.ruins
			.fallenIds()
			.filter(
				(id) =>
					!this.ruins.state.hurt[id]!.settled ||
					events.some((e) => e.kind === 'settle' && e.building === id)
			)
			.map((id) => this.shapeOf(id).box);
		if (!plans.length) return run;
		const cars = drive.code.floorsGone(
			run.cars,
			drive.cars,
			drive.condition,
			({ x, z }) => plans.some((b) => x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1),
			(at) => this.open(foot.world, at),
			(id) =>
				id === run.drive?.id ||
				id === run.mode?.carry?.car ||
				!!run.hurled?.some((h) => h.car === id),
			drive.tuning,
			drive.fuse
		);
		return cars === run.cars || !cars ? run : { ...run, cars };
	}

	/**
	 * `run` with its planted beacon on its roof as far down as that is by the
	 * run's own record and clock, for a player's own page (#3169): the room's
	 * word of it is ticks old, and the page draws the fall at its own clock.
	 */
	beaconOn(run: Run): Run {
		return run.ruins ? this.lowered(run, run.ruins.buildings, run.clock / 1000) : run;
	}

	/** `run` with its planted beacon where its building's fall has it at `now` (s). */
	private lowered(run: Run, { hurt }: RuinState, now: number): Run {
		const b = run.beacon;
		if (!b?.planted || hurt[b.planted.building]?.fallAt === undefined) return run;
		const { at } = b.planted;
		const y = roofOrGroundUnder(this.sim.layout, at, (id) => {
			const fallAt = hurt[id]?.fallAt;
			return fallAt === undefined ? null : now - fallAt;
		});
		if (y >= at.y) return run;
		return { ...run, beacon: { ...b, planted: { ...b.planted, at: { ...at, y } } } };
	}

	/** A hit on the city at the step's start: on the buildings it reaches, and any shopfront. */
	private hit(
		cause: RuinCause,
		at: Vec3,
		{ strength = 1, delayMs = 0, weight = 1, spare = -1, by, spares }: Blow = {}
	) {
		this.ruins.hit(cause, at, this.now, strength, delayMs / 1000, weight, spare, by, spares);
		this.tears.hit(cause, at, this.now + delayMs / 1000);
	}

	/**
	 * Everything of the step that harms a building. The player's own rounds and
	 * missiles at their share of full damage (#638), the dumbfire whole. Foes'
	 * feet, a landing, the burner and a scrape harm none.
	 *
	 * In a world of several each says whose it is (#3033, `Ruins.hit`), so what
	 * a player brings down is told from what a foe or the barrage does.
	 */
	private takeHits(step: RunStep, rules: RunRules): void {
		const { run } = step;
		const by = run.you;
		const mine = by === undefined ? {} : { by };
		const foes = by === undefined ? {} : { by: null };
		const blew = { strength: CAR_BLAST.knockStrength };
		// A car set off by an Invid (#3571): harms a house as that Invid, stopping short of the last leg unless it can fell.
		const carBlow = (who?: InvidKind): Blow =>
			who ? { ...blew, ...foes, ...(FELLS[who] ? {} : { spares: true }) } : blew;
		for (const { at, who } of step.carBlasts ?? [])
			this.hit('missile', { x: at.x, y: at.y + 1, z: at.z }, carBlow(who));
		// The Cyclone's guns, in armour (#2915): the Veritech's weights, from a smaller machine.
		const { shot, bursts } = step.armour ?? {};
		if (shot?.lands === 'world')
			this.hit('round', shot.to, { delayMs: shot.travelMs, weight: VERITECH.round, ...mine });
		for (const b of bursts ?? [])
			if (!b.onTarget) this.hit('missile', b.at, { weight: VERITECH.missile, ...mine });
		if (!run.foot) {
			if (step.contact) {
				const { cause, strength } = slamOf(step.contact.impactSpeed);
				if (cause === 'slam') this.hit(cause, step.contact.point, { strength, ...mine });
			}
			const wallHit = rules.guardian?.tuning.grapple?.wallHit ?? 1;
			for (const s of step.slammed ?? [])
				if (s.wall)
					this.hit('slam', s.wall, { strength: wallHit, ...mine, ...(s.by ? { by: s.by } : {}) });
			for (const shot of step.gun?.shots ?? [])
				if (shot.lands === 'world')
					this.hit('round', shot.to, { delayMs: shot.travelMs, weight: VERITECH.round, ...mine });
			for (const burst of step.missiles?.bursts ?? [])
				if (burst.dumb) this.hit('dumbfire', burst.at, mine);
				else if (!burst.onTarget)
					this.hit('missile', burst.at, { weight: VERITECH.missile, ...mine });
		}
		for (const shot of step.intruderFire?.shots ?? [])
			if (shot.kind === 'pulse' && shot.lands !== 'none')
				this.hit('round', shot.to, { delayMs: shot.travelMs, ...foes });
		for (const at of step.intruderFire?.blasts ?? []) this.hit('missile', at, foes);
		// The roof the beacon stands on never takes it (#927): the player's roof is safe.
		const roof = run.beacon?.planted?.building ?? -1;
		for (const at of step.beacon?.landed ?? []) this.hit('dumbfire', at, { spare: roof, ...foes });
		for (const at of step.mines?.blew ?? []) this.hit('missile', at);
		// A gas station's last pump (#4019) finishes it off: nobody's doing, so it spares nobody under it (#4345).
		for (const id of step.pumps?.fells ?? [])
			this.ruins.finish(id, this.now, step.mines!.blew!.at(-1)!, foes.by);
		for (const { at, who } of step.street?.blasts ?? []) this.hit('missile', at, carBlow(who));
		// The Invid's, by which of them it is (#3418).
		for (const { who, at, damage, spares } of step.invidHits ?? [])
			this.ruins.wear(at, damage, INVID_HARM.reach, this.now, FELLS[who] && !spares, foes.by);
	}

	/** `?shotruin=`: the rounds a gun would land on its wall, enough for the stage. */
	private shoot({ building, stage }: ShotRuin, run: Run): void {
		const { layout } = this.sim;
		const id =
			building === 'near'
				? nearestBuilding(layout, run.foot?.position ?? run.craft.position)
				: building;
		const at = wallPoint(layout, id);
		if (!at) return;
		// Past the last leg (#1632): it comes down at once, as the shot's clock expects.
		if (stage === 'rumbling' || stage === 'falling' || stage === 'rubble') this.ruins.waive(id);
		for (let n = roundsTo(this.ruins.health(id), stage); n > 0; n--) this.hit('round', at);
	}

	/** Some of its protoculture thrown onto the pile, the rest buried (#531). */
	private scatter(id: number, run: Run, rules: RunRules): void {
		const source = rules.pickups?.source;
		if (!source) return;
		const { layout } = this.sim;
		// Its window doll (#1619) among them, first: always thrown onto the pile.
		// With the Endless economy (#1822) every one, so a fall never burns the money supply.
		const own = ruinPickups(layout, id, source, new Set(run.collected));
		const out = scatterPickups(layout, id, this.shapeOf(id).shape, own, source.economy);
		if (out.length) this.thrown = [...this.thrown, ...out];
	}

	/** Whether building `id` has come down (or is on its way), in the run it stands at. */
	readonly fallen = (id: number): boolean => this.ruins.fallen(id);

	/** The buildings about to come down, in the run it stands at (#3418). */
	readonly rumbles = (): readonly Rumble[] =>
		this.ruins.hurtIds().flatMap((building) => {
			const s = this.ruins.rumbling(building, this.now);
			const plan = s === null ? null : footprintOf(this.sim.layout.buildings[building]!);
			return plan ? [{ building, plan, ms: s! * 1000 }] : [];
		});

	/**
	 * `world` as whoever has their feet at `feet` meets it: a building sinking
	 * round them has no shell, so they drop through its floors onto the pile. To
	 * someone outside it, or on its roof riding it down, its shell is there.
	 */
	open(world: FootSurroundings, feet: Vec3): FootSurroundings {
		const round = this.ruins
			.fallenIds()
			.filter((id) => !this.ruins.state.hurt[id]!.settled && this.isInside(id, feet));
		if (!round.length) return world;
		const { layout } = this.sim;
		const gone = new Set(round.flatMap((id) => partBoxes(layout, this.boxes, id)));
		return {
			near: (x, z, reach, y0, y1) => world.near(x, z, reach, y0, y1).filter((b) => !gone.has(b))
		};
	}

	/**
	 * Whether a pilot dropping at `at` falls with a building a teammate brought
	 * down round them (#3033): it harms them no more by the fall than on their head.
	 */
	softens(at: Vec3, who: PlayerId | undefined): boolean {
		return this.ruins.fellIn(this.now - RUIN.sinkS - 1, this.now).some((id) => {
			if (fellHarms(this.ruins.felledBy(id), who)) return false;
			const { x0, x1, z0, z1 } = this.shapeOf(id).box;
			return at.x >= x0 && at.x <= x1 && at.z >= z0 && at.z <= z1;
		});
	}

	/** Whether feet at `at` are inside sinking building `id`: under a roof of it where that is now. */
	private isInside(id: number, at: Vec3): boolean {
		const { shape, box } = this.shapeOf(id);
		const drop = this.dropOf(id);
		// As `sinkBoxes` leaves them: never lower than the pile a craft lands on.
		const least = shape.ground + shape.height * RUIN.craftShare;
		return (box.roofs ?? []).some(
			(r) =>
				withinPlan(r, at.x, at.z) && at.y < Math.max(least, topAt(r, at.x, at.z) - drop) - ON_ROOF
		);
	}

	/**
	 * `world` as the pilot meets it with the buildings as they stand (#454): a
	 * fallen depot's stores (#1213) gone with it, `street` on top (what the
	 * street broke), and the rubble to walk over in the place of its shell. Its
	 * insides close and wreck with the run from now on.
	 */
	standing(world: FootWorld, street: (world: FootWorld) => FootWorld = (w) => w): FootWorld {
		const { world: city, stores } = this.sim;
		const owner = new Map<Placement, number>(stores.map((p) => [p.placement, p.building]));
		const placed = new Map<Box, Placement>();
		for (const e of city.boxes)
			if (e.placement && isStore(e.placement.item)) placed.set(e.box, e.placement);
		const kept = placed.size
			? standingPosts(world, placed, (p) => this.fallen(owner.get(p) ?? -1))
			: world;
		this.insides.add(world.interiors);
		return ruinedWorld(street(kept), this.terraces, this.shells);
	}
}

/** `sim`'s buildings that come down, by the query's switches; null with `?buildings=off`. */
export function cityRuins(sim: CitySim, search: string): RuinSim | null {
	if (!pickRuins(search)) return null;
	return new RuinSim(sim, {
		// #1632: the last leg's floor and twice the toughness (`?ruinfloor=off`).
		floor: pickRuinFloor(search),
		// #1955: a depot never takes harm; `?depotfall=on` brings back #454's falling depots.
		depotFall: pickDepotFall(search),
		shot: pickShotRuin(search)
	});
}
