/**
 * The golden (#1811; multiplayer spec §4.2, phase 4a item 1): the safety net
 * under taking `stepRun` apart. Long scripted single-player runs, each built
 * with the rules the page builds and stepped on the fixed tick, are hashed at
 * fixed ticks through `goldenView`, a fixed, flat projection of the run.
 *
 * The projection, not the run: a hash of the run's own JSON would change with
 * every field a move renames and guard nothing (`fingerprint` hashes the JSON's
 * structure). `goldenView` is the only thing allowed to change shape, and only
 * here; a PR that edits it says why. Every PR of the split keeps the pinned
 * hashes in `golden.test.ts` (the short prefix, ci:fast) and
 * `golden.sweep.test.ts` (the whole runs).
 *
 * The scripts cover: deck to flight; a city run into its second wave (a
 * player who aims, deathless); a brawl through the forms; on foot; a spare; a
 * raid; the beacon; driving a car; a tram ride; a lift; the cassette. Each
 * script's `did` proves the run reached what it is for, so a hash never pins
 * a run that stood still.
 */
import { citySim, type CitySim } from './city/simCity';
import { stepGuardian } from './guardian/guardian';
import { gunAim } from './guardian/view';
import type { InputIntent } from './input/intent';
import * as onFoot from './onfoot';
import { STAND_STILL, type FootIntent } from './onfoot/pilot';
import { fingerprint } from './world/fingerprint';
import { buildCityRules } from './net/cityRules';
import { buildSpaceRules, cityRulesData, spaceRulesData, type GuardianCode } from './net/rules';
import { startRun, type RunStart } from './net/start';
import { createWorld, seatOf, SOLO, stepWorld } from './players/world';
import type { Run, RunInput, RunRules } from './run';
import { rotateVector, sub, type Vec3, type Quat } from './math';
import type { Lead } from './guide/lead';

const SEED = 4242;
const SEARCH = `?cityseed=${SEED}`;
const CODE: GuardianCode = { core: { stepGuardian }, view: { gunAim }, foot: onFoot };

const r3 = (v: number) => Math.round(v * 1000) / 1000;
const vec = (v: Vec3) => [r3(v.x), r3(v.y), r3(v.z)];
const quat = (q: Quat) => [r3(q.x), r3(q.y), r3(q.z), r3(q.w)];

function foeView(f: Lead | null) {
	if (!f) return null;
	return {
		id: f.id ?? -1,
		at: vec(f.position),
		turn: quat(f.orientation),
		health: f.health.left,
		shield: f.shield ? r3(f.shield.strength) : null
	};
}

/**
 * The golden's projection: the clock; the player's pose, mode, shield, hull
 * hits, meters and ammo; each foe's pose and health by stable id; the broken
 * ids; the wave; and the state of what the scripts drive (the pilot, the car,
 * the tram, the beacon, the raid, the cassette, the spare, the hand).
 */
export function goldenView(run: Run) {
	const foes = [run.lead, ...(run.waves?.escorts ?? [])].map(foeView);
	return {
		clock: r3(run.clock),
		craft: {
			at: vec(run.craft.position),
			turn: quat(run.craft.orientation),
			speed: r3(run.craft.speed)
		},
		intro: run.intro?.phase ?? null,
		mission: run.mission.phase,
		mode: run.mode ? { form: run.mode.form, progress: r3(run.mode.progress) } : null,
		shield: { strength: r3(run.shield.strength), down: run.shield.down },
		hull: { hits: run.death.hits, mia: !!run.death.mia },
		meters: run.meters
			? { missiles: run.meters.missiles.level, gun: run.meters.gun.level, bay: run.meters.bay }
			: null,
		missiles: run.missiles
			? { launched: run.missiles.launched, hits: run.missiles.hits, queued: run.missiles.queued }
			: null,
		intruder: run.intruderHealth.left,
		foes,
		broken: run.broken ?? [],
		smashed: run.smashed ?? [],
		wave: run.waves
			? { index: run.waves.index, phase: run.waves.phase, kills: run.waves.kills ?? 0 }
			: null,
		foot: run.foot ? { at: vec(run.foot.position), facing: r3(run.foot.facing) } : null,
		drive: run.drive ? { id: run.drive.id, at: vec(run.drive), health: run.drive.health } : null,
		tram: run.tramRide ? JSON.parse(JSON.stringify(run.tramRide)) : null,
		beacon: run.beacon ? JSON.parse(JSON.stringify(run.beacon)) : null,
		raid: run.raid ? JSON.parse(JSON.stringify(run.raid)) : null,
		cassette: run.cassette ? JSON.parse(JSON.stringify(run.cassette)) : null,
		hangar: run.hangar ? JSON.parse(JSON.stringify(run.hangar)) : null,
		hand: run.hand ? JSON.parse(JSON.stringify(run.hand)) : null,
		spacy: run.spacy ? JSON.parse(JSON.stringify(run.spacy)) : null,
		supplies: run.supplies?.length ?? null,
		// The street's breakables (#2425): what is down, and what has left it. A city run's only.
		...(run.street
			? { street: { down: Object.keys(run.street.breaks.down), gone: run.street.breaks.gone } }
			: {}),
		// The buildings that come down (#2425): each one hurt, how badly, and what lies on the rubble.
		...(run.ruins
			? {
					ruins: {
						hurt: Object.entries(run.ruins.buildings.hurt).map(([id, h]) => [
							Number(id),
							r3(h.hp),
							h.level,
							h.fallAt !== undefined
						]),
						torn: run.ruins.tears.torn,
						thrown: run.ruins.thrown.map((p) => p.id)
					}
				}
			: {})
	};
}

