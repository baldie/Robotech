/**
 * A wave on Earth (#2906; the design is #2746): one Invid chases you in. Beat
 * it, and there is a lull; then a bunch comes, then a crowd, and so on for as
 * long as you last. It ends when you do.
 *
 * David: "I think that's primarily the loop, and then there's just more in
 * subsequent waves."
 *
 * The waves' record, counter, score and lull are the city's (core/waves), always
 * endless; who comes and how is here. The Scouts are given nothing they did not
 * have (Decision 0021): a wave walks in off the sand on its rounds, knowing
 * nothing of the player, and what makes the fight start is the player.
 *
 * - **Every wave, the first included (#3597),** ends only when all of its own
 *   Invid are down ("Meet one now"'s guests are nobody's wave). None ever flees
 *   or hides, each walks the whole town for as long as it lives, and the last of
 *   a wave that has gone on a while is on the radar (`strays`), so it can be
 *   found; and the hand blaster costs nothing, so it can be killed.
 * - **A Flower of Life pulled in the lull** (#3227) ends it as Ready does: the same
 *   wave comes, now, and makes for the torn plant first.
 * - **They come down out of the sky** (#3431, ./skyfall), in two bunches on two sides
 *   (#3417), onto the sand outside the ruins. When a wave has more than fit at once
 *   (at most 16 Invid, and 4 Royal Command Battloids solo or up to 6 in co-op, #4360),
 *   the rest wait in `Waves.invidReserve` and come down as others fall.
 *
 * Engine-free, on a random stream of its own. Every number is Scout's pick or
 * the builder's guess (taste:pacing), not yet seen by David.
 */
import { seeded } from '../breach/random';
import { TIERS } from '../combat/damage';
import { createAlert } from '../guide/alert';
import { INVID_SCOUT } from '../guide/skill';
import type { Vec3 } from '../math';
import { STEP_MS } from '../loop';
import type { Run, RunRules, RunStep } from '../run';
import { NO_EVENTS, type InvidEntry, type InvidReserve, type Waves } from '../waves/waves';
import { HIVE } from './hive';
import { RINGS } from './land';
import { royalAt, withRoyalEdge, type RoyalHue } from './royal';
import { SCOUT, scoutAt, scoutUp, withEdge, type Scout, type ScoutWorld } from './scout';
import { comesDown, fromSky, landsAt, sandIn, SKYFALL } from './skyfall';
import { soldierAt, type Bigger } from './soldier';
import { TROOPER, trooperAt } from './trooper';
import { trooperSoft } from './trooperGround';
import { enforcerAt } from './enforcer';
import {
	CAP_OUT,
	EARTH_WAVES,
	invidEdge,
	OPENING_MOST,
	royalsOutCap,
	THREE_WAVES,
	waveMix,
	type EarthEndless
} from './waveCounts';

export const INVID_WAVES = {
	/** The lull (ms): one trip for a cell and one stop at a truck. The Ready press ends it. */
	quietMs: 75_000,
	/**
	 * The start: riding for the town this far out (m, land `outwards`), just
	 * outside the ruins, at this speed (m/s), the first Invid this far behind (m):
	 * half what it was, now that it is slower (#3417). The opening's ride (./ride)
	 * hands over with it as far behind as the ride has it.
	 */
	chase: { out: 385, speed: 25, gap: 30 },
	/** No wave picks a side to come down on nearer the player than this (m). */
	clear: 250,
	/** "Meet one now" (#3424): the first wave's Soldier is here, this many Scouts so far round it (m); one that flies is this high. */
	meet: { x: 60, z: 0, scouts: 3, apart: 9, up: 30 },
	/** A Royal Command Battloid (#3432) comes in over the others from this much further out than they land (m), this high. */
	royal: { out: 150, up: 60 },
	/** The last one of a wave this old (ms) is on the radar. */
	strayMs: 90_000
} as const;

export type InvidWaveTuning = typeof INVID_WAVES;

