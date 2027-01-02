/**
 * Minmei's cassette (#450, the roguelike loop, PR #429's design note). Straight
 * out of the show, where Minmei's songs stun the Zentraedi:
 *
 * - A cassette lies in a **record store**, and a **stereo** stands in a
 *   separate electronics shop, far across the city (#439 `spread`). Both are
 *   shop units of ordinary generated buildings, found on foot, never spotted:
 *   the record store has its signs only up close (render/city/cassetteView).
 * - **Carrying it is protoculture** (#444): one tick on every bar. **Playing
 *   it costs that tick** (David).
 * - Played, it **plays once in full, then stops** (#1969, David: "make the
 *   song play once in full"; it looped until the stereo was destroyed before).
 *   Each Zentraedi it takes is **enraptured for a while** (`rapture*Ms`, less
 *   for stronger foes), a countdown beside its pink note, then shakes it off
 *   and is **immune to that boombox** for the run (`caughtBy` on its record).
 *   The disc goes in first with David's click (#881, `insertMs`): the song
 *   starts when that ends. It plays **alone for a beat** first (#748, `leadMs`). Then every
 *   Zentraedi in earshot (#449's `heard`) is **transfixed**: it turns,
 *   looks up, drifts slowly to the music and holds there, guns quiet, until
 *   attacked. A battle pod on its legs runs there down the streets instead
 *   (#892, core/cassette/songRun, `?songrun=off`). A quick cutscene watches
 *   the nearest from behind.
 * - **A hit wakes only the one hit** (the note's open question 3; its
 *   recommendation, shipped as a logged guess).
 * - **The boss only staggers** (David): it reels for a few seconds, then
 *   shakes it off and comes back angrier, spotting you at once with its guns
 *   cool. Its escorts stay held.
 * - **The stereo is destroyed** by a Zentraedi blowing up beside it, by a
 *   dumbfire's big blast, or with its building (`wreckBuilding`, with
 *   Building destruction on, #454). The song cuts out, and every held
 *   Zentraedi wakes. Either shop falling before the song is played loses it
 *   for the run (#531).
 *
 * - **Three of each** (#1482): three record stores, each with one disc, and
 *   three radio shops, each with a boombox, spread across the city
 *   (core/cassette/sites), so the song is a choice of route. Any disc plays
 *   in any boombox. One disc is out at a time (carried, put down or
 *   playing): the others stay on their shelves till that one is spent. The
 *   playing boombox destroyed, the song cuts out and every held Zentraedi
 *   wakes, and another disc in another boombox plays it again, holding
 *   anyone (the woken too: it is a new song). The song is lost for the run
 *   only when every source is gone: no disc left to take or carry, or no
 *   boombox standing. Scout's reading, shipped as a guess (Taste.md).
 *
 * Standard since David kept it (#606, #623); `?cassette=off` is the kill switch.
 * Engine-free and seeded. Every number in CASSETTE is a guess (taste:pacing),
 * not yet seen by David.
 */
import { foeById, type FoeHolder } from '../body/foes';
import type { Lead } from '../guide/lead';
import type { PlayerId } from '../players/id';
import { carriedHere } from '../hand/hand';
import { heard, type Noise } from '../guide/alert';
import { clamp, length, multiply, rotateVector, slerp, sub, type Quat, type Vec3 } from '../math';
import { CRAFTS } from '../craft';
import { lookRotation } from '../mission/sequencer';
import type { CassetteSites, Shop } from './sites';
import { FILM_CLIPS, pickFilmSet } from '../audio/film';
import { alongRoute, routeLength } from './songRun';
import { MINMEI_SONG_SECONDS } from '../audio/cassetteSong';
import { FRESH_TICK, type TickFill } from '../meters/meters';

