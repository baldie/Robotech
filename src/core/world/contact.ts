import type { Biome } from '../city/pick';
import { mouthFootprints, overTunnel, TUNNEL, type Tunnel } from '../city/tunnel';
import { collideCraft, RAM } from '../collision/ram';
import { FIGHTER_SHAPE } from '../collision/fighterShape';
import type { Box } from '../collision/proxy';
import { cutTop } from '../collision/cuts';
import { box, localTop } from '../collision/proxy';
import { FOE_BODIES, type BodyPart } from '../foes/bodies';
import type { FoeModelId } from '../foes/pods';
import { STEP_MS } from '../loop';
import { add, dot, rotateVector, scale, sub, type Quat, type Vec3 } from '../math';
import { BATTLOID_PARTS, expandParts, GUARDIAN_PARTS, type Part } from '../onfoot/shape';
import { pushClear } from '../onfoot/pilot';
import { LAYER } from './layers';
import { boxesNear, type Occluders } from './occlusion';
import { boxesOfMovers, NO_MOVERS, type MoverFrame } from './movers';
import { SUPPLY_PARTS, supplyBody, type SupplyBody } from './pickups';
import { SUPPLY_KINDS } from '../meters/supplies';

/**
 * One contact step (#971 S3, the audit #965 steps 3 to 6). Every moving body
 * of the run is one of `BODY_KINDS`, and what happens when two of them meet,
 * or one meets the world, is one cell of `CONTACT`. Both are exhaustive
 * `Record`s: a new foe model, form or mover is a compile error until it has
 * a row, and the tests (contact.test, contact.sweep.test) then hold every
 * pair in every biome to its cell.
 *
 * `resolve(bodies, world)` runs once per fixed step, after everything has
 * moved and before anything fires: it pushes the bodies that stand in the
 * world out of it and onto its floor, then pushes every pair that meets apart
 * (split by mass), and says what touched what (`ContactEvent`), for damage
 * (run.ts, through `applyHit`) and for the effects.
 *
 * Before this each pair had its own code, or none: the graze for the
 * Veritech, `pushClear` for the pilot, the ram in space only, #953's one-way
 * push of the pilot and the walking forms, and nothing at all for a foe. The
 * old paths that still do a pair's work are named in its cell (`own`), so
 * nothing meets anything without the table saying how.
 *
 * `?contact=off` is the kill switch: `LEGACY_CONTACT`, the pairs as they met
 * before (#953's one-way pushes, the ram in space), through the same step.
 *
 * Engine-free. Masses, reaches and pushes are pacing guesses (Taste.md).
 */

/** Every moving body of the game. */
export type BodyKind =
	/** The Veritech flown as a Fighter (and a Guardian or Battloid in the air, mid-change). */
	| 'fighter'
	/** The Veritech in Guardian, flown or walking. */
	| 'guardian'
	/** The Veritech in Battloid. */
	| 'battloid'
	/** The Veritech with nobody in it: parked in its form, on its wheels or on a spare's lift. */
	| 'parked'
	/** The pilot on foot (#222). */
	| 'pilot'
	/**
	 * The pilot riding the tram (#932, onfoot/tram): carried in a car along the
	 * beam, so it meets what the car meets and never gives way, as the train does not.
	 */
	| 'rider'
	/** The space intruder of the chase (#226): flies the mission's path. */
	| 'spaceIntruder'
	/** An abandoned car (#322, #336): a world box until something knocks it over. */
	| 'car'
	/** Every city foe, by the model it wears (core/foes/pods). */
	| FoeModelId
	/** A supply lying in the city (#443, #987), by its kind (core/world/pickups). */
	| SupplyBody;

/** Where a body's parts are measured from. */
export type Base =
	/** Its soles: a walker's, the pilot's, a parked machine's. y in its parts is up from them. */
	| 'soles'
	/** Its position: a flier's middle. */
	| 'centre';

/** One kind of body: how heavy, where it can be, and its shape. */
export interface BodySpec {
	/** kg. Infinity: it never gives way (a parked machine on its brakes and planted legs). */
	readonly mass: number;
	/** The biomes it can be in. */
	readonly biomes: readonly Biome[];
	readonly base: Base;
	/**
	 * Its boxes in its own upright frame (x its right, y up from its base, z
	 * its front): what other bodies meet. The run builds a walking machine's
	 * from its stance instead (onfoot/shape machineSolids, the same parts scaled).
	 */
	readonly parts: readonly BodyPart[];
	/**
	 * Its reach against the world, as a cylinder: on plan, and the band up
	 * from its base (metres) that walls stop. Below the band it steps up.
	 */
	readonly wall: { readonly radius: number; readonly from: number; readonly to: number };
	/** Met as one swept ball this big where a ram is (#903): the space chase at speed. */
	readonly ball: number;
}

/** A shape fitted as balls (#721), as boxes round each ball. */
function ballParts(shape: typeof FIGHTER_SHAPE): BodyPart[] {
	return shape.map((b) => ({ center: b.at, half: { x: b.radius, y: b.radius, z: b.radius } }));
}

/** onfoot/shape's parts (#523), as boxes on the soles at their own pivot. */
function partsOf(parts: readonly Part[]): BodyPart[] {
	return expandParts(parts).map((p) => ({
		center: { x: (p.x[0] + p.x[1]) / 2, y: (p.y[0] + p.y[1]) / 2, z: (p.z[0] + p.z[1]) / 2 },
		half: { x: (p.x[1] - p.x[0]) / 2, y: (p.y[1] - p.y[0]) / 2, z: (p.z[1] - p.z[0]) / 2 }
	}));
}

const BOTH: readonly Biome[] = ['space', 'city', 'earth'];
/** Where there are streets: Macross City and the Earth town (#2889). */
const CITY: readonly Biome[] = ['city', 'earth'];
const SPACE: readonly Biome[] = ['space'];

/**
 * Every body (#971 S3). Its shape is the one the game already had for it,
 * lifted here: the fighter's #721 balls, the walking forms' #523 parts, the
 * foes' #953 boxes (core/foes/bodies), the ram's sphere for the space
 * intruder (collision/ram). Masses: the VF-1 13.25 t (Macross Compendium),
 * the Regult 37 t and the Queadluun-Rau 32.5 t (Canon.md); the Glaug's and
 * the pilot's are guesses.
 */