/** The waves' rules, on Earth alone. */
export interface InvidWaveRules {
	readonly tuning: InvidWaveTuning;
	/** Their own code, as the trucks' is: only a run on Earth loads it. */
	readonly code: typeof INVID_WAVE_CODE;
	/** Whether a run starts riding in, with the first behind. */
	readonly chase: boolean;
	/** How many waves win it (`pickEarthWaves`). */
	readonly last: number;
	/** Endless wave schedule (`pickEarthEndless`, #4360): `climb` (default) or `old` (`?earthendless=old`, `sim`). */
	readonly endless?: EarthEndless;
	/** The wave it opens on, 0 the first, and whether in the lull, won, or endless (`pickOpening`). */
	readonly opening: {
		readonly index: number;
		readonly lull: boolean;
		readonly won?: boolean;
		readonly endless?: boolean;
	};
	/** Who comes besides Scouts (#3424, standard since #3745). Absent or `waves`: in their waves; `off`: Scouts only. */
	readonly bigger?: Bigger;
	/** The run's seed for them: its place in the rules' own sequence. */
	readonly seed: (n: number) => number;
}

/** Whether a run has waves: one that is played, from the menu's Start in, and not a capture's visit. `?waves=off` for none, `?scout=off` too. */
export function wavesOnEarth(search: string): boolean {
	return ['chase', 'yard', 'opening'].includes(startWord(search) ?? '');
}
const startWord = (search: string) =>
	new URLSearchParams(search).get('at')?.trim().toLowerCase() ?? null;

/** Where a run that opens with the chase starts (#2734 beat 8): on the sand, west of the ruins, the town ahead. */
export const chaseStart = () => ({ x: -RINGS.spine - INVID_WAVES.chase.out, z: 0 });

/** How many waves a run has before it is won (#4358): eight, or three with `?earthwaves=3` (`sim`, the kill switch), those three Scouts alone as they were. */
export function pickEarthWaves(search: string): number {
	const word = new URLSearchParams(search).get('earthwaves')?.trim();
	return word === String(THREE_WAVES) ? THREE_WAVES : EARTH_WAVES;
}

/** Endless wave schedule (#4360): the Battloid climb for everyone, or `?earthendless=old` (`sim`, the kill switch) for the earlier flat mix and Scout edge. */
export function pickEarthEndless(search: string): EarthEndless {
	const word = new URLSearchParams(search).get('earthendless')?.trim().toLowerCase();
	return word === 'old' || word === 'off' ? 'old' : 'climb';
}

/** `?wave=3` (capture, test and the Dev section's Start on Wave #, core/startWave; `sim`) opens on that wave, `?wave=lull` in the lull after wave 1, `?wave=won` on Victory after the last wave, `?wave=endless` on the first of endless. */
export function pickOpening(search: string): InvidWaveRules['opening'] {
	const word = new URLSearchParams(search).get('wave')?.trim().toLowerCase();
	const last = pickEarthWaves(search);
	if (word === 'lull') return { index: 0, lull: true };
	if (word === 'won') return { index: last - 1, lull: false, won: true };
	if (word === 'endless') return { index: last, lull: false, endless: true };
	const n = Math.floor(Number(word));
	return { index: n >= 2 && n <= OPENING_MOST ? n - 1 : 0, lull: false };
}

/** How many players are in the world (solo is 1). */
const playersIn = (run: Run): number => 1 + (run.others?.playing ?? 0);

