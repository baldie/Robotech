/**
 * A new run, as the server builds it (#835, the no-amends slice).
 *
 * Before this slice the page made every new run itself (`createRun` and the
 * capture poses staged on it: the boot, `reset()`, the arrival's handoff) and
 * the loopback sent the result whole as an `amend`, same thread only. Now the
 * page says how the run starts, as plain data (`RunStart`), and core builds it
 * with the rules it holds: `startRun` is the one place, run by the page and by
 * the server (the wire's `start` message, checked by `isRunStart`).
 *
 * The stages are the capture and test poses (`?at=doors`, `?at=song`,
 * `?spare=bay`, `?repairpose=`, `?beaconpose=`, `?trampose=`, and #1315's
 * `?shotfoes=`, `?shotpilot=`, `?shotdrive=`, #1398's `?shotholes=` and #1478's `?shotlift=`, #1616's `?shotstore=`, #1589's `?shotkills=` for `npm run shot`), applied in the
 * order the page lists them, each a no-op where the run cannot take it.
 */
import { beaconPose, type BeaconPoseKind } from '../beacon/pose';
import { CUT_SHOTS, type CutShot } from '../beacon/cutscene';
import { tramPose, type TramPoseKind } from '../city/tramPose';
import { placeFoes, SHOT_GRAB_MAX } from '../body/placeFoes';
import { isCarried, type Carried } from '../continue/continue';
import { stageHoles } from '../waves/raid';
import { placePilot } from '../onfoot/placePilot';
import { HEAL } from '../onfoot/pilotHealth';
import { heightAbove } from '../gear/gear';
import { bleedPose, type BleedStage } from '../earth/bleedPose';
import { isFallen, skyPose, type SkyStage } from '../earth/skyPose';
import { isOff, soldierPose, type SoldierStage } from '../earth/soldierPose';
import { isRoyalStage, royalPose, type RoyalStage } from '../earth/royalPose';
import { isTrooperOff, trooperPose, type TrooperStage } from '../earth/trooperPose';
import { enforcerPose, isEnforcerStage, type EnforcerStage } from '../earth/enforcerPose';
import { bunchPose, isAfoot, isBunch, isBunchLevel, type BunchStage } from '../earth/bunchPose';
import { isRegisStage, regisPose, type RegisStage } from '../earth/regisPose';
import { isSwarmStage, swarmPose, type SwarmStage } from '../earth/swarmPose';
import { peekPose, type PeekStage } from '../earth/peekPose';
import { isLastWreck, type LastWreck } from '../earth/lastWreck';
import { hangarPose, isHangarState, type HangarStage } from '../earth/alphaHangarPose';
import { isScrapStage, scrapPose, type ScrapStage } from '../earth/scrapPose';
import { repairPose, type RepairPoseKind } from '../depot/pose';
import { length, sub } from '../math';
import { lookRotation } from '../mission/sequencer';
import { liftPose } from '../spacy/pose';
import { createWallet, UPGRADES, type Levels } from '../economy/economy';
import { fillGun, type Meters } from '../meters/meters';
import { createWaves } from '../waves/waves';
import { hullMax } from '../death/death';
import { TIERS } from '../combat/damage';
import {
	createRun,
	deathTuningOf,
	raiseSpare,
	spareInHangar,
	stageSong,
	type Run,
	type RunRules
} from '../run';
import { furthestHangar } from '../spare/spare';
import { createLift } from '../spacy/lift';

/** Where a run starts (core/run `createRun`). */
export const START_FROM = ['title', 'deck', 'arrival', 'chase'] as const;
export type StartFrom = (typeof START_FROM)[number];

