/**
 * A wave on Earth (#2906; the design is #2746): one Invid chases you in. Lose it
 * or beat it, and there is a lull; then a bunch comes, then a crowd, and so on for
 * as long as you last. It ends when you do.
 *
 * David: "I think that's primarily the loop, and then there's just more in
 * subsequent waves."
 *
 * The waves' record, counter, score and lull are the city's (core/waves), always
 * endless; who comes and how is here. The Scouts are given nothing they did not
 * have (Decision 0021): a wave walks in off the sand on its rounds, knowing
 * nothing of the player, and what makes the fight start is the player.
 *
 * - **The first** ends when its Invid is down or has given up looking. One that
 *   gave up is still about, and is counted among the next wave's.
 * - **Every later one** ends when all of it is down. None ever flees or hides,
 *   each walks the whole town for as long as it lives, and the last of a wave
 *   that has gone on a while is on the radar (`strays`), so it can be found; and
 *   the hand blaster costs nothing, so it can be killed.
 * - **A Flower of Life pulled in the lull** (#3227) ends it as Ready does: the same
 *   wave comes, now, and makes for the torn plant first.
 * - **They come out of the sandstorm,** in two bunches from two sides (#3417), too
 *   thick in the dust to be seen until they walk out of it. How many is the wave's number alone.
 *
 * Engine-free, on a random stream of its own. Every number is Scout's pick or
 * the builder's guess (taste:pacing), not yet seen by David.
 */
import { seeded } from '../breach/random';
import { TIERS } from '../combat/damage';
import { clearLine, createAlert } from '../guide/alert';
import { INVID_SCOUT } from '../guide/skill';
import type { Vec3 } from '../math';
import { STEP_MS } from '../loop';
import type { Run, RunRules, RunStep } from '../run';
import { NO_EVENTS, type Waves } from '../waves/waves';
import { atMesa } from './mesa';
import { outwards, RINGS } from './land';
import { atYard } from './passage';
import { SCOUT, scoutAt, scoutUp, type Scout, type ScoutWorld } from './scout';
import { STORM } from './storm';
import { soldierAt, type Bigger } from './soldier';
import { invidCount, soldierCount } from './waveCounts';