/** `run` as it starts, its waves begun: with the chase, on the Cyclone and hunted. `chase`: as the opening leaves it (#2913), too. */
function begun(run: Run, rules: RunRules, seed: number, chase = rules.invid!.chase): Run {
	const { last, opening, tuning } = rules.invid!;
	const waveSeed = seed >>> 0;
	// A shared world's (#3411, `coopRules`) go on from the first, as the city's do: nobody wins, nobody is asked.
	const onward = !!rules.waves?.onward;
	const endless = onward || opening.endless || opening.index >= last;
	const waves: Waves = {
		index: opening.index,
		phase: opening.won ? 'won' : opening.lull ? 'quiet' : 'fighting',
		phaseMs: 0,
		escorts: [],
		seed: waveSeed,
		...(endless ? { endless: { seed: waveSeed } } : {})
	};
	const waving = { ...run, waves };
	const riding = chase ? saddled(waving, rules, tuning) : waving;
	if (opening.lull || opening.won) return { ...riding, scouts: [] };
	if (opening.index) {
		const { scouts, reserve } = arrivals(riding, rules, opening.index, [], playersIn(riding));
		return {
			...riding,
			waves: { ...waves, ...(reserve ? { invidReserve: reserve } : {}) },
			scouts
		};
	}
	const first =
		riding.drive && rules.scouts
			? { ...riding, scouts: [chaser(rules.scouts.world, riding.drive, tuning)] }
			: riding;
	const { bigger } = rules.invid!;
	return bigger && bigger !== 'off' && bigger !== 'waves' && rules.scouts
		? {
				...first,
				scouts: [...(first.scouts ?? []), ...guests(rules.scouts.world, first, tuning, bigger)]
			}
		: first;
}

/** "Meet one now" (#3424): a Soldier in the middle of town and a few Scouts for it to lead, on their rounds; or a Shock Trooper (#3425) under the nearest yard to there; or an Enforcer (#3426) in the road; or any of the Royal Command Battloids (#3432, #4359) in the air over them. The score takes no notice of them. */
function guests(
	world: ScoutWorld,
	run: Run,
	{ meet }: InvidWaveTuning,
	who: Exclude<Bigger, 'off' | 'waves'>
): readonly Scout[] {
	const from = Math.max(0, ...(run.scouts ?? []).map((s) => s.id)) + 1;
	const round = Array.from({ length: meet.scouts }, (_, k) => {
		const a = ((k + 0.5) / meet.scouts) * 2 * Math.PI;
		const at = { x: meet.x + Math.sin(a) * meet.apart, z: meet.z + Math.cos(a) * meet.apart };
		return scoutAt(world, at, a, from + 1 + k);
	});
	const one =
		who === 'soldier'
			? soldierAt(world, meet, -Math.PI / 2, from)
			: who === 'trooper'
				? trooperAt(world, softBy(world, meet), -Math.PI / 2, from)
				: who === 'enforcer'
					? enforcerAt(world, meet, -Math.PI / 2, from)
					: royalAt(world, meet, -Math.PI / 2, from, meet.up, who);
	return [one, ...round].map((s) => ({ ...s, guest: true }));
}

/** The nearest soft ground (#3425) to `p` with room for one to lie under. */
function softBy(world: ScoutWorld, p: { readonly x: number; readonly z: number }) {
	const soft = trooperSoft(world);
	for (let off = 0; off < 120; off += 3)
		for (let k = 0; k < 16; k++) {
			const a = (k / 16) * 2 * Math.PI;
			const at = { x: p.x + Math.sin(a) * off, z: p.z + Math.cos(a) * off };
			if (soft.at(at, TROOPER.room)) return at;
		}
	return p;
}

/** The pilot on the Cyclone beside them, under way. The same run with none. */
function saddled(run: Run, rules: RunRules, { chase }: InvidWaveTuning): Run {
	const kit = rules.drive;
	const car = kit?.cars.find((c) => c.id === kit.standing?.[0]?.id);
	if (!kit || !car || !run.foot || !rules.foot) return run;
	const heading = run.cars?.find((c) => c.id === car.id)?.heading ?? car.heading;
	const drive = {
		...kit.code.boardCar({ car, runs: true }, run.cars, kit.tuning),
		vx: Math.sin(heading) * chase.speed,
		vz: Math.cos(heading) * chase.speed
	};
	const foot = kit.code.seatedPilot(
		{ ...run.foot, yaw: heading, facing: heading },
		drive,
		kit.code.STILL,
		rules.foot.tuning
	);
	return { ...run, foot, footBefore: foot, drive };
}