export const BODY_KINDS: { readonly [K in BodyKind]: BodySpec } = {
	fighter: {
		mass: RAM.craftMass,
		biomes: BOTH,
		base: 'centre',
		parts: ballParts(FIGHTER_SHAPE),
		wall: { radius: 3, from: -1.5, to: 1.5 },
		ball: 7
	},
	guardian: {
		mass: RAM.craftMass,
		biomes: BOTH,
		base: 'soles',
		parts: partsOf(GUARDIAN_PARTS),
		wall: { radius: 3.5, from: 1, to: 10.5 },
		ball: 7
	},
	battloid: {
		mass: RAM.craftMass,
		biomes: BOTH,
		base: 'soles',
		parts: partsOf(BATTLOID_PARTS),
		wall: { radius: 3.5, from: 1, to: 14 },
		ball: 7
	},
	parked: {
		mass: Infinity,
		biomes: CITY,
		base: 'soles',
		parts: partsOf(GUARDIAN_PARTS),
		wall: { radius: 3.5, from: 1, to: 10.5 },
		ball: 7
	},
	pilot: {
		mass: 100,
		biomes: CITY,
		base: 'soles',
		parts: [{ center: { x: 0, y: 0.875, z: 0 }, half: { x: 0.3, y: 0.875, z: 0.3 } }],
		wall: { radius: 0.3, from: 0.45, to: 1.75 },
		ball: 0.5
	},
	rider: {
		mass: Infinity,
		biomes: CITY,
		base: 'soles',
		parts: [{ center: { x: 0, y: 0.875, z: 0 }, half: { x: 0.3, y: 0.875, z: 0.3 } }],
		wall: { radius: 0.3, from: 0.45, to: 1.75 },
		ball: 0.5
	},
	spaceIntruder: {
		mass: RAM.foeMass,
		biomes: SPACE,
		base: 'centre',
		parts: [{ center: { x: 0, y: 0, z: 0 }, half: { x: 5, y: 5, z: 5 } }],
		wall: { radius: RAM.foeRadius, from: -5, to: 5 },
		ball: RAM.foeRadius
	},
	car: {
		mass: 1_300,
		biomes: CITY,
		base: 'soles',
		parts: [{ center: { x: 0, y: 0.75, z: 0 }, half: { x: 0.95, y: 0.75, z: 2.3 } }],
		wall: { radius: 1, from: 0.3, to: 1.5 },
		ball: 2.5
	},
	regult: {
		mass: 37_000,
		biomes: CITY,
		base: 'soles',
		parts: FOE_BODIES.regult,
		wall: { radius: 4, from: 3, to: 18.4 },
		ball: 7
	},
	glaug: {
		mass: 40_000,
		biomes: CITY,
		base: 'soles',
		parts: FOE_BODIES.glaug,
		wall: { radius: 5.5, from: 3, to: 16.5 },
		ball: 8
	},
	// The Torrak siege walker (#1836): the heaviest walker, broad on its legs
	// (core/foes/bodies). Its mass is a guess, heavier than the Glaug.
	torrak: {
		mass: 55_000,
		biomes: CITY,
		base: 'soles',
		parts: FOE_BODIES.torrak,
		wall: { radius: 7.5, from: 3, to: 18 },
		ball: 8
	},
	// The Male Power Armor (#2047): a man's frame, lighter than a pod (Canon.md:
	// the Compendium's 34.7 t), its shoulders and gun arm wide (core/foes/bodies).
	battlesuit: {
		mass: 34_700,
		biomes: CITY,
		base: 'soles',
		parts: FOE_BODIES.battlesuit,
		wall: { radius: 5, from: 3, to: 16.2 },
		ball: 7
	},
	queadluun: {
		mass: 32_500,
		biomes: CITY,
		base: 'centre',
		parts: FOE_BODIES.queadluun,
		wall: { radius: 4.5, from: -8, to: 8 },
		ball: 7
	},
	// Miriya (#1289): the armour's weight, her body about her pivot, 18.67 m
	// from her soles 8.4 m under it to her crest (core/foes/bodies).
	miriya: {
		mass: 32_500,
		biomes: CITY,
		base: 'centre',
		parts: FOE_BODIES.miriya,
		wall: { radius: 5, from: -8.4, to: 10.3 },
		ball: 8
	},
	...supplies()
};

/**
 * Every supply kind's body (#987): lying still (it never gives way), in the
 * city, its one box round its model (core/world/pickups). A mapped type, so a
 * new supply kind has a body the moment it has a kind.
 */
function supplies(): { readonly [K in SupplyBody]: BodySpec } {
	const out = {} as Record<SupplyBody, BodySpec>;
	for (const k of SUPPLY_KINDS) {
		const p = SUPPLY_PARTS[k];
		out[supplyBody(k)] = {
			mass: Infinity,
			biomes: CITY,
			base: 'soles',
			parts: [p],
			wall: { radius: Math.hypot(p.half.x, p.half.z), from: 0, to: p.center.y + p.half.y },
			ball: Math.hypot(p.half.x, p.half.y, p.half.z)
		};
	}
	return out;
}

/** Every body kind, in a fixed order. */
export const KINDS = Object.keys(BODY_KINDS) as BodyKind[];

/**
 * What happens when the row's body meets the column's:
 * - `push`: neither ends inside the other; each gives way by the other's
 *   share of their mass (Infinity never gives way).
 * - `ram`: a push, and a hit on both when they close fast enough (run.ts,
 *   through applyHit): the Veritech flown into a foe.
 * - `break` / `broken`: the row's body knocks the column's over and goes on
 *   (#413, worldStep breakThroughStreet); `broken` is the same pair read the
 *   other way.
 * - `own`: the pair is met by one of the bodies' own steps, named.
 * - `pass`: they go through each other, and why.
 */
export type Rule =
	'push' | 'ram' | 'break' | 'broken' | { readonly own: string } | { readonly pass: string };

/**
 * A body against the world:
 * - `stand`: pushed out of what stands in the street, and stood on the floor under it.
 * - `clear`: pushed out of it, in the air.
 * - `own`: its own sweep meets the world (named); the contact step never
 *   pushes it into a wall, giving the push to the other body instead.
 * - `pass`: not met, and why.
 */
export type WorldRule = 'stand' | 'clear' | { readonly own: string } | { readonly pass: string };

export type ContactTable = {
	readonly [A in BodyKind]: { readonly [B in BodyKind]: Rule } & { readonly world: WorldRule };
};

const NEVER: Rule = { pass: 'never in the same biome' };
const ONE_MACHINE: Rule = { pass: 'one Veritech, in one form at a time' };
const OUT: Rule = { pass: 'the pilot is out only while the machine is parked' };
const CARS_STILL: Rule = { pass: 'neither moves' };
const OVER_STREET: Rule = {
	pass: 'it flies over the street; its lead-in is the street’s own (#413)'
};
const PARKED_WALK: Rule = {
	own: 'stepPilot walks round the parked machine’s fitted parts (#523), a rising spare’s legs only (#451)'
};
const CAR_FOOT: Rule = { own: 'stepPilot: cars are solid to the pilot, never knocked (#412)' };
/** The pilot riding the tram (#932) against what stays in the street or on the platform. */
const RIDING: Rule = { pass: 'the rider is in the train, up on its beam' };
const ONE_PILOT: Rule = { pass: 'one pilot: riding the tram, or on foot' };

/** Every supply's body kind (#987). */
const SUPPLY_BODIES: readonly SupplyBody[] = SUPPLY_KINDS.map(supplyBody);

