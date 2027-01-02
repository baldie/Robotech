/**
 * The Invid Regis (#3916) takes over one of her own at a time and speaks through it, in
 * David's recordings (#3917, ./regisLines).
 * David: "the invid Regis is able to control any of her offspring and speak through
 * them [...] She inhabits only 1 invid at a time, usually a soldier if its available on
 * the battlefield, rarely a shock trooper or enforcer. Scout if no other invid is
 * available. Never the final 2 royal invid. when inhabited, they should probably stop
 * moving and gesture until the line is over".
 *
 * - **When.** Something happens (`happened`), and she has a line for it (`CUES`); or
 *   nothing does, and she says something for its own sake (`muses`). After a line she is
 *   quiet a while (`quietMs`), but an urgent one waits only `restMs`, and cuts a calm one
 *   short. What happens in her quiet goes unsaid, but a new wave: that keeps till one of
 *   it is near enough to hear.
 * - **What.** Any line of the moment's that fits (`RegisNeeds`), none again till the others
 *   that fit have been said, and never the same line twice in a row across any trigger (#4528).
 * - **Whom** (`chosen`). Of those near enough to a player to be heard, a Soldier, now and
 *   then a Shock Trooper or an Enforcer, and a Scout only with none of those about. Never
 *   a Royal Command Battloid. One in the middle of something (`busy`) she waits for, and
 *   says nothing if that takes too long: she takes no Scout in its place. What she says to
 *   one of them she says through another, if there is another.
 * - **What it does** (`holds`). It stops where it stands, turns to whoever she speaks of,
 *   and does nothing else till the line is over. All it had in mind is left as it was, so
 *   it carries on from there, and a Soldier's Scouts keep the orders they have.
 * - **Cut short** (`stops`): shot down, thrown off its feet, or its house coming down.
 *   Shot down, she is gone for longer.
 *
 * - **"Rise from below!"** (#4338) is the one order she gives (`obeyed`): as a Shock Trooper
 *   starts to come up she says it, and every other under the ground comes up with it.
 *
 * What else she says orders nothing, and none of it tells the Invid anything (constitution
 * section 6: smart, not psychic): where she looks is where one of hers saw it happen, and
 * she speaks to a player only while one of hers has them, or looks for them.
 *
 * One record for everybody in the world (`Run.regis`), stepped once a tick with the
 * Invid; its picks are drawn from the run's own wave seed. Sound and looks read the
 * record and `RunStep.regis`, and decide nothing.
 *
 * In every run on Earth (#4340: David kept her, 2026-12-31). Every number was a guess
 * (taste:pacing), kept as it is.
 */
import { seeded } from '../breach/random';
import { STEP_MS } from '../loop';
import { clamp, type Vec3 } from '../math';
import type { RunRules } from '../run';
import { ENFORCER } from './enforcer';
import type { Pulse } from './feel';
import { FLOWERS, PATCH, shelteredIn, type Shelter } from './flowers';
import { shakenBy, type Rumble } from './houseHarm';
import type { Spot } from './openGround';
import { shown, type RegisShot } from './regisShot';
import { cueOf, MOMENTS, type RegisMoment, type RegisTone, type RegisWords } from './regisLines';
import { ROYAL } from './royal';
import {
	bleeding,
	buried,
	limps,
	scoutUp,
	type Scout,
	type ScoutStep,
	type ScoutWorld
} from './scout';
import { scoutFiring } from './scoutDiscs';
import { SOLDIER } from './soldier';
import type { InvidKind } from './tremors';
import { toldToRise, TROOPER } from './trooper';
import { invidCount } from './waveCounts';