/** The one that followed them in: it has them in sight, and is after them flat out. */
function chaser(
	world: ScoutWorld,
	d: { readonly x: number; readonly y: number; readonly z: number; readonly heading: number },
	{ chase }: InvidWaveTuning
): Scout {
	const [s, c] = [Math.sin(d.heading), Math.cos(d.heading)];
	const at: Vec3 = { x: d.x, y: d.y, z: d.z };
	const scout = scoutAt(world, { x: d.x - s * chase.gap, z: d.z - c * chase.gap }, d.heading);
	return {
		...scout,
		speed: SCOUT.speed.chase,
		alert: { ...createAlert(), state: 'spotted', at, sees: true, seeMs: INVID_SCOUT.spotMs },
		mind: { ...scout.mind, felt: { at, ms: SCOUT.startle.ms, quietMs: 0 } }
	};
}

/** Tries at a side to come from. */
const TRIES = 60;

/** `s` on its way to `plant`, one of its own that has just been torn (#3227): where that stands is all it knows. */
const drawnTo = (s: Scout, plant: Vec3): Scout => ({
	...s,
	alert: { ...createAlert(), state: 'heard', at: plant },
	mind: { ...s.mind, felt: { at: plant, ms: SCOUT.startle.ms, quietMs: 0, rooted: true } }
});

const isRoyalEntry = (e: InvidEntry): e is RoyalHue =>
	e === 'pink' || e === 'green' || e === 'black';

/** Builds the ordered wave roster for wave `index` with `players`, excluding any wave Invid already alive (`counted`). */
function rosterFor(
	index: number,
	rules: RunRules,
	players: number,
	counted: readonly Scout[]
): InvidEntry[] {
	const kit = rules.invid!;
	const mode = kit.endless ?? 'climb';
	const mix = waveMix(index, kit.last, mode, players);
	const total =
		mix.scouts + mix.soldiers + mix.troopers + mix.enforcers + mix.pink + mix.green + mix.black;
	if (kit.bigger === 'off') {
		const need = Math.max(0, total - counted.length);
		return Array.from({ length: need }, () => 'scout');
	}
	const up = (kind: Scout['kind']) => counted.filter((s) => s.kind === kind).length;
	const hasHue = (hue: RoyalHue) => counted.some((s) => s.royal?.hue === hue);
	const blackUp = counted.filter((s) => s.royal?.hue === 'black').length;
	const repeat = (entry: InvidEntry, n: number) =>
		Array.from({ length: Math.max(0, n) }, () => entry);
	// Sera and Corg lead first, then ground specialists, then black Battloids, then Scouts.
	return [
		...repeat('pink', mix.pink > 0 && !hasHue('pink') ? 1 : 0),
		...repeat('green', mix.green > 0 && !hasHue('green') ? 1 : 0),
		...repeat('soldier', mix.soldiers - up('soldier')),
		...repeat('enforcer', mix.enforcers - up('enforcer')),
		...repeat('shockTrooper', mix.troopers - up('shockTrooper')),
		...repeat('black', mix.black - blackUp),
		...repeat('scout', mix.scouts - up(undefined))
	];
}

/** Splits `entries` into those that fit right now under the concurrent caps and those that wait in reserve. */
function takeFitting(
	entries: readonly InvidEntry[],
	counted: readonly Scout[],
	aliveCap: number,
	royalsCap: number
): { readonly take: InvidEntry[]; readonly rest: InvidEntry[] } {
	let alive = counted.length;
	let royals = counted.filter((s) => s.kind === 'royalCommand').length;
	let hasPink = counted.some((s) => s.royal?.hue === 'pink');
	let hasGreen = counted.some((s) => s.royal?.hue === 'green');
	const take: InvidEntry[] = [];
	const rest: InvidEntry[] = [];
	for (const e of entries) {
		const fitsTotal = alive < aliveCap;
		const fitsRoyal = !isRoyalEntry(e) || royals < royalsCap;
		const fitsUnique = (e !== 'pink' || !hasPink) && (e !== 'green' || !hasGreen);
		if (fitsTotal && fitsRoyal && fitsUnique) {
			take.push(e);
			alive++;
			if (isRoyalEntry(e)) royals++;
			if (e === 'pink') hasPink = true;
			if (e === 'green') hasGreen = true;
		} else {
			rest.push(e);
		}
	}
	return { take, rest };
}