export const INVID_WAVES = {
	/** The lull (ms): one trip for a cell and one stop at a truck. The Ready press ends it. */
	quietMs: 75_000,
	/**
	 * The start: riding for the town this far out (m, land `outwards`), just
	 * outside the ruins, at this speed (m/s), the first Invid this far behind (m):
	 * half what it was, now that it is slower (#3417). The opening's ride (./ride)
	 * hands over with it as far behind as the ride has it.
	 */
	chase: { out: 270, speed: 25, gap: 30 },
	/** A wave sets out from this far out (m, `outwards`): in the storm, where nothing can be seen. */
	from: STORM.blind - 3,
	/** They stand this far from each other as they do (m), and never nearer the player than this. */
	apart: 9,
	clear: 250,
	/**
	 * A Soldier (#3424) walks, and the storm is five minutes' walk off: it sets out
	 * from this far out (m, `outwards`), among the ruins on its bunch's side, further
	 * than `clear` from the player and out of their sight. Till they come down out of
	 * the sky (#3431).
	 */
	soldier: { from: 120, clear: 80 },
	/** "Meet one now" (#3424): the first wave's Soldier is here, this many Scouts so far round it (m). */
	meet: { x: 60, z: 0, scouts: 3, apart: 9 },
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
	/** The wave it opens on, 0 the first, and whether in the lull after it (`pickOpening`). */
	readonly opening: { readonly index: number; readonly lull: boolean };
	/** Who comes besides Scouts (#3424, Experimental). Absent: nobody. */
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

/** `?wave=3` (capture and test only; `sim`) opens on that wave as it sets out, `?wave=lull` in the lull after the first. */
export function pickOpening(search: string): InvidWaveRules['opening'] {
	const word = new URLSearchParams(search).get('wave')?.trim().toLowerCase();
	if (word === 'lull') return { index: 0, lull: true };
	const n = Math.floor(Number(word));
	return { index: n >= 2 && n <= 99 ? n - 1 : 0, lull: false };
}

/** `run` as it starts, its waves begun: with the chase, on the Cyclone and hunted. `chase`: as the opening leaves it (#2913), too. */
function begun(run: Run, rules: RunRules, seed: number, chase = rules.invid!.chase): Run {
	const { opening, tuning } = rules.invid!;
	const waves: Waves = {
		index: opening.index,
		phase: opening.lull ? 'quiet' : 'fighting',
		phaseMs: 0,
		escorts: [],
		endless: { seed: seed >>> 0 }
	};
	const waving = { ...run, waves };
	const riding = chase ? saddled(waving, rules, tuning) : waving;
	if (opening.lull) return { ...riding, scouts: [] };
	if (opening.index) return { ...riding, scouts: arrivals(riding, rules, opening.index, []) };
	const first =
		riding.drive && rules.scouts
			? { ...riding, scouts: [chaser(rules.scouts.world, riding.drive, tuning)] }
			: riding;
	return rules.invid!.bigger === 'soldier' && rules.scouts
		? { ...first, scouts: [...(first.scouts ?? []), ...guests(rules.scouts.world, first, tuning)] }
		: first;
}

/** "Meet one now" (#3424): a Soldier in the middle of town and a few Scouts for it to lead, on their rounds. The score takes no notice of them. */
function guests(world: ScoutWorld, run: Run, { meet }: InvidWaveTuning): readonly Scout[] {
	const from = Math.max(0, ...(run.scouts ?? []).map((s) => s.id)) + 1;
	const round = Array.from({ length: meet.scouts }, (_, k) => {
		const a = ((k + 0.5) / meet.scouts) * 2 * Math.PI;
		const at = { x: meet.x + Math.sin(a) * meet.apart, z: meet.z + Math.cos(a) * meet.apart };
		return scoutAt(world, at, a, from + 1 + k);
	});
	return [soldierAt(world, meet, -Math.PI / 2, from), ...round].map((s) => ({ ...s, guest: true }));
}

/** Where a Soldier of the bunch that comes in by `way` sets out from (#3424). */
function soldierSpot(
	{ world }: NonNullable<RunRules['scouts']>,
	player: { readonly x: number; readonly z: number },
	way: number,
	rnd: () => number,
	{ soldier }: InvidWaveTuning
): { x: number; z: number } {
	const eye = { x: player.x, y: 1.6, z: player.z };
	const off = (p: { x: number; z: number }) => Math.hypot(p.x - player.x, p.z - player.z);
	let best = { x: 0, z: 0 };
	let most = -Infinity;
	// Wider and wider of the way its bunch comes.
	for (let t = 0; t < TRIES; t++) {
		const turn = way + (rnd() - 0.5) * (0.4 + (t / TRIES) * 2 * Math.PI);
		const [ux, uz] = [Math.sin(turn), Math.cos(turn)];
		const p = { x: Math.sign(ux || 1) * RINGS.spine + ux * soldier.from, z: uz * soldier.from };
		if (atMesa(p.x, p.z, 12) || atYard(p.x, p.z) || outwards(p.x, p.z) < soldier.from - 1) continue;
		const hidden = !clearLine(world.sight, eye, { ...p, y: 2 });
		if (hidden && off(p) > soldier.clear) return p;
		// None out of sight: the furthest off.
		if (off(p) > most) [best, most] = [p, off(p)];
	}
	return best;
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

/** Wave `index`'s newcomers, `about` still up from the last counted in: out in the storm, half on one side and half on another, facing the town. */
function arrivals(
	run: Run,
	rules: RunRules,
	index: number,
	about: readonly Scout[]
): readonly Scout[] {
	const world = rules.scouts!.world;
	const { from, apart, clear } = rules.invid!.tuning;
	const n = Math.max(0, invidCount(index) - about.length);
	const rnd = seeded((run.waves!.endless!.seed ^ Math.imul(index + 1, 0x9e37_79b1)) >>> 0);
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
	const good = (p: { x: number; z: number }) =>
		!atMesa(p.x, p.z, 12) &&
		!atYard(p.x, p.z) &&
		Math.hypot(p.x - player.x, p.z - player.z) > clear;
	/** A bunch of `many`, its way in picked by `turn`: again, while any of it would stand somewhere it cannot. */
	const bunch = (many: number, turn: () => number) => {
		let way = turn();
		let spots = abreast(many, way);
		for (let t = 1; t < TRIES && !spots.every(good); t++) spots = abreast(many, (way = turn()));
		return { way, spots };
	};
	const one = bunch(Math.ceil(n / 2), () => rnd() * 2 * Math.PI);
	// The other at least a quarter of the way round from it (#3417).
	const other = bunch(Math.floor(n / 2), () => one.way + Math.PI * (0.5 + rnd()));
	const spots = [...one.spots, ...other.spots];
	const next = Math.max(0, ...(run.scouts ?? []).map((s) => s.id)) + 1;
	const chiefs = rules.invid!.bigger && rules.invid!.bigger !== 'off' ? soldierCount(index) : 0;
	const wanted = Math.min(spots.length, chiefs - about.filter((s) => s.kind).length);
	const came = spots.map((p, k) => {
		// The Soldiers (#3424), each in a Scout's place: the first of one bunch, then of the other.
		const nth = k === 0 ? 0 : k === one.spots.length ? 1 : Infinity;
		if (nth >= wanted) return scoutAt(world, p, Math.atan2(-p.x, -p.z), next + k);
		const way = nth ? other.way : one.way;
		const s = soldierSpot(rules.scouts!, player, way, rnd, rules.invid!.tuning);
		return soldierAt(world, s, Math.atan2(-s.x, -s.z), next + k);
	});
	// Further out than a plant is felt, they still set out for one torn as they come (#3227).
	const plant = rules.flowers?.code.tornPulses(run, rules)[0]?.at;
	return [...about, ...(plant ? came.map((s) => (s.kind ? s : drawnTo(s, plant))) : came)];
}

/** The waves a step on, once the Scouts have moved and all that could hurt them has: the fallen counted, a wave ended, the next set out. */
function wavesStep(step: RunStep, rules: RunRules): RunStep {
	const { run } = step;
	const was = run.waves;
	const kit = rules.invid;
	if (!was || !kit || !rules.scouts || was.over || was.quit || run.death.mia) return step;
	const scouts = run.scouts ?? [];
	const fell = (step.scouts?.down?.length ?? 0) - (step.scouts?.guests ?? 0);
	const waves: Waves = {
		...was,
		phaseMs: was.phaseMs + STEP_MS,
		...(fell
			? {
					kills: (was.kills ?? 0) + fell,
					// A Soldier (#3424) is no Scout: it counts as any foe does.
					scouts: (was.scouts ?? 0) + fell - (step.scouts?.soldiers ?? 0),
					worth: (was.worth ?? 0) + fell * TIERS.grunt
				}
			: {})
	};
	const is = (next: Partial<Waves>): Run => ({ ...run, waves: { ...waves, ...next } });
	if (waves.phase === 'fighting') {
		// The first has had them, if it ever has: only then can it have lost them.
		const met = !waves.index && (was.met || scouts.some((s) => s.alert.state !== 'unaware'));
		const lost = met && scouts.every((s) => s.fell || s.alert.state === 'unaware');
		if (lost || scouts.every((s) => s.fell))
			return {
				...step,
				run: is({ phase: 'quiet', phaseMs: 0 }),
				waves: { ...NO_EVENTS, cleared: waves.index }
			};
		return { ...step, run: is(met ? { met } : {}) };
	}
	if (waves.phaseMs < kit.tuning.quietMs) return { ...step, run: is({}) };
	const index = waves.index + 1;
	return {
		...step,
		run: {
			...is({ index, phase: 'fighting', phaseMs: 0 }),
			scouts: arrivals(run, rules, index, scouts.filter(scoutUp))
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
	if (!kit || run.waves?.phase !== 'fighting' || run.waves.phaseMs < kit.tuning.strayMs) return [];
	const up = (run.scouts ?? []).filter(scoutUp);
	return up.length === 1 ? [up[0]!.position] : [];
}

/** What `RunRules.invid` brings with it, for `stepRun` and the page. */
export const INVID_WAVE_CODE = { begun, wavesStep, lullLeft, called, strays } as const;
