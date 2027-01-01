/**
 * A swarm of Invid in the real Earth town, without a screen (#3501): `stepRun` at
 * 60 Hz under the rules a server builds, so its eyes, Protoculture, bodies, claws,
 * Soldiers and deaths are the game's own and nothing of their minds is copied
 * here. ./README.md has the commands; ./cases what a run is made of.
 *
 *   npx tsx tools/invid/swarm/runner.ts --scenario stand --town 5 --rng 1 --scouts 5
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { closeSync, mkdirSync, openSync, readFileSync, writeFileSync, writeSync } from 'node:fs';
import { dirname } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import type { Rect } from '../../../src/core/city/layout';
import { citySim } from '../../../src/core/city/simCity';
import { box } from '../../../src/core/collision/proxy';
import { TIERS } from '../../../src/core/combat/damage';
import { clearLine } from '../../../src/core/guide/alert';
import { stepGuardian } from '../../../src/core/guardian/guardian';
import { gunAim } from '../../../src/core/guardian/view';
import { STEP_MS } from '../../../src/core/loop';
import type { Vec3 } from '../../../src/core/math';
import { buildCityRules } from '../../../src/core/net/cityRules';
import { cityRulesData } from '../../../src/core/net/rules';
import { startRun } from '../../../src/core/net/start';
import * as onFoot from '../../../src/core/onfoot';
import { placePilot } from '../../../src/core/onfoot/placePilot';
import {
	applyHit,
	stepRun,
	type Run,
	type RunInput,
	type RunRules,
	type RunStep
} from '../../../src/core/run';
import { LAYER } from '../../../src/core/world/layers';
import type { WorldBox } from '../../../src/core/world/world';
import { CELLS } from '../../../src/core/earth/cellTuning';
import { FEEL } from '../../../src/core/earth/feel';
import { herless } from '../../../src/core/earth/regis';
import { royalAt } from '../../../src/core/earth/royal';
import { SCOUT, scoutAt, scoutUp, type Scout } from '../../../src/core/earth/scout';
import { soldierAt } from '../../../src/core/earth/soldier';
import { readInstincts, type InstinctTable } from '../../../src/core/earth/instincts';
import { MINDS, withSwarm, type Mind, type SwarmProfile } from '../../../src/core/earth/swarm';
import { ARM_NAMES, armRules, isArm } from './colony.arms';
import {
	caseOf,
	faultsOf,
	isStress,
	misplaced,
	SCENARIOS,
	type Press,
	type Role,
	type ScenarioName,
	type SwarmCase,
	type Wanted
} from './cases';

const CODE = { core: { stepGuardian }, view: { gunAim }, foot: onFoot };

/**
 * The rules `c`'s town plays by. Built afresh for every run: a town keeps what
 * has been broken in it and the ground worked out from that, so one shared
 * between runs could let the last run into the next.
 */
export function rulesFor(
	c: Pick<SwarmCase, 'town' | 'words' | 'rng' | 'death' | 'soldiers' | 'royals' | 'cue'>,
	/** Lays the town out: afresh, unless ./v2/scene has the same one, unchanged (#4051). */
	lay: typeof citySim = citySim
): RunRules {
	const { town: seed } = c;
	const led = c.soldiers || c.royals ? '&bigger=waves' : '';
	// Always start from the pre-swarm Scouts so the runner's `shipped` arm stays repeatable (#3734).
	const search = `?biome=earth&cityseed=${seed}${c.death ? '' : '&death=off'}${led}${c.words}&swarm=current`;
	// Without a start of its own the supplies' stream is a fresh one every time.
	const data = cityRulesData(search, {
		...{ seed, lowPower: false, arrival: false },
		supplySeed: c.rng
	});
	const sim = lay(data.search, seed, { lowPower: false, graze: data.graze });
	// Without the Regis, who would stop one to speak through it (#4340).
	const rules = herless(buildCityRules(data, CODE, { sim }));
	// A twin's one difference (#3504): how long a thrown cell calls, or how far a shot is felt.
	const { decoy, blaster } = rules;
	if (c.cue === 'sealed' && decoy)
		return { ...rules, decoy: { ...decoy, tuning: { ...decoy.tuning, callMs: 0 } } };
	if (c.cue === 'common' && blaster)
		return { ...rules, blaster: { ...blaster, ping: FEEL.engine } as unknown as typeof blaster };
	return rules;
}