export const CASSETTE = {
	/**
	 * Record stores, each with one of Minmei's discs, and radio shops, each
	 * with a boombox (#1482, David: "multiple record stores throughout the
	 * city... maybe three"): this many of each.
	 */
	shops: 3,
	/** No two record stores, and no two radio shops, closer than this, lot to lot (m): different parts of the city. */
	spacing: 600,
	/** A record store keeps this much clear ground from every radio shop's lot (m): a walk, never next door. */
	apart: 300,
	/** Metres in through the shop door the tape lies, and the stereo stands. */
	tapeIn: 2.2,
	stereoIn: 2.6,
	/** On foot, within this on plan (m) of the tape or the stereo, the context press takes or plays. */
	reach: 2.2,
	/** And this far over or under the pilot's feet (m): not from the floor above. */
	sameFloor: 1.5,
	/**
	 * Its earshot (m, #449): the loudest sound in the city (the note), past
	 * the afterburner's 850.
	 */
	earshot: 900,
	/**
	 * A held Zentraedi stands on its feet on the street before the shop (#786,
	 * David: "standing on the ground in front of the radio, not floating in
	 * mid air"): its spot is `holdOut` out from the door (the middle of the
	 * street), the next `holdSpread` along it (core/cassette/sites holdSpots
	 * moves each clear of buildings, cars, posts and the others).
	 */
	holdSpread: 18,
	holdOut: 14,
	/** A spot keeps this much ground clear round it (m): a battle pod's legs. */
	holdClear: 6,
	/** ...this high (m): it stands under nothing. */
	holdTall: 22,
	/**
	 * A foe without legs (the Female Power Armor, with the pods off) stands
	 * upright, its body this far over its soles (m): the model's feet are at
	 * y = -8.4 as loaded (core/craft queadluun).
	 */
	armourStand: 8.4,
	/** It turns to the sound (ms), looks up (ms), then drifts to it this fast (m/s). */
	turnMs: 1200,
	lookMs: 900,
	walk: 9,
	/**
	 * A pod on its legs runs down the streets to it instead (#892, David: "have
	 * them run down the streets"; core/cassette/songRun): this fast (m/s), up
	 * to it at `runAccel` (m/s²), after dropping to the street at `drop` (m/s)
	 * if the song caught it mid-jump. Its stride, and so its legs' cadence,
	 * follows the ground it covers (core/foes/podGait).
	 */
	run: 30,
	runAccel: 20,
	drop: 30,
	/** Rising over the roofs between, m/s, and the margin over them (m). */
	climb: 10,
	overRoofs: 12,
	/**
	 * The song plays alone this long (ms) before any Zentraedi notices it and
	 * the cutscene cuts to the nearest turning (#748): a beat of music over the
	 * empty street first. `?cassettebeat=off` makes it 0.
	 */
	leadMs: 2000,
	/**
	 * The disc going into the boombox (#881): David's insert click plays this
	 * long (ms, the whole clip, core/audio/film boombox_disc_insert) before the
	 * song starts. Everything timed off the song (the beat, the hold, the
	 * cutscene) counts from the song, not the press.
	 */
	insertMs: Math.round(FILM_CLIPS.boombox_disc_insert.seconds * 1000),
	/** The cutscene (ms): from behind the nearest held one. */
	cutsceneMs: 4800,
	/** ...this far behind it and this high over it (m). */
	cutBack: 38,
	cutUp: 9,
	/** The boss reels this long (ms), then comes back angrier. */
	staggerMs: 3500,
	/**
	 * How long the song holds each Zentraedi it takes (ms, #1969, David:
	 * "Rapture duration shortened for stronger enemies"), counted from the
	 * moment it hears it: a grunt (battle pods, tactical pods), a heavy (Glaug
	 * officers, the green Queadluun-Rau), the siege walker. The boss reels for
	 * `staggerMs`. Then it wakes, and that boombox never holds it again.
	 */
	raptureGruntMs: 40_000,
	raptureHeavyMs: 25_000,
	raptureSiegeMs: 15_000,
	/** The countdown beside the note blinks for this long before it wakes (ms, #1969). */
	blinkMs: 3000,
	/** The song plays once in full (#1969): this long (ms), from its start, then stops. */
	songMs: MINMEI_SONG_SECONDS * 1000,
	/** Its head shakes this far (radians) this fast (Hz) while it reels. */
	reel: 0.35,
	reelHz: 2.2,
	/** A Zentraedi blowing up within this (m) of the stereo takes it out. */
	foeBlast: 80,
	/** A dumbfire bursting within this (m) does (core/missile/dumbfire's 48 m blast, and a little). */
	dumbBlast: 55
} as const;

export type CassetteTuning = { readonly [K in keyof typeof CASSETTE]: number };

const switchedOff = (search: string, name: string) => {
	const word = new URLSearchParams(search).get(name)?.trim().toLowerCase();
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	return word === 'off' || word === '0' || word === 'false';
};

/** Minmei's cassette is in the city (#450, standard since #623); false with `?cassette=off`, `0` or `false`. */
export function cassetteEnabled(search: string): boolean {
	return !switchedOff(search, 'cassette');
}

/**
 * The cassette's numbers this run: CASSETTE, with no lead-in beat (#748)
 * under `?cassettebeat=off`, `0` or `false`: the Zentraedi notice at once.
 * Under `?newsfx=off` there is no insert click (#881), so the song starts on
 * the press, as before it.
 */
export function cassetteTuning(search: string): CassetteTuning {
	const noBeat = switchedOff(search, 'cassettebeat');
	const noClick = !pickFilmSet(search).fresh;
	if (!noBeat && !noClick) return CASSETTE;
	return { ...CASSETTE, ...(noBeat ? { leadMs: 0 } : {}), ...(noClick ? { insertMs: 0 } : {}) };
}

/**
 * Where the disc in play is this run (#918, #1482): none out yet (`shelf`:
 * every disc still in its store), in the pilot's hand, put down in the street
 * (core/hand: where), in a boombox, or no song left this run (`silent`).
 * One disc is out at a time: while one is carried, put down or playing, the
 * other discs stay on their shelves.
 */
export type CassettePhase = 'shelf' | 'carried' | 'dropped' | 'playing' | 'silent';

/** One record store's own state (#1482): whether its disc is still on its shelf. */
export interface StoreState {
	readonly disc: boolean;
	/**
	 * What its disc's tick of protoculture held when the disc was last put
	 * down (#2710): taking it again, off the street or this shelf, gives that
	 * back. Absent: never put down, a full tick.
	 */
	readonly tick?: TickFill;
}

/** One radio shop's own state (#1482): whether its boombox still stands. */
export interface StereoState {
	readonly standing: boolean;
}