/** One capture or test pose staged on the new run. */
export type StartStage =
	/** `?at=song` (#761): Minmei's song's stage, every foe loose over the street. */
	| { readonly kind: 'song' }
	/** `?at=doors` (#594): the craft where the arrival ends, turned back to the way in. */
	| { readonly kind: 'doors' }
	/** `?spare=bay` (#451): the spare coming up at the bay ahead, the pilot watching from the street. */
	| { readonly kind: 'spare' }
	/** `?spare=deck` / `deckin` (#1774): the spare on a hangar's lowered deck, the pilot in the hall or aboard. */
	| { readonly kind: 'spareDeck'; readonly aboard: boolean }
	/** `?repairpose=` (#754, #920): parked, out, kit in hand; `out` the first depot's front for `rack`. */
	| {
			readonly kind: 'repair';
			readonly pose: RepairPoseKind;
			readonly out: { readonly x: number; readonly z: number } | null;
	  }
	/** `?beaconpose=` (#927, #1030): the beacon in hand or planted. */
	| {
			readonly kind: 'beacon';
			readonly pose: BeaconPoseKind;
			readonly fireIn: number;
			readonly shot: CutShot;
	  }
	/** `?trampose=` (#1016): in a train at the first station, or on its island. */
	| { readonly kind: 'tram'; readonly pose: TramPoseKind }
	/**
	 * `?shotfoes=` (#1315): pods on the street round the beacon or the craft;
	 * `?shotgrab=` (#2395): one pod `ahead` m in front of the craft, to grab.
	 */
	| { readonly kind: 'foes'; readonly count: number; readonly ahead?: number }
	/** `?shotholes=` (#1398): raid holes already blasted in the hold's walls, no foe through them. */
	| { readonly kind: 'holes'; readonly count: number }
	/** `?shotpilot=` (#1315): the pilot on foot at a spot, looking along `yaw`. */
	| {
			readonly kind: 'pilot';
			readonly at: { readonly x: number; readonly y: number; readonly z: number };
			readonly yaw: number;
	  }
	/**
	 * `?shotdrive=` (#810): the pilot in the drivable car nearest the craft,
	 * `dying` with nothing left in it, so its first step kills it; `hurt` (#1497)
	 * one hit in, or down to its last. `ahead` (#1510, `?shotdrive=ram`): the
	 * parked Guardian moved to stand across the car's way, a leg that many
	 * metres off its nose.
	 */
	| {
			readonly kind: 'drive';
			readonly dying: boolean;
			readonly hurt?: 'one' | 'last';
			readonly ahead?: number;
	  }
	/** `?shotgarage=on` (#2902): the Earth town's Cyclone about to blow where it stands, so a garage opens. */
	| { readonly kind: 'garage' }
	/** `?shottruck=N` (#2903): the pilot beside the Cyclone, its tank full and scrap on them, stopped behind the Earth town's truck N. */
	| { readonly kind: 'truck'; readonly truck: number }
	/** `?shotflower=N:<state>` (#3227): the pilot before the Earth town's Flower of Life N, torn `tornMs` ago; null for a ripe one. */
	| { readonly kind: 'flower'; readonly patch: number; readonly tornMs: number | null }
	/** `?shotscrap=<kind>[:<state>]` (#3438, earth/scrapPose). */
	| ScrapStage
	/** `?shothangar=<state>` (#4362, earth/alphaHangarPose). */
	| HangarStage
	/** `?shotpeek=<house>:<side>` (#3237): the Earth town's Scout just come to that side of that house, to peek in. */
	| PeekStage
	/** `?shotbleed=<x>:<z>:<yaw>` (#3236): the Earth town's Scouts one badly hurt there, and one dead beside it. */
	| BleedStage
	/** `?shotbunch=<n>` (#3417): on the Cyclone in the Earth town, `n` Scouts bunched ahead and coming. */
	| BunchStage
	/** `?shotsoldier=<m>` (#3424): on foot in the Earth town, a Soldier that far off with a few Scouts. */
	| SoldierStage
	/** `?shottrooper=<m>` (#3425): before a yard of the Earth town, a Shock Trooper that far off under it. */
	| TrooperStage
	/** `?shotenforcer=<m>` (#3426): in the Earth town's main street, an Enforcer that far down it. */
	| EnforcerStage
	/** `?shotroyal=<m>` (#3432): on foot in the Earth town, the pink Royal Command Battloid that far up the street. */
	| RoyalStage
	/** `?shotsky=<s>` (#3431): the wave an Earth run opens on, that many seconds on its way down out of the sky. */
	| SkyStage
	/** `?shotswarm=<scene>:<n>` (#3511): the Invid swarm comparison's own starts, `n` Scouts in one. */
	| SwarmStage
	/** `?shotregis=<kind>:<m>` (#3916): on foot in the Earth town, one Invid that far off with the Regis just come into it. */
	| RegisStage
	/** `?shotlift=` (#1478): on the U.N. Spacy hangar's lift, `deck` of the way down, riding on down. */
	| { readonly kind: 'lift'; readonly deck: number; readonly hangar?: number }
	/**
	 * `?shotwrecks=` (#1497): the `count` drivable cars nearest the craft, past
	 * the very nearest (the one `?shotdrive=` takes), left where they stand,
	 * in turn dead, on their last hit and one hit in.
	 */
	| { readonly kind: 'wrecks'; readonly count: number }
	/**
	 * `?shotstore=<seconds>[:<dolls>]` (#1616): the wave just cleared, the
	 * countdown `left` seconds from the next, `dolls` in the wallet. With the
	 * economy only.
	 */
	| {
			readonly kind: 'store';
			readonly left: number;
			readonly dolls: number;
			/** Upgrade levels bought (#1822): rate, capacity, damage, armour, each 0 to 3. */
			readonly levels?: readonly number[];
	  }
	/** `?shothull=N` (#1823): N hull hits already taken, short of the last; the shield full. */
	| { readonly kind: 'hull'; readonly hits: number }
	/** `?shothurt=<0..1>` (#4072): the Earth rider that much hurt, short of lost, as if this moment. */
	| { readonly kind: 'hurt'; readonly harm: number }
	/** `?shotkills=N` (#1589): N foes already brought down, each a grunt, for the score. */
	| { readonly kind: 'tally'; readonly kills: number }
	/**
	 * `?shotcarside=N` (#2356): a standing Battloid moved to face the drivable
	 * car nearest it, its pivot `ahead` m behind the car's middle, so a press
	 * of the Use lifts it.
	 */
	| { readonly kind: 'carside'; readonly ahead: number };