/** The run `c` starts as. Throws if its Invid are not all there, each where it was put. */
export function beginRun(c: SwarmCase, rules: RunRules): Run {
	const world = rules.scouts?.world;
	if (!world) throw new Error(`${c.id}: this town has no Scouts (${c.words})`);
	const wrong = [...faultsOf(c), ...misplaced(c, world)];
	if (wrong.length) throw new Error(`${c.id}: ${wrong.join('; ')}`);
	const scouts = c.invid.map((p, k) =>
		p.role === 'royalCommand'
			? royalAt(world, p, p.heading, k + 1)
			: (p.role === 'soldier' ? soldierAt : scoutAt)(world, p, p.heading, k + 1)
	);
	scouts.forEach(({ id, position: { x, z } }, k) => {
		if (Math.hypot(x - c.invid[k]!.x, z - c.invid[k]!.z) > 1e-6)
			throw new Error(`${c.id}: ${id} was moved to (${x}, ${z})`);
	});
	const { x, z, yaw, ride, cells: canisters } = c.player;
	const made = startRun(rules, { from: 'deck', speed: 0, stages: [] });
	const placed = placePilot(made, rules, { x, y: 0, z }, yaw);
	const run = { ...(ride === undefined ? placed : riding(placed, rules, c)), scouts };
	if (!canisters) return run;
	if (!run.cells) throw new Error(`${c.id}: no belt to carry a cell on`);
	const belt = canisters * CELLS.cell;
	return { ...run, cells: { ...run.cells, belt, whole: belt } };
}

/** `run` with the player on the Cyclone, as earth/bunchPose seats them. */
function riding(run: Run, rules: RunRules, { id, player }: SwarmCase): Run {
	const kit = rules.drive;
	const car = kit?.cars.find((o) => o.id === kit.standing?.[0]?.id);
	if (!kit || !car || !run.foot || !rules.foot) throw new Error(`${id}: no Cyclone to ride`);
	const { x, z, yaw, ride = 0 } = player;
	const drive = {
		...kit.code.boardCar({ car, runs: true }, run.cars, kit.tuning),
		...{ x, y: 0, z, heading: yaw, vx: Math.sin(yaw) * ride, vz: Math.cos(yaw) * ride }
	};
	const foot = kit.code.seatedPilot(
		{ ...run.foot, yaw, facing: yaw },
		drive,
		kit.code.STILL,
		rules.foot.tuning
	);
	const tank = run.tank && { ...run.tank, level: run.tank.max };
	return { ...run, foot, footBefore: foot, drive, ...(tank ? { tank } : {}) };
}

/** What `script` has the player's hands do on tick `t`: all it is given is the tick. */
export function handsAt(script: SwarmCase['script'], t: number): RunInput {
	const on = script.filter((b) => t >= b.from && t < b.from + b.ticks);
	const pressed = (p: Press) => () => on.some((b) => b.from === t && !!b.press?.includes(p));
	const foot = Object.assign({ ...onFoot.STAND_STILL }, ...on.map((b) => b.foot ?? {}));
	return {
		launch: () => false,
		intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0, boost: false }),
		foot: () => foot,
		fire: () => on.some((b) => b.fire),
		shoot: pressed('shoot'),
		missile: pressed('missile'),
		transform: pressed('transform'),
		exit: pressed('exit'),
		exitHeld: () => on.some((b) => b.hold),
		drop: pressed('drop')
	};
}

