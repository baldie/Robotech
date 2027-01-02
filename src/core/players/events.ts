/**
 * What happened in a step, as one typed list (#2428; multiplayer spec §4.2,
 * phase 4a item 6): each event says what it is (`kind`), whose doing it was
 * (`who`: a foe, a player, or null for the world's own) and where (`at`).
 *
 * `stepEvents` makes it from one player's `RunStep`, the only place a step's
 * fields are given an actor; `TOLD` lists them, so a field added to `RunStep`
 * does not compile until it is there. The list is what the server sends.
 *
 * `heardBy` is a page's side of it: the world's events, every foe's, and this
 * player's own, by comparing `who` with its own id. A camera kick, a chime or
 * a HUD word answers what `heardBy` gives, so a teammate's never sets one off.
 *
 * What the page once worked out by comparing two runs (the catapult, the
 * handover, a change of form...) is told here too (`Facts`), for the player
 * whose run it was.
 */
import { alarmDue, breachTorn, formChanged, tookOff } from '../audio/film';
import type { MateHeard } from '../audio/mates';
import type { BodyEvent } from '../body/events';
import type { ModeState } from '../guardian/mode';
import type { Vec3 } from '../math';
import { maxGains, type MaxGains } from '../meters/gains';
import type { View } from '../net/view';
import { bodyAt } from '../playerMode';
import {
	catapultFired,
	controlHandedOver,
	doorsShut,
	type Run,
	type RunRules,
	type RunStep
} from '../run';
import { spacyInstance } from '../spacy/lift';
import type { PlayerId } from './id';

/** A player's own doing. A foe's is its `FoeRef`. */
export interface PlayerRef {
	readonly player: PlayerId;
}

/** The fields of a step that say something happened. */
type Field = Exclude<keyof RunStep, 'run' | 'held' | 'events'>;
/** The step's `hit` is the shield's: `hit` is already a foe's event (core/body/events). */
type KindOf<K extends Field> = K extends 'hit' ? 'shield' : K;

/** What a step did that only the run before and after it show, for the player whose run it was. */
export interface Facts {
	/** The catapult fired (#168). */
	readonly catapult: true;
	/** The doors met behind the craft (#200). */
	readonly doors: true;
	/** The player took the controls (#182). */
	readonly controls: true;
	/** A transform press landed: the form headed for, and whether that is a takeoff (#728). */
	readonly form: { readonly to: ModeState['form']; readonly tookOff: boolean };
	/** The SDF-1's alarm sounds (#310). */
	readonly siren: true;
	/** The breach was torn open (#390): the world's. */
	readonly breach: true;
	/** What the protoculture picked up this step raised (#1157), with `collected`. */
	readonly gains: MaxGains;
}

type Payloads = { readonly [K in Field as KindOf<K>]: NonNullable<RunStep[K]> } & Facts;
export type ToldKind = keyof Payloads;

/** One thing a player or the world did: `said` is the payload of its kind. */
export type ToldEvent = {
	readonly [K in ToldKind]: {
		readonly kind: K;
		readonly who: PlayerRef | null;
		/** Where; null for what has no one place (a wave's rumble). */
		readonly at: Vec3 | null;
		readonly said: Payloads[K];
	};
}[ToldKind];

/** Everything a step can say. A foe's own (`BodyEvent`) carries its details flat, as ever. */
export type WorldEvent = BodyEvent | ToldEvent;

/** A step as the server tells it: the player's view after it (#2431), and what happened. */
export interface Told<R extends Run = View> {
	readonly run: R;
	readonly held?: RunStep['held'];
	readonly events: readonly WorldEvent[];
}

/** A step as one player's page hears it: their own events, the world's, and every foe's in `events`. */
export type Heard<R extends Run = View> = Omit<RunStep, 'run'> & {
	readonly run: R;
} & Partial<Facts> & {
		/** Where another player's Veritech went down with them this step (#3032). */
		readonly fallen?: readonly Vec3[];
		/** The other players' guns and feet this step (#3034), for this page to hear from where they are. */
		readonly mates?: readonly MateHeard[];
	};