/**
 * `?shotstore=30:12[:2103]` (#1616, capture only; `sim`): the countdown's
 * seconds left, the Protoculture held, and (#1822) the upgrade levels bought,
 * a digit each for rate of fire, gun capacity, damage and armour plating.
 */
export function shotStore(
	search: string
): { left: number; dolls: number; levels?: readonly number[] } | null {
	const raw = new URLSearchParams(search).get('shotstore');
	if (!raw) return null;
	const [a, b, c] = raw.split(':');
	const left = Number(a);
	if (!Number.isFinite(left) || left < 0) return null;
	const n = Number(b);
	const dolls = Number.isInteger(n) && n >= 0 ? n : 0;
	const levels = c && /^[0-3]{4}$/.test(c) ? [...c].map(Number) : null;
	return levels ? { left, dolls, levels } : { left, dolls };
}

/** The store's moment (#1616): the wave cleared, the countdown running, dolls in hand, levels bought (#1822). */
function storePose(
	r: Run,
	rules: RunRules,
	left: number,
	dolls: number,
	levels: readonly number[] = []
): Run {
	const economy = rules.economy;
	if (!economy || !rules.waves) return r;
	const waves = r.waves ?? createWaves(rules.waves);
	const phaseMs = Math.max(0, economy.countdownMs - left * 1000);
	return {
		...r,
		lead: null,
		// A wave cleared: the arrival is long over (#1822: the gun is live in the countdown).
		arrival: r.arrival && { ...r.arrival, phase: 'flight' },
		waves: { ...waves, phase: 'quiet', phaseMs, escorts: [] },
		wallet: {
			...(r.wallet ?? createWallet()),
			dolls,
			levels: Object.fromEntries(UPGRADES.map((u, i) => [u, levels[i] ?? 0])) as Levels
		},
		// The capacity bought is the wallet's level alone (#1981); its ticks filled, as a buy fills them.
		...(r.meters && levels[1]
			? {
					meters: fillGun(
						r.meters,
						economy.capacityTicks * levels[1],
						economy.capacityTicks * levels[1]
					)
				}
			: {})
	};
}

/** `?shothull=N` (#1823, capture only; `sim`): hull hits already taken, 0 for none. */
export function shotHull(search: string): number {
	const n = Number(new URLSearchParams(search).get('shothull'));
	return Number.isInteger(n) && n > 0 ? n : 0;
}

/** The hull `hits` in (#1823), never its last: a damaged Veritech, still flying. */
function hullPose(r: Run, rules: RunRules, hits: number): Run {
	if (!rules.death) return r;
	// Armour plating (#1822) raises the hull's maximum: the plated rules, as the run reads them.
	const n = Math.max(0, Math.min(hits, hullMax(r.death, deathTuningOf(r, rules)!) - 1));
	return { ...r, death: { ...r.death, hits: n } };
}

/** `?shothurt=0.66` (#4072, capture only; `sim`): the share of their health the Earth rider has lost, 0 for none. */
export function shotHurt(search: string): number {
	const n = Number(new URLSearchParams(search).get('shothurt'));
	return Number.isFinite(n) && n > 0 ? n : 0;
}

/** The rider `harm` hurt (#4072), never lost, and only later mending. */
function hurtPose(r: Run, harm: number): Run {
	const damage = Math.min(0.99, Math.max(0, harm));
	return { ...r, pilotHurt: { damage, safeUntil: 0, healsAt: r.clock + HEAL.waitMs } };
}

/** `?shotkills=` at most (#1589). */
export const SHOT_KILLS_MAX = 999;

