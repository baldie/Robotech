/**
 * The view (#2431; multiplayer spec section 4.5, phase 4b item 1): what a
 * client is sent. The server keeps a `World`; a client gets one player's view
 * of it, made here for single player's page and for a stranger's alike, and
 * the page's render reads that. Nobody is handed the server's own object.
 *
 * - **Your own record is whole**: the player and the Veritech, every field,
 *   unrounded, because a client will predict it (item 2). Only what is spent
 *   goes: an empty missile slot, the arrival's rails once flown.
 * - **The world is what can be drawn or asked about.** What only the server
 *   steps by stays there: `KEPT`, and each foe's mind (`tell` says what shows).
 * - **Everybody else** is a pose and a few flags (`players`, `machines`).
 *
 * A view reads as a `Run` with less in it, so core's questions (`useOffer`,
 * `stepReads`...) take either. A `Run` is no `View`: the page cannot be handed
 * one by mistake. Plain data, safe through JSON; records nothing changed are
 * the world's own, never written.
 */
import type { Arrival } from '../arrival/arrival';
import { foeById } from '../body/foes';
import type { ShieldState } from '../collision/shield';
import type { CarSeat } from '../drive/drive';
import type { Scout } from '../earth/scout';
import { hullSmokes } from '../death/death';
import type { FlightState } from '../flight/model';
import { armsSeen, reachSeen, type ArmsSeen } from '../guardian/arms';
import type { Form } from '../guardian/mode';
import type { GunState } from '../gun/gun';
import { tellOf, type Lead } from '../guide/lead';
import type { ItemKind } from '../hand/hand';
import type { Vec3 } from '../math';
import type { MissileState } from '../missile/missile';
import { lookSeen } from '../onfoot/footPoses';
import { jobSeen, type Job } from '../onfoot/handJobs';
import { reactionSeen, type Reacts } from '../onfoot/reactions';
import { suitPressOf } from '../onfoot/suitRadar';
import { lyingOn } from '../onfoot/tossed';
import { placeAt } from '../place/place';
import {
	machineOf,
	seatOf,
	stillTill,
	type Machine,
	type MachineId,
	type Player,
	type PlayerId,
	type World
} from '../players/world';
import type { Others, Run, RunRules } from '../run';
import { spacyInstance } from '../spacy/lift';
import type { PilotStance } from './mp/messages';

/** The run's fields only the server steps by: the last foe id given, the fire on its way to a car, what the foes hear of the world, and what the Invid could sense of it (#4065). */
export const KEPT = [
	'foeSerial',
	'carStrikes',
	'worldNoise',
	'colony'
] as const satisfies readonly (keyof Run)[];
type Kept = (typeof KEPT)[number];

/** Another player, as they can be drawn. */
export interface PlayerView {
	/** Out of the machine: the pilot; null aboard it. */
	readonly foot: {
		readonly position: Vec3;
		readonly facing: number;
		readonly stance: 'stand' | PilotStance;
		/** Pressing the suit radar button on the left cuff (#1158, #3646). Absent: not. */
		readonly radar?: true;
		/** How far the look is turned from the body (#4080): `Pose.look`. Absent: straight ahead. */
		readonly look?: number;
		/** What their body reacts to, and a claw's shove (#4082): `Pose.reacts`. Absent: nothing. */
		readonly reacts?: Reacts;
		readonly shove?: number;
		/** What their hands are at (#4083): `Pose.job`. Absent: nothing. */
		readonly job?: Job;
	} | null;
	/** The car they are in, by its id in the world's `cars`; null for none. */
	readonly car: { readonly id: number; readonly seat: CarSeat } | null;
	/** The item in their right hand, on foot (#3037). Absent: an empty one. */
	readonly held?: ItemKind;
	readonly boost: boolean;
	readonly mia: boolean;
}

/** Another player down in their own U.N. Spacy hangar (spec 4.6): which one, for the ring at its lift. */
export interface PlayerBelow {
	readonly hangar: number;
}