/** Picks two open-sand landing bunches for `n` arriving Invid, clear of the player and existing Invid. */
function pickBunches(
	run: Run,
	rules: RunRules,
	n: number,
	about: readonly Scout[],
	rnd: () => number
) {
	const { clear } = rules.invid!.tuning;
	const { out: from, apart } = SKYFALL;
	const player = run.drive ?? run.foot?.position ?? { x: 0, z: 0 };
	const abreast = (many: number, turn: number) => {
		const [ux, uz] = [Math.sin(turn), Math.cos(turn)];
		return Array.from({ length: many }, (_, k) => {
			const across = (k - (many - 1) / 2) * apart;
			// Straight out of the town's middle line, one in two a little ahead.
			const out = from - (k % 2) * 5;
			return {
				x: Math.sign(ux || 1) * RINGS.spine + ux * out - uz * across,
				z: uz * out + ux * across
			};
		});
	};
	const sand = sandIn(run, rules);
	const off = (a: { x: number; z: number }, b: { x: number; z: number }) =>
		Math.hypot(a.x - b.x, a.z - b.z);
	// Where each is, or is coming down to (#4360): a reserve sets out with others still in the sky.
	const theirs = about.map((s) => landsAt(s) ?? s.position);
	const good = (p: { x: number; z: number }) =>
		off(p, player) > clear && theirs.every((s) => off(s, p) > apart) && sand(p);
	const bunch = (many: number, turn: () => number) => {
		let way = turn();
		let spots = abreast(many, way);
		for (let t = 1; t < TRIES && !spots.every(good); t++) spots = abreast(many, (way = turn()));
		return { way, spots };
	};
	const one = bunch(Math.ceil(n / 2), () => rnd() * 2 * Math.PI);
	// The other at least a quarter of the way round from it (#3417).
	const other = bunch(Math.floor(n / 2), () => one.way + Math.PI * (0.5 + rnd()));
	return { one, other, spots: [...one.spots, ...other.spots] };
}

/** Places `entries` into `n` bunch slots preserving Soldier-first, Royal-second, Trooper-end layout. */
function slotEntries(entries: readonly InvidEntry[], firstHalf: number): InvidEntry[] {
	const n = entries.length;
	const slots: (InvidEntry | null)[] = Array(n).fill(null);
	const place = (entry: InvidEntry, preferred: readonly number[]) => {
		for (const idx of preferred) {
			if (idx >= 0 && idx < n && slots[idx] === null) {
				slots[idx] = entry;
				return;
			}
		}
		const free = slots.indexOf(null);
		if (free >= 0) slots[free] = entry;
	};
	const soldiers = entries.filter((e) => e === 'soldier');
	const pinks = entries.filter((e) => e === 'pink');
	const greens = entries.filter((e) => e === 'green');
	const enforcers = entries.filter((e) => e === 'enforcer');
	const troopers = entries.filter((e) => e === 'shockTrooper');
	const blacks = entries.filter((e) => e === 'black');
	const scouts = entries.filter((e) => e === 'scout');

	// Soldiers first of each bunch; pink/green second of each; enforcers third of each; troopers at far ends.
	const soldierPref = [0, firstHalf];
	soldiers.forEach((e, i) => place(e, i < soldierPref.length ? [soldierPref[i]!] : []));
	pinks.forEach((e) => place(e, [Math.min(1, n - 1), 0]));
	greens.forEach((e) => place(e, [Math.min(firstHalf + 1, n - 1), firstHalf]));
	const enfPref = [2, firstHalf + 2];
	enforcers.forEach((e, i) => place(e, i < enfPref.length ? [enfPref[i]!] : []));
	const troopPref = [n - 1, firstHalf - 1, n - 2, firstHalf - 2];
	troopers.forEach((e, i) => place(e, i < troopPref.length ? [troopPref[i]!] : []));
	// Spread black Battloids across both bunches.
	blacks.forEach((e, i) =>
		place(e, i % 2 === 0 ? [Math.min(1 + i, firstHalf - 1)] : [Math.min(firstHalf + i, n - 1)])
	);
	scouts.forEach((e) => place(e, []));
	return slots.map((s) => s ?? 'scout');
}