/** `?shotkills=N` (#1589, capture only; `sim`): foes already brought down, 0 for none. */
export function shotKills(search: string): number {
	const n = Number(new URLSearchParams(search).get('shotkills'));
	return Number.isInteger(n) && n > 0 ? Math.min(n, SHOT_KILLS_MAX) : 0;
}

/** `kills` grunts already down (#1589): the run over's score has something to count. */
function tallyPose(r: Run, kills: number): Run {
	if (!r.waves) return r;
	const n = Math.max(0, Math.min(Math.floor(kills), SHOT_KILLS_MAX));
	return { ...r, waves: { ...r.waves, kills: n, worth: n * TIERS.grunt } };
}

/** `?shotwrecks=` at most (#1497). */
export const SHOT_WRECKS_MAX = 12;

/** `?shotwrecks=N` (#1497, capture and perf only): how many hurt cars to stage, 0 for none. */
export function shotWrecks(search: string): number {
	const n = Number(new URLSearchParams(search).get('shotwrecks'));
	return Number.isInteger(n) && n > 0 ? Math.min(n, SHOT_WRECKS_MAX) : 0;
}

/** How a new run starts: plain data, on the wire as the `start` message. */
export interface RunStart {
	readonly from: StartFrom;
	/** The craft's speed at the start, m/s (the arrival's, through the breach). */
	readonly speed: number;
	/** The poses staged on it, in order. */
	readonly stages: readonly StartStage[];
	/**
	 * Its place in the rules' supply sequence (#1980): the run before it's
	 * `Run.draw` for a retry or a replay under the same rules. Absent: 0, the
	 * first run's.
	 */
	readonly draw?: number;
	/** The ammo carried in from the run before (#2611, `handoffStart`). Absent: the base bars. */
	readonly meters?: Meters;
	/** The score carried on from the level before (#2907, core/continue). Absent: none. */
	readonly carried?: Carried;
	/** The opening on Earth has been played this visit (#2913): the run starts where it ends. Absent: it plays, where there is one. */
	readonly opened?: true;
	/** What the run before left in the Earth town (#4018, earth/lastWreck). Absent: nothing. */
	readonly wreck?: LastWreck;
}

/**
 * The city's start as the space chase hands over (#2611, David on #2607): down
 * through the breach at the speed the craft crossed it, with the salvos and the
 * gun's charge it has left. A retry in the city starts at the base bars.
 */
export function handoffStart(from: Run): RunStart {
	return {
		from: 'arrival',
		speed: from.craft.speed,
		stages: [],
		...(from.meters ? { meters: from.meters } : {})
	};
}

/** The run `start` describes, under `rules`: the same build wherever it runs. */
export function startRun(rules: RunRules, start: RunStart): Run {
	let run = createRun(rules, start.from, start.speed, start.draw ?? 0, start.meters ?? null);
	const { carried } = start;
	if (carried && run.waves) {
		const { kills, worth, ms } = carried;
		run = { ...run, waves: { ...run.waves, kills, worth, beforeMs: ms } };
	}
	// The opening (#2913) keeps it for the waves in town.
	if (carried && run.opening) run = { ...run, opening: { ...run.opening, carried } };
	if (start.opened) run = rules.opening?.code.skipped(run, rules) ?? run;
	if (start.wreck) run = rules.scrap?.code.layWreck(run, rules, start.wreck) ?? run;
	for (const stage of start.stages) run = staged(run, rules, stage);
	return run;
}

