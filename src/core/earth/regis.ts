/**
 * The Invid Regis (#3916) takes over one of her own at a time and speaks through it.
 * David: "the invid Regis is able to control any of her offspring and speak through
 * them [...] She inhabits only 1 invid at a time, usually a soldier if its available on
 * the battlefield, rarely a shock trooper or enforcer. Scout if no other invid is
 * available. Never the final 2 royal invid. when inhabited, they should probably stop
 * moving and gesture until the line is over".
 *
 * - **When.** Something happens (`MOMENTS`): somebody is spotted, or lost, one of hers
 *   goes down, or a new wave comes. After a line she is quiet a while, and what happens
 *   then goes unsaid, but a new wave: that keeps till one of it is near enough to hear.
 * - **Whom** (`chosen`). Of those near enough to a player to be heard, a Soldier, now and
 *   then a Shock Trooper or an Enforcer, and a Scout only with none of those about. Never
 *   a Royal Command Battloid. One in the middle of something (`busy`) she waits for, and
 *   says nothing if that takes too long: she takes no Scout in its place.
 * - **What it does** (`holds`). It stops where it stands, turns to whoever she speaks of,
 *   and does nothing else till the line is over. All it had in mind is left as it was, so
 *   it carries on from there, and a Soldier's Scouts keep the orders they have.
 * - **Cut short** (`stops`): shot down, thrown off its feet, or its house coming down.
 *   Shot down, she is gone for longer.
 *
 * What she says tells the Invid nothing and orders nothing (constitution section 6: smart,
 * not psychic): where she looks is where one of hers saw it happen.
 *
 * One record for everybody in the world (`Run.regis`), stepped once a tick with the
 * Invid; its picks are drawn from the run's own wave seed. Sound and looks read the
 * record and `RunStep.regis`, and decide nothing. How long each line lasts is `LINES`, a
 * stand-in till the recordings come in (#3917).
 *
 * Off by default (`?regis=on`, Options > Experimental). Every number is a guess
 * (taste:pacing), not yet seen by David.
 */
import { seeded } from '../breach/random';
import { STEP_MS } from '../loop';
import { clamp, type Vec3 } from '../math';
import { ENFORCER } from './enforcer';
import { shakenBy, type Rumble } from './houseHarm';
import type { Spot } from './openGround';
import { bleeding, limps, scoutUp, type Scout, type ScoutStep, type ScoutWorld } from './scout';
import { scoutFiring } from './scoutDiscs';
import { SOLDIER } from './soldier';
import type { InvidKind } from './tremors';
import { TROOPER } from './trooper';

/** What she speaks to, the least pressing first: a later one takes an earlier one's place while neither is said yet. */
export const MOMENTS = ['wave', 'spotted', 'lost', 'down'] as const;
export type RegisMoment = (typeof MOMENTS)[number];

export const REGIS = {
	/** She is heard this far off (m): she takes nobody further than it from every player. */
	reach: 60,
	/** Quiet after a line, the least and the most (ms); as a run starts; and once the one she was in is destroyed. */
	quietMs: [25_000, 45_000],
	firstMs: 15_000,
	goneMs: 60_000,
	/** With a Soldier about, how often she takes a Shock Trooper or an Enforcer all the same. */
	rare: 0.15,
	/** She lets a moment go once it is this old (ms). A wave takes half a minute to come down, and then has to walk in. */
	freshMs: { wave: 75_000, spotted: 4000, lost: 5000, down: 4000 },
	/** A Soldier's laser arm is down again this long after it fired (ms). */
	settleMs: 500,
	/** How fast it turns to whoever she speaks of (radians a second). */
	turn: {
		scout: 2.4,
		soldier: SOLDIER.turn,
		shockTrooper: TROOPER.turnFire,
		enforcer: ENFORCER.turn
	}
} as const;

/** How long each line for a moment lasts (ms): stand-ins, as many as there are recordings to come (#3917). */
export const LINES: Readonly<Record<RegisMoment, readonly number[]>> = {
	wave: [3600, 3000, 4200, 3400],
	spotted: [2600, 3200, 2800, 3600],
	lost: [3000, 3800, 3200, 2800, 4200],
	down: [2800, 3400, 3000, 3800, 2400]
};