export interface Cassette {
	readonly phase: CassettePhase;
	/**
	 * The run's clock when the song starts: `insertMs` after the press that put
	 * the disc in (#881), so for that long it lies ahead of the clock. Null
	 * before the press.
	 */
	readonly playedAt: number | null;
	/** Who put the disc in (#4582): only they get the cutscene and hold. Absent: a player alone. */
	readonly playedBy?: PlayerId;
	/** The cutscene's subject (a foe's id, #1540: body/foes `idOf`), and where the eye stands. */
	readonly shot: { readonly foe: number; readonly eye: Vec3 } | null;
	/** Each record store's state, in CassetteSites `stores` order (#1482). */
	readonly stores: readonly StoreState[];
	/** Each radio shop's state, in CassetteSites `stereos` order. */
	readonly stereos: readonly StereoState[];
	/** The boombox the disc plays in (its index in `stereos`), while `playing`; else null. */
	readonly on: number | null;
	/** The record store the disc out came from (its index), so it goes home to that shelf (#924); null with none out. */
	readonly from: number | null;
	/** `carried` in another player's hand (#2427): their id. Absent: this one's own, or nobody's. */
	readonly heldBy?: string;
}

/**
 * When the radar marks the boomboxes (#2312). David, 2026-12-20: "not show
 * them on the radar until you have a [Minmei] disc in your possession. That
 * way, it's guiding you to where the disc is first, and once you have the
 * disc, then it's guiding you to where the boombox is." So by default
 * (`disc`) they are marked only while the disc is carried; put down, back on
 * a shelf or playing, they are not, and the radar leads to the disc. The
 * disc is one shared errand (#1482), so in co-op `carried` is any teammate
 * holding it. David kept it on 2026-12-21 (#2414); #690's from-the-start
 * rule is gone.
 */
/** Whether the standing boomboxes are marked on the radar and from the cockpit now (#690, #2312). */
export function boomboxesMarked(phase: CassettePhase | null | undefined): boolean {
	return phase === 'carried';
}

/** A fresh run's: every disc on its shelf, every boombox standing, one of each per shop in `sites`. */
export function createCassette(
	sites: Pick<CassetteSites, 'stores' | 'stereos'> | null = null
): Cassette {
	const stores = sites?.stores.length ?? CASSETTE.shops;
	const stereos = sites?.stereos.length ?? CASSETTE.shops;
	return {
		phase: 'shelf',
		playedAt: null,
		shot: null,
		stores: Array.from({ length: stores }, () => ({ disc: true })),
		stereos: Array.from({ length: stereos }, () => ({ standing: true })),
		on: null,
		from: null
	};
}

/** What the context press does now (the Get out slot, #222): take a disc, play it, or nothing. */
export type CassetteOffer = 'take' | 'play' | null;

const within = (pilot: Vec3, at: Vec3, t: CassetteTuning) =>
	Math.hypot(pilot.x - at.x, pilot.z - at.z) <= t.reach && Math.abs(pilot.y - at.y) <= t.sameFloor;

/** A disc still on store `i`'s shelf. */
export const discOnShelf = (c: Cassette, i: number): boolean => c.stores[i]?.disc ?? false;

/** Boombox `j` still stands. */
export const stereoStands = (c: Cassette, j: number): boolean => c.stereos[j]?.standing ?? false;

/** What the press would act on at the pilot's feet (#1482): which shop, and its spot. */
export interface CassetteSpot {
	readonly offer: 'take' | 'play';
	/** The shop's index: in `stores` for a take, `stereos` for a play. */
	readonly shop: number;
	readonly at: Vec3;
}

/**
 * The pilot's feet at `pilot` (null in the machine): the nearest shop a press
 * acts on. With no disc out, a record store with its disc still on its shelf
 * (take); carrying one, a boombox still standing (play: any disc plays in any
 * boombox). Nothing while a disc lies in the street or plays (one disc out at
 * a time), or once no song is left.
 */
export function cassetteSpot(
	c: Cassette | null | undefined,
	s: CassetteSites | null | undefined,
	pilot: Vec3 | null,
	t: CassetteTuning = CASSETTE
): CassetteSpot | null {
	if (!c || !s || !pilot) return null;
	const offer = c.phase === 'shelf' ? 'take' : carriedHere(c) ? 'play' : null;
	if (!offer) return null;
	const shops = offer === 'take' ? s.stores : s.stereos;
	let best: CassetteSpot | null = null;
	let gap = Infinity;
	shops.forEach((shop, i) => {
		const open = offer === 'take' ? discOnShelf(c, i) : stereoStands(c, i);
		if (!open || !within(pilot, shop.at, t)) return;
		const d = Math.hypot(pilot.x - shop.at.x, pilot.z - shop.at.z);
		if (d < gap) {
			gap = d;
			best = { offer, shop: i, at: shop.at };
		}
	});
	return best;
}

/** The pilot's feet at `pilot` (null in the machine): what a press does. */
export function cassetteOffer(
	c: Cassette | null | undefined,
	s: CassetteSites | null | undefined,
	pilot: Vec3 | null,
	t: CassetteTuning = CASSETTE
): CassetteOffer {
	return cassetteSpot(c, s, pilot, t)?.offer ?? null;
}