/** Spawns one `entry` at spot `p`, id `id`, applying endless edge rules: the `k`th of those that come now, `nth` of its bunch. With a hive (#4365) it leaves by the crown of that. */
function spawnEntry(
	entry: InvidEntry,
	p: { readonly x: number; readonly z: number },
	id: number,
	k: number,
	nth: number,
	index: number,
	rules: RunRules
): Scout {
	const world = rules.scouts!.world;
	const fallen = rules.ruins?.fallen;
	const mode = rules.invid!.endless ?? 'climb';
	const edge = invidEdge(index, mode);
	const hive = rules.hive?.at;
	const facing = Math.atan2(-p.x, -p.z);
	if (isRoyalEntry(entry)) {
		const far = Math.hypot(p.x, p.z) || 1;
		const { out, up } = rules.invid!.tuning.royal;
		const over = hive ?? { x: p.x * (1 + out / far), z: p.z * (1 + out / far) };
		const base = royalAt(world, over, facing, id, hive ? HIVE.launch.up : up, entry, fallen);
		return mode === 'old' ? withEdge(base, edge) : withRoyalEdge(base, edge);
	}
	const base =
		entry === 'soldier'
			? soldierAt(world, p, facing, id, fallen)
			: entry === 'enforcer'
				? enforcerAt(world, p, facing, id, fallen)
				: entry === 'shockTrooper'
					? trooperAt(world, p, facing, id, true, fallen)
					: scoutAt(world, p, facing, id, fallen);
	// Scouts and ground Invid stay fodder in `climb`; only `?earthendless=old` scales them (#4360).
	const edged = mode === 'old' ? withEdge(base, edge) : base;
	// With a hive they leave it one after another, all of them (#4365).
	return fromSky(edged, hive ? k : nth, hive);
}

/** Wave `index`'s newcomers, `about` still up from the last counted in: high over the sand, half on one side and half on another, facing the town. */
function arrivals(
	run: Run,
	rules: RunRules,
	index: number,
	about: readonly Scout[],
	players = 1
): { readonly scouts: readonly Scout[]; readonly reserve: InvidReserve | null } {
	// "Meet one now"'s (#3424) are nobody's wave: they take no one's place in this one.
	const counted = about.filter((s) => !s.guest);
	const aliveCap = CAP_OUT;
	const royalsCap = royalsOutCap(players);
	const roster = rosterFor(index, rules, players, counted);
	const { take, rest } = takeFitting(roster, counted, aliveCap, royalsCap);
	const baseSeed = run.waves!.endless?.seed ?? run.waves!.seed ?? 0;
	const rnd = seeded((baseSeed ^ Math.imul(index + 1, 0x9e37_79b1)) >>> 0);
	const { one, spots } = pickBunches(run, rules, take.length, about, rnd);
	const slotted = slotEntries(take, one.spots.length);
	const next = Math.max(0, ...(run.scouts ?? []).map((s) => s.id)) + 1;
	const came = spots.map((p, k) =>
		spawnEntry(
			slotted[k]!,
			p,
			next + k,
			k,
			k < one.spots.length ? k : k - one.spots.length,
			index,
			rules
		)
	);
	// Further out than a plant is felt, they still set out for one torn as they come (#3227).
	const plant = rules.flowers?.code.tornPulses(run, rules)[0]?.at;
	const scouts = [...about, ...(plant ? came.map((s) => (s.kind ? s : drawnTo(s, plant))) : came)];
	const reserve: InvidReserve | null = rest.length
		? { queue: rest, alive: aliveCap, royals: royalsCap, drops: 0 }
		: null;
	return { scouts, reserve };
}