/** The hash of the projection: what the golden pins. */
export const goldenHash = (run: Run) => fingerprint(goldenView(run));

/** The presses a beat can make (each a consumed latch on the device). */
type Key =
	'launch' | 'transform' | 'hold' | 'battloid' | 'missile' | 'exit' | 'drop' | 'exitTap' | 'skip';

/** How a script's player plays: which presses, how often, and how the sticks wander. */
interface Player {
	/** Presses on fixed ticks. */
	readonly at?: Readonly<Record<number, readonly Key[]>>;
	/** Presses drawn now and then (each tick, `rate` of the time, one of `keys`). */
	readonly keys?: readonly Key[];
	readonly rate?: number;
	/** The trigger held this fraction of the time. */
	readonly fire?: number;
	/** The on-foot stick walks (else the pilot stands still). */
	readonly walk?: boolean;
	/** Hold the Use button down on these ticks (repair, lift). */
	readonly holdUse?: (t: number) => boolean;
	/** The flight stick steers at the nearest live foe (a player who aims), else it wanders. */
	readonly home?: { readonly yaw: number; readonly pitch: number };
}

/** The nearest live foe's place, or null. */
function nearestFoe(run: Run): Vec3 | null {
	let best: Vec3 | null = null;
	let far = Infinity;
	for (const f of [run.lead, ...(run.waves?.escorts ?? [])]) {
		if (!f || f.health.left <= 0) continue;
		const d = Math.hypot(
			f.position.x - run.craft.position.x,
			f.position.y - run.craft.position.y,
			f.position.z - run.craft.position.z
		);
		if (d < far) [best, far] = [f.position, d];
	}
	return best;
}

/** The stick toward `to`, from the craft (+Z forward): yaw and pitch, -1..1, by the script's signs. */
function steerAt(run: Run, to: Vec3, home: { readonly yaw: number; readonly pitch: number }) {
	const q = run.craft.orientation;
	const local = rotateVector({ x: -q.x, y: -q.y, z: -q.z, w: q.w }, sub(to, run.craft.position));
	const n = Math.hypot(local.x, local.y, local.z) || 1;
	const k = (v: number) => Math.max(-1, Math.min(1, (v / n) * 4));
	return { yaw: k(local.x) * home.yaw, pitch: k(local.y) * home.pitch };
}