/** Something for her to speak to, and who or where it was. */
export interface Happened {
	readonly moment: RegisMoment;
	/** Where it was, as one of hers had it; null: nowhere. */
	readonly at: Vec3 | null;
	/** The one of hers it happened to, if she speaks to that. */
	readonly whom?: number;
}
/** ...waiting for one she can speak through. */
export interface Waiting extends Happened {
	readonly ms: number;
	/** Her pick's two draws (0 to 1): which sort of Invid, and which of those. */
	readonly sort: number;
	readonly which: number;
}
/** The line she is speaking. */
export interface RegisLine extends Happened {
	/** The Invid she is in. */
	readonly who: number;
	/** Which of the moment's lines (`LINES`). */
	readonly line: number;
	/** Ms since she took it, and how long the line is. */
	readonly ms: number;
	readonly lastsMs: number;
}
/** All there is to her. */
export interface Regis {
	readonly speaks: RegisLine | null;
	readonly waits: Waiting | null;
	/** Ms till she will speak again. */
	readonly quietMs: number;
	/** How many times she has drawn, for the next. */
	readonly drawn: number;
	/** The last line for each moment: never the same twice running. */
	readonly last: Partial<Record<RegisMoment, number>>;
	/** The last wave she knows of. */
	readonly wave: number;
}

/** Why a line was cut short: the Invid she was in destroyed, thrown off its feet, running from a falling house, or no longer there. */
export type RegisCut = 'down' | 'thrown' | 'fled' | 'gone';
/** A line starting, ending when it should, or cut short. */
export type RegisSaid = {
	readonly who: number;
	readonly what: InvidKind;
	/** Where that Invid is. */
	readonly at: Vec3;
	readonly moment: RegisMoment;
	readonly line: number;
} & (
	| { readonly kind: 'starts'; readonly lastsMs: number }
	| { readonly kind: 'over' }
	| { readonly kind: 'cut'; readonly why: RegisCut }
);

export const pickRegis = (search: string): boolean =>
	new URLSearchParams(search).get('regis')?.trim().toLowerCase() === 'on';

/** Her as a run starts: she lets whoever chases the player into town get on with it. */
export const QUIET: Regis = {
	speaks: null,
	waits: null,
	quietMs: REGIS.firstMs,
	drawn: 0,
	last: {},
	wave: -1
};

const apart = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.z - b.z);
const wrap = (a: number) => a - 2 * Math.PI * Math.floor((a + Math.PI) / (2 * Math.PI));
const nearest = (s: Scout, invid: readonly Scout[]): Scout | undefined =>
	invid
		.filter((o) => o.id !== s.id && scoutUp(o))
		.sort((a, b) => apart(a.position, s.position) - apart(b.position, s.position))[0];
const has = (s: Scout) => scoutUp(s) && s.alert.state === 'spotted';

/** What ends her hold on `s`; null while nothing does. */
export function stops(s: Scout | undefined, rumbles: readonly Rumble[] = []): RegisCut | null {
	if (!s) return 'gone';
	if (!scoutUp(s)) return 'down';
	if (s.knocked) return 'thrown';
	return shakenBy(rumbles, s.position, has(s) && s.alert.sees) ? 'fled' : null;
}

/** Whether `s` is in the middle of something she will not take it from: an attack, a call, the air, the ground, a house, or its last legs. */
export function busy(s: Scout, rumbles: readonly Rumble[] = []): boolean {
	if (stops(s, rumbles) || s.flight || s.drop !== undefined || limps(s) || s.claw) return true;
	const { soldier, trooper, enforcer, mind } = s;
	if (soldier) {
		const { point, laser, duck, search } = soldier;
		const lases = !!laser && (laser.phase === 'aim' || laser.ms < REGIS.settleMs);
		return !!point || lases || duck > 0 || (!!search && search.phase !== 'to');
	}
	if (trooper) return trooper.phase !== 'up' || trooper.sunk > 0 || trooper.gun.heldMs !== null;
	if (enforcer) return enforcer.phase !== 'walk' || enforcer.gun.heldMs !== null;
	// Its discs on their way (#3895), at a window (#3237), or bent over a Flower of Life (#3228).
	return scoutFiring(s) || mind.peek !== undefined || !!mind.tends;
}