/** One rule toward every supply kind: a row's supply columns. */
const toSupplies = (rule: Rule): { [K in SupplyBody]: Rule } =>
	Object.fromEntries(SUPPLY_BODIES.map((k) => [k, rule])) as { [K in SupplyBody]: Rule };

/**
 * How each body meets a supply lying in the street (#987). The pilot on foot
 * walks round it; the Veritech goes through it and takes it (run.ts
 * scavenge: from its legs, never from the fighter), and one it leaves, its
 * bar full, it stands in or flies over. Foes step over it and rounds go
 * through it (occlusion MASKS has no supply): the player's, not a cover (a
 * guess, pacing).
 */
const SUPPLY_MEETS = {
	fighter: { pass: 'it flies over a supply: a resupply is a landing (#443)' },
	walker: {
		pass: 'it takes a supply from its legs, or stands in one it leaves full: run.ts scavenge (#443)'
	},
	parked: { pass: 'nobody at the stick: it takes nothing and leaves the supply lying' },
	foe: {
		pass: 'a foe steps over the player’s supplies; they are left for the player (#987, a guess)'
	},
	still: CARS_STILL
} as const satisfies Record<string, Rule>;

/** A supply's row: solid to the pilot on foot (`pilot`), the rest as SUPPLY_MEETS says. */
const supplyRow = (pilot: Rule): Row => ({
	fighter: SUPPLY_MEETS.fighter,
	guardian: SUPPLY_MEETS.walker,
	battloid: SUPPLY_MEETS.walker,
	parked: SUPPLY_MEETS.parked,
	pilot,
	rider: RIDING,
	car: SUPPLY_MEETS.still,
	regult: SUPPLY_MEETS.foe,
	glaug: SUPPLY_MEETS.foe,
	torrak: SUPPLY_MEETS.foe,
	battlesuit: SUPPLY_MEETS.foe,
	queadluun: SUPPLY_MEETS.foe,
	miriya: SUPPLY_MEETS.foe,
	...toSupplies(SUPPLY_MEETS.still),
	world: { pass: 'it lies where city/supplies laid it, clear of walls by SUPPLIES.room' }
});

/** Every supply kind's row, the same. */
const supplyRows = (pilot: Rule): { [K in SupplyBody]: Row } =>
	Object.fromEntries(SUPPLY_BODIES.map((k) => [k, supplyRow(pilot)])) as { [K in SupplyBody]: Row };

/** The table's rows, by kind; `row(kind)` fills the column of every kind it does not name with NEVER. */
type Row = Partial<{ [B in BodyKind]: Rule }> & { world: WorldRule };

function table(rows: { readonly [A in BodyKind]: Row }): ContactTable {
	const out = {} as Record<BodyKind, Record<BodyKind | 'world', Rule | WorldRule>>;
	for (const a of KINDS) {
		const row = {} as Record<BodyKind | 'world', Rule | WorldRule>;
		for (const b of KINDS) row[b] = rows[a][b] ?? NEVER;
		row.world = rows[a].world;
		out[a] = row;
	}
	return out as unknown as ContactTable;
}

const MACHINE_ROW = {
	fighter: ONE_MACHINE,
	guardian: ONE_MACHINE,
	battloid: ONE_MACHINE,
	parked: ONE_MACHINE,
	pilot: OUT,
	rider: OUT
} as const;

/** The rows a flown form shares: one machine, the pilot in it, cars run over (#413). */
const flown = (world: string, foes: Rule, intruder: Rule, supply: Rule): Row => ({
	...MACHINE_ROW,
	car: 'break',
	regult: foes,
	glaug: foes,
	torrak: foes,
	battlesuit: foes,
	queadluun: foes,
	miriya: foes,
	spaceIntruder: intruder,
	...toSupplies(supply),
	world: { own: world }
});

const GRAZE =
	'its graze: the city’s solids or the hull, swept with its #721 shape (collision/graze)';
const LEGS = 'guardian.step: its graze, and its feet on guardian.ground';

/** A foe's row: every foe pushes every other, the machine and the pilot. */
const foeRow = (world: WorldRule, car: Rule, machine: Rule, flier: Rule): Row => ({
	fighter: flier,
	guardian: machine,
	battloid: machine,
	parked: 'push',
	pilot: 'push',
	rider: 'push',
	car,
	regult: 'push',
	glaug: 'push',
	torrak: 'push',
	battlesuit: 'push',
	queadluun: 'push',
	miriya: 'push',
	...toSupplies(SUPPLY_MEETS.foe),
	world
});

/**
 * The rule table (#971 S3). Read across a row: what that body does on
 * meeting each other one. It is symmetric (`ram` with `ram`, `break` with
 * `broken`), and the tests hold it to that.
 */
export const CONTACT: ContactTable = table({
	fighter: flown(GRAZE, 'ram', 'ram', SUPPLY_MEETS.fighter),
	guardian: flown(LEGS, 'push', 'ram', SUPPLY_MEETS.walker),
	battloid: flown(LEGS, 'push', 'ram', SUPPLY_MEETS.walker),
	parked: {
		...MACHINE_ROW,
		pilot: PARKED_WALK,
		rider: RIDING,
		car: CARS_STILL,
		regult: 'push',
		glaug: 'push',
		torrak: 'push',
		battlesuit: 'push',
		queadluun: 'push',
		miriya: 'push',
		...toSupplies(SUPPLY_MEETS.parked),
		world: { own: 'guardian.step with nobody at the stick: where it was left (#222)' }
	},
	pilot: {
		...MACHINE_ROW,
		fighter: OUT,
		guardian: OUT,
		battloid: OUT,
		parked: PARKED_WALK,
		pilot: { pass: 'one pilot' },
		rider: ONE_PILOT,
		car: CAR_FOOT,
		regult: 'push',
		glaug: 'push',
		torrak: 'push',
		battlesuit: 'push',
		queadluun: 'push',
		miriya: 'push',
		// Solid to the pilot on foot (#987): it walks round a supply, which never gives way.
		...toSupplies('push'),
		world: { own: 'stepPilot against the foot world (core/onfoot)' }
	},
	// The pilot in the tram (#932): a foe that meets them meets the car, and gives way.
	rider: {
		...MACHINE_ROW,
		fighter: OUT,
		guardian: OUT,
		battloid: OUT,
		parked: RIDING,
		pilot: ONE_PILOT,
		rider: { pass: 'one rider' },
		car: RIDING,
		regult: 'push',
		glaug: 'push',
		torrak: 'push',
		battlesuit: 'push',
		queadluun: 'push',
		miriya: 'push',
		// The supplies lie in the street under the beam (#987).
		...toSupplies(RIDING),
		world: { own: 'onfoot/tram ridingPilot: carried in the car along the beam (#932)' }
	},
	spaceIntruder: {
		fighter: 'ram',
		guardian: 'ram',
		battloid: 'ram',
		spaceIntruder: { pass: 'one in the chase' },
		world: {
			pass: 'it flies the mission’s path, held off the hull by mission/sequencer outsideHull, in through the breach'
		}
	},
	car: {
		fighter: 'broken',
		guardian: 'broken',
		battloid: 'broken',
		parked: CARS_STILL,
		pilot: CAR_FOOT,
		rider: RIDING,
		car: CARS_STILL,
		regult: 'broken',
		glaug: 'broken',
		torrak: 'broken',
		battlesuit: 'broken',
		queadluun: { pass: OVER_STREET.pass },
		miriya: { pass: OVER_STREET.pass },
		...toSupplies(SUPPLY_MEETS.still),
		world: { pass: 'a world box itself (LAYER.CAR): it stands where it was left' }
	},
	regult: foeRow('stand', 'break', 'push', 'ram'),
	glaug: foeRow('stand', 'break', 'push', 'ram'),
	torrak: foeRow('stand', 'break', 'push', 'ram'),
	battlesuit: foeRow('stand', 'break', 'push', 'ram'),
	queadluun: foeRow('clear', OVER_STREET, 'push', 'ram'),
	miriya: foeRow('clear', OVER_STREET, 'push', 'ram'),
	...supplyRows('push')
});

