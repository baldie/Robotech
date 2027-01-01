// The run's part in the destructible city, on the fixed step (#813).
//
// The street's breakables are the run's own (#2425, core/city/street, which
// asks `breakThroughStreet` here what running over them costs), and so are the
// buildings that come down (core/city/ruinSim, which asks `buildingDownAt`
// what a fall does to a pilot under it). The glass (core/city/glassSim) breaks last.
import { buried } from './earth/scout';
import { breakThroughAll, INTRUDER_BODY, slowLead, type Body } from './city/breakThrough';
import { footprintOf } from './city/ruin';
import type { CityLayout, Part } from './city/layout';
import { topAt, type Solid } from './mind/world';
import type { Vec3 } from './math';
import { applyHit, buildingFell, type Run, type RunRules } from './run';
import { beside, HOUSE_FALL } from './earth/houseHarm';
import { CONTACT } from './world/contact';
import { foeModel } from './foes/pods';
import { engaged } from './waves/waves';
import { capsOf } from './playerMode';
import { SOLO, type PlayerId } from './players/id';
import { placeAt } from './place/place';
import { inSpacyPlace } from './city/spacyHangar';
import { liftLive } from './spacy/lift';

/** Knocks over every whole prop a body crosses going `from` to `to`; their masses (kg), in order. */
export type StreetThrough = (from: Vec3, to: Vec3, body: Body) => number[];

/** Whose body crossed the street this step: the player's machine, the intruder, a walking foe. */
export type Crosser = 'craft' | 'lead' | 'walker';

/** One body's path over the street this step, for the street's breakables to answer. */
export interface StreetCrossing {
	readonly who: Crosser;
	readonly from: Vec3;
	readonly to: Vec3;
	readonly body: Body;
}

/**
 * What the street's breakables knocked over, by whose path: the masses (kg)
 * the player's machine and the intruder ran through. A walker's are left out:
 * they cost it nothing.
 */
export interface StreetKnocked {
	readonly craft: readonly number[];
	readonly lead: readonly number[];
}

/**
 * Every body that meets the street's breakables going from `prev` to `now`,
 * in the order the street must be asked (a prop the machine knocks over is
 * not there for the intruder): the player's machine, the intruder, then each
 * walker whose legs break cars.
 */
export function streetCrossings(prev: Run, now: Run, rules: RunRules): StreetCrossing[] {
	const out: StreetCrossing[] = [];
	// The player's body against the street (#971 S5, core/playerMode): the
	// machine's in every form, its own legs' height (Battloid's are longer than
	// Guardian's, #966 §2.4); on foot none, cars being solid.
	const breaks = capsOf(now).breaks;
	if (breaks && !now.autopilot)
		out.push({
			who: 'craft',
			// Just got into, where there was none (#4473): it was where it stands, not where the run kept its place.
			from: (prev.noMachine ? now.craftBefore : prev.craft).position,
			to: now.craft.position,
			body: breaks(now, rules.guardian?.tuning ?? null)
		});
	// The foes crossed it in the step that moved them (#2429).
	if (now.others?.worldMoved) return out;
	// The intruder, at its one point of contact with the street: its lead-in.
	// Loose (#411) it roams 52 m up, over everything breakable, on its own route.
	if (now.lead && rules.lead && !now.lead.roam && !now.lead.drop && !now.waves?.index)
		out.push({ who: 'lead', from: now.lead.before, to: now.lead.position, body: INTRUDER_BODY });
	// Every foe whose row knocks cars over (#971 S3, core/world/contact CONTACT):
	// a walker's legs stride through the jams and leave them on their sides.
	// It loses no pace: a battle pod is three times a car's weight over.
	const table = rules.contact ?? CONTACT;
	for (const foe of [now.lead, ...(now.waves?.escorts ?? [])]) {
		if (!engaged(foe) || !foe.walker || foe.walker.hovering || foe.drop) continue;
		if (table[foeModel(foe, rules.pods)].car !== 'break') continue;
		out.push({
			who: 'walker',
			from: foe.before,
			to: foe.position,
			body: walkerLegs(foe.walker.stand)
		});
	}
	return out;
}