/** Brings `entries` down from the sky to reinforce an in-progress wave (#4360). */
function reinforce(
	run: Run,
	rules: RunRules,
	index: number,
	entries: readonly InvidEntry[],
	drops: number
): readonly Scout[] {
	const about = (run.scouts ?? []).filter(scoutUp);
	const baseSeed = run.waves!.endless?.seed ?? run.waves!.seed ?? 0;
	const rnd = seeded(
		(baseSeed ^ Math.imul(index + 1, 0x9e37_79b1) ^ Math.imul(drops + 1, 0x85eb_ca6b)) >>> 0
	);
	const { one, spots } = pickBunches(run, rules, entries.length, about, rnd);
	const next = Math.max(0, ...(run.scouts ?? []).map((s) => s.id)) + 1;
	const came = spots.map((p, k) =>
		spawnEntry(
			entries[k]!,
			p,
			next + k,
			k,
			k < one.spots.length ? k : k - one.spots.length,
			index,
			rules
		)
	);
	const plant = rules.flowers?.code.tornPulses(run, rules)[0]?.at;
	return plant ? came.map((s) => (s.kind ? s : drawnTo(s, plant))) : came;
}

/**
 * `waves` with `fell` more Invid counted: `others` of them no Scouts (a Soldier,
 * #3424, counts as any foe does), `over` what they were worth over a Scout each.
 */
const counted = (waves: Waves, fell: number, others: number, over: number): Waves =>
	fell
		? {
				...waves,
				kills: (waves.kills ?? 0) + fell,
				scouts: (waves.scouts ?? 0) + fell - others,
				worth: (waves.worth ?? 0) + fell * TIERS.grunt + over
			}
		: waves;

/**
 * A run that is over, with its last kills in (#4219): an Invid is said to be down in
 * the step after what killed it, and what killed the pilot too leaves no such step.
 */
function lastCounted(run: Run): Run {
	const late = (run.scouts ?? []).filter((s) => !s.guest && !s.fell && !scoutUp(s));
	if (!run.waves || !late.length) return run;
	const others = late.filter((s) => s.kind).length;
	const over = late.reduce((sum, s) => sum + Math.max(0, s.health.max - TIERS.grunt), 0);
	return { ...run, waves: counted(run.waves, late.length, others, over) };
}