const BEFORE = 'before #971 S3';
const OWN_953 = (who: string): Rule => ({ own: `#953: ${who} slides along its boxes, one way` });

/**
 * `?contact=off` (#971 S3): the pairs as they met before. The ram in space,
 * #953's one-way pushes (the pilot, and the walking forms in the city), the
 * graze and the foot world; foes walked the street graph at a fixed height
 * and through each other, the parked machine and the cars.
 */
export const LEGACY_CONTACT: ContactTable = (() => {
	const pass: Rule = { pass: BEFORE };
	const walk = OWN_953('guardian.step');
	const foot = OWN_953('stepPilot');
	const foe = (world: WorldRule): Row => ({
		fighter: pass,
		guardian: walk,
		battloid: walk,
		parked: pass,
		pilot: foot,
		rider: pass,
		car: pass,
		regult: pass,
		glaug: pass,
		torrak: pass,
		battlesuit: pass,
		queadluun: pass,
		miriya: pass,
		...toSupplies(SUPPLY_MEETS.foe),
		world
	});
	// The pilot walked through a supply before #987.
	const through: Rule = { pass: 'before #987: the pilot walked through a supply' };
	return table({
		fighter: { ...flown(GRAZE, pass, 'ram', SUPPLY_MEETS.fighter), car: 'break' },
		guardian: flown(LEGS, walk, 'ram', SUPPLY_MEETS.walker),
		battloid: flown(LEGS, walk, 'ram', SUPPLY_MEETS.walker),
		parked: {
			...CONTACT.parked,
			regult: pass,
			glaug: pass,
			torrak: pass,
			battlesuit: pass,
			queadluun: pass,
			miriya: pass,
			world: CONTACT.parked.world
		},
		pilot: {
			...CONTACT.pilot,
			regult: foot,
			glaug: foot,
			torrak: foot,
			battlesuit: foot,
			queadluun: foot,
			miriya: foot,
			...toSupplies(through),
			world: CONTACT.pilot.world
		},
		rider: {
			...CONTACT.rider,
			regult: pass,
			glaug: pass,
			torrak: pass,
			battlesuit: pass,
			queadluun: pass,
			miriya: pass,
			world: CONTACT.rider.world
		},
		spaceIntruder: { ...CONTACT.spaceIntruder, world: CONTACT.spaceIntruder.world },
		car: {
			...CONTACT.car,
			regult: pass,
			glaug: pass,
			torrak: pass,
			battlesuit: pass,
			world: CONTACT.car.world
		},
		regult: foe({ pass: BEFORE }),
		glaug: foe({ pass: BEFORE }),
		torrak: foe({ pass: BEFORE }),
		battlesuit: foe({ pass: BEFORE }),
		queadluun: foe({ pass: BEFORE }),
		miriya: foe({ pass: BEFORE }),
		...supplyRows(through)
	});
})();

/** `?contact=off` (#971 S3) reads LEGACY_CONTACT; anything else, CONTACT. */
export function pickContact(search: string): ContactTable {
	const word = new URLSearchParams(search).get('contact')?.trim().toLowerCase();
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	return word === 'off' || word === '0' || word === 'false' ? LEGACY_CONTACT : CONTACT;
}

/** The two readings of a rule that agree: `a` met `b` one way, `b` met `a` the other. */
export function mirrors(a: Rule, b: Rule): boolean {
	if (typeof a === 'string' || typeof b === 'string') {
		if (a === 'break') return b === 'broken';
		if (a === 'broken') return b === 'break';
		return a === b;
	}
	return ('own' in a && 'own' in b) || ('pass' in a && 'pass' in b);
}

/** Whether `a` and `b` can be in one biome. */
export function meet(a: BodyKind, b: BodyKind): Biome[] {
	return BODY_KINDS[a].biomes.filter((x) => BODY_KINDS[b].biomes.includes(x));
}

// ---------------------------------------------------------------------------
// Bodies and their shapes.

/** A body this step. */
export interface Body {
	readonly kind: BodyKind;
	/** Where it is now: its position (a walker's body, the pilot's soles, the craft's pivot). */
	readonly at: Vec3;
	/** Where it was a step ago: how fast it closes on what it meets. */
	readonly from: Vec3;
	/** Its boxes now, world space, upright. */
	readonly boxes: readonly Box[];
	/** Its base's height: the soles of a body on them, else its middle. */
	readonly base: number;
	/** On its feet (a walker not mid-jump): a push never drives it down into its floor. */
	readonly grounded?: boolean;
	/** On a scripted move (a drop through the ceiling, the lead-in's route): the world leaves it be. */
	readonly scripted?: boolean;
}

const yaw = (psi: number): Quat => ({ x: 0, y: Math.sin(psi / 2), z: 0, w: Math.cos(psi / 2) });

/** `kind`'s boxes at `at` facing `heading` (radians, 0 toward +z), its base at `base`. */
export function shapeOf(kind: BodyKind, at: Vec3, heading: number, base = at.y): Box[] {
	const orientation = yaw(heading);
	return BODY_KINDS[kind].parts.map((p) => {
		const off = rotateVector(orientation, p.center);
		return {
			center: { x: at.x + off.x, y: base + off.y, z: at.z + off.z },
			half: p.half,
			orientation
		};
	});
}

/** A body of `kind` standing (or flying) at `at`, a step after `from`: a test's, or a car's. */
export function bodyAt(
	kind: BodyKind,
	at: Vec3,
	heading = 0,
	from: Vec3 = at,
	extra: Partial<Body> = {}
): Body {
	return { kind, at, from, boxes: shapeOf(kind, at, heading), base: at.y, ...extra };
}

// ---------------------------------------------------------------------------
// The step.