/** The one of `invid` she takes to speak to `it`, the players at `ears`; null: nobody, or nobody yet. */
export function chosen(
	{ sort, which }: Pick<Waiting, 'sort' | 'which'>,
	invid: readonly Scout[],
	ears: readonly Vec3[],
	rumbles: readonly Rumble[] = []
): Scout | null {
	const near = invid.filter(
		(s) =>
			scoutUp(s) &&
			s.kind !== 'royalCommand' &&
			ears.some((ear) => apart(ear, s.position) <= REGIS.reach)
	);
	const soldiers = near.filter((s) => s.kind === 'soldier');
	const heavies = near.filter((s) => s.kind && s.kind !== 'soldier');
	const sorts = soldiers.length && heavies.length;
	const from = sorts
		? sort < REGIS.rare
			? heavies
			: soldiers
		: soldiers.length
			? soldiers
			: heavies.length
				? heavies
				: near;
	const free = from.filter((s) => !busy(s, rumbles));
	return free[Math.min(free.length - 1, Math.floor(which * free.length))] ?? null;
}

/** Who and where she speaks of, as it is now: one of hers goes on moving. */
function towards({ whom, at, who }: RegisLine, invid: readonly Scout[]): Vec3 | null {
	const one = whom === undefined || whom === who ? undefined : invid.find((s) => s.id === whom);
	return one && scoutUp(one) ? one.position : at;
}

/** `s`, one of `invid`, held for a step as `line` has it; null: it is not the one, or something ends it, and it goes on as ever. */
export function holds(
	s: Scout,
	line: RegisLine | null | undefined,
	invid: readonly Scout[],
	w: ScoutWorld,
	rumbles: readonly Rumble[] = []
): ScoutStep | null {
	if (line?.who !== s.id || stops(s, rumbles)) return null;
	const to = towards(line, invid);
	const most = (REGIS.turn[(s.kind ?? 'scout') as keyof typeof REGIS.turn] * STEP_MS) / 1000;
	const turned =
		to && apart(to, s.position) > 0.3
			? clamp(wrap(Math.atan2(to.x - s.position.x, to.z - s.position.z) - s.heading), -most, most)
			: 0;
	const { trooper, enforcer } = s;
	// The Enforcer treads round on the spot, as it does by itself.
	const tread = enforcer ? enforcer.tread + Math.abs(turned) / ENFORCER.pivot : 0;
	const now: Scout = {
		...s,
		before: { position: s.position, heading: s.heading },
		heading: wrap(s.heading + turned),
		speed: 0,
		...(trooper ? { trooper: { ...trooper, sunkBefore: trooper.sunk } } : {}),
		...(enforcer ? { enforcer: { ...enforcer, tread, treadBefore: enforcer.tread } } : {})
	};
	return {
		...bleeding(s, now, w, STEP_MS),
		...(enforcer && Math.floor(tread) > Math.floor(enforcer.tread) ? { step: s.position } : {})
	};
}

/** What of a step she hears: hers before it and after, and any that went down in it. */
export interface RegisHears {
	readonly was: readonly Scout[];
	readonly now: readonly Scout[];
	readonly down: readonly Vec3[];
	/** Every player, where they stand. */
	readonly ears: readonly Vec3[];
	readonly rumbles?: readonly Rumble[] | undefined;
	/** The run's waves: which one is fought, and what the run's picks are drawn from. */
	readonly wave: { readonly index: number; readonly fighting: boolean; readonly seed: number };
}

/** What happened in the step that is worth a word, the most pressing first. */
function happened({ was, now, down }: RegisHears): Happened | null {
	if (down[0]) return { moment: 'down', at: down[0] };
	const had = was.filter(has);
	const have = now.find(has);
	if (!had.length) return have ? { moment: 'spotted', at: have.alert.at } : null;
	if (have) return null;
	// None of hers has them now: the last that did is asked. Shot dead, it lost nobody.
	const lost = had.find((s) => now.some((o) => o.id === s.id && scoutUp(o)));
	return lost ? { moment: 'lost', at: lost.alert.at, whom: lost.id } : null;
}