/** Another player's Veritech, flown, parked or waiting. */
export interface MachineView {
	readonly owner: PlayerId | null;
	readonly reservedFor: PlayerId | null;
	readonly craft: FlightState;
	readonly form: Form;
	/** Fighter to Guardian, Guardian to Battloid, and down into its parked stance: `ModeState`'s. */
	readonly progress: number;
	readonly stand: number;
	readonly park: number;
	/** The gear: 0 stowed, 1 down. */
	readonly gear: number;
	readonly shield: ShieldState;
	/** Its hull is damaged enough to smoke (#3038), flown or not. Absent: it is not. */
	readonly smokes?: true;
	/** Guardian or Battloid off the ground (#3646: hopping or hovering). Absent: grounded or Fighter. */
	readonly air?: true;
	/** Battloid kneeling on one knee (0..1, #689, #3646). Absent: 0. */
	readonly crouch?: number;
	/** What its arms are doing (#3006), its player in it: a Fighter's nothing, a Guardian's only the rounds fired (#3007). */
	readonly arms?: ArmsSeen;
}

export type View = Omit<Run, Kept> & { readonly [K in Kept]?: never } & {
	/** The world's other players, by id. Absent: a world with nobody else in it. */
	readonly players?: Readonly<Record<PlayerId, PlayerView | PlayerBelow>>;
	/** Their Veritechs, by id. */
	readonly machines?: Readonly<Record<MachineId, MachineView>>;
};

export interface ViewOptions {
	/** The foes' minds whole, for the AI editor's page (`?aiedit`). */
	readonly minds?: boolean;
	/** The players the last tick did not step (core/players/world `stepWorld`): they move no world. */
	readonly still?: ReadonlySet<PlayerId>;
}

const NOBODY: ReadonlySet<PlayerId> = new Set();

/** `foe` with what shows of its mind in place of its mind. */
function foeSeen(foe: Lead): Lead {
	const { roam, stuck, hunt, ...seen } = foe;
	return roam || stuck || hunt ? { ...seen, tell: tellOf(foe) } : foe;
}

/** `run`'s own part as its view has it: what a client's prediction is compared by (#2432, core/net/own). */
export function ownSeen(run: Run): Run {
	const { missiles, arrival, gun } = run;
	return {
		...run,
		...(missiles ? { missiles: missilesSeen(missiles) } : {}),
		...(arrival ? { arrival: arrivalSeen(arrival) } : {}),
		...(gun?.rounds.length ? { gun: gunSeen(gun) } : {})
	};
}

/**
 * The gun without where each round's foe stood (#2722): the world's, not the
 * player's, and a page's foes run a few steps behind. Only a limp reads it.
 */
function gunSeen(gun: GunState): GunState {
	return { ...gun, rounds: gun.rounds.map((r) => ({ ...r, target: null })) };
}

/** The pool with the empty slots down to their turn-over: a slot's `gen` starts its next trail. */
function missilesSeen(pool: MissileState): MissileState {
	return { ...pool, slots: pool.slots.map((m) => (m.live ? m : { live: false, gen: m.gen })) };
}

/** The arrival without its rails, once the craft is off them: only their length is read again. */
function arrivalSeen(arrival: Arrival): Arrival {
	if (arrival.phase === 'descent') return arrival;
	const { total } = arrival.path;
	return { ...arrival, path: { samples: [], lengths: [], knots: [], total } };
}

function playerSeen(p: Player): PlayerView | PlayerBelow {
	const hangar = spacyInstance(p.spacy);
	if (hangar !== null) return { hangar };
	const { foot, drive } = p;
	const held = p.repair?.toolkit ? 'kit' : p.carries;
	const look = foot ? lookSeen(foot.facing, foot.yaw) : 0;
	return {
		foot: foot && {
			position: foot.position,
			facing: foot.facing,
			// Off the Cyclone in a tuck and roll (#4093), in the air or along the ground.
			stance: foot.tumble
				? foot.grounded
					? 'roll'
					: 'thrown'
				: !foot.grounded
					? 'air'
					: foot.slide
						? 'slide'
						: (lyingOn(foot.tossed) ??
							((foot.crouch ?? 0) > 0.5 ? 'crouch' : foot.brake !== undefined ? 'brake' : 'stand')),
			...(suitPressOf(foot.radar) > 0.01 ? { radar: true as const } : {}),
			...(look && !drive && { look }),
			...(drive ? {} : { ...reactionSeen(foot.reaction), ...jobSeen(foot.job) })
		},
		car: drive ? { id: drive.id, seat: drive.seat } : null,
		...(foot && held ? { held } : {}),
		boost: p.boost,
		mia: p.mia !== null
	};
}