/**
 * Whether a song can still be played this run (#1482): a boombox stands, and
 * a disc is out (carried, put down) or still on a shelf. With a song playing,
 * true.
 */
export function songLeft(c: Cassette): boolean {
	if (c.phase === 'playing') return true;
	if (c.phase === 'silent') return false;
	const boombox = c.stereos.some((s) => s.standing);
	const disc = c.phase === 'carried' || c.phase === 'dropped' || c.stores.some((s) => s.disc);
	return boombox && disc;
}

/** `c` with no song left made `silent` (#1482: only when every source is gone). */
const settle = (c: Cassette): Cassette =>
	c.phase !== 'silent' && !songLeft(c) ? { ...c, phase: 'silent', from: null } : c;

/** The disc on store `i`'s shelf taken (#450): in the hand now. */
export function takeDisc(c: Cassette, i: number): Cassette {
	if (c.phase !== 'shelf' || !discOnShelf(c, i)) return c;
	return {
		...c,
		phase: 'carried',
		from: i,
		stores: c.stores.map((s, k) => (k === i ? { ...s, disc: false } : s))
	};
}

/** The disc carried put down in the street (#918), its tick holding `tick` (#2710). */
export function putDownDisc(c: Cassette, tick: TickFill): Cassette {
	return {
		...c,
		phase: 'dropped',
		stores: c.stores.map((s, k) => (k === c.from ? { ...s, tick } : s))
	};
}

/** What the tick of the disc out holds (#2710): full, unless it has been put down before. */
export function discTick(c: Cassette): TickFill {
	return (c.from === null ? undefined : c.stores[c.from]?.tick) ?? FRESH_TICK;
}

/** `c` without its song starter (#4582): when a song stops or a new one starts. */
function withoutPlayedBy(c: Cassette): Cassette {
	if (c.playedBy === undefined) return c;
	const out = { ...c };
	delete (out as { playedBy?: PlayerId }).playedBy;
	return out;
}

/** The disc carried put into boombox `j` (#450, #881): the song starts at `songAt`. */
export function playDisc(c: Cassette, j: number, songAt: number, by?: PlayerId): Cassette {
	if (!carriedHere(c) || !stereoStands(c, j)) return c;
	return {
		...withoutPlayedBy(c),
		phase: 'playing',
		on: j,
		playedAt: songAt,
		...(by === undefined ? {} : { playedBy: by }),
		shot: null,
		from: null
	};
}

/** The disc put down gone home (#924): back on the shelf of the store it came from. */
export function shelveDisc(c: Cassette): Cassette {
	if (c.phase !== 'dropped') return c;
	const i = c.from;
	return {
		...c,
		phase: 'shelf',
		from: null,
		stores: c.stores.map((s, k) => (k === i ? { ...s, disc: true } : s))
	};
}

/** The boombox the song plays from (#1482), or null with none playing. */
export function playingStereo(
	c: Cassette | null | undefined,
	s: CassetteSites | null | undefined
): Shop | null {
	if (!c || !s || c.phase !== 'playing' || c.on === null) return null;
	return s.stereos[c.on] ?? null;
}

/**
 * The song played out in full (#1969): it stops, and the disc stays in the
 * boombox, spent. The boombox still stands: another disc plays in it, but
 * the Zentraedi it caught stay immune to it. With no song left, `silent`.
 */
export function songEnded(c: Cassette): Cassette {
	if (c.phase !== 'playing') return c;
	return settle({ ...withoutPlayedBy(c), phase: 'shelf', on: null, shot: null });
}

/** The song has played out in full by `clock` (#1969): `songMs` from its start. */
export function songDone(
	c: Cassette | null | undefined,
	clock: number,
	t: CassetteTuning = CASSETTE
): boolean {
	return songOn(c, clock) && clock - c!.playedAt! >= t.songMs - SLACK_MS;
}

/**
 * The playing boombox destroyed (#450): it stands no more, and the song cuts
 * out. Another disc to another boombox plays it again (#1482); with none
 * left, there is no song this run.
 */
export function stereoLost(c: Cassette): Cassette {
	if (c.phase !== 'playing' || c.on === null) return c;
	const j = c.on;
	// The cutscene goes with its song (#1482: the next song has its own).
	return settle({
		...withoutPlayedBy(c),
		phase: 'shelf',
		on: null,
		shot: null,
		stereos: c.stereos.map((s, k) => (k === j ? { ...s, standing: false } : s))
	});
}

/**
 * What the shops show this frame (#1482): each record store's disc on its
 * shelf or not, each boombox's look (`shelf` standing quiet, `playing` its
 * display lit, `silent` destroyed: dark and smoking, #787), and whether the
 * disc out is drawn loose (#918), in the hand or in the street.
 */
export interface CassetteShown {
	readonly discs: readonly boolean[];
	readonly stereos: readonly CassettePhase[];
	readonly loose: boolean;
}

/** What the run's cassette shows (#1482): read off its state, never changing it. */
export function cassetteShown(c: Cassette): CassetteShown {
	return {
		discs: c.stores.map((s) => s.disc),
		stereos: c.stereos.map((s, j) =>
			!s.standing ? 'silent' : c.phase === 'playing' && c.on === j ? 'playing' : 'shelf'
		),
		loose: c.phase === 'carried' || c.phase === 'dropped'
	};
}