/** What touched what this step. */
export interface ContactEvent {
	/** Indices into the bodies resolved. */
	readonly a: number;
	/** The other body; null for the world. */
	readonly b: number | null;
	readonly kinds: readonly [BodyKind, BodyKind | 'world'];
	/**
	 * - `bump`: pushed apart (or out of the world).
	 * - `ram`: a `ram` pair touched; the run decides whether it closed hard enough to hit.
	 * - `break`: `a` knocked `b` over.
	 */
	readonly what: 'bump' | 'ram' | 'break';
	/** Where they touched, about. */
	readonly point: Vec3;
	/** Unit, from b toward a. */
	readonly normal: Vec3;
	/** How fast they closed along `normal`, m/s; 0 when not closing. */
	readonly closing: number;
}

export interface Resolution {
	/** Each body's push this step, metres. */
	readonly push: readonly Vec3[];
	/** The bounce each carries off a swept ram (#903), m/s; zero for none. */
	readonly kick: readonly Vec3[];
	/** The floor under each `stand` body, or null. */
	readonly floor: readonly (number | null)[];
	readonly contacts: readonly ContactEvent[];
}

/** How a step of `resolve` treats the world and the pairs. */
export interface ResolveOptions {
	readonly table?: ContactTable;
	/** ms. */
	readonly dtMs?: number;
	/** The ram's bounce (#903): its restitution. */
	readonly restitution?: number;
	/**
	 * The moving solids this step (#1016, core/world/movers): the trams'
	 * cars, met as the world's own boxes are, walls and floors.
	 */
	readonly movers?: MoverFrame;
}

/** What stands in the street that a walker is stopped by (not the hold's slabs: bounds keeps it in). */
const STANDS = LAYER.BUILDING | LAYER.STRUCTURE | LAYER.HOLD_DRESS;
/** What a walker can stand on. */
const FLOORS = LAYER.GROUND | LAYER.STRUCTURE | LAYER.DECK | LAYER.BUILDING;
/** What a body with its own sweep must never be pushed into. */
const OWN_WALLS: { readonly [K in BodyKind]?: number } = {
	// The footbridges as the pilot walks them (#996): their rails, not the machines' block.
	pilot: STANDS | LAYER.CAR | LAYER.POST | LAYER.FOOTWAY | LAYER.DRESSING,
	fighter: STANDS | LAYER.CAR | LAYER.HULL,
	guardian: STANDS | LAYER.HULL,
	battloid: STANDS | LAYER.HULL
};
/** What a body's own walls leave out: the pilot stands inside a footbridge's RAILS block (#996). */
const OWN_WALLS_WITHOUT: { readonly [K in BodyKind]?: number } = { pilot: LAYER.RAILS };
/** Passes over every pair a step: a jam of several bodies settles over a few. */
const PASSES = 6;
/** Pushes per pair a pass, its deepest pair of boxes first. */
const PAIR_PASSES = 24;
/** A walker steps up onto anything this high or lower, metres. */
export const STEP_UP = 3;

const ZERO: Vec3 = { x: 0, y: 0, z: 0 };
const UP: Vec3 = { x: 0, y: 1, z: 0 };

/** A kind's lowest point over its base, metres: its parts' bottom. */
export function bottomOf(kind: BodyKind): number {
	return Math.min(...BODY_KINDS[kind].parts.map((p) => p.center.y - p.half.y));
}

/** A kind's height, bottom to top, metres: its parts'. */
export function heightOf(kind: BodyKind): number {
	return Math.max(...BODY_KINDS[kind].parts.map((p) => p.center.y + p.half.y)) - bottomOf(kind);
}

/**
 * Whether the contact step keeps `kind` out of the road tunnel (#1037): a
 * body it moves against the world (a foe: the Regult 18.4 m, the Glaug
 * 16.5 m, the power armour 16.8 m) that is taller than the tunnel's clear
 * 16 m. Every foe kind today: none fits, so none goes in. The player's forms
 * meet the tunnel through their own graze (the Guardian walks in, the
 * Battloid is held at the portal's lintel, #671).
 */
export function keptOutOfTunnel(kind: BodyKind, t: ContactTable = CONTACT): boolean {
	return worldMove(t[kind].world) !== null && heightOf(kind) > TUNNEL.clear;
}

/** Each mouth's block for what is kept out (#1037): its trench, parapets and head, from the road to this over the street. */
const MOUTH_BLOCK_TOP = 6;

const mouthBlocks = new WeakMap<Tunnel, Box[]>();
function mouthBlocksOf(t: Tunnel): Box[] {
	let out = mouthBlocks.get(t);
	if (!out) {
		out = mouthFootprints(t).map((r) =>
			box(
				{ x: (r.x0 + r.x1) / 2, y: (t.road + MOUTH_BLOCK_TOP) / 2, z: (r.z0 + r.z1) / 2 },
				{ x: (r.x1 - r.x0) / 2, y: (MOUTH_BLOCK_TOP - t.road) / 2, z: (r.z1 - r.z0) / 2 }
			)
		);
		mouthBlocks.set(t, out);
	}
	return out;
}

/**
 * How far a body too tall for the tunnel (#1037) moves to be out of it: up
 * onto the street where any of it is under the street over the tunnel or a
 * mouth (it is taller than the clear, so under the slab it would show
 * through the street), then off the mouths on plan, as the Regult's mind
 * already walks round them (core/mind/world tunnelMindSolids). Zero when it
 * is clear of both.
 */
export function outOfTunnel(t: Tunnel, kind: BodyKind, at: Vec3, base: number): Vec3 {
	const spec = BODY_KINDS[kind];
	const r = spec.wall.radius;
	const bottom = base + bottomOf(kind);
	const lift = bottom < -LIFT_SLACK && overTunnel(t, at.x, at.z, r) ? -bottom : 0;
	const q = { x: at.x, z: at.z };
	pushClear(mouthBlocksOf(t), q, base + lift + spec.wall.from, base + lift + spec.wall.to, r);
	return { x: q.x - at.x, y: lift, z: q.z - at.z };
}

/** How far under the street a kept-out body's bottom may be before it is lifted, m: a kerb's rounding. */
const LIFT_SLACK = 0.05;

/** The rule a body's world column holds that moves it: stand or clear; null for the others. */
function worldMove(rule: WorldRule): 'stand' | 'clear' | null {
	return rule === 'stand' || rule === 'clear' ? rule : null;
}

/** A body's wall mask: what stands in the street, and the cars its row pushes rather than knocks. */
function wallsOf(kind: BodyKind, t: ContactTable): number {
	return STANDS | (t[kind].car === 'push' ? LAYER.CAR : 0);
}

/** A box's plan axes, unit (its local x and z on the ground). */
function planAxes(b: Box): [Vec3, Vec3] {
	const ax = rotateVector(b.orientation, { x: 1, y: 0, z: 0 });
	const az = rotateVector(b.orientation, { x: 0, y: 0, z: 1 });
	const lx = Math.hypot(ax.x, ax.z) || 1;
	const lz = Math.hypot(az.x, az.z) || 1;
	return [
		{ x: ax.x / lx, y: 0, z: ax.z / lx },
		{ x: az.x / lz, y: 0, z: az.z / lz }
	];
}