/** A seeded device the shape of the page's: press latches a read clears, sticks that wander. */
function device(seed: number, player: Player, now: () => Run) {
	let s = seed >>> 0;
	const rand = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32;
	const pending = new Set<Key>();
	let fire = false;
	let held = false;
	let reads = 0;
	let walks = 0;
	const take = (key: Key) => () => pending.delete(key);
	const input: RunInput = {
		launch: take('launch'),
		intent(): InputIntent {
			reads++;
			const run = now();
			const to = player.home ? nearestFoe(run) : null;
			if (to && player.home) {
				const { yaw, pitch } = steerAt(run, to, player.home);
				return { pitch, yaw, roll: 0, throttle: 0.7, boost: false };
			}
			return {
				pitch: Math.sin(reads / 37) * 0.3,
				yaw: Math.cos(reads / 23) * 0.4,
				roll: Math.sin(reads / 71) * 0.2,
				throttle: Math.min(1, 0.5 + reads * 0.001),
				boost: reads % 90 < 20
			};
		},
		transform: take('transform'),
		hold: take('hold'),
		battloid: take('battloid'),
		fire: () => fire,
		missile: take('missile'),
		exit: take('exit'),
		exitHeld: () => held,
		drop: take('drop'),
		exitTap: take('exitTap'),
		skip: take('skip'),
		look: () => Math.sin(reads / 53) * 0.3,
		foot(): FootIntent {
			walks++;
			if (!player.walk) return STAND_STILL;
			return {
				forward: Math.max(-1, Math.min(1, 0.6 + Math.sin(walks / 41) * 0.6)),
				right: Math.sin(walks / 29) * 0.4,
				turn: Math.sin(walks / 61) * 0.02,
				tilt: Math.cos(walks / 47) * 0.01,
				sprint: walks % 200 < 80,
				// One button on the keys and the pad: at the wheel it drives (#3294).
				gas: walks % 200 < 80,
				jump: walks % 173 === 0
			};
		}
	};
	return {
		input,
		beat(t: number) {
			for (const k of player.at?.[t] ?? []) pending.add(k);
			if (player.keys?.length && rand() < (player.rate ?? 0))
				pending.add(player.keys[Math.floor(rand() * player.keys.length)]!);
			fire = rand() < (player.fire ?? 0);
			held = player.holdUse?.(t) ?? false;
		}
	};
}

/** One scripted run: its world, its start, its player, how long, and the ticks it is hashed at. */
export interface Script {
	readonly name: string;
	readonly world: 'space' | 'city';
	readonly start: RunStart;
	readonly player: Player;
	readonly ticks: number;
	/** A city visit without the arrival (`?biome=city`): no lead, no waves. */
	readonly visit?: boolean;
	/** Extra query words. */
	readonly search?: string;
	/** True once the run did what the script is for (checked at the end). */
	readonly did: (seen: readonly Run[]) => boolean;
}

/** Hashed every `EVERY` ticks, at `FAST_TICKS` and at the end. */
export const EVERY = 300;
/** ci:fast checks the hashes up to here; the sweep the whole runs. */
export const FAST_TICKS = 120;