/** The waves a step on, once the Scouts have moved and all that could hurt them has: the fallen counted, reserves dropped, a wave ended, the next set out. */
function wavesStep(step: RunStep, rules: RunRules): RunStep {
	const { run } = step;
	const was = run.waves;
	const kit = rules.invid;
	if (!was || !kit || !rules.scouts || was.over || was.quit) return step;
	const scouts = run.scouts ?? [];
	const fell = (step.scouts?.down?.length ?? 0) - (step.scouts?.guests ?? 0);
	const tallied = counted(was, fell, step.scouts?.soldiers ?? 0, step.scouts?.worth ?? 0);
	// The pilot died in this step (#4219): what fell in it counts, and nothing else moves on.
	if (run.death.mia) return tallied === was ? step : { ...step, run: { ...run, waves: tallied } };
	const waves: Waves = { ...tallied, phaseMs: was.phaseMs + STEP_MS };
	const is = (next: Partial<Waves>): Run => ({ ...run, waves: { ...waves, ...next } });
	if (waves.phase === 'won') return { ...step, run: is({}) };
	if (waves.phase === 'fighting') {
		const wave = scouts.filter((s) => !s.guest);
		const reserve = waves.invidReserve;
		if (reserve?.queue.length) {
			const alive = wave.filter(scoutUp);
			const { take, rest } = takeFitting(reserve.queue, alive, reserve.alive, reserve.royals);
			if (take.length) {
				const more = reinforce(run, rules, waves.index, take, reserve.drops);
				const { invidReserve: _drop, ...baseWaves } = waves;
				void _drop;
				const nextWaves: Waves = rest.length
					? {
							...baseWaves,
							invidReserve: { ...reserve, queue: rest, drops: reserve.drops + take.length }
						}
					: baseWaves;
				return { ...step, run: { ...run, waves: nextWaves, scouts: [...scouts, ...more] } };
			}
			return { ...step, run: is({}) };
		}
		if (wave.length && wave.every((s) => s.fell)) {
			// Earth is won after its last wave (#3411, #4358); endless waves have no last wave.
			const last = !waves.endless && waves.index >= kit.last - 1;
			return {
				...step,
				// Won, the time stops here (`wonOver`): the stamp and the choice after it are not the run's.
				run: is({
					phase: last ? 'won' : 'quiet',
					phaseMs: 0,
					...(last ? { wonAt: run.clock } : {})
				}),
				waves: { ...NO_EVENTS, cleared: waves.index, won: last }
			};
		}
		return { ...step, run: is({}) };
	}
	if (waves.phaseMs < kit.tuning.quietMs) return { ...step, run: is({}) };
	const index = waves.index + 1;
	const { scouts: nextScouts, reserve } = arrivals(
		run,
		rules,
		index,
		scouts.filter(scoutUp),
		playersIn(run)
	);
	const { invidReserve: _old, ...baseWaves } = waves;
	void _old;
	return {
		...step,
		run: {
			...run,
			waves: {
				...baseWaves,
				index,
				phase: 'fighting',
				phaseMs: 0,
				...(reserve ? { invidReserve: reserve } : {})
			},
			scouts: nextScouts
		},
		waves: { ...NO_EVENTS, breach: index }
	};
}

/** Whole seconds left of the lull, or null when none is on. */
function lullLeft(run: Run, rules: RunRules): number | null {
	const w = run.waves;
	if (!w || w.phase !== 'quiet' || w.over || run.death.mia) return null;
	return Math.max(0, Math.ceil((rules.invid!.tuning.quietMs - w.phaseMs) / 1000));
}

/** The Ready press: the lull is over. */
function called(step: RunStep, rules: RunRules): RunStep {
	const { run } = step;
	if (lullLeft(run, rules) === null) return step;
	const waves = { ...run.waves!, phaseMs: rules.invid!.tuning.quietMs };
	return { ...step, run: { ...run, waves }, store: { ...step.store, ready: true } };
}

/** The last Invid of a wave that has gone on a while, for the radar: none otherwise. */
export function strays(run: Run, rules: RunRules): readonly Vec3[] {
	const kit = rules.invid;
	if (
		!kit ||
		run.waves?.phase !== 'fighting' ||
		run.waves.phaseMs < kit.tuning.strayMs ||
		run.waves.invidReserve?.queue.length
	)
		return [];
	const up = (run.scouts ?? []).filter((s) => !s.guest && scoutUp(s));
	return up.length === 1 ? [up[0]!.position] : [];
}

/** What `RunRules.invid` brings with it, for `stepRun` and the page. */
export const INVID_WAVE_CODE = {
	/** ...and the hive's guards about it (#4365), where there is one. */
	begun(run: Run, rules: RunRules, seed: number, chase?: boolean): Run {
		const out = begun(run, rules, seed, chase);
		return rules.hive?.code.begun(out, rules) ?? out;
	},
	wavesStep,
	lastCounted,
	lullLeft,
	called,
	strays,
	comesDown
} as const;