/** One Invid after one tick. `id` is its own from start to end, alive or dead. */
export interface Fact {
	readonly id: number;
	readonly role: Role;
	readonly up: boolean;
	readonly health: number;
	readonly x: number;
	readonly y: number;
	readonly z: number;
	readonly heading: number;
	/** The speed it means to go at, m/s, and how far this tick really took it on plan, m: a body in the way tells them apart. */
	readonly speed: number;
	readonly moved: number;
	readonly alert: Scout['alert']['state'];
	/** Its own eyes have the player now; and where it believes them to be. */
	readonly sees: boolean;
	readonly believes: Vec3 | null;
	/** Metres to the player's body on plan. Ours to know, never its. */
	readonly off: number;
	/** What is left of the way it has worked out, m, and where that ends; null while it is going nowhere. */
	readonly left: number;
	readonly goal: { readonly x: number; readonly z: number } | null;
	/** The side of a house it searches (`ScoutPlaces.hiding`); else the place it is making for on its rounds. */
	readonly place: number | null;
	readonly round: number;
	readonly tends: boolean;
	readonly claw: 'raise' | 'swipe' | 'rest' | null;
	/** Its claw went up this tick, at the player it sees, in reach with nothing between. */
	readonly contact: boolean;
	readonly flight: string | null;
	/** What it has been told to do by a Soldier. */
	readonly told: string | null;
}

/** One tick, as an observer has it. */
export interface Tick {
	/** From 1: the state after that many steps. */
	readonly tick: number;
	readonly ms: number;
	readonly player: Vec3 & { readonly riding: boolean; readonly killed: boolean };
	readonly invid: readonly Fact[];
	/** Claws that came down on the player, and lasers that hit them. */
	readonly landed: number;
	readonly beamed: number;
}
/** Told every tick; whatever it returns is ignored. `was` and `step` are the game's own records: read them only. */
export type Sink = (
	tick: Tick,
	game: { readonly was: Run; readonly step: RunStep; readonly rules: RunRules }
) => void;

export interface Summary {
	/** `cleared`: every Invid is down. `killed`: the player is, with `death` on. */
	readonly end: 'horizon' | 'cleared' | 'killed';
	readonly ticks: number;
	readonly ms: number;
	/** Counted off the run itself. */
	readonly started: {
		readonly scouts: number;
		readonly soldiers: number;
		readonly royals?: number;
	};
	readonly left: {
		readonly scouts: number;
		readonly soldiers: number;
		readonly royals?: number;
	};
	readonly down: readonly { readonly id: number; readonly ms: number }[];
	/** When the first Scout made contact, how many of them ever did, and how often. */
	readonly firstContactMs: number | null;
	readonly touched: number;
	readonly contacts: number;
	readonly landed: number;
	readonly beamed: number;
	/** How many ever had the player in sight, and what all of them walked and flew, m. */
	readonly spotted: number;
	readonly metres: number;
	/** SHA-256 of every tick's poses and states, and of the whole run as it ended. */
	readonly digest: string;
	readonly final: string;
}

const bodyOf = (run: Run): Vec3 => run.drive ?? run.foot!.position;
const flat = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.z - b.z);

/** Whether `s`, whose claw has just gone up, has it up at the player, and not at a wall they are behind (#3418). */
function atPlayer(s: Scout, player: Vec3, rules: RunRules): boolean {
	// A tick of being kept apart from the others can have moved it since it judged.
	const slack = (SCOUT.apart.give * STEP_MS) / 1000;
	if (flat(s.position, player) > SCOUT.claw.reach + slack) return false;
	const over = (p: Vec3, by: number) => ({ x: p.x, y: p.y + by, z: p.z });
	const { sight } = rules.scouts!.world;
	return [1.2, SCOUT.size.y].some((up) =>
		clearLine(sight, over(s.position, up), over(player, 1.2))
	);
}

/** The cases have Scouts, Soldiers and (in higher-rank fixtures, #3509) Royal Command Battloids: a Shock Trooper (#3425) or an Enforcer (#3426) among them would be a case gone wrong. */
export function roleOf(s: Pick<Scout, 'kind' | 'id'>): Role {
	if (s.kind && s.kind !== 'soldier' && s.kind !== 'royalCommand')
		throw new Error(`Invid ${s.id} is no Scout, Soldier or Royal Command Battloid: ${s.kind}`);
	return s.kind ?? 'scout';
}