/**
 * How two upright boxes overlap: the shallowest way out (on plan by their
 * sides, or up and down), unit from b toward a, and how deep. Null when apart.
 */
export function overlap(a: Box, b: Box): { normal: Vec3; depth: number } | null {
	const oy =
		Math.min(a.center.y + a.half.y, b.center.y + b.half.y) -
		Math.max(a.center.y - a.half.y, b.center.y - b.half.y);
	if (oy <= 1e-9) return null;
	const [ax, az] = planAxes(a);
	const [bx, bz] = planAxes(b);
	const d = { x: a.center.x - b.center.x, y: 0, z: a.center.z - b.center.z };
	let depth = Infinity;
	let normal: Vec3 = ZERO;
	for (const n of [ax, az, bx, bz]) {
		const ra = Math.abs(dot(ax, n)) * a.half.x + Math.abs(dot(az, n)) * a.half.z;
		const rb = Math.abs(dot(bx, n)) * b.half.x + Math.abs(dot(bz, n)) * b.half.z;
		const s = dot(d, n);
		const pen = ra + rb - Math.abs(s);
		if (pen <= 1e-9) return null;
		if (pen < depth) {
			depth = pen;
			normal = s >= 0 ? n : scale(n, -1);
		}
	}
	if (oy < depth) {
		depth = oy;
		normal = a.center.y >= b.center.y ? UP : scale(UP, -1);
	}
	return { normal, depth };
}

/** The deepest overlap between two bodies' boxes, and where. */
export function deepest(
	a: readonly Box[],
	b: readonly Box[]
): { normal: Vec3; depth: number; point: Vec3 } | null {
	let best: { normal: Vec3; depth: number; point: Vec3 } | null = null;
	for (const p of a)
		for (const q of b) {
			const o = overlap(p, q);
			if (o && (!best || o.depth > best.depth))
				best = { ...o, point: scale(add(p.center, q.center), 0.5) };
		}
	return best;
}

/** A box's extent along unit `n`: its centre's projection and its reach either side. */
function extent(b: Box, n: Vec3): { c: number; r: number } {
	let r = 0;
	for (const local of [
		{ x: b.half.x, y: 0, z: 0 },
		{ x: 0, y: b.half.y, z: 0 },
		{ x: 0, y: 0, z: b.half.z }
	])
		r += Math.abs(dot(rotateVector(b.orientation, local), n));
	return { c: dot(b.center, n), r };
}

/**
 * The least push that takes body a's boxes out of every one of b's they are
 * in, along one way (a side of any box on plan, or up or down): unit from b
 * toward a, and how far. Null when apart. Read over all their boxes at once,
 * a body caught between two of another's (under a Regult's egg, over its
 * legs) goes out to the side, never back and forth between them.
 */
export function separation(
	a: readonly Box[],
	b: readonly Box[],
	{ vertical = true, allow }: { vertical?: boolean; allow?: (n: Vec3) => boolean } = {}
): { normal: Vec3; depth: number; point: Vec3 } | null {
	const hits: [Box, Box][] = [];
	for (const p of a) for (const q of b) if (overlap(p, q)) hits.push([p, q]);
	if (!hits.length) return null;
	const ways: Vec3[] = [];
	for (const x of [...a, ...b]) for (const n of planAxes(x)) ways.push(n, scale(n, -1));
	if (vertical) ways.push(UP, scale(UP, -1));
	let best: Vec3 | null = null;
	let depth = Infinity;
	for (const n of ways) {
		if (allow && !allow(n)) continue;
		// Out of every box it is in along n, then out of any it would meet on the way.
		let t = 0;
		for (let round = 0; round <= b.length && t < depth; round++) {
			let need = t;
			for (const p of a) {
				const moved = t > 0 ? { ...p, center: add(p.center, scale(n, t)) } : p;
				for (const q of b) {
					if (!overlap(moved, q)) continue;
					const ep = extent(p, n);
					const eq = extent(q, n);
					need = Math.max(need, eq.c + eq.r - (ep.c - ep.r));
				}
			}
			if (need <= t) break;
			t = need;
		}
		if (t < depth) {
			depth = t;
			best = n;
		}
	}
	if (!best) return null;
	const [p, q] = hits[0]!;
	return { normal: best, depth, point: scale(add(p.center, q.center), 0.5) };
}

const moveBoxes = (boxes: readonly Box[], by: Vec3): Box[] =>
	boxes.map((b) => ({ ...b, center: add(b.center, by) }));

/** How far a body's boxes reach from its position on plan: what is tested first. */
function planReach(body: Body): number {
	let r = 0;
	for (const b of body.boxes) {
		const d = Math.hypot(b.center.x - body.at.x, b.center.z - body.at.z);
		r = Math.max(r, d + Math.hypot(b.half.x, b.half.z));
	}
	return r;
}

/** Whether a cylinder at `p` (plan) over `lo..hi` is in any of `boxes`. */
function walled(boxes: readonly Box[], p: Vec3, lo: number, hi: number, radius: number): boolean {
	const q = { x: p.x, z: p.z };
	pushClear(boxes, q, lo, hi, radius);
	return Math.hypot(q.x - p.x, q.z - p.z) > 1e-3;
}

/**
 * Whether a `kind` body at `at`, its base at `base`, is clear of the world
 * as the contact step meets it (#1104): no wall it would be pushed out of,
 * inside the world's bounds, and out of the road tunnel when too tall for it.
 * The trams' cars are left out: they move on.
 */
export function clearAt(
	world: Occluders,
	kind: BodyKind,
	at: Vec3,
	base: number,
	t: ContactTable = CONTACT
): boolean {
	const spec = BODY_KINDS[kind];
	const r = spec.wall.radius;
	const near = boxesNear(world, at.x, at.z, r + 2, wallsOf(kind, t)).map((e) => e.box);
	if (walled(near, at, base + spec.wall.from, base + spec.wall.to, r)) return false;
	const kept = world.world.bounds.clamp(at, { x: r, y: 0, z: r });
	if (Math.hypot(kept.x - at.x, kept.z - at.z) > 1e-6) return false;
	const tunnel = world.world.tunnel;
	if (tunnel && keptOutOfTunnel(kind, t)) {
		const out = outOfTunnel(tunnel, kind, at, base);
		if (Math.hypot(out.x, out.y, out.z) > 1e-6) return false;
	}
	return true;
}

/**
 * Where the contact step would throw a `kind` body at `at` (plan) that goes
 * straight up or down from its base at `from` to `to` (#3104): out, sideways
 * and in one tick, of whatever it does not already touch, a deck over it or a
 * roof under it. Null with nothing in its way. The boxes too wide for the grid
 * (the tram's beams) count too, though the contact step leaves them out.
 */