export const REGIS = {
	/** She is heard this far off (m): she takes nobody further than it from every player. */
	reach: 60,
	/** Quiet after a line, the least and the most (ms), before any but an urgent one (#4528: ~15% less frequent). Quiet as a run starts, and once the one she was in is destroyed, before any. */
	quietMs: [30_000, 54_000],
	/** ...and before an urgent one (ms). */
	restMs: 13_200,
	/** With her quiet over and nothing happening, she finds something to say this long after (ms), or may. */
	museMs: 3600,
	/** ...how often that is to a player, or to the one she is in; and of a plant that one of them tends (0 to 1). */
	muse: { player: 0.1, control: 0.2, tends: 0.5 },
	firstMs: 17_500,
	goneMs: 70_000,
	/** Continuous stationary time inside a Flower of Life before "You dare hide among the flowers?" may play (ms, strictly greater, #4528). */
	flowerHideMs: 2000,
	/** As far from where they stopped (m) as still counts as stationary in a Flower of Life (#4528): rounding only. The last tick of a slow stop can move under a millimetre. */
	flowerStillEps: 1e-6,
	/** With a Soldier about, how often she takes a Shock Trooper or an Enforcer all the same. */
	rare: 0.15,
	/** A house is by where she speaks of within this (m), and one of hers is told by another within this. */
	house: 12,
	tells: 80,
	/** A player has lost this much of their health (0 to 1): badly hurt. */
	hurt: 0.6,
	/** Few are left of a wave of at least `of`: this share of it. */
	few: { of: 4, share: 0.25 },
	/** A Soldier's laser arm is down again this long after it fired (ms). */
	settleMs: 500,
	/** How fast it turns to whoever she speaks of (radians a second). */
	turn: {
		scout: 2.4,
		soldier: SOLDIER.turn,
		shockTrooper: TROOPER.turnFire,
		enforcer: ENFORCER.turn,
		royalCommand: ROYAL.turn
	}
} as const;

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
	/** Which of the moment's lines (`cueOf(moment).lines`). */
	readonly line: number;
	/** Ms since she took it, and how long the line is. */
	readonly ms: number;
	readonly lastsMs: number;
}
/** A player stationary inside a Flower of Life, anchored where the stop began, and for how long (ms, #4528). */
export interface FlowerStill {
	readonly at: Vec3;
	readonly ms: number;
}
/** All there is to her. */
export interface Regis {
	readonly speaks: RegisLine | null;
	/** One for each moment at most. */
	readonly waits: readonly Waiting[];
	/** Ms till she will speak again, till she will of something urgent, and, her quiet over, till she finds something to say. */
	readonly quietMs: number;
	readonly restMs: number;
	readonly museMs: number;
	/** How many times she has drawn, for the next. */
	readonly drawn: number;
	/** The lines said for each moment since all that fitted had been, the last one last. */
	readonly used: Partial<Record<RegisMoment, readonly number[]>>;
	/** The clip last spoken by the Regis, across all triggers, so it never plays twice in a row (#4528). */
	readonly lastClip?: string;
	/** Players currently stationary inside Flowers of Life (#4528). Absent when none. */
	readonly flowerStill?: readonly FlowerStill[];
	/** The last wave she knows of. */
	readonly wave: number;
	/** Her first line as it was shown (#4164, ./regisShot), kept so there is no second. Absent: none was. */
	readonly shot?: RegisShot;
}

/** Why a line was cut short: the Invid she was in destroyed, thrown off its feet, running from a falling house, or no longer there; or she has something urgent to say. */
export type RegisCut = 'down' | 'thrown' | 'fled' | 'gone' | 'urgent';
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

/** Her as a run starts: she lets whoever chases the player into town get on with it. */
export const QUIET: Regis = {
	speaks: null,
	waits: [],
	quietMs: REGIS.firstMs,
	restMs: REGIS.firstMs,
	museMs: REGIS.museMs,
	drawn: 0,
	used: {},
	wave: -1
};

const apart = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.z - b.z);
const moved3 = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
export const inFlowers = (at: Vec3, layout?: ScoutWorld['layout']) =>
	!!layout?.flowers?.some((p) => apart(p, at) < FLOWERS.shelterRadius) && at.y < PATCH.tall[1];