type Tell<K extends Field> = (
	said: NonNullable<RunStep[K]>,
	run: Run
) => readonly {
	/** Whose doing: the player whose step it was, or the world's; or another player it is about. */
	readonly whose: 'player' | 'world' | PlayerRef;
	readonly at: Vec3 | null;
	readonly said: NonNullable<RunStep[K]>;
}[];

/** The player's own, at `at` when it has a place of its own, else where they are. */
const theirs =
	<K extends Field>(at?: (said: NonNullable<RunStep[K]>) => Vec3 | null | undefined): Tell<K> =>
	(said, run) => [{ whose: 'player', at: at?.(said) ?? bodyAt(run), said }];

/** Nobody's: the world's, at `at` when it has one place. */
const worlds =
	<K extends Field>(at?: (said: NonNullable<RunStep[K]>) => Vec3 | null | undefined): Tell<K> =>
	(said) => [{ whose: 'world', at: at?.(said) ?? null, said }];

const any = (o: object) => Object.keys(o).length > 0;

/** Whose each field of a step is, and where: every one, or it does not compile. */
const TOLD: { readonly [K in Field]: Tell<K> } = {
	contact: theirs((c) => c.point),
	hit: theirs(),
	landing: theirs((l) => l.touchdown?.at),
	spacyRide: theirs((r) => r.at),
	guardian: theirs(),
	gun: theirs((g) => g.muzzle ?? g.from),
	blaster: theirs((b) => b.ping?.at),
	armour: theirs(),
	missiles: theirs(),
	// Both missiles are gone for everybody, so everybody sees them burst (#4532).
	intercepts: worlds((met) => met[0]?.at),
	intruderFire: worlds((f) => f.shots[0]?.from ?? f.blasts[0]),
	foeTurns: worlds((at) => at[0]),
	foeJumps: worlds((at) => at[0]),
	supplied: theirs(),
	full: theirs(),
	drive: theirs(),
	cars: worlds((c) => c[0]?.at),
	carBlasts: worlds((c) => c[0]?.at),
	bolted: worlds(),
	foot: theirs(),
	ram: theirs((r) => r.at),
	contacts: worlds(),
	death: theirs(),
	pilotDown: theirs(),
	alarm: theirs(),
	// The mission is the world's, so whoever's step met the intruder, everybody's brackets fly in (#2429).
	acquired: worlds(),
	// Theirs, but where the machine stands, never the pilot out of it.
	parked: (said, run) => [{ whose: 'player', at: said.lost ?? run.craft.position, said }],
	waves: (said, run) => [
		{
			whose: 'world',
			at: (said.newHole && run.raid?.holes.at(-1)?.hole) || null,
			said
		}
	],
	over: worlds(),
	// The disc taken is the player's; putting it on, cutting it off or playing it out is the world's.
	cassette: (c, run) => {
		const world = c.played || c.silenced || !!c.ended;
		const { taken, ...rest } = c;
		return [
			...(taken || !world
				? [
						{
							whose: 'player' as const,
							at: bodyAt(run),
							said: { taken, played: false, silenced: false }
						}
					]
				: []),
			...(world ? [{ whose: 'world' as const, at: null, said: { taken: false, ...rest } }] : [])
		];
	},
	// One who spent a kit on a teammate's Veritech (#3033): its own player hears it whole again.
	repair: ({ whose, ...said }, run) => [
		{ whose: 'player', at: bodyAt(run), said },
		...(whose === undefined ? [] : [{ whose: { player: whose }, at: bodyAt(run), said }])
	],
	hand: theirs(),
	cells: theirs(),
	scrap: theirs(),
	// Taking and planting it is the player's; the Destroid and its strike are the world's.
	beacon: ({ taken, planted, ...strike }, run) => [
		...(taken || planted
			? [
					{
						whose: 'player' as const,
						at: bodyAt(run),
						said: { ...(taken ? { taken } : {}), ...(planted ? { planted } : {}) }
					}
				]
			: []),
		...(any(strike)
			? [
					{
						whose: 'world' as const,
						at: strike.landed?.[0] ?? strike.footfall ?? strike.launched?.[0] ?? null,
						said: strike
					}
				]
			: [])
	],
	// Planting one is the player's; arming (#3458) and going off are the world's.
	mines: ({ planted, armed, blew }, run) => [
		...(planted ? [{ whose: 'player' as const, at: bodyAt(run), said: { planted } }] : []),
		...(armed ? [{ whose: 'world' as const, at: armed[0] ?? null, said: { armed } }] : []),
		...(blew ? [{ whose: 'world' as const, at: blew[0] ?? null, said: { blew } }] : [])
	],
	pumps: worlds(),
	pods: worlds((p) => (p.shattered ?? p.stirs ?? p.cracked)?.[0]),
	alphaHangar: worlds((h) => h.at),
	alphaFlight: worlds((f) => f.at),
	// Its zone is everybody's, but whether you stand in it is yours. The siren starts
	// for everybody, in the step the beacon went down (#2429).
	barrage: ({ siren, ...zone }, run) => [
		{ whose: 'player', at: bodyAt(run), said: zone },
		...(siren
			? [{ whose: 'world' as const, at: zone.at, said: { ...zone, siren, inZone: null } }]
			: [])
	],
	reached: theirs((r) => r.hand),
	punched: theirs((p) => p.at),
	grapple: theirs((g) => g.at),
	slammed: worlds((s) => s[0]?.at),
	carried: theirs((c) => c.at),
	boostWake: theirs((at) => at[0]),
	flyby: theirs((f) => f.at),
	store: theirs(),
	roofDoll: theirs(),
	collected: theirs((c) => c[0]?.at),
	// The jolt of what the machine ran over is the player's; what broke is the world's.
	street: ({ lost, ...broke }, run) => [
		...(lost === undefined ? [] : [{ whose: 'player' as const, at: bodyAt(run), said: { lost } }]),
		...(any(broke)
			? [{ whose: 'world' as const, at: broke.blasts?.[0]?.at ?? null, said: broke }]
			: [])
	],
	ruins: worlds(),
	glass: worlds(),
	scouts: worlds(
		(s) =>
			s.down?.[0] ??
			s.steps?.[0] ??
			s.spotted?.[0] ??
			s.bled?.[0]?.at ??
			s.walks?.[0] ??
			s.crashes?.[0]?.at
	),
	regis: worlds((r) => r[0]?.at),
	invidActs: worlds((a) => a[0]?.at),
	invidCues: worlds((c) => c[0]?.at),
	invidWeapons: worlds((w) => w.find((e) => e.kind !== 'cancel')?.at),
	noticed: theirs(),
	storm: theirs(),
	opening: worlds((o) => o.landed ?? o.mouth ?? o.footfall),
	flowers: worlds((f) => f.torn),
	brushed: theirs((at) => at),
	hallucination: theirs(),
	rocks: worlds((at) => at),
	tremors: worlds((t) => t[0]?.at),
	invidHits: worlds((h) => h[0]?.at),
	invidBlows: worlds((b) => b[0]?.hit.source),
	invidStruck: worlds((s) => s[0]?.at),
	// A tool's alone (#3507, #3509): no player is ever told what a Scout was thinking or the experiment's order log.
	minds: () => [],
	orders: () => [],
	curious: () => [],
	swings: worlds((s) => s[0]?.at),
	birds: worlds((b) => b.startled[0]),
	garageDoors: worlds((g) => g[0]?.at),
	tailgates: worlds((t) => t[0]?.at)
};