function staged(r: Run, rules: RunRules, stage: StartStage): Run {
	switch (stage.kind) {
		case 'song':
			return stageSong(r, rules);
		case 'doors':
			return facingDoors(r, rules);
		case 'spare':
			return spareAhead(r, rules);
		case 'spareDeck':
			return spareOnDeck(r, rules, stage.aboard);
		case 'repair':
			return repairPose(r, rules, stage.pose, stage.out ?? undefined) || r;
		case 'beacon':
			return beaconPose(r, rules, stage.pose, stage.fireIn, stage.shot) || r;
		case 'tram':
			return tramPose(r, rules, stage.pose) || r;
		case 'foes':
			return placeFoes(r, rules, stage.count, stage.ahead);
		case 'holes':
			return stageHoles(r, rules.raid, rules.arrival, stage.count);
		case 'pilot':
			return placePilot(r, rules, stage.at, stage.yaw);
		case 'drive': {
			const seated = seatInCar(r, rules, stage.dying, stage.hurt);
			return stage.ahead !== undefined ? parkAcross(seated, rules, stage.ahead) : seated;
		}
		case 'garage':
			return bikeGoing(r, rules);
		case 'truck':
			return atTruckBack(r, rules, stage.truck);
		case 'scrap':
			return scrapPose(r, rules, stage);
		case 'hangar':
			return hangarPose(r, rules, stage);
		case 'flower':
			return atFlower(r, rules, stage.patch, stage.tornMs);
		case 'peek':
			return peekPose(r, rules, stage.house, stage.side);
		case 'bleed':
			return bleedPose(r, rules, stage);
		case 'bunch':
			return bunchPose(r, rules, stage);
		case 'soldier':
			return soldierPose(r, rules, stage);
		case 'trooper':
			return trooperPose(r, rules, stage);
		case 'enforcer':
			return enforcerPose(r, rules, stage);
		case 'royal':
			return royalPose(r, rules, stage);
		case 'sky':
			return skyPose(r, rules, stage);
		case 'swarm':
			return swarmPose(r, rules, stage);
		case 'regis':
			return regisPose(r, rules, stage);
		case 'lift':
			return liftPose(r, rules, stage.deck, stage.hangar);
		case 'wrecks':
			return hurtCars(r, rules, stage.count);
		case 'store':
			return storePose(r, rules, stage.left, stage.dolls, stage.levels);
		case 'hull':
			return hullPose(r, rules, stage.hits);
		case 'hurt':
			return hurtPose(r, stage.harm);
		case 'tally':
			return tallyPose(r, stage.kills);
		case 'carside':
			return carSide(r, rules, stage.ahead);
	}
}

/** The Cyclone stopped at the back of truck `k` (#2903), its tank full, and the pilot beside it, facing it. */
function atTruckBack(r: Run, rules: RunRules, k: number): Run {
	const kit = rules.trucks;
	const t = kit?.at[k];
	const id = rules.drive?.standing?.[0]?.id;
	if (!kit || !t || !r.cars || !r.tank) return r;
	const heading = t.yaw + Math.PI;
	const cars = r.cars.map((c) =>
		c.id === id ? { ...c, ...kit.code.truckTail(t, 3), heading } : c
	);
	const parked = {
		...r,
		cars,
		tank: { ...r.tank, level: r.tank.max },
		// ...with enough on them for all that is sold (#3438).
		...(r.scrap ? { scrap: { ...r.scrap, have: 20 } } : {})
	};
	const beside = { ...kit.code.truckTail(t, 3, 0.9), y: 0 };
	return placePilot(parked, rules, beside, t.yaw - Math.PI / 2);
}

/** The pilot a step off Flower of Life `k` (#3227), facing it, torn `tornMs` ago; null: ripe. */
function atFlower(r: Run, rules: RunRules, k: number, tornMs: number | null): Run {
	const patch = rules.flowers?.at[k];
	if (!patch || !r.flowers) return r;
	const torn = r.flowers.torn.map((was, i) =>
		i === k && tornMs !== null ? r.clock - tornMs : was
	);
	const run = { ...r, flowers: { torn } };
	return placePilot(run, rules, { x: patch.x, y: 0, z: patch.z - 2 }, 0);
}

/** The Cyclone burnt down where a run leaves it standing (#2902): its first step blows it. */
function bikeGoing(r: Run, rules: RunRules): Run {
	const id = rules.garages && rules.drive?.standing?.[0]?.id;
	const gone = { health: 0, dead: true, burning: { until: r.clock } };
	return id === undefined || !r.cars
		? r
		: { ...r, cars: r.cars.map((c) => (c.id === id ? { ...c, ...gone } : c)) };
}

/**
 * `count` drivable cars round the craft hurt (#1497, for `npm run shot` and
 * the perf bench): the nearest left alone for `?shotdrive=`, the next ones in
 * turn dead, on their last hit and one hit in, each where it was parked.
 */
function hurtCars(r: Run, rules: RunRules, count: number): Run {
	const kit = rules.drive;
	if (!kit) return r;
	const { x, z } = r.craft.position;
	const near = [...kit.cars]
		.sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z) || a.id - b.id)
		.slice(1, 1 + count);
	let cars = r.cars ?? [];
	near.forEach((car, i) => {
		const full = kit.tuning.classes[car.cls].health;
		const health = i % 3 === 0 ? 0 : i % 3 === 1 ? 1 : full - 1;
		cars = kit.code.withMoved(cars, {
			id: car.id,
			x: car.x,
			y: car.y,
			z: car.z,
			heading: car.heading,
			health,
			dead: health <= 0,
			// The dead one is a wreck already (#1853): blown, so no fuse lights on the first step.
			...(health <= 0 ? { blown: true as const } : {})
		});
	});
	return { ...r, cars };
}