/** Float slack on the run's clock, a sum of 1000/60 ms steps. */
const SLACK_MS = 1e-6;

/**
 * The song is heard at `clock` (#881): the disc is in and its insert click
 * has played out. False while the click plays, and once the stereo is gone.
 */
export function songOn(c: Cassette | null | undefined, clock: number): boolean {
	return !!c && c.phase === 'playing' && c.playedAt !== null && clock >= c.playedAt - SLACK_MS;
}

/**
 * The song has played alone its beat by `clock` (#748): the Zentraedi in
 * earshot notice it from now on. False before it is put on.
 */
export function beatOver(
	c: Cassette | null | undefined,
	clock: number,
	t: CassetteTuning = CASSETTE
): boolean {
	return !!c && c.playedAt !== null && clock - c.playedAt >= t.leadMs - SLACK_MS;
}

/** The beat ends at the step of `stepMs` ending at `clock`: the one the cutscene picks its Zentraedi in. */
export function beatEnds(
	c: Cassette | null | undefined,
	clock: number,
	stepMs: number,
	t: CassetteTuning = CASSETTE
): boolean {
	return beatOver(c, clock, t) && !beatOver(c, clock - stepMs, t);
}

/**
 * The cutscene is on for `you` at `clock`: from the beat's end (#748), for
 * `cutsceneMs`. In co-op (#4582) only the player who started the song watches
 * it; in single player both `playedBy` and `you` are undefined.
 */
export function cutsceneOn(
	c: Cassette | null | undefined,
	clock: number,
	t: CassetteTuning = CASSETTE,
	you?: PlayerId
) {
	return (
		!!c?.shot &&
		c.playedAt !== null &&
		c.playedBy === you &&
		beatOver(c, clock, t) &&
		clock - c.playedAt < t.leadMs + t.cutsceneMs
	);
}

// --- Held -------------------------------------------------------------------

/**
/**
 * A Zentraedi the song holds. `held`: turning, looking up, drifting to the
 * music, then standing there, for `forMs`. `reeling`: the boss, clutching its
 * head. `woken`: attacked, its rapture over, the song ended or the stereo
 * gone; the boombox that caught it never holds it again this run (#1969,
 * `caughtBy` on its record), though another boombox's song can, once.
 */
export interface Transfix {
	readonly state: 'held' | 'reeling' | 'woken';
	/** Ms in this state. */
	readonly ms: number;
	/** How long the song holds it (ms, #1969, `raptureMs`): it wakes when `ms` reaches it. */
	readonly forMs: number;
	/** Where it drifts to and stands, and the height it crosses the roofs at. */
	readonly hold: Vec3;
	readonly cruise: number;
	/** Where it faced when it heard it: it turns from here. */
	readonly from: Quat;
	/**
	 * A pod's run down the streets (#892, core/cassette/songRun): where it
	 * starts, at its standing height, then each corner, then `hold`. Absent
	 * or null: it drifts over the roofs (#786).
	 */
	readonly route?: readonly Vec3[] | null;
	/** Metres run along `route`, and its pace now (m/s). */
	readonly along?: number;
	readonly speed?: number;
}

/** How long the song holds `lead` (ms, #1969): less the stronger it is; the boss reels `staggerMs`. */
export function raptureMs(lead: Pick<Lead, 'role'>, t: CassetteTuning = CASSETTE): number {
	switch (lead.role) {
		case 'boss':
			return t.staggerMs;
		case 'siege':
			return t.raptureSiegeMs;
		case 'officer':
		case 'armour':
			return t.raptureHeavyMs;
		default:
			return t.raptureGruntMs;
	}
}

/**
 * The countdown beside `lead`'s note (#1969): whole seconds till it wakes,
 * counting down, and whether it blinks (its last `blinkMs`). Null when the
 * song does not hold it.
 */
export function raptureCountdown(
	lead: Lead | null | undefined,
	t: CassetteTuning = CASSETTE
): { readonly seconds: number; readonly blink: boolean } | null {
	const tf = lead?.transfix;
	if (!tf || tf.state === 'woken') return null;
	const left = Math.max(0, tf.forMs - tf.ms);
	return { seconds: Math.ceil(left / 1000 - SLACK_MS), blink: left <= t.blinkMs };
}

/** Whether the song from boombox `stereo` (its index) may take `lead` (#1969): it never caught it before. */
export const caughtBefore = (lead: Pick<Lead, 'caughtBy'>, stereo: number): boolean =>
	lead.caughtBy?.includes(stereo) ?? false;

/** Still in the song's hold: held, or the boss reeling. */
export const spellbound = (lead: Lead | null | undefined): boolean =>
	!!lead?.transfix && lead.transfix.state !== 'woken';

/** The song, as #449's ears hear it: a noise at the boombox playing it, `earshot` round. */
export const song = (stereo: Shop, t: CassetteTuning = CASSETTE): Noise => ({
	at: stereo.at,
	reach: t.earshot
});

/** Whether a Zentraedi at `at` hears the song from `stereo`. */
export const hearsSong = (at: Vec3, stereo: Shop, t: CassetteTuning = CASSETTE): boolean =>
	heard(at, [song(stereo, t)]) !== null;