export function factOf(was: Scout, s: Scout, player: Vec3, rules: RunRules): Fact {
	const { x, y, z } = s.position;
	const { way } = s.mind;
	const to = way.at(-1);
	const sees = s.alert.state === 'spotted' && s.alert.sees;
	const raised = s.claw?.phase === 'raise' && was.claw?.phase !== 'raise';
	return {
		...{ id: s.id, role: roleOf(s), up: scoutUp(s), health: s.health.left },
		...{ x, y, z, heading: s.heading, speed: s.speed, moved: flat(was.position, s.position) },
		...{ alert: s.alert.state, sees, believes: s.alert.at ?? null },
		off: flat(s.position, player),
		left: way.reduce((d, p, k) => {
			const from = k ? way[k - 1]! : s.position;
			return d + Math.hypot(p.x - from.x, p.z - from.z);
		}, 0),
		goal: to ? { x: to.x, z: to.z } : null,
		...{ place: s.mind.place, round: s.mind.next, tends: !!s.mind.tends },
		claw: s.claw?.phase ?? null,
		contact: raised && sees && atPlayer(s, player, rules),
		...{ flight: s.flight?.phase ?? null, told: s.told?.phase ?? null }
	};
}

/** Claws that came down this step and met the player: all that did, less those that met a wall or nothing. */
export function landedIn(was: Run, step: RunStep): number {
	const came = step.run.scouts!.filter(
		(s, k) => s.claw?.phase === 'rest' && was.scouts![k]!.claw?.phase === 'swipe'
	).length;
	return came - (step.invidHits ?? []).filter((h) => h.who === 'scout').length;
}

const sha = (text: string) => createHash('sha256').update(text).digest('hex');

/** `c`'s rules with the mind it asks for (#3507, #3509). `tells`: every step says what each Scout went by (`RunStep.minds`). `orderLog`: every step logs issued and received leader commands (`RunStep.orders`). */
export function mindedRules(
	c: SwarmCase,
	tells = false,
	orderLog = false,
	profile?: SwarmProfile,
	lay?: typeof citySim
): RunRules {
	const { mind, table, orders, colony } = c;
	// The game's own setting, or that with something taken away (#4065).
	if (colony)
		return armRules(rulesFor(c, lay), colony, {
			...(tells ? { tells } : {}),
			...(orderLog ? { orderLog } : {}),
			...(profile ? { profile } : {})
		});
	const plan = {
		...{ mind, table },
		...(orders ? { orders } : {}),
		...(tells ? { tells: true as const } : {}),
		...(orderLog ? { orderLog: true as const } : {}),
		...(profile ? { profile } : {})
	};
	const { rules, why } = withSwarm(rulesFor(c, lay), plan);
	if (why) throw new Error(`${c.id}: ${why}`);
	return rules;
}

/** `rules` with something standing on `rect`, on the ground the Invid go by and nowhere else (#3513, `SwarmCase.shuts`). */
function shutTo(rules: RunRules, rect: Rect): RunRules {
	const scouts = rules.scouts!;
	const { world } = scouts.world;
	const plug: WorldBox = {
		box: box(
			{ x: (rect.x0 + rect.x1) / 2, y: 1.5, z: (rect.z0 + rect.z1) / 2 },
			{ x: (rect.x1 - rect.x0) / 2, y: 1.5, z: (rect.z1 - rect.z0) / 2 }
		),
		layers: LAYER.STRUCTURE
	};
	// Another world by name, so nothing worked out for the open one is kept; what has gone or fallen in it is shared.
	const shut = { ...world, boxes: [...world.boxes, plug] };
	return { ...rules, scouts: { ...scouts, world: { ...scouts.world, world: shut } } };
}