const FIELDS = Object.keys(TOLD) as Field[];

/** What `id`'s `step` from `was` did, as the one list. */
export function stepEvents(
	id: PlayerId,
	was: Run,
	step: RunStep,
	rules: Pick<RunRules, 'shield'>
): readonly WorldEvent[] {
	// The biome card held the run: only the card moved, so nothing happened.
	if (step.held) return [];
	const { run } = step;
	const you: PlayerRef = { player: id };
	const out: WorldEvent[] = step.events ? [...step.events] : [];
	for (const field of FIELDS) {
		const said = step[field];
		if (said === undefined || said === null) continue;
		const kind = field === 'hit' ? 'shield' : field;
		// `TOLD[field]` takes what `step[field]` holds, which the compiler cannot follow through the loop.
		for (const t of (TOLD[field] as Tell<Field>)(said as never, run))
			out.push({
				kind,
				who: t.whose === 'player' ? you : t.whose === 'world' ? null : t.whose,
				at: t.at,
				said: t.said
			} as ToldEvent);
	}
	const fact = <K extends keyof Facts>(kind: K, said: Facts[K]) =>
		out.push({ kind, who: you, at: bodyAt(run), said } as ToldEvent);
	if (catapultFired(was, run)) fact('catapult', true);
	if (doorsShut(was, run)) fact('doors', true);
	if (controlHandedOver(was, run)) fact('controls', true);
	if (run.mode && formChanged(was.mode, run.mode))
		fact('form', { to: run.mode.form, tookOff: tookOff(was.mode, run.mode) });
	// Coming in by the doors, it is the city's alarm: everybody in the world hears it (#3032).
	if (alarmDue(was, run)) {
		const coming = !!was.others && was.arrival?.ms === 0;
		out.push({ kind: 'siren', who: coming ? null : you, at: bodyAt(run), said: true });
	}
	if (step.collected?.length) fact('gains', maxGains(was, run, rules.shield));
	if (!was.others?.worldMoved && breachTorn(was, run))
		out.push({ kind: 'breach', who: null, at: run.mission.ship.breach.center, said: true });
	return out;
}