/**
 * The pilot at the wheel of the drivable car nearest the craft (#810, for
 * `npm run shot`), the craft parked behind them as `?shotpilot=` parks it.
 * Dying: its health gone but not yet dead, so the first step's own drive
 * code kills it (the sputter, the coast, the dented look), as a crash would.
 */
function seatInCar(r: Run, rules: RunRules, dying: boolean, hurt?: 'one' | 'last'): Run {
	const kit = rules.drive;
	if (!kit || !rules.foot) return r;
	const { x, z } = r.craft.position;
	let car = kit.cars[0];
	for (const c of kit.cars)
		if (car && Math.hypot(c.x - x, c.z - z) < Math.hypot(car.x - x, car.z - z)) car = c;
	if (!car) return r;
	const out = placePilot(r, rules, { x: car.x, y: car.y, z: car.z }, car.heading);
	if (!out.foot) return r;
	const boarded = kit.code.boardCar({ car, runs: true }, out.cars, kit.tuning);
	// Hurt (#1497): one foe's round in, or every one but the last.
	const hits = hurt === 'one' ? 1 : hurt === 'last' ? Math.max(0, boarded.health - 1) : 0;
	const d = dying ? { ...boarded, health: 0 } : kit.code.hitCar(boarded, hits).drive;
	const pilot = kit.code.seatedPilot(
		{ ...out.foot, yaw: d.heading, facing: d.heading },
		d,
		kit.code.STILL,
		rules.foot.tuning
	);
	return { ...out, foot: pilot, footBefore: pilot, drive: d };
}

/**
 * The parked Guardian across the driven car's way (#1510, `?shotdrive=ram`,
 * for `npm run shot`): facing across the street, its near leg `ahead` m
 * off the car's nose on the car's line, its soles on the street there.
 */
function parkAcross(r: Run, rules: RunRules, ahead: number): Run {
	const g = rules.guardian;
	const d = r.drive;
	if (!g || !d) return r;
	const kit = rules.drive;
	const hd = kit?.cars[d.id]?.hd ?? 2;
	const nose = { x: Math.sin(d.heading), z: Math.cos(d.heading) };
	const right = { x: Math.cos(d.heading), z: -Math.sin(d.heading) };
	// The near shin (onfoot/shape GUARDIAN_PARTS) is 2.25 m to the machine's right and 0.5 m behind its pivot.
	const along = hd + ahead + 1.1 + 2.25;
	const x = d.x + nose.x * along + right.x * 0.5;
	const z = d.z + nose.z * along + right.z * 0.5;
	const drop = heightAbove(g.ground, { x, y: d.y + 40, z });
	if (!Number.isFinite(drop)) return r;
	const psi = d.heading + Math.PI / 2;
	const craft = {
		position: { x, y: d.y + 40 - drop + g.tuning.parkFootHeight, z },
		orientation: { x: 0, y: Math.sin(psi / 2), z: 0, w: Math.cos(psi / 2) },
		speed: 0
	};
	return { ...r, craft, craftBefore: craft };
}

/** `?shotcarside=N` (#2356, capture only; `sim`): metres from the Battloid's pivot to the car, 0 for none. */
export function shotCarSide(search: string): number {
	const n = Number(new URLSearchParams(search).get('shotcarside'));
	return Number.isFinite(n) && n > 0 ? Math.min(n, 20) : 0;
}

/**
 * A standing Battloid moved to face the drivable car nearest it (#2356, for
 * `npm run shot`): `ahead` m behind the car's middle, on the car's street,
 * looking at it across the car's width. Only a Battloid already stood up
 * (`?at=backtohull`); anything else is left as it is.
 */
function carSide(r: Run, rules: RunRules, ahead: number): Run {
	const g = rules.guardian;
	const kit = rules.drive;
	if (!g || !kit || r.mode?.form !== 'battloid') return r;
	const { x, z } = r.craft.position;
	let car = kit.cars[0];
	for (const c of kit.cars)
		if (car && Math.hypot(c.x - x, c.z - z) < Math.hypot(car.x - x, car.z - z)) car = c;
	if (!car) return r;
	// Across the car: from its right side, looking at it.
	const psi = car.heading - Math.PI / 2;
	const px = car.x - Math.sin(psi) * ahead;
	const pz = car.z - Math.cos(psi) * ahead;
	const drop = heightAbove(g.ground, { x: px, y: car.y + 40, z: pz });
	if (!Number.isFinite(drop)) return r;
	const craft = {
		...r.craft,
		position: { x: px, y: car.y + 40 - drop + g.tuning.battloid.footHeight, z: pz },
		orientation: { x: 0, y: Math.sin(psi / 2), z: 0, w: Math.cos(psi / 2) },
		speed: 0
	};
	return { ...r, craft, craftBefore: craft };
}