export function thrownTo(
	world: Occluders,
	kind: BodyKind,
	at: { readonly x: number; readonly z: number },
	from: number,
	to: number,
	t: ContactTable = CONTACT
): { x: number; z: number } | null {
	const { radius: r, from: lo, to: hi } = BODY_KINDS[kind].wall;
	const p = { x: at.x, y: 0, z: at.z };
	const bottom = Math.min(from, to) + lo;
	const top = Math.max(from, to) + hi;
	const met = boxesNear(world, at.x, at.z, r + 2, wallsOf(kind, t), { wide: STANDS })
		.map((e) => e.box)
		.filter((b) => walled([b], p, bottom, top, r) && !walled([b], p, from + lo, from + hi, r));
	if (!met.length) return null;
	const q = { x: at.x, z: at.z };
	pushClear(met, q, bottom, top, r);
	return q;
}

/** The top of `b` over world (x, z), if (x, z) is on its footprint. */
function topOver(b: Box, x: number, z: number): number | null {
	const q = b.orientation;
	const l = rotateVector(
		{ x: -q.x, y: -q.y, z: -q.z, w: q.w },
		{
			x: x - b.center.x,
			y: 0,
			z: z - b.center.z
		}
	);
	if (Math.abs(l.x) > b.half.x || Math.abs(l.z) > b.half.z) return null;
	if (b.cuts) {
		// A cut solid (#2891, a dune or a heap of rubble): where its cuts leave it.
		const top = cutTop(b, l.x, l.z);
		return top === null ? null : b.center.y + top;
	}
	return b.center.y + localTop(b, l.x, l.z);
}

/**
 * The floor under (x, z) for soles at `soles`: the highest top of a floor box
 * there no more than STEP_UP over them, or the world's own floor.
 */
export function floorUnder(
	world: Occluders,
	x: number,
	z: number,
	soles: number,
	movers: MoverFrame = NO_MOVERS
): number {
	// At the soles' height (#1037): on the street over the tunnel, the street, not its road.
	let floor = world.world.bounds.floorAt(x, z, soles);
	for (const b of [
		...boxesNear(world, x, z, 1, FLOORS).map((e) => e.box),
		...boxesOfMovers(movers, x, z, 1, FLOORS)
	]) {
		const top = topOver(b, x, z);
		if (top !== null && top <= soles + STEP_UP && top > floor) floor = top;
	}
	return floor;
}

/**
 * One contact step (#971 S3): every body pushed out of the world its row says
 * it meets, then every pair that meets pushed apart by its rule, a few passes
 * so a body pinned against a wall makes the other give way. Pure: it returns
 * the pushes, it moves nothing.
 */