/** `c` played to its end, which is never later than its horizon. `sink` is told every tick and can change nothing. */
export function runCase(
	c: SwarmCase,
	sink?: Sink,
	tells = false,
	orderLog = false,
	profile?: SwarmProfile,
	lay?: typeof citySim
): Summary {
	const wrong = faultsOf(c);
	if (wrong.length) throw new Error(`${c.id}: ${wrong.join('; ')}`);
	let rules = mindedRules(c, tells, orderLog, profile, lay);
	let run = beginRun(c, rules);
	const roster = run.scouts!.map((s) => s.id).join();
	const hasRoyals = (c.royals ?? 0) > 0;
	const count = () => {
		const up = run.scouts!.filter(scoutUp);
		const soldiers = up.filter((s) => s.kind === 'soldier').length;
		const royals = up.filter((s) => s.kind === 'royalCommand').length;
		return {
			scouts: up.length - soldiers - royals,
			soldiers,
			...(hasRoyals ? { royals } : {})
		};
	};
	const started = count();
	const hash = createHash('sha256');
	const down: { id: number; ms: number }[] = [];
	const touched = new Set<number>();
	const spotted = new Set<number>();
	let [contacts, landed, beamed, metres] = [0, 0, 0, 0];
	let firstContactMs: number | null = null;
	let end: Summary['end'] = 'horizon';
	let ticks = 0;
	const killsByTick = new Map<number, number[]>();
	for (const k of c.kills ?? []) {
		const ids = killsByTick.get(k.tick);
		if (ids) ids.push(k.id);
		else killsByTick.set(k.tick, [k.id]);
	}
	while (ticks < c.horizon) {
		const killIds = killsByTick.get(ticks);
		if (killIds)
			for (const id of killIds) {
				const who = run.scouts!.find((s) => s.id === id);
				if (who && scoutUp(who))
					run = applyHit(
						run,
						{ victim: { kind: 'scout', id }, damage: Math.max(TIERS.grunt, who.health.max * 4) },
						rules
					).run;
			}
		if (c.shuts?.tick === ticks) rules = shutTo(rules, c.shuts.rect);
		const was = run;
		const step = stepRun(run, handsAt(c.script, ticks), rules);
		run = step.run;
		ticks++;
		const now = run.scouts!.map((s) => s.id).join();
		if (now !== roster) throw new Error(`${c.id}: tick ${ticks} has ${now}, not ${roster}`);
		const ms = ticks * STEP_MS;
		const { x, y, z } = bodyOf(run);
		const tick: Tick = {
			...{ tick: ticks, ms },
			player: { x, y, z, riding: !!run.drive, killed: !!run.death.mia },
			invid: run.scouts!.map((s, k) => factOf(was.scouts![k]!, s, { x, y, z }, rules)),
			landed: landedIn(was, step),
			beamed: (step.scouts?.beams ?? []).filter((b) => b.hit).length
		};
		hash.update(JSON.stringify(tick));
		for (const f of tick.invid) {
			if (!f.up && !down.some((d) => d.id === f.id)) down.push({ id: f.id, ms });
			if (f.sees) spotted.add(f.id);
			metres += f.moved;
			if (!f.contact) continue;
			contacts++;
			touched.add(f.id);
			firstContactMs ??= ms;
		}
		landed += tick.landed;
		beamed += tick.beamed;
		sink?.(tick, { was, step, rules });
		if (run.death.mia) end = 'killed';
		else if (!run.scouts!.some(scoutUp)) end = 'cleared';
		if (end !== 'horizon') break;
	}
	return {
		...{ end, ticks, ms: ticks * STEP_MS, started, left: count(), down },
		...{ firstContactMs, touched: touched.size, contacts, landed, beamed },
		...{ spotted: spotted.size, metres },
		...{ digest: hash.digest('hex'), final: sha(JSON.stringify(run)) }
	};
}

/** `wanted` laid out on its own town. */
export function make(wanted: Wanted): SwarmCase {
	const { town, rng, words = '', death = false, soldiers = 0 } = wanted;
	return caseOf(wanted, rulesFor({ town, rng, words, death, soldiers }).scouts!.world);
}

// ---- The command ----

const HERE = fileURLToPath(import.meta.url);
const GOLDEN = fileURLToPath(new URL('./golden.json', import.meta.url));
const COMMAND = 'npx tsx tools/invid/swarm/runner.ts';

/** The control: a still player and one riding off, one Scout and five. */
export const BASELINE: readonly Wanted[] = (['stand', 'ride'] as const).flatMap((scenario) =>
	[1, 5].map((scouts) => ({ scenario, town: 5, rng: 1, scouts }))
);

const git = (...args: string[]) => execFileSync('git', args, { encoding: 'utf8' }).trim();
/** The build a record was made by. `dirty`: files the commit does not have took part, so the revision alone does not replay it. */
export const revision = () => ({
	revision: git('rev-parse', 'HEAD'),
	dirty: !!git('status', '--porcelain', '--', 'src', 'tools/invid', 'package-lock.json'),
	node: process.version
});