/**
 * Where held Zentraedi stand, on plan, with no city to clear them against:
 * on the street before the stereo's shop, `holdOut` out from the door, each
 * `holdSpread` along the street from the last (`slot` 0, 1, 2...: centre, one
 * side, the other). `y` is the street (0, where guide/roam keeps a walker's soles): their soles, not
 * their bodies (`standAt`). core/cassette/sites holdSpots is the real thing.
 */
export function holdPoint(stereo: Shop, slot: number, t: CassetteTuning = CASSETTE): Vec3 {
	const { door, out } = stereo;
	const mx = (door.a[0] + door.b[0]) / 2;
	const mz = (door.a[1] + door.b[1]) / 2;
	const side = slot === 0 ? 0 : (slot % 2 === 1 ? 1 : -1) * Math.ceil(slot / 2) * t.holdSpread;
	return {
		x: mx + out.x * t.holdOut - out.z * side,
		y: 0,
		z: mz + out.z * t.holdOut + out.x * side
	};
}

/** A foe's body over its soles, standing (m): a walker's `stand`, else the power armour's. */
export const standOf = (lead: Lead, t: CassetteTuning = CASSETTE): number =>
	lead.walker?.stand ?? t.armourStand;

/** Where `lead`'s body is, standing on its feet at the spot `feet`. */
export const standAt = (lead: Lead, feet: Vec3, t: CassetteTuning = CASSETTE): Vec3 => ({
	x: feet.x,
	y: feet.y + standOf(lead, t),
	z: feet.z
});

/**
 * Which of `spots` (best first) a Zentraedi the song takes now stands at: the
 * first no other held one stands at (`taken`, their holds' soles or bodies,
 * on plan). Past them all, `holdPoint`'s along the street.
 */
export function freeSpot(
	spots: readonly Vec3[],
	taken: readonly Vec3[],
	stereo: Shop,
	t: CassetteTuning = CASSETTE
): Vec3 {
	const used = (p: Vec3) => taken.some((q) => Math.hypot(q.x - p.x, q.z - p.z) < 1);
	const free = spots.find((p) => !used(p));
	if (free) return free;
	for (let slot = 0; ; slot++) {
		const p = holdPoint(stereo, slot, t);
		if (!used(p)) return p;
	}
}

/** The roofs a straight line on plan from `a` to `b` crosses: the highest, from `tops(x, z)`. */
function highestBetween(a: Vec3, b: Vec3, tops: (x: number, z: number) => number): number {
	const d = Math.hypot(b.x - a.x, b.z - a.z);
	const n = Math.max(1, Math.ceil(d / 16));
	let top = 0;
	for (let k = 0; k <= n; k++) {
		const f = k / n;
		top = Math.max(top, tops(a.x + (b.x - a.x) * f, a.z + (b.z - a.z) * f));
	}
	return top;
}

/**
 * The song takes `lead`: it will stand at `hold` (its body, on its feet:
 * `standAt`), crossing the roofs between at `cruise`. A boss reels instead. `tops(x, z)` is the roof height there
 * (0 over the street).
 */
export function transfix(
	lead: Lead,
	hold: Vec3,
	tops: (x: number, z: number) => number,
	t: CassetteTuning = CASSETTE,
	/** Its run down the streets to `hold` (#892, songRun songRoute), corners then `hold`: a pod on its legs only. */
	route: readonly Vec3[] | null = null,
	/** The boombox playing (its index, #1969): it never holds this one again. */
	stereo = 0
): Lead {
	if (lead.transfix) return lead;
	const run =
		route && lead.walker && lead.role !== 'boss'
			? [{ x: lead.position.x, y: hold.y, z: lead.position.z }, ...route]
			: null;
	// Over a roof, its soles clear it by `overRoofs`; over the street it keeps its height.
	const roofs = highestBetween(lead.position, hold, tops);
	const cruise = Math.max(
		hold.y,
		lead.position.y,
		roofs > 0 ? roofs + t.overRoofs + standOf(lead, t) : 0
	);
	const caught = lead.caughtBy ?? [];
	return {
		...lead,
		before: lead.position,
		moving: false,
		caughtBy: caught.includes(stereo) ? caught : [...caught, stereo],
		transfix: {
			state: lead.role === 'boss' ? 'reeling' : 'held',
			ms: 0,
			forMs: raptureMs(lead, t),
			hold,
			cruise,
			from: lead.orientation,
			...(run ? { route: run, along: 0, speed: 0 } : {})
		}
	};
}

/** Attacked, shaken off or the song gone: it is itself again, and that boombox never holds it again. */
export function wake(lead: Lead): Lead {
	if (!lead.transfix || lead.transfix.state === 'woken') return lead;
	return { ...lead, transfix: { ...lead.transfix, state: 'woken', ms: 0 } };
}

const flat = (v: Vec3): Vec3 => {
	const l = Math.hypot(v.x, v.z);
	return l > 1e-6 ? { x: v.x / l, y: 0, z: v.z / l } : { x: 0, y: 0, z: 1 };
};

/**
 * One fixed step of a held Zentraedi: it turns to the sound, looks up, then
 * rises over the roofs between if it must, drifts to its spot, and settles
 * there facing the shop, till its rapture (`forMs`) is over. A boss reels where
 * it is for `staggerMs`; then it is `woken` (the caller makes it angrier:
 * core/run). Its guns are quiet.
 */