/** Two of one kind as one: lists end to end, records field by field, nothing said lost. */
function joined(a: unknown, b: unknown): unknown {
	if (Array.isArray(a) && Array.isArray(b)) return [...a, ...b];
	if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return a || b;
	const out: Record<string, unknown> = { ...a };
	for (const [k, v] of Object.entries(b)) out[k] = k in out ? joined(out[k], v) : v;
	return out;
}

/** What of `e`, another player's own, is heard from where they are (#3034); null for the rest. */
function mateHeard(e: ToldEvent, who: PlayerId): MateHeard | null {
	if (!e.at) return null;
	const said = (kind: MateHeard['kind']): MateHeard => ({ kind, who, at: e.at! });
	switch (e.kind) {
		case 'gun':
			return e.said.shots.length ? said('gun') : null;
		case 'guardian':
			if (e.said.landed !== null) return said('landed');
			return e.said.footfall ? said('step') : null;
		case 'foot':
			return e.said.footfall || e.said.landed ? said('foot') : null;
		default:
			return null;
	}
}

/** Whether `me`'s page and the player `who` are on the one street: neither down in a hangar (spec section 4.6). */
function together(run: Run & Pick<View, 'players'>, who: PlayerId): boolean {
	const p = run.players?.[who];
	return spacyInstance(run.spacy) === null && !(p && 'hangar' in p);
}

/** Whether `e` is a foe's own, by its body. */
const foes = (e: WorldEvent): e is BodyEvent => !!e.who && 'foe' in e.who;

/** Whether `e` is a foe's warning to somebody else (#3031): found, or locked on to. */
const elsewhere = (e: BodyEvent, me: PlayerId): boolean =>
	(e.kind === 'alert' || e.kind === 'lock') && e.player !== undefined && e.player !== me;

/** `told` as `me`'s page answers it. */
export function heardBy<R extends Run>(me: PlayerId, told: Told<R>): Heard<R> {
	const out: Record<string, unknown> = {};
	const bodies: BodyEvent[] = [];
	const fallen: Vec3[] = [];
	const mates: MateHeard[] = [];
	for (const e of told.events) {
		if (foes(e)) {
			if (!elsewhere(e, me)) bodies.push(e);
			continue;
		}
		if (e.who && e.who.player !== me) {
			if (e.kind === 'death' && e.said.hull && e.said.mia && e.at) fallen.push(e.at);
			const heard = mateHeard(e, e.who.player);
			if (heard && together(told.run, heard.who)) mates.push(heard);
			continue;
		}
		const field = e.kind === 'shield' ? 'hit' : e.kind;
		out[field] = field in out ? joined(out[field], e.said) : e.said;
	}
	return {
		run: told.run,
		contact: null,
		hit: null,
		...(told.held ? { held: told.held } : {}),
		...(bodies.length ? { events: bodies } : {}),
		...(fallen.length ? { fallen } : {}),
		...(mates.length ? { mates } : {}),
		...out
	};
}