/**
 * What running over the street costs (#413, core/city/breakThrough): the
 * machine's speed for what it knocked over, the intruder's pace for its.
 * Never a stop. The same run back when nothing was knocked over.
 */
export function knockedThrough(now: Run, rules: RunRules, knocked: StreetKnocked): Run {
	let next = now;
	if (knocked.craft.length) {
		const speed = now.craft.speed;
		const kept = Math.sign(speed) * breakThroughAll(knocked.craft, Math.abs(speed));
		next = { ...next, craft: { ...now.craft, speed: kept } };
	}
	if (knocked.lead.length && now.lead && rules.lead)
		next = { ...next, lead: slowLead(now.lead, rules.lead, breakThroughAll(knocked.lead, 1)) };
	return next;
}

/** Asks the street about every crossing, in order; what the machine and the intruder knocked over. */
export function askStreet(
	crossings: readonly StreetCrossing[],
	through: StreetThrough
): StreetKnocked {
	const craft: number[] = [];
	const lead: number[] = [];
	for (const c of crossings) {
		const masses = through(c.from, c.to, c.body);
		if (c.who === 'craft') craft.push(...masses);
		else if (c.who === 'lead') lead.push(...masses);
	}
	return { craft, lead };
}

/**
 * Running over the street's breakables (#413): whatever the craft (in any
 * form) or the intruder runs into this step is knocked over, and costs it
 * speed by core/city/breakThrough. Never a stop. `lost` is the speed the
 * craft gave up (m/s), for the player's jolt.
 */
export function breakThroughStreet(
	prev: Run,
	now: Run,
	rules: RunRules,
	through: StreetThrough
): { run: Run; lost: number } {
	const run = knockedThrough(now, rules, askStreet(streetCrossings(prev, now, rules), through));
	return { run, lost: Math.abs(now.craft.speed - run.craft.speed) };
}

/** A walker's legs, its body `stand` over its soles (#971 S3). */
const walkerLegs = (stand: number) => ({ reach: 3, below: stand, above: 2 });

/** A fallen building's ground and roof, plain data. */
export interface FallenBox {
	readonly x0: number;
	readonly x1: number;
	readonly z0: number;
	readonly z1: number;
	/** The roof's height (m). */
	readonly top: number;
	/**
	 * Each part's plan and roof (#2059): a pilot is in the building only under
	 * the roof of a part they stand within, so one on a lower roof (a podium's
	 * terrace, a setback, a slanted roof's low edge) is on it, not in it.
	 * Absent: the old rule, anywhere in the footprint under `top`.
	 */
	readonly roofs?: readonly FallenRoof[];
}

/** One part of a fallen building: its plan and roof, plain data (#2059). */
export interface FallenRoof extends Solid {
	/** An upright cylinder (not `flush`): the ellipse in its rect. */
	readonly round?: true;
	/** A chamfered box: how much is cut off each corner. */
	readonly chamfer?: number;
}

const roofOf = (p: Part): FallenRoof => ({
	x0: p.x0,
	x1: p.x1,
	z0: p.z0,
	z1: p.z1,
	y0: p.y0,
	y1: p.y1,
	...(p.slope ? { slope: { side: p.slope.side, drop: p.slope.drop } } : {}),
	...(p.shape === 'cylinder' && !p.flush ? { round: true as const } : {}),
	...(p.shape === 'chamfer' && p.chamfer ? { chamfer: p.chamfer } : {})
});

/** Whether (x, z) is within roof `r`'s plan. */
export function withinPlan(r: FallenRoof, x: number, z: number): boolean {
	if (x < r.x0 || x > r.x1 || z < r.z0 || z > r.z1) return false;
	if (r.round) {
		const u = (2 * x - r.x0 - r.x1) / (r.x1 - r.x0);
		const v = (2 * z - r.z0 - r.z1) / (r.z1 - r.z0);
		return u * u + v * v <= 1;
	}
	if (r.chamfer) return Math.min(x - r.x0, r.x1 - x) + Math.min(z - r.z0, r.z1 - z) >= r.chamfer;
	return true;
}

/** Standing on a roof, a step's rounding is still on it (m). */
export const ON_ROOF = 0.05;