export function stepHeld(
	lead: Lead,
	stereo: Vec3,
	dtMs: number,
	t: CassetteTuning = CASSETTE,
	/** It wears the power armour, which flies pitched (core/craft); false, a figure standing as it flies (#1289, Miriya). */
	pitched = true
): Lead {
	const tf = lead.transfix!;
	const ms = tf.ms + dtMs;
	const p = lead.position;
	const toSong = flat(sub(stereo, p));
	if (tf.state === 'reeling') {
		if (ms >= tf.forMs - SLACK_MS) return wake({ ...lead, before: p });
		// Clutching its head: a shake, side to side, under a stoop.
		const shake = Math.sin((ms / 1000) * t.reelHz * 2 * Math.PI) * t.reel;
		const fwd = rotateVector(tf.from, { x: 0, y: 0, z: 1 });
		const f = flat(fwd);
		const c = Math.cos(shake),
			s = Math.sin(shake);
		const look = { x: f.x * c - f.z * s, y: -0.35, z: f.x * s + f.z * c };
		return {
			...lead,
			before: p,
			moving: false,
			orientation: lookRotation(look),
			transfix: { ...tf, ms }
		};
	}
	if (tf.state !== 'held') return lead;
	// Its rapture over (#1969): it shakes the song off where it stands, and hunts again.
	if (ms >= tf.forMs - SLACK_MS) return wake({ ...lead, before: p, moving: false });
	const base = { ...lead, before: p, transfix: { ...tf, ms } };
	// Turning to the sound...
	if (ms < t.turnMs) {
		const k = clamp(ms / t.turnMs, 0, 1);
		const eased = k * k * (3 - 2 * k);
		return { ...base, moving: false, orientation: slerp(tf.from, lookRotation(toSong), eased) };
	}
	// ...and looking up, as if it heard something.
	if (ms < t.turnMs + t.lookMs) {
		const k = (ms - t.turnMs) / t.lookMs;
		const up = Math.sin(k * Math.PI) * 0.45;
		return { ...base, moving: false, orientation: lookRotation({ ...toSong, y: up }) };
	}
	if (tf.route) return runHeld(lead, base, stereo, dtMs, t);
	// Then slowly to the music: over the roofs if they stand between, across
	// to its spot, then down onto its feet there (#786): never held in the air.
	const step = (t.walk * dtMs) / 1000;
	const rise = (t.climb * dtMs) / 1000;
	const away = Math.hypot(tf.hold.x - p.x, tf.hold.z - p.z);
	let next: Vec3;
	if (away > 0.05 && p.y < tf.cruise - 0.05) {
		next = { ...p, y: Math.min(tf.cruise, p.y + rise) };
	} else if (away > 0.05) {
		const k = Math.min(1, step / away);
		next = { x: p.x + (tf.hold.x - p.x) * k, y: p.y, z: p.z + (tf.hold.z - p.z) * k };
	} else {
		const dy = tf.hold.y - p.y;
		next = { ...tf.hold, y: p.y + Math.sign(dy) * Math.min(Math.abs(dy), rise) };
	}
	const moving = length(sub(next, p)) > 1e-4;
	const facing = flat(sub(stereo, next));
	// On its feet: at its standing height (the street's, its spot's).
	const onFeet = Math.abs(next.y - tf.hold.y) < 1e-3;
	const there = away <= 0.05;
	// The power armour stands upright at its spot, undoing the pitch it flies at (core/craft).
	const upright =
		!lead.walker && there && pitched
			? multiply(lookRotation(facing), conjugate(CRAFTS.queadluun.alignment))
			: lookRotation(facing);
	const walker = lead.walker && {
		...lead.walker,
		grounded: onFeet,
		stride: lead.walker.stride + (onFeet ? Math.hypot(next.x - p.x, next.z - p.z) : 0)
	};
	const dt = dtMs / 1000;
	const roam = lead.roam && {
		...lead.roam,
		velocity: { x: (next.x - p.x) / dt, y: (next.y - p.y) / dt, z: (next.z - p.z) / dt }
	};
	return {
		...base,
		position: next,
		moving,
		orientation: slerp(lead.orientation, upright, Math.min(1, dtMs / 250)),
		...(walker ? { walker } : {}),
		...(roam ? { roam } : {})
	};
}

/**
 * A pod's run to the music (#892): down onto the street if the song caught it
 * in the air, then along its route on its feet, picking up to `run`, turning
 * at the corners, till it stands at its spot facing the shop.
 */