export const replayOf = (w: Wanted): string =>
	[
		`${COMMAND} --scenario ${w.scenario} --town ${w.town} --rng ${w.rng} --scouts ${w.scouts}`,
		w.soldiers ? `--soldiers ${w.soldiers}` : '',
		w.seconds === undefined ? '' : `--seconds ${w.seconds}`,
		w.death ? '--death' : '',
		w.words ? `--words "${w.words}"` : '',
		w.mind && w.mind !== 'shipped' ? `--mind ${w.mind}` : '',
		w.orders ? `--orders ${w.orders}` : '',
		w.colony ? `--colony ${w.colony}` : ''
	]
		.filter(Boolean)
		.join(' ');

const FLAGS = ['--death', '--twice', '--golden', '--check'];
const VALUES =
	'--scenario --town --rng --scouts --soldiers --seconds --words --mind --weights --orders --colony --orders-log --directed --file --facts --minds';

async function main(args: readonly string[]) {
	const has = (name: string) => args.includes(`--${name}`);
	const word = (name: string): string | undefined => {
		const k = args.indexOf(`--${name}`);
		return k < 0 ? undefined : args[k + 1];
	};
	for (let k = 0; k < args.length; k++) {
		if (FLAGS.includes(args[k]!)) continue;
		if (!VALUES.split(' ').includes(args[k]!)) throw new Error(`What is ${args[k]}?`);
		if (args[++k] === undefined) throw new Error(`${args[k - 1]} wants a value`);
	}
	const whole = (name: string, or: number) => {
		const n = Number(word(name) ?? or);
		if (!Number.isSafeInteger(n) || n < 0) throw new Error(`--${name} wants a whole number`);
		return n;
	};
	const weights = word('weights');
	const tableIn = (path: string): InstinctTable => {
		const read = readInstincts(JSON.parse(readFileSync(path, 'utf8')));
		if (!read.ok) throw new Error(`${path}: ${read.why}`);
		return read.table;
	};
	const directed = word('directed');
	if (directed !== undefined) {
		const mod = await import('./directed');
		if (directed === 'list') {
			for (const name of mod.DIRECTED_NAMES) console.log(name);
			return;
		}
		const names = directed === 'all' ? mod.DIRECTED_NAMES : directed.split(',');
		for (const n of names)
			if (!(mod.DIRECTED_NAMES as readonly string[]).includes(n))
				throw new Error(`No directed case called ${n}; try: ${mod.DIRECTED_NAMES.join(', ')}`);
		const town = word('town')
			? whole('town', mod.DEFAULT_DIRECTED_TOWN)
			: mod.DEFAULT_DIRECTED_TOWN;
		const table = weights === undefined ? undefined : tableIn(weights);
		const orderFile = word('orders-log');
		const orderOut =
			orderFile === undefined
				? null
				: (mkdirSync(dirname(orderFile), { recursive: true }), openSync(orderFile, 'w'));
		const by = revision();
		const opts = { town, ...(table ? { table } : {}) };
		for (const name of names as readonly (typeof mod.DIRECTED_NAMES)[number][]) {
			const began = performance.now();
			const result = mod.runDirected(name, opts);
			if (has('twice')) {
				const again = mod.runDirected(name, opts);
				if (
					JSON.stringify(again.runs.map((r) => r.digest)) !==
					JSON.stringify(result.runs.map((r) => r.digest))
				)
					throw new Error(`directed/${name}: played again, it went another way`);
			}
			if (orderOut !== null)
				for (const run of result.runs)
					for (const line of run.orders.log)
						writeSync(
							orderOut,
							`${JSON.stringify({ case: run.case.id, label: run.label, arm: run.arm, ...line })}\n`
						);
			const took = ((performance.now() - began) / 1000).toFixed(1);
			process.stderr.write(`directed/${name}: ${result.runs.length} runs, ${took} s\n`);
			console.log(JSON.stringify({ ...by, ...mod.compactResult(result) }));
		}
		if (orderOut !== null) closeSync(orderOut);
		return;
	}
	const wanted = (): Wanted => {
		const scenario = (word('scenario') ?? 'stand') as ScenarioName;
		if (!(scenario in SCENARIOS)) throw new Error(`No scenario called ${scenario}`);
		const colony = word('colony');
		if (colony !== undefined && !isArm(colony))
			throw new Error(`--colony wants one of ${ARM_NAMES.join(', ')}`);
		const mind = (word('mind') ?? (colony ? 'B' : 'shipped')) as Mind;
		if (!MINDS.includes(mind)) throw new Error(`No mind called ${mind}`);
		const orders = word('orders');
		if (orders !== undefined && orders !== 'muted') throw new Error('--orders wants muted');
		return {
			...{ mind, ...(orders ? { orders } : {}), ...(colony ? { colony } : {}) },
			...(weights === undefined ? {} : { table: tableIn(weights) }),
			...{ scenario, town: whole('town', 5), rng: whole('rng', 1), scouts: whole('scouts', 5) },
			...(word('soldiers') ? { soldiers: whole('soldiers', 0) } : {}),
			...(word('seconds') ? { seconds: whole('seconds', 90) } : {}),
			...(word('words') ? { words: word('words')! } : {}),
			...(has('death') ? { death: true } : {})
		};
	};
	const file = word('file');
	const golden = has('golden') || has('check');
	const list = golden ? BASELINE : file ? [] : [wanted()];
	const cases = file
		? ([JSON.parse(readFileSync(file, 'utf8'))].flat() as SwarmCase[]).map((c) => ({
				c,
				replay: `${COMMAND} --file "${file}"`
			}))
		: list.map((w) => ({
				c: make(w),
				replay: `${replayOf(w)}${weights === undefined ? '' : ` --weights "${weights}"`}`
			}));

	const opened = (path: string | undefined) => {
		if (path === undefined) return null;
		mkdirSync(dirname(path), { recursive: true });
		return openSync(path, 'w');
	};
	const [out, minds, orderLog] = [
		opened(word('facts')),
		opened(word('minds')),
		opened(word('orders-log'))
	];
	const write = (to: number, line: object) => void writeSync(to, `${JSON.stringify(line)}\n`);
	const by = revision();
	const records = cases.map(({ c, replay }) => {
		const began = performance.now();
		const summary = runCase(
			c,
			out === null && minds === null && orderLog === null
				? undefined
				: (tick, { step }) => {
						if (out !== null) write(out, { case: c.id, ...tick });
						if (minds !== null)
							for (const told of step.minds ?? [])
								write(minds, { case: c.id, tick: tick.tick, mind: c.mind, ...told });
						if (orderLog !== null)
							for (const event of step.orders ?? [])
								write(orderLog, {
									case: c.id,
									tick: tick.tick,
									ms: tick.ms,
									mind: c.mind,
									orders: c.orders ?? 'live',
									event
								});
					},
			minds !== null,
			orderLog !== null
		);
		const took = performance.now() - began;
		if (has('twice')) {
			const again = runCase(c);
			if (JSON.stringify(again) !== JSON.stringify(summary))
				throw new Error(`${c.id}: played again, it went another way (${again.digest})`);
		}
		process.stderr.write(`${c.id}: ${summary.end}, ${(took / 1000).toFixed(1)} s\n`);
		// `full`: the whole of stepRun, at any size. Nothing is stepped apart from the game.
		return { id: c.id, ...by, fidelity: 'full', stress: isStress(c), replay, config: c, summary };
	});
	for (const f of [out, minds, orderLog]) if (f !== null) closeSync(f);

	const slim = records.map(({ id, replay, summary }) => ({ id, replay, summary }));
	if (has('golden')) {
		if (by.dirty) throw new Error('Commit first: the summaries name the revision they are of');
		writeFileSync(GOLDEN, `${JSON.stringify({ ...by, cases: slim }, null, '\t')}\n`);
	} else if (has('check')) {
		const kept = JSON.parse(readFileSync(GOLDEN, 'utf8')) as { revision: string; cases: object[] };
		const moved = slim.filter((r, k) => JSON.stringify(r) !== JSON.stringify(kept.cases[k]));
		for (const r of moved) console.log(`${r.id} is not as it was at ${kept.revision}`);
		if (moved.length) process.exitCode = 1;
		else console.log(`All ${slim.length} are as they were at ${kept.revision}`);
	} else for (const r of records) console.log(JSON.stringify(r));
}

if (process.argv[1] === HERE) void main(process.argv.slice(2));