export const SCRIPTS: readonly Script[] = [
	{
		name: 'deck to flight',
		world: 'space',
		start: { from: 'title', speed: 0, stages: [] },
		player: { at: { 5: ['launch'], 600: ['missile'], 900: ['transform'] }, fire: 0.3 },
		ticks: 1800,
		did: (seen) => seen.some((r) => r.intro?.phase === 'flight')
	},
	{
		name: 'city waves',
		world: 'city',
		search: '&death=off',
		start: { from: 'arrival', speed: 150, stages: [] },
		player: {
			keys: ['missile'],
			rate: 0.02,
			fire: 0.9,
			home: { yaw: 1, pitch: 1 }
		},
		ticks: 9000,
		did: (seen) => seen.some((r) => (r.waves?.index ?? 0) >= 1 && (r.waves?.kills ?? 0) >= 1)
	},
	{
		name: 'city brawl',
		world: 'city',
		start: { from: 'arrival', speed: 150, stages: [] },
		player: {
			keys: ['transform', 'missile', 'missile', 'battloid', 'hold'],
			rate: 0.01,
			fire: 0.5
		},
		ticks: 2400,
		did: (seen) =>
			seen.some((r) => r.mode?.form === 'battloid') && seen.some((r) => r.mode?.form === 'guardian')
	},
	{
		name: 'on foot',
		world: 'city',
		start: { from: 'chase', speed: 150, stages: [{ kind: 'repair', pose: 'craft', out: null }] },
		player: { at: { 900: ['drop'], 1500: ['exit'] }, walk: true, fire: 0.2 },
		ticks: 3000,
		did: (seen) => {
			const a = seen[0]!.foot;
			return (
				!!a &&
				seen.some(
					(r) =>
						!!r.foot &&
						Math.hypot(r.foot.position.x - a.position.x, r.foot.position.z - a.position.z) > 10
				)
			);
		}
	},
	{
		name: 'spare',
		world: 'city',
		start: { from: 'chase', speed: 150, stages: [{ kind: 'spare' }] },
		player: { at: { 600: ['exitTap'], 900: ['exit'] }, walk: true, fire: 0.2 },
		ticks: 1800,
		did: (seen) => seen.some((r) => !!r.hangar)
	},
	{
		name: 'raid',
		world: 'city',
		start: { from: 'chase', speed: 150, stages: [{ kind: 'holes', count: 2 }] },
		player: { at: { 400: ['skip'] }, keys: ['transform', 'missile'], rate: 0.01, fire: 0.4 },
		ticks: 3600,
		did: (seen) => seen.some((r) => !!r.raid)
	},
	{
		name: 'beacon',
		world: 'city',
		start: {
			from: 'chase',
			speed: 150,
			stages: [{ kind: 'beacon', pose: 'carry', fireIn: 4, shot: 'hatch' }]
		},
		player: { at: { 20: ['drop'], 900: ['skip'] }, walk: true },
		ticks: 2400,
		did: (seen) => seen.some((r) => !!r.beacon)
	},
	{
		name: 'driving',
		world: 'city',
		start: { from: 'chase', speed: 150, stages: [{ kind: 'drive', dying: false }] },
		// Exits once the coasting window has rolled below GET_OUT_SPEED (still 2.2 m/s at 1500 after #4576).
		player: { at: { 1560: ['exit'] }, walk: true },
		ticks: 1800,
		did: (seen) => seen.some((r) => !!r.drive) && seen.some((r) => (r.cars?.length ?? 0) > 0)
	},
	{
		name: 'tram',
		world: 'city',
		start: { from: 'chase', speed: 150, stages: [{ kind: 'tram', pose: 'inside' }] },
		player: { at: { 1200: ['exit'] }, walk: false },
		ticks: 1800,
		did: (seen) => {
			const a = seen[0]!.foot;
			return !!a && seen.some((r) => !!r.foot && Math.abs(r.foot.position.x - a.position.x) > 20);
		}
	},
	{
		name: 'lift',
		world: 'city',
		start: { from: 'chase', speed: 150, stages: [{ kind: 'lift', deck: 0.2 }] },
		player: { at: { 600: ['exit'] }, walk: true },
		ticks: 1500,
		did: (seen) => seen.some((r) => !!r.spacy)
	},
	{
		name: 'cassette',
		world: 'city',
		start: {
			from: 'chase',
			speed: 150,
			stages: [{ kind: 'repair', pose: 'stereo', out: null }]
		},
		player: { at: { 10: ['exitTap'], 300: ['exitTap'] }, walk: false },
		ticks: 1800,
		did: (seen) => seen.some((r) => !!r.cassette)
	}
];

let sim: CitySim | null = null;

/** The rules a script's run is stepped under: built fresh each time, from one city. */
export function rulesOf(script: Script): RunRules {
	const search = SEARCH + (script.search ?? '');
	if (script.world === 'space') return buildSpaceRules(spaceRulesData(search), CODE);
	const data = cityRulesData(search, { seed: SEED, lowPower: false, arrival: !script.visit });
	sim ??= citySim(search, SEED, { lowPower: false, graze: data.graze });
	return buildCityRules(data, CODE, { sim });
}

/** The script's own device, reading the run as `now` has it. */
export function handsOf(script: Script, now: () => Run) {
	let seed = SEED;
	for (const c of script.name) seed = Math.imul(seed ^ c.charCodeAt(0), 0x01000193) >>> 0;
	return device(seed, script.player, now);
}

/**
 * Plays `script` for `ticks` (its own by default): the hashes at each `EVERY` and at the end,
 * every run seen, and the panes its steps said broke (`RunStep.glass`), in order.
 */
export function play(script: Script, ticks = script.ticks) {
	const rules = rulesOf(script);
	// Through the world the server keeps (#2427), split and joined again every tick.
	let world = createWorld(startRun(rules, script.start));
	let run = seatOf(world, SOLO);
	const d = handsOf(script, () => run);
	const hashes: Record<number, string> = { 0: goldenHash(run) };
	const seen: Run[] = [run];
	const panes: string[] = [];
	for (let t = 1; t <= ticks; t++) {
		d.beat(t);
		const stepped = stepWorld(world, { [SOLO]: d.input }, rules);
		world = stepped.world;
		for (const b of stepped.steps[SOLO]?.glass?.broke ?? []) panes.push(b.pane.id);
		run = seatOf(world, SOLO);
		seen.push(run);
		if (t % EVERY === 0 || t === FAST_TICKS || t === ticks) hashes[t] = goldenHash(run);
	}
	return { hashes, seen, run, panes };
}