function runHeld(lead: Lead, base: Lead, stereo: Vec3, dtMs: number, t: CassetteTuning): Lead {
	const tf = base.transfix!;
	const route = tf.route!;
	const p = lead.position;
	const dt = dtMs / 1000;
	const start = route[0]!;
	const floor = start.y;
	let next: Vec3;
	let along = tf.along ?? 0;
	let speed = tf.speed ?? 0;
	let heading: Vec3 | null = null;
	const airborne = p.y > floor + 1e-3;
	const total = routeLength(start, route);
	if (airborne) {
		next = { ...p, y: Math.max(floor, p.y - t.drop * dt) };
	} else if (along < total) {
		speed = Math.min(t.run, speed + t.runAccel * dt);
		along = Math.min(total, along + speed * dt);
		const on = alongRoute(start, route, along);
		next = on.at;
		heading = on.heading;
	} else {
		speed = 0;
		next = { ...route[route.length - 1]! };
	}
	const there = !airborne && along >= total;
	const onFeet = Math.abs(next.y - floor) < 1e-3;
	const facing = there || !heading ? flat(sub(stereo, next)) : heading;
	const walker = lead.walker && {
		...lead.walker,
		grounded: onFeet,
		stride: lead.walker.stride + (onFeet ? Math.hypot(next.x - p.x, next.z - p.z) : 0)
	};
	const roam = lead.roam && {
		...lead.roam,
		velocity: { x: (next.x - p.x) / dt, y: (next.y - p.y) / dt, z: (next.z - p.z) / dt }
	};
	return {
		...base,
		position: next,
		moving: length(sub(next, p)) > 1e-4,
		orientation: slerp(lead.orientation, lookRotation(facing), Math.min(1, dtMs / 150)),
		transfix: { ...tf, along, speed },
		...(walker ? { walker } : {}),
		...(roam ? { roam } : {})
	};
}

const conjugate = (q: Quat): Quat => ({ x: -q.x, y: -q.y, z: -q.z, w: q.w });

/** The cutscene's eye: behind the Zentraedi, as it faced when it heard the song, and over it. */
export function shotEye(lead: Lead, t: CassetteTuning = CASSETTE): Vec3 {
	const back = flat(rotateVector(lead.orientation, { x: 0, y: 0, z: 1 }));
	return {
		x: lead.position.x - back.x * t.cutBack,
		y: lead.position.y + t.cutUp,
		z: lead.position.z - back.z * t.cutBack
	};
}

/**
 * Whether what blew up this step takes the stereo with it: a Zentraedi
 * destroyed within `foeBlast` (`killed`), or a dumbfire burst within
 * `dumbBlast` (`dumbs`).
 */
export function stereoBlown(
	stereo: Vec3,
	killed: readonly Vec3[],
	dumbs: readonly Vec3[],
	t: CassetteTuning = CASSETTE
): boolean {
	const near = (at: Vec3, r: number) => length(sub(at, stereo)) <= r;
	return killed.some((k) => near(k, t.foeBlast)) || dumbs.some((d) => near(d, t.dumbBlast));
}

/**
 * A building came down (core/run buildingFell, #454): a record store's, with
 * its disc still on its shelf, buries that disc; a radio shop's takes its
 * boombox (#531), and if that one plays, the song cuts out with it (David).
 * The song is lost for the run only when every source is gone (#1482): no
 * disc left to take or carry, or no boombox standing. The caller wakes the
 * held when the playing one goes (core/run silenceStereo).
 */
export function wreckBuilding(c: Cassette, s: CassetteSites, building: number): Cassette {
	if (c.phase === 'silent') return c;
	const buries = s.stores.some((shop, i) => shop.building === building && discOnShelf(c, i));
	const flattens = s.stereos.some((shop, j) => shop.building === building && stereoStands(c, j));
	if (!buries && !flattens) return c;
	const stores = buries
		? c.stores.map((st, i) => (s.stores[i]?.building === building ? { ...st, disc: false } : st))
		: c.stores;
	const stereos = flattens
		? c.stereos.map((st, j) =>
				s.stereos[j]?.building === building ? { ...st, standing: false } : st
			)
		: c.stereos;
	const next = { ...c, stores, stereos };
	// The playing one gone: the song cuts out, and another disc may play it again.
	const cut =
		c.phase === 'playing' && c.on !== null && !stereos[c.on]?.standing
			? { ...withoutPlayedBy(next), phase: 'shelf' as const, on: null, shot: null }
			: next;
	return settle(cut);
}

/**
 * The cutscene's camera (#450): from `eye`, on the Zentraedi at `foe` (drawn
 * between steps), looking a little over it, as it turns and goes to the music.
 */
export function shotView(
	eye: Vec3,
	foe: Vec3
): { eye: Vec3; target: Vec3; up: Vec3; boomOrientation: Quat } {
	const target = { x: foe.x, y: foe.y + 4, z: foe.z };
	const d = sub(target, eye);
	return { eye, target, up: { x: 0, y: 1, z: 0 }, boomOrientation: lookRotation(d) };
}

/**
 * The cutscene's camera for this player (#450, #4582): while it runs for them,
 * interpolated onto its Zentraedi by `alpha`; else null.
 */
export function cassetteShotView(
	run: FoeHolder & {
		readonly cassette?: Cassette | null;
		readonly clock: number;
		readonly you?: PlayerId;
	},
	alpha: number,
	t: CassetteTuning = CASSETTE
) {
	const c = run.cassette;
	if (!c?.shot || !cutsceneOn(c, run.clock, t, run.you)) return null;
	const foe = foeById(run, c.shot.foe);
	if (!foe) return null;
	const at = {
		x: foe.before.x + (foe.position.x - foe.before.x) * alpha,
		y: foe.before.y + (foe.position.y - foe.before.y) * alpha,
		z: foe.before.z + (foe.position.z - foe.before.z) * alpha
	};
	return shotView(c.shot.eye, at);
}