function machineSeen({
	owner,
	reservedFor,
	craft,
	mode,
	gear,
	shield,
	hull
}: Machine): MachineView {
	const crouch = mode?.crouch ? Math.round(mode.crouch * 10000) / 10000 : 0;
	return {
		owner,
		reservedFor,
		craft,
		form: mode?.form ?? 'fighter',
		progress: mode?.progress ?? 0,
		stand: mode?.stand ?? 0,
		park: mode?.park ?? 0,
		gear: gear?.extension ?? 0,
		shield,
		...(hullSmokes(hull) ? { smokes: true } : {}),
		...(mode && mode.progress > 0 && !mode.grounded ? { air: true as const } : {}),
		...(crouch > 0 ? { crouch } : {})
	};
}

/**
 * Everybody but `id`, nothing for a player alone. A hangar is private both
 * ways (spec 4.6): who is down in one is sent as that alone, with whatever
 * Veritech is down there too, and is sent nobody.
 */
function othersSeen(
	world: World,
	id: PlayerId,
	rules: Pick<RunRules, 'places'>
): Pick<View, 'players' | 'machines'> {
	const others = Object.keys(world.players).filter((other) => other !== id);
	if (!others.length) return {};
	const players: Record<PlayerId, PlayerView | PlayerBelow> = {};
	const machines: Record<MachineId, MachineView> = {};
	if (spacyInstance(world.players[id]!.spacy) !== null) return { players, machines };
	for (const other of others) {
		const p = world.players[other]!;
		const m = machineOf(world, other);
		players[other] = playerSeen(p);
		const aboard = !p.foot && spacyInstance(p.spacy) !== null;
		// As the street sees it, the deck up (core/net/mp/hangarView draws by the same rule).
		const below =
			!!rules.places?.hangars.length && placeAt(rules.places, m.craft.position).kind === 'hangar';
		if (aboard || below) continue;
		const foeAt = m.mode?.grip ? (foeById(world, m.mode.grip.foe)?.position ?? null) : null;
		const reach = p.foot ? undefined : reachSeen(m.mode, m.craft, foeAt);
		const arms = p.foot ? undefined : armsSeen(m.mode, p.gun?.fired ?? 0, reach, p.gun?.last);
		machines[m.id] = { ...machineSeen(m), ...(arms ? { arms } : {}) };
	}
	return { players, machines };
}

/** `others` without how many play (#3034): only a step sizes a wave by it. */
function toldOthers(others: Others): Others {
	const out: { -readonly [K in keyof Others]: Others[K] } = { ...others };
	delete out.playing;
	return out;
}

/** `s` with nothing of its mind, for whoever asks without the rules that say how it looks. */
function mindless({ senses, attention, ...rest }: Scout): Scout {
	void [senses, attention];
	return rest;
}

/** What `id` is sent of `world`, under `rules` (where its hangars are, and how its Invid's minds look). */
export function viewOf(
	world: World,
	id: PlayerId,
	rules: Pick<RunRules, 'places' | 'scouts'> = {},
	{ minds = false, still = NOBODY }: ViewOptions = {}
): View {
	const seen: { -readonly [K in keyof Run]: Run[K] } = seatOf(world, id);
	const { colony } = seen;
	for (const k of KEPT) delete seen[k];
	// What each Invid has on its mind goes as how it looks, and no more (earth/colony/shown).
	if (colony && seen.scouts)
		seen.scouts =
			rules.scouts?.colony?.code.shown(seen.scouts, colony.tick) ?? seen.scouts.map(mindless);
	// Where everybody else is MIA too, `up` has said it already.
	const till = seen.others?.up && stillTill(world, id, still);
	if (till !== undefined) seen.others = { ...seen.others!, stillTill: till };
	if (seen.others) seen.others = toldOthers(seen.others);
	if (seen.missiles) seen.missiles = missilesSeen(seen.missiles);
	if (seen.arrival) seen.arrival = arrivalSeen(seen.arrival);
	if (!minds) {
		if (seen.lead) seen.lead = foeSeen(seen.lead);
		if (seen.waves?.escorts.length)
			seen.waves = { ...seen.waves, escorts: seen.waves.escorts.map(foeSeen) };
	}
	return { ...(seen as View), ...othersSeen(world, id, rules) };
}