/** The craft turned back toward the arrival's hole (#594), where it stands. */
function facingDoors(r: Run, rules: RunRules): Run {
	const way = rules.arrival;
	if (!way) return r;
	const to = sub(way.hole, r.craft.position);
	const n = length(to) || 1;
	const craft = {
		...r.craft,
		orientation: lookRotation({ x: to.x / n, y: to.y / n, z: to.z / n })
	};
	return { ...r, craft, craftBefore: craft };
}

/**
 * The spare already coming up at the bay nearest ahead of the start, and the
 * pilot on foot 28 m down the street watching it (#451).
 */
function spareAhead(r: Run, rules: RunRules): Run {
	const spare = rules.spare;
	const g = rules.guardian;
	if (!spare || !g || !rules.foot || !r.mode || !r.hangar) return r;
	const ahead = { x: r.craft.position.x + 160, z: r.craft.position.z };
	let at: { x: number; y: number; z: number } | null = null;
	for (const b of spare.bays)
		if (
			b.x > ahead.x - 60 &&
			(!at || Math.hypot(b.x - ahead.x, b.z - ahead.z) < Math.hypot(at.x - ahead.x, at.z - ahead.z))
		)
			at = b;
	if (!at) return r;
	const pilot = rules.foot.code.createPilot({ x: at.x - 28, y: at.y, z: at.z + 6 }, Math.PI / 2);
	// As a lost machine's spare comes up (#451, #674), the doors opening in 4 s.
	const up = raiseSpare(r, at, r.clock + 4000, null, rules);
	return {
		...up,
		arrival: r.arrival && { ...r.arrival, phase: 'flight' },
		foot: pilot,
		footBefore: pilot
	};
}

/**
 * `?spare=deck` (#1774): the machine lost where it stands, the spare waiting on
 * the lowered deck of the hangar furthest from it (core/run spareInHangar),
 * the pilot on foot on the hall's floor 30 m in from the lift, facing it.
 * `aboard` (`?spare=deckin`): the pilot in it on the deck, ready to ride up.
 */
function spareOnDeck(r: Run, rules: RunRules, aboard: boolean): Run {
	const s = rules.spacy;
	if (!s?.hangars.length || !rules.spare || !rules.foot || !r.mode || !r.hangar) return r;
	const i = furthestHangar(s.hangars, r.craft.position);
	const h = i === null ? undefined : s.hangars[i];
	if (i === null || !h) return r;
	const up = spareInHangar(r, i, { ...r.craft.position }, rules);
	const spacy = { ...createLift(i), deck: 1, inside: true };
	const flight = { arrival: r.arrival && { ...r.arrival, phase: 'flight' as const } };
	if (aboard)
		return {
			...up,
			...flight,
			hangar: { ...up.hangar!, untouched: false },
			spacy,
			foot: null,
			footBefore: null
		};
	const [ox, oz] = h.out;
	const at = { x: up.craft.position.x - ox * 30, y: h.floor, z: up.craft.position.z - oz * 30 };
	const pilot = rules.foot.code.createPilot(at, Math.atan2(ox, oz));
	return { ...up, ...flight, spacy, foot: pilot, footBefore: pilot };
}

const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null;
const isFinite = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const isBar = (x: unknown): boolean =>
	isRecord(x) &&
	isFinite(x['level']) &&
	isFinite(x['max']) &&
	x['level'] >= 0 &&
	x['level'] <= x['max'];
const isFlag = (x: unknown): boolean => x === undefined || typeof x === 'boolean';
/** The ammo a start may carry in (#2611), checked at the wire. */
const isMeters = (x: unknown): x is Meters =>
	isRecord(x) &&
	isBar(x['missiles']) &&
	isBar(x['gun']) &&
	(x['bay'] === 'salvo' || x['bay'] === 'dumbfire') &&
	(x['gunIdleMs'] === null || isFinite(x['gunIdleMs'])) &&
	isFlag(x['gunLocked']) &&
	isFlag(x['gunHeld']);
const REPAIR: readonly unknown[] = ['craft', 'tape', 'rack', 'stereo'] satisfies RepairPoseKind[];
const BEACON: readonly unknown[] = [
	'carry',
	'walk',
	'strike',
	'street',
	'cut'
] satisfies BeaconPoseKind[];
const TRAM: readonly unknown[] = ['inside', 'outside'] satisfies TramPoseKind[];