const pressing = (a: Happened, b: Happened | null) =>
	!b || MOMENTS.indexOf(a.moment) > MOMENTS.indexOf(b.moment);

/** Her a step on, once the Invid have taken theirs (`holds` for the one she was in), and what she said. */
export function spoken(
	regis: Regis | undefined,
	hears: RegisHears
): { readonly regis: Regis; readonly said?: RegisSaid } {
	const { was, now, ears, rumbles, wave } = hears;
	let her = regis ?? QUIET;
	/** `many` draws (0 to 1) nobody has had. */
	const draw = (many: number): number[] => {
		const rnd = seeded((wave.seed ^ Math.imul(her.drawn + 1, 0x85eb_ca6b)) >>> 0);
		her = { ...her, drawn: her.drawn + 1 };
		return Array.from({ length: many }, rnd);
	};
	const news = her.wave !== wave.index && wave.fighting;
	/** `it` waits for one to be said through, if nothing more pressing does. */
	const wait = (it: Happened) => {
		if (!pressing(it, her.waits)) return;
		const [sort, which] = draw(2) as [number, number];
		her = { ...her, waits: { ...it, ms: 0, sort, which } };
	};
	if (news) {
		her = { ...her, wave: wave.index };
		wait({ moment: 'wave', at: null });
	}

	const { speaks } = her;
	if (speaks) {
		const { who, moment, line } = speaks;
		// As `holds` had it: what the step itself did to it counts from the next.
		const why = stops(
			was.find((s) => s.id === who),
			rumbles
		);
		const it = now.find((s) => s.id === who) ?? was.find((s) => s.id === who);
		const said = {
			...{ who, moment, line },
			what: it?.kind ?? ('scout' as const),
			at: it?.position ?? speaks.at ?? { x: 0, y: 0, z: 0 }
		};
		const ms = speaks.ms + STEP_MS;
		if (!why && ms < speaks.lastsMs - 1e-6) return { regis: { ...her, speaks: { ...speaks, ms } } };
		const [least, most] = REGIS.quietMs;
		const quietMs = why === 'down' ? REGIS.goneMs : least + (most - least) * draw(1)[0]!;
		return {
			regis: { ...her, speaks: null, quietMs },
			said: why ? { ...said, kind: 'cut', why } : { ...said, kind: 'over' }
		};
	}

	const quietMs = Math.max(0, her.quietMs - STEP_MS);
	const old = her.waits && { ...her.waits, ms: her.waits.ms + STEP_MS };
	her = { ...her, quietMs, waits: old && old.ms > REGIS.freshMs[old.moment] ? null : old };
	const it = quietMs ? null : happened(hears);
	if (it) wait(it);
	const { waits } = her;
	const s = waits && !quietMs ? chosen(waits, now, ears, rumbles) : null;
	if (!waits || !s) return { regis: her };

	const { moment, at } = waits;
	// Of a wave: to whoever of them is by it.
	const whom = waits.whom ?? (at ? undefined : nearest(s, now)?.id);
	const { length } = LINES[moment];
	const last = her.last[moment];
	const [k] = draw(1);
	// Any but the last one said.
	const line =
		last === undefined
			? Math.floor(k! * length)
			: (last + 1 + Math.floor(k! * (length - 1))) % length;
	const lastsMs = LINES[moment][line]!;
	const what = s.kind ?? 'scout';
	return {
		regis: {
			...her,
			waits: null,
			last: { ...her.last, [moment]: line },
			speaks: {
				...{ who: s.id, moment, line, at, ms: 0, lastsMs },
				...(whom === undefined ? {} : { whom })
			}
		},
		said: { kind: 'starts', who: s.id, what, at: s.position, moment, line, lastsMs }
	};
}

/** What `RunRules.scouts.regis` brings with it, with the switch on. */
export const REGIS_CODE = { holds, spoken } as const;