const hidLongEnough = (ms: number) => ms > REGIS.flowerHideMs + 1e-6;
const stillAt = (still: readonly FlowerStill[] | undefined, at: Vec3 | null) =>
	!!at && !!still?.some((f) => hidLongEnough(f.ms) && moved3(f.at, at) <= 0.5);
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
	// It has somebody in its claw (#4073), and sees that through.
	if (s.trooper?.grab) return 'fled';
	return shakenBy(rumbles, s.position, has(s) && s.alert.sees) ? 'fled' : null;
}

/** Whether `s` is in the middle of something she will not take it from: an attack, a call, the air, the ground, a house, or its last legs. */
export function busy(s: Scout, rumbles: readonly Rumble[] = []): boolean {
	if (stops(s, rumbles) || s.drop !== undefined || limps(s) || s.claw) return true;
	const { soldier, trooper, enforcer, royal, mind } = s;
	if (royal) {
		return (
			// Up after a jet (#4364).
			!!royal.soars ||
			!!royal.act ||
			!!royal.point ||
			royal.breaksMs > 0 ||
			royal.phase === 'lands' ||
			royal.phase === 'lifts'
		);
	}
	if (s.flight) return true;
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

/** Whether she can hold `s` whatever it is in the middle of: on its feet (or hovering for a black Battloid), in the open. */
const stood = (s: Scout, rumbles: readonly Rumble[]) =>
	!stops(s, rumbles) &&
	s.drop === undefined &&
	(s.royal
		? s.royal.phase === 'air' || s.royal.phase === 'ground'
		: !s.flight && (!s.trooper || s.trooper.phase === 'up'));

/** The one of `invid` she takes to speak to `it`, the players at `ears`; null: nobody, or nobody yet. */
export function chosen(
	{ sort, which }: Pick<Waiting, 'sort' | 'which'>,
	invid: readonly Scout[],
	ears: readonly Vec3[],
	rumbles: readonly Rumble[] = [],
	/** `to`: the ones she speaks to, through another if there is one. `keep`: the one she is in, if it will do. `any`: whatever it is in the middle of. */
	{
		to,
		keep,
		any
	}: { readonly to?: readonly number[]; readonly keep?: number; readonly any?: boolean } = {}
): Scout | null {
	// Never Sera (pink) or Corg (green) — David: "Never the final 2 royal invid."
	// Rank-and-file black Battloids (#4359, #4360) stand in only when no ground Invid are around.
	const heard = invid.filter(
		(s) =>
			scoutUp(s) &&
			(!s.royal || s.royal.hue === 'black') &&
			ears.some((ear) => apart(ear, s.position) <= REGIS.reach)
	);
	const rest = heard.filter((s) => !to?.includes(s.id));
	const near = rest.length ? rest : heard;
	const soldiers = near.filter((s) => s.kind === 'soldier');
	const heavies = near.filter((s) => s.kind === 'shockTrooper' || s.kind === 'enforcer');
	const scouts = near.filter((s) => !s.kind);
	const blacks = near.filter((s) => s.royal?.hue === 'black');
	const sorts = soldiers.length && heavies.length;
	const from = sorts
		? sort < REGIS.rare
			? heavies
			: soldiers
		: soldiers.length
			? soldiers
			: heavies.length
				? heavies
				: scouts.length
					? scouts
					: blacks;
	const ready = (s: Scout) => (any ? stood(s, rumbles) : !busy(s, rumbles));
	const same = near.find((s) => s.id === keep && ready(s));
	if (same) return same;
	const free = from.filter(ready);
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
	const { trooper, enforcer, royal } = s;
	// The Enforcer treads round on the spot, as it does by itself.
	const tread = enforcer ? enforcer.tread + Math.abs(turned) / ENFORCER.pivot : 0;
	const now: Scout = {
		...s,
		before: { position: s.position, heading: s.heading },
		heading: wrap(s.heading + turned),
		speed: 0,
		...(trooper ? { trooper: { ...trooper, sunkBefore: trooper.sunk } } : {}),
		...(enforcer ? { enforcer: { ...enforcer, tread, treadBefore: enforcer.tread } } : {}),
		...(royal ? { royal: { ...royal, v: { x: 0, y: 0, z: 0 }, lean: 0 } } : {})
	};
	return {
		...bleeding(s, now, w, STEP_MS),
		...(enforcer && Math.floor(tread) > Math.floor(enforcer.tread) ? { step: s.position } : {})
	};
}

/** One of hers that went down. */
export interface RegisDown {
	readonly at: Vec3;
	readonly kind: InvidKind;
}
/** The player hers are after, as this step leaves them. */
export interface RegisQuarry {
	readonly at: Vec3;
	/** How much of their health is gone (0 to 1), before the step and after it. */
	readonly hurt: readonly [before: number, now: number];
	/** They went down in it. */
	readonly fallen: boolean;
	/** Nobody else is in the world. */
	readonly alone: boolean;
	/** Whether they are on a machine, or near one: asked only as a line needs it. */
	readonly machine: () => 'on' | 'near' | null;
}
/** What of a step she hears: hers before it and after, and any that went down in it. */
export interface RegisHears {
	readonly was: readonly Scout[];
	readonly now: readonly Scout[];
	readonly down: readonly RegisDown[];
	/** Every player, where they stand. */
	readonly ears: readonly Vec3[];
	/** Every player, where they stood at the start of the step, to tell moving from stationary (#4528). */
	readonly wasEars?: readonly Vec3[];
	readonly rumbles?: readonly Rumble[] | undefined;
	/** The run's waves: which one is fought, what the run's picks are drawn from, and any reserves waiting in the sky (#4360). */
	readonly wave: {
		readonly index: number;
		readonly fighting: boolean;
		readonly seed: number;
		readonly left?: number;
	};
	readonly quarry?: RegisQuarry;
	/** The town: its houses, and her plants. */
	readonly layout?: ScoutWorld['layout'];
	/** Protoculture at work. */
	readonly pulses?: readonly Pulse[];
	/** What her plants keep hers from firing at. */
	readonly shelter?: Shelter | undefined;
	/** Where one of them was torn in this step. */
	readonly torn?: Vec3 | undefined;
}

/** Whether `s` is going for somebody: its claw up, or a gun of its lit. */
function strikes(s: Scout): boolean {
	const { claw, soldier, trooper, enforcer, royal } = s;
	if (royal) return royal.act?.kind === 'gun' || royal.act?.kind === 'pods';
	const lit = trooper?.gun.heldMs ?? enforcer?.gun.heldMs ?? null;
	const claws = !!claw && claw.phase !== 'rest';
	return claws || soldier?.laser?.phase === 'aim' || lit !== null || scoutFiring(s);
}
/** Whether it sees somebody, there. */
const sees = (s: Scout) => has(s) && s.alert.sees;
/** Whether it looks for somebody it has not got. */
const seeks = (s: Scout) =>
	scoutUp(s) && !has(s) && (s.alert.state === 'heard' || !!s.mind.search || s.told?.phase === 'go');
/** Whether it feels Protoculture now; any, or one of `pulses`. */
const feels = (s: Scout, pulses?: readonly Pulse[]) => {
	const { felt } = s.mind;
	if (!scoutUp(s) || !felt || felt.quietMs > 0) return false;
	return !pulses || pulses.some((p) => apart(p.at, felt.at) < 0.5);
};
const tendsNow = (s: Scout) => scoutUp(s) && !!s.mind.tends;

/** Tracks how long each player inside a Flower of Life has remained stationary at their stop anchor (#4528). */
function stepFlowerStill(
	prev: readonly FlowerStill[] | undefined,
	ears: readonly Vec3[],
	wasEars: readonly Vec3[] | undefined,
	layout: ScoutWorld['layout'] | undefined,
	fallenAt: Vec3 | null
): readonly FlowerStill[] {
	if (!layout?.flowers?.length) return [];
	const next: FlowerStill[] = [];
	const claimed = new Set<number>();
	for (let idx = 0; idx < ears.length; idx++) {
		const ear = ears[idx]!;
		if (fallenAt && moved3(ear, fallenAt) <= REGIS.flowerStillEps) continue;
		if (!inFlowers(ear, layout)) continue;
		const was = wasEars?.[idx];
		let match = -1;
		if (prev) {
			for (let i = 0; i < prev.length; i++) {
				if (!claimed.has(i) && moved3(prev[i]!.at, ear) <= REGIS.flowerStillEps) {
					match = i;
					break;
				}
			}
		}
		if (match >= 0) {
			claimed.add(match);
			const stayed = !was || moved3(was, prev![match]!.at) <= REGIS.flowerStillEps;
			next.push(
				stayed ? { at: prev![match]!.at, ms: prev![match]!.ms + STEP_MS } : { at: ear, ms: 0 }
			);
		} else {
			const wasHere =
				!!was && inFlowers(was, layout) && moved3(was, ear) <= REGIS.flowerStillEps ? was : null;
			next.push(wasHere ? { at: wasHere, ms: STEP_MS } : { at: ear, ms: 0 });
		}
	}
	return next;
}

/** All that happened in the step that is worth a word. */
function happened(
	h: RegisHears,
	prevFlowerStill: readonly FlowerStill[] | undefined,
	flowerStill: readonly FlowerStill[]
): Happened[] {
	const { was, now, down, quarry, layout, pulses = [], torn, wave } = h;
	const out: Happened[] = [];
	const say = (moment: RegisMoment, at: Vec3 | null | undefined, whom?: number) =>
		out.push({ moment, at: at ?? null, ...(whom === undefined ? {} : { whom }) });
	/** The first of them that is so now, and was not. */
	const began = (is: (s: Scout) => boolean) =>
		now.find((s) => {
			if (!scoutUp(s) || !is(s)) return false;
			const before = was.find((o) => o.id === s.id);
			return !before || !is(before);
		});

	if (quarry?.fallen) say('fallen', quarry.at);
	else if (quarry && quarry.hurt[0] < REGIS.hurt && quarry.hurt[1] >= REGIS.hurt)
		say('hurt', quarry.at);

	const big = down.find((d) => d.kind === 'enforcer' || d.kind === 'royalCommand');
	if (big) say('bigDown', big.at);
	else if (down[0]) say('down', down[0].at);
	if (wave.fighting && invidCount(wave.index) >= REGIS.few.of) {
		const few = Math.max(1, Math.floor(invidCount(wave.index) * REGIS.few.share));
		const reserve = wave.left ?? 0;
		// One shot down before they step is told of as they do (`fell`); reserves in the sky still count as left (#4360).
		const had = was.filter((s) => !s.guest && !s.fell).length + reserve;
		const left = now.filter((s) => !s.guest && scoutUp(s)).length + reserve;
		if (had > few && left && left <= few) say('losing', down[0]?.at);
	}

	if (torn) say('torn', torn);
	// A cell thrown and cracked: one of hers falls for it, or knows it for what it is.
	const cells = pulses.filter((p) => p.loose && !p.rooted);
	const sent = began((s) => !s.kind && s.told?.phase === 'go');
	const knows =
		(sent?.told?.leave.length ? sent : undefined) ?? began((s) => s.royal?.wise === true);
	if (knows) say('decoyed', knows.told?.leave[0] ?? knows.alert.at);
	const falls = cells.length ? now.find((s) => feels(s, cells)) : undefined;
	if (falls && !was.some((s) => feels(s, cells))) say('decoy', falls.mind.felt?.at);

	const winds = began((s) => s.enforcer?.phase === 'lights');
	if (winds) say('enforcer', winds.enforcer?.aim ?? winds.alert.at, winds.id);
	// Of its own accord, and not at her word (#4338).
	const rises = now.find((s) => {
		const from = was.find((o) => o.id === s.id)?.trooper;
		return s.trooper?.phase === 'swell' && from?.phase === 'under' && !from.ordered && scoutUp(s);
	});
	if (rises) say('trooper', rises.position, rises.id);
	const green = began((s) => s.royal?.hue === 'green' && strikes(s));
	if (green) say('green', green.position, green.id);
	const pink = began((s) => s.royal?.hue === 'pink' && sees(s) && !s.royal.roused && !strikes(s));
	if (pink) say('pink', pink.position, pink.id);

	const hides = (s: Scout) => {
		const { at } = s.alert;
		return sees(s) && !!at && inFlowers(at, layout);
	};
	const hid = now.find(hides);
	const lingered = now.find(
		(s) => hides(s) && stillAt(flowerStill, s.alert.at) && !stillAt(prevFlowerStill, s.alert.at)
	);
	if (hid && !was.some(hides)) say('flowers', hid.alert.at);
	else if (lingered) say('flowers', lingered.alert.at);
	if (sent && !knows) say('scout', sent.told?.at);

	const had = was.filter(has);
	const have = now.find(has);
	if (!had.length && have) say('spotted', have.alert.at);
	// None of hers has them now: the last that did is asked. Shot dead, it lost nobody.
	const lost = have ? undefined : had.find((s) => now.some((o) => o.id === s.id && scoutUp(o)));
	if (lost) say('lost', lost.alert.at, lost.id);
	const goes = began((s) => !s.royal && strikes(s));
	if (goes) say('attack', goes.alert.at);
	return out;
}

/** Something to say for its own sake, `r` and `r2` drawn (0 to 1); null: nothing, now. */
function muses(now: readonly Scout[], r: number, r2: number): Happened | null {
	const have = now.find(has);
	const looks = now.find(seeks);
	const at = have?.alert.at ?? looks?.alert.at ?? looks?.told?.at ?? null;
	const { player, control, tends } = REGIS.muse;
	// To a player, only with somebody to speak to.
	if ((have || looks) && r < player) return { moment: 'player', at };
	if (r > 1 - control) return { moment: 'control', at };
	if (have) return null;
	if (looks) return { moment: 'search', at };
	const tender = now.find(tendsNow);
	if (tender && r2 < tends) return { moment: 'tends', at: tender.position, whom: tender.id };
	return { moment: 'idle', at: null };
}

/** Whether what `words` need is so, said through `s` of `at`. */
function fits(
	{ needs }: RegisWords,
	s: Scout,
	at: Vec3 | null,
	h: RegisHears,
	flowerStill: readonly FlowerStill[]
): boolean {
	const { now, layout, shelter, quarry, wave } = h;
	switch (needs) {
		case undefined:
			return true;
		case 'seen':
			return now.some(has);
		case 'felt':
			return now.some((o) => feels(o));
		case 'houses': {
			const { x, z } = at ?? s.position;
			return !!layout?.buildings.some(
				({ lot }) =>
					Math.hypot(Math.max(lot.x0 - x, 0, x - lot.x1), Math.max(lot.z0 - z, 0, z - lot.z1)) <=
					REGIS.house
			);
		}
		case 'machine':
			return !!quarry?.machine();
		case 'offMachine':
			return quarry?.machine() === 'near';
		case 'many':
			return now.some(
				(o) => o.id !== s.id && scoutUp(o) && apart(o.position, s.position) <= REGIS.tells
			);
		case 'later':
			return wave.index >= 1;
		case 'alone':
			return !!quarry?.alone;
		case 'hides':
			return stillAt(flowerStill, at);
		default:
			// 'spares'.
			return now.some((o) => sees(o) && !!shelteredIn(layout?.flowers, shelter, o.alert.at));
	}
}

const toneOf = (moment: RegisMoment): RegisTone => cueOf(moment).tone;
/** Whether `moment` may cut `now` short. A player down ends whatever she was saying to them. */
const cuts = (moment: RegisMoment, now: RegisMoment) =>
	moment === 'fallen' ? now !== 'fallen' : toneOf(moment) === 'urgent' && toneOf(now) === 'calm';

/** Discretionary dialogue cooldowns (`REGIS`), overrideable in tests for pacing comparisons (#4528). */
export interface RegisPace {
	readonly quietMs: readonly [number, number];
	readonly restMs: number;
	readonly museMs: number;
	readonly firstMs: number;
	readonly goneMs: number;
}

/** Her a step on, once the Invid have taken theirs (`holds` for the one she was in), and what she said. */
export function spoken(
	regis: Regis | undefined,
	hears: RegisHears,
	pace: RegisPace = REGIS
): { readonly regis: Regis; readonly said: readonly RegisSaid[] } {
	const { was, now, ears, rumbles, wave } = hears;
	let her = regis ?? QUIET;
	const { flowerStill: prevFlowerStill, ...withoutStill } = her;
	const flowerStill = stepFlowerStill(
		prevFlowerStill,
		ears,
		hears.wasEars,
		hears.layout,
		hears.quarry?.fallen ? hears.quarry.at : null
	);
	her = flowerStill.length ? { ...withoutStill, flowerStill } : withoutStill;
	const lastClip = her.speaks
		? cueOf(her.speaks.moment).lines[her.speaks.line]!.clip
		: her.lastClip;
	const said: RegisSaid[] = [];
	/** `many` draws (0 to 1) nobody has had. */
	const draw = (many: number): number[] => {
		const rnd = seeded((wave.seed ^ Math.imul(her.drawn + 1, 0x85eb_ca6b)) >>> 0);
		her = { ...her, drawn: her.drawn + 1 };
		return Array.from({ length: many }, rnd);
	};
	/** `it` waits for one to be said through, in place of an older like it. */
	const wait = (it: Happened) => {
		const [sort, which] = draw(2) as [number, number];
		const others = her.waits.filter((w) => w.moment !== it.moment);
		her = { ...her, waits: [...others, { ...it, ms: 0, sort, which }] };
	};
	/** Told to rise, all those under the ground are spoken to, and none is there to speak through. */
	const below = (moment: RegisMoment) =>
		moment === 'trooper' ? now.filter((s) => s.trooper && buried(s)).map((s) => s.id) : [];
	/** The most pressing of `waits` she has a line for, and one to say it through. */
	const ready = (waits: readonly Waiting[], keep?: number) => {
		const inTurn = [...waits].sort((a, b) => MOMENTS.indexOf(b.moment) - MOMENTS.indexOf(a.moment));
		for (const it of inTurn) {
			const { to, lines } = cueOf(it.moment);
			const s = chosen(it, now, ears, rumbles, {
				...(to && it.whom !== undefined ? { to: [it.whom, ...below(it.moment)] } : {}),
				...(keep === undefined ? {} : { keep }),
				// Nobody is left for it to go for.
				any: it.moment === 'fallen'
			});
			const sceneFit = s
				? lines.flatMap((words, k) => (fits(words, s, it.at, hears, flowerStill) ? [k] : []))
				: [];
			const fit = sceneFit.filter((k) => lines[k]!.clip !== lastClip);
			if (s && fit.length) return { it, s, fit, sceneFit };
		}
		return null;
	};
	const start = ({ it, s, fit, sceneFit }: NonNullable<ReturnType<typeof ready>>) => {
		const { moment, at } = it;
		// Of a wave, or of nobody: to whoever of them is by it.
		const whom = it.whom ?? (at ? undefined : nearest(s, now)?.id);
		const used = her.used[moment] ?? [];
		let left = fit.filter((k) => !used.includes(k));
		const again = !left.length;
		// All that fit have been said: any but the last of this moment (and never `lastClip`, already out of `fit`).
		if (again) left = fit.filter((k) => k !== used.at(-1));
		if (!left.length) left = fit;
		const line = left[Math.floor(draw(1)[0]! * left.length)]!;
		const kept = again ? used.filter((k) => !sceneFit.includes(k)) : used;
		const words = cueOf(moment).lines[line]!;
		const lastsMs = words.ms;
		her = {
			...her,
			// What else was waiting is old news by the end of it, but a wave.
			waits: her.waits.filter((w) => w.moment === 'wave' && moment !== 'wave'),
			used: { ...her.used, [moment]: [...kept, line] },
			lastClip: words.clip,
			speaks: {
				...{ who: s.id, moment, line, at, ms: 0, lastsMs },
				...(whom === undefined ? {} : { whom })
			}
		};
		const what = s.kind ?? 'scout';
		said.push({ kind: 'starts', who: s.id, what, at: s.position, moment, line, lastsMs });
	};

	const { speaks } = her;
	const quietMs = speaks ? her.quietMs : Math.max(0, her.quietMs - STEP_MS);
	const restMs = speaks ? her.restMs : Math.max(0, her.restMs - STEP_MS);
	const waits = her.waits
		.map((w) => ({ ...w, ms: w.ms + STEP_MS }))
		.filter((w) => w.ms <= cueOf(w.moment).freshMs);
	her = { ...her, quietMs, restMs, waits };
	if (her.wave !== wave.index && wave.fighting) {
		her = { ...her, wave: wave.index };
		wait({ moment: 'wave', at: null });
	}
	/** Whether she would speak of `moment` now, and so listens for it. */
	const listens = (moment: RegisMoment) => {
		if (speaks) return cuts(moment, speaks.moment);
		// A player goes down once: only her being gone keeps her from a word on it.
		if (moment === 'fallen') return restMs <= pace.restMs;
		return toneOf(moment) === 'urgent' ? !restMs : !quietMs;
	};
	for (const it of happened(hears, prevFlowerStill, flowerStill)) if (listens(it.moment)) wait(it);

	if (speaks) {
		const { who, moment, line } = speaks;
		// As `holds` had it: what the step itself did to it counts from the next.
		const ends = stops(
			was.find((s) => s.id === who),
			rumbles
		);
		const ms = speaks.ms + STEP_MS;
		const over = ms >= speaks.lastsMs - 1e-6;
		const next =
			ends || over
				? null
				: ready(
						her.waits.filter((w) => cuts(w.moment, moment)),
						who
					);
		if (!ends && !over && !next) return { regis: { ...her, speaks: { ...speaks, ms } }, said };
		const it = now.find((s) => s.id === who) ?? was.find((s) => s.id === who);
		const by = {
			...{ who, moment, line },
			what: it?.kind ?? ('scout' as const),
			at: it?.position ?? speaks.at ?? { x: 0, y: 0, z: 0 }
		};
		const why = ends ?? (next ? 'urgent' : null);
		const [least, most] = pace.quietMs;
		const gone = why === 'down' ? pace.goneMs : null;
		her = {
			...her,
			speaks: null,
			...(lastClip ? { lastClip } : {}),
			waits: her.waits.filter((w) => w.moment === 'wave'),
			quietMs: gone ?? least + (most - least) * draw(1)[0]!,
			restMs: gone ?? pace.restMs,
			museMs: pace.museMs
		};
		said.push(why ? { ...by, kind: 'cut', why } : { ...by, kind: 'over' });
		if (next) start(next);
		return { regis: her, said };
	}

	if (!quietMs && !restMs && !her.waits.some((w) => toneOf(w.moment) === 'calm')) {
		const museMs = her.museMs - STEP_MS;
		her = { ...her, museMs: museMs > 0 ? museMs : pace.museMs };
		if (museMs <= 0) {
			const [r, r2] = draw(2) as [number, number];
			const it = muses(now, r, r2);
			if (it) wait(it);
		}
	}
	const next = ready(her.waits.filter((w) => w.moment !== 'wave' || !quietMs));
	if (next) start(next);
	return { regis: her, said };
}

/** `scouts` once she has `said` that: told to rise, every Shock Trooper under the ground does (#4338). */
export const obeyed = (scouts: readonly Scout[], said: readonly RegisSaid[]): readonly Scout[] =>
	said.some((s) => s.kind === 'starts' && s.moment === 'trooper') ? scouts.map(toldToRise) : scouts;

/** What `RunRules.scouts.regis` brings with it. */
export const REGIS_CODE = { holds, spoken, obeyed, shown } as const;

/** `rules` without her, for the tools that watch or measure the Invid by themselves. The game never asks for it. */
export function herless(rules: RunRules): RunRules {
	if (!rules.scouts) return rules;
	const { regis, ...scouts } = rules.scouts;
	void regis;
	return { ...rules, scouts };
}