function isStage(x: unknown): x is StartStage {
	if (!isRecord(x)) return false;
	switch (x['kind']) {
		case 'song':
		case 'doors':
		case 'spare':
		case 'garage':
			return true;
		case 'truck':
			return isFinite(x['truck']);
		case 'scrap':
			return isScrapStage(x);
		case 'hangar':
			return isHangarState(x['state']);
		case 'flower':
			return isFinite(x['patch']) && (x['tornMs'] === null || isFinite(x['tornMs']));
		case 'peek':
			return Number.isInteger(x['house']) && Number.isInteger(x['side']);
		case 'bleed':
			return isFinite(x['x']) && isFinite(x['z']) && isFinite(x['yaw']);
		case 'bunch':
			return (
				isBunch(x['count']) &&
				(x['level'] === undefined || isBunchLevel(x['level'])) &&
				(x['claw'] === undefined || x['claw'] === true) &&
				(x['afoot'] === undefined || isAfoot(x['afoot']))
			);
		case 'soldier':
			return isOff(x['off']);
		case 'trooper':
			return isTrooperOff(x['off']);
		case 'enforcer':
			return isEnforcerStage(x);
		case 'royal':
			return isRoyalStage(x);
		case 'sky':
			return isFallen(x['s']);
		case 'swarm':
			return isSwarmStage(x);
		case 'regis':
			return isRegisStage(x);
		case 'spareDeck':
			return typeof x['aboard'] === 'boolean';
		case 'repair': {
			const out = x['out'];
			return (
				REPAIR.includes(x['pose']) &&
				(out === null || (isRecord(out) && isFinite(out['x']) && isFinite(out['z'])))
			);
		}
		case 'beacon':
			return (
				BEACON.includes(x['pose']) &&
				isFinite(x['fireIn']) &&
				(CUT_SHOTS as readonly unknown[]).includes(x['shot'])
			);
		case 'tram':
			return TRAM.includes(x['pose']);
		case 'foes':
			return (
				isFinite(x['count']) &&
				Number.isInteger(x['count']) &&
				(x['ahead'] === undefined ||
					(isFinite(x['ahead']) && Math.abs(x['ahead'] as number) <= SHOT_GRAB_MAX))
			);
		case 'holes':
			return isFinite(x['count']) && Number.isInteger(x['count']);
		case 'drive':
			return (
				typeof x['dying'] === 'boolean' &&
				(x['hurt'] === undefined || x['hurt'] === 'one' || x['hurt'] === 'last') &&
				(x['ahead'] === undefined || isFinite(x['ahead']))
			);
		case 'lift':
			return isFinite(x['deck']) && (x['hangar'] === undefined || Number.isInteger(x['hangar']));
		case 'wrecks':
			return Number.isInteger(x['count']) && (x['count'] as number) >= 0;
		case 'hull':
			return Number.isInteger(x['hits']) && (x['hits'] as number) >= 0;
		case 'hurt':
			return isFinite(x['harm']) && (x['harm'] as number) >= 0;
		case 'tally':
			return Number.isInteger(x['kills']) && (x['kills'] as number) >= 0;
		case 'carside':
			return isFinite(x['ahead']) && (x['ahead'] as number) > 0;
		case 'store':
			return (
				isFinite(x['left']) &&
				Number.isInteger(x['dolls']) &&
				(x['dolls'] as number) >= 0 &&
				(x['levels'] === undefined ||
					(Array.isArray(x['levels']) &&
						x['levels'].length <= 4 &&
						x['levels'].every((k) => Number.isInteger(k) && k >= 0 && k <= 3)))
			);
		case 'pilot': {
			const at = x['at'];
			return (
				isRecord(at) &&
				isFinite(at['x']) &&
				isFinite(at['y']) &&
				isFinite(at['z']) &&
				isFinite(x['yaw'])
			);
		}
		default:
			return false;
	}
}

/** True when `x` is a run's start of the right shape, as it comes off the wire. */
export function isRunStart(x: unknown): x is RunStart {
	return (
		isRecord(x) &&
		(START_FROM as readonly unknown[]).includes(x['from']) &&
		isFinite(x['speed']) &&
		(x['draw'] === undefined || (Number.isInteger(x['draw']) && (x['draw'] as number) >= 0)) &&
		(x['meters'] === undefined || isMeters(x['meters'])) &&
		(x['carried'] === undefined || isCarried(x['carried'])) &&
		(x['opened'] === undefined || x['opened'] === true) &&
		(x['wreck'] === undefined || isLastWreck(x['wreck'])) &&
		Array.isArray(x['stages']) &&
		x['stages'].every(isStage)
	);
}