/** Whether the pilot at `at` is in the fallen building, under a roof of it. */
function underRoof(box: FallenBox, at: Vec3): boolean {
	if (at.x < box.x0 || at.x > box.x1 || at.z < box.z0 || at.z > box.z1) return false;
	if (!box.roofs) return at.y < box.top;
	return box.roofs.some((r) => withinPlan(r, at.x, at.z) && at.y < topAt(r, at.x, at.z) - ON_ROOF);
}

/** Building `building`'s footprint and roof in `layout`; null for no such building. */
export function fallenBox(layout: CityLayout, building: number): FallenBox | null {
	const b = layout.buildings[building];
	if (!b) return null;
	const f = footprintOf(b);
	return {
		x0: f.x0,
		x1: f.x1,
		z0: f.z0,
		z1: f.z1,
		top: Math.max(...b.parts.map((p) => p.y1)),
		roofs: b.parts.map(roofOf)
	};
}

/**
 * A building starts to come down (#454, #581): the pilot inside it under its
 * roof (#2059: the roof of the part they stand in) is killed, with Death on (David: the rumble was the chance to get
 * out), and what stood in it goes with it (core/run buildingFell: a depot's
 * rack, the stereo).
 */
export function buildingDown(run: Run, rules: RunRules, layout: CityLayout, building: number): Run {
	const box = fallenBox(layout, building);
	return box ? buildingDownAt(run, rules, building, box) : run;
}

/**
 * Whether soles at `at` are down in the U.N. Spacy hangar (#1771): sealed
 * from the shared world, so nothing falling in the street reaches them. From
 * the place lookup (#1763), the shaft counting while the deck is away from the
 * street; with no places on the run, from the hangar's own shape test.
 */
function sealedBelow(run: Run, rules: RunRules, at: Vec3): boolean {
	const hangars = rules.spacy?.hangars ?? [];
	const live = liftLive(hangars, run.spacy);
	if (rules.places) return placeAt(rules.places, at, live).kind === 'hangar';
	return hangars.some((h) => inSpacyPlace(h, at, live.deckDown && live.deckAt === h.building));
}

/**
 * Whether a building coming down harms player `who` under it (multiplayer spec
 * section 7.4, #3033): one that player `by` brought down harms only them, so no
 * friend; one a foe or the beacon's barrage did (nobody's) harms everybody.
 * A player alone has no name on their run, but a throw of theirs says SOLO (#3354).
 */
export function fellHarms(by: PlayerId | undefined, who: PlayerId | undefined): boolean {
	return by === undefined || by === (who ?? SOLO);
}

/**
 * What building `building` starting down, by `by`'s hand, does to this run's
 * pilot. One down in the hangar is sealed from it (#1771): the hall and the
 * shaft lie under the street, whatever stands over them.
 */
export function fellOn(
	run: Run,
	rules: RunRules,
	building: number,
	box: FallenBox,
	by?: PlayerId
): Run {
	const pilot = run.foot?.position;
	if (!pilot || !rules.death || !fellHarms(by, run.you)) return run;
	if (sealedBelow(run, rules, pilot) || !underRoof(box, pilot)) return run;
	return applyHit(run, { victim: { kind: 'pilot' }, damage: 1, through: true, building }, rules)
		.run;
}

/** `buildingDown` with the building's box already read from the layout, and who brought it down. */
export function buildingDownAt(
	run: Run,
	rules: RunRules,
	building: number,
	box: FallenBox,
	by?: PlayerId
): Run {
	return buildingFell(fellOn(run, rules, building, box, by), rules, building);
}

/** A house starting to come down on the Invid in it, on it or right against it: they go with it. One in the air is clear, and one under the ground (#3425). */
export function invidCrushed(run: Run, rules: RunRules, box: FallenBox): Run {
	for (const s of run.scouts ?? []) {
		if (s.health.left <= 0 || s.flight?.phase === 'air' || buried(s)) continue;
		if (!beside(box, s.position, HOUSE_FALL.near)) continue;
		const hit = { victim: { kind: 'scout', id: s.id }, damage: s.health.max } as const;
		run = applyHit(run, hit, rules).run;
	}
	return run;
}