export function resolve(
	bodies: readonly Body[],
	world: Occluders | null,
	{
		table: t = CONTACT,
		dtMs = STEP_MS,
		restitution = RAM.restitution,
		movers = NO_MOVERS
	}: ResolveOptions = {}
): Resolution {
	// The world's boxes near (x, z) with any bit of `mask`, and the moving solids' (#1016).
	const wallsNear = (w: Occluders, x: number, z: number, r: number, mask: number): Box[] => [
		...boxesNear(w, x, z, r, mask).map((e) => e.box),
		...boxesOfMovers(movers, x, z, r, mask)
	];
	const n = bodies.length;
	const at = bodies.map((b) => ({ ...b.at }));
	const boxes = bodies.map((b) => b.boxes);
	const kick: Vec3[] = bodies.map(() => ZERO);
	const floor: (number | null)[] = bodies.map(() => null);
	const contacts: ContactEvent[] = [];
	const pinned = new Array<boolean>(n).fill(false);
	// Direction a body was pushed away from a pinned body this step: detects a sandwich between two walls.
	const pinPush: (Vec3 | null)[] = new Array<Vec3 | null>(n).fill(null);
	const reach = bodies.map(planReach);
	const dt = dtMs / 1000;
	const velocity = bodies.map((b) => (dt > 0 ? scale(sub(b.at, b.from), 1 / dt) : ZERO));
	const shift = (i: number, by: Vec3) => {
		if (by.x === 0 && by.y === 0 && by.z === 0) return;
		at[i] = add(at[i]!, by);
		boxes[i] = moveBoxes(boxes[i]!, by);
	};
	const baseOf = (i: number) => bodies[i]!.base + (at[i]!.y - bodies[i]!.at.y);

	// The world: out of what stands in the street, onto the floor.
	const toWorld = (i: number, record: boolean): boolean => {
		const body = bodies[i]!;
		const move = worldMove(t[body.kind].world);
		if (!world || !move || body.scripted) return false;
		const spec = BODY_KINDS[body.kind];
		const base = baseOf(i);
		const p = at[i]!;
		const near = wallsNear(world, p.x, p.z, spec.wall.radius + 2, wallsOf(body.kind, t));
		const q = { x: p.x, z: p.z };
		pushClear(near, q, base + spec.wall.from, base + spec.wall.to, spec.wall.radius);
		const r = spec.wall.radius;
		const kept = world.world.bounds.clamp({ x: q.x, y: p.y, z: q.z }, { x: r, y: 0, z: r });
		const by = { x: kept.x - p.x, y: 0, z: kept.z - p.z };
		let moved = Math.hypot(by.x, by.z) > 1e-6;
		if (moved) {
			shift(i, by);
			if (record) {
				const l = Math.hypot(by.x, by.z);
				contacts.push({
					a: i,
					b: null,
					kinds: [body.kind, 'world'],
					what: 'bump',
					point: at[i]!,
					normal: { x: by.x / l, y: 0, z: by.z / l },
					closing: Math.max(0, -dot(velocity[i]!, { x: by.x / l, y: 0, z: by.z / l }))
				});
			}
		}
		// Too tall for the tunnel (#1037): up onto the street and off its mouths.
		const tunnel = world.world.tunnel;
		if (tunnel && keptOutOfTunnel(body.kind, t)) {
			const out = outOfTunnel(tunnel, body.kind, at[i]!, baseOf(i));
			const l = Math.hypot(out.x, out.y, out.z);
			if (l > 1e-6) {
				shift(i, out);
				moved = true;
				if (record)
					contacts.push({
						a: i,
						b: null,
						kinds: [body.kind, 'world'],
						what: 'bump',
						point: at[i]!,
						normal: { x: out.x / l, y: out.y / l, z: out.z / l },
						closing: Math.max(0, -dot(velocity[i]!, { x: out.x / l, y: out.y / l, z: out.z / l }))
					});
			}
		}
		if (move === 'stand' && spec.base === 'soles')
			floor[i] = floorUnder(world, at[i]!.x, at[i]!.z, baseOf(i), movers);
		return moved;
	};

	// Whether a body that sweeps itself would be pushed into a wall by `by`.
	const blocked = (i: number, by: Vec3): boolean => {
		const body = bodies[i]!;
		const mask = OWN_WALLS[body.kind];
		const w = t[body.kind].world;
		if (!world || !mask || typeof w === 'string' || !('own' in w)) return false;
		const spec = BODY_KINDS[body.kind];
		const p = add(at[i]!, by);
		const base = baseOf(i) + by.y;
		const without = OWN_WALLS_WITHOUT[body.kind] ?? 0;
		const near = boxesNear(world, p.x, p.z, spec.wall.radius + 2, mask)
			.filter((e) => !(e.layers & without))
			.map((e) => e.box)
			// The moving solids (#1016), as the world's own.
			.concat(boxesOfMovers(movers, p.x, p.z, spec.wall.radius + 2, mask));
		return walled(near, p, base + spec.wall.from, base + spec.wall.to, spec.wall.radius);
	};

	const seen = new Set<number>();
	// A swept ram is met once a step: its bounce is an impulse, never twice.
	const swum = new Set<number>();
	const pairs = (record: boolean): boolean => {
		let any = false;
		for (let i = 0; i < n; i++)
			for (let j = i + 1; j < n; j++) {
				const A = bodies[i]!;
				const B = bodies[j]!;
				const rule = t[A.kind][B.kind];
				if (typeof rule !== 'string') continue;
				const gap = Math.hypot(at[i]!.x - at[j]!.x, at[i]!.z - at[j]!.z);
				const sa = BODY_KINDS[A.kind];
				const sb = BODY_KINDS[B.kind];
				const swept = rule === 'ram' && (A.kind === 'spaceIntruder' || B.kind === 'spaceIntruder');
				if (gap > reach[i]! + reach[j]! + (swept ? sa.ball + sb.ball : 0) + 1) continue;
				if (rule === 'break' || rule === 'broken') {
					const o = deepest(boxes[i]!, boxes[j]!);
					const key = i * n + j;
					if (o && record && !seen.has(key)) {
						seen.add(key);
						const [a, b] = rule === 'break' ? [i, j] : [j, i];
						contacts.push({
							a,
							b,
							kinds: [bodies[a]!.kind, bodies[b]!.kind],
							what: 'break',
							point: o.point,
							normal: a === i ? o.normal : scale(o.normal, -1),
							closing: 0
						});
					}
					continue;
				}
				const inv = (k: number) => {
					const m = BODY_KINDS[bodies[k]!.kind].mass;
					return pinned[k] || !(m < Infinity) ? 0 : 1 / m;
				};
				if (swept) {
					const key = i * n + j;
					if (swum.has(key)) continue;
					swum.add(key);
					// The chase at speed (#903): swept balls, so a head-on pass never steps through.
					const c = collideCraft(
						{ from: A.from, to: at[i]!, mass: pinned[i] ? Infinity : sa.mass, radius: sa.ball },
						{ from: B.from, to: at[j]!, mass: pinned[j] ? Infinity : sb.mass, radius: sb.ball },
						dtMs,
						restitution
					);
					if (!c) continue;
					shift(i, c.a.push);
					shift(j, c.b.push);
					kick[i] = add(kick[i]!, c.a.kick);
					kick[j] = add(kick[j]!, c.b.kick);
					any = true;
					if (record && !seen.has(key)) {
						seen.add(key);
						contacts.push({
							a: i,
							b: j,
							kinds: [A.kind, B.kind],
							what: 'ram',
							point: c.point,
							normal: c.normal,
							closing: c.closing
						});
					}
					continue;
				}
				for (let pass = 0; pass < PAIR_PASSES; pass++) {
					const wa0 = inv(i);
					const wb0 = inv(j);
					const vert =
						!(A.grounded && wb0 <= 0) && !(B.grounded && wa0 <= 0) && !(A.grounded && B.grounded);
					// A body on its feet is never pushed up or down off its floor.
					let o = separation(boxes[i]!, boxes[j]!, { vertical: vert });
					if (!o) break;
					// If a body is sandwiched between two pinned bodies along o.normal, slide it out sideways.
					const pinched =
						(wa0 <= 0 && pinPush[j] !== null && dot(scale(o.normal, -1), pinPush[j]!) < -0.5) ||
						(wb0 <= 0 && pinPush[i] !== null && dot(o.normal, pinPush[i]!) < -0.5);
					if (pinched) {
						const blockedAxis = o.normal;
						const side = separation(boxes[i]!, boxes[j]!, {
							vertical: vert,
							allow: (n) => Math.abs(dot(n, blockedAxis)) < 0.5
						});
						if (side) o = side;
					}
					const upright = Math.abs(o.normal.y) > 0.5;
					const wa = upright && A.grounded ? 0 : wa0;
					const wb = upright && B.grounded ? 0 : wb0;
					if (wa + wb <= 0) break;
					let pa = scale(o.normal, (o.depth * wa) / (wa + wb));
					let pb = scale(o.normal, (-o.depth * wb) / (wa + wb));
					// One that sweeps itself is never pushed into a wall: the other gives way.
					if (wa > 0 && blocked(i, pa)) {
						pinned[i] = true;
						if (wb <= 0) break;
						pa = ZERO;
						pb = scale(o.normal, -o.depth);
					} else if (wb > 0 && blocked(j, pb)) {
						pinned[j] = true;
						if (wa <= 0) break;
						pb = ZERO;
						pa = scale(o.normal, o.depth);
					}
					if (pinned[i] && !pinned[j] && !pinched) pinPush[j] = scale(o.normal, -1);
					if (pinned[j] && !pinned[i] && !pinched) pinPush[i] = o.normal;
					shift(i, pa);
					shift(j, pb);
					any = true;
					const key = i * n + j;
					if (record && !seen.has(key)) {
						seen.add(key);
						const closing = Math.max(0, -dot(sub(velocity[i]!, velocity[j]!), o.normal));
						contacts.push({
							a: i,
							b: j,
							kinds: [A.kind, B.kind],
							what: rule === 'ram' ? 'ram' : 'bump',
							point: o.point,
							normal: o.normal,
							closing
						});
					}
				}
			}
		return any;
	};

	for (let i = 0; i < n; i++) toWorld(i, true);
	for (let pass = 0; pass < PASSES; pass++) {
		if (!pairs(true)) break;
		// A body the world puts back where it was pushed from is pinned there: the other gives way next pass.
		for (let i = 0; i < n; i++) if (toWorld(i, false)) pinned[i] = true;
	}
	return {
		push: at.map((p, i) => {
			const d = sub(p, bodies[i]!.at);
			return Math.abs(d.x) + Math.abs(d.y) + Math.abs(d.z) > 0 ? d : ZERO;
		}),
		kick,
		floor,
		contacts
	};
}

/** The rule between two kinds, `table`'s. */
export const ruleOf = (a: BodyKind, b: BodyKind, t: ContactTable = CONTACT): Rule => t[a][b];

/** Whether `kind`'s row has `own` toward `other`: the pair is met by an old step, not the contact step. */
export function owned(kind: BodyKind, other: BodyKind, t: ContactTable = CONTACT): boolean {
	const r = t[kind][other];
	return typeof r !== 'string' && 'own' in r;
}
