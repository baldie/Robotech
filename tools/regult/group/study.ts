/**
 * Several Regults at once (#3290): the rules a server builds, under Rules and
 * under Patient Gen 2, on matched seeds. Gen 2 was trained and measured with
 * one pod (../gen2); this is the check of a whole wave.
 *
 *   npx tsx tools/regult/group/study.ts --part hide --seeds 1-8
 *
 * One process a seed, as many at once as there are cores. `--part` is one of
 * these, or absent for all:
 *
 * - `hide`: the third wave's five Regults and its siege pod round a building
 *   the pilot walks into in sight of one. He then stays, or slips out the back.
 * - `wait`: the same wave, and a machine that stands still somewhere else: it
 *   brings down whatever has had it in sight for 4 s. How long till the wave
 *   has found it and is over: a wave that has given up shows here.
 * - `hunt`: the wave comes in by its own holes, and a player flies at the
 *   nearest foe and shoots, as the golden's `city waves` script does.
 */
import { spawn } from 'node:child_process';
import { availableParallelism } from 'node:os';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { allFoes } from '../../../src/core/body/foes';
import { citySim, type CitySim } from '../../../src/core/city/simCity';
import { createHealth } from '../../../src/core/combat/damage';
import { asWalker, PODS } from '../../../src/core/foes/pods';
import { stepGuardian } from '../../../src/core/guardian/guardian';
import { gunAim } from '../../../src/core/guardian/view';
import { leadAlive, type Lead } from '../../../src/core/guide/lead';
import { startRoam } from '../../../src/core/guide/roam';
import { STEP_MS } from '../../../src/core/loop';
import { rotateVector, sub, type Vec3 } from '../../../src/core/math';
import { buildCityRules } from '../../../src/core/net/cityRules';
import { cityRulesData } from '../../../src/core/net/rules';
import { startRun } from '../../../src/core/net/start';
import * as onFoot from '../../../src/core/onfoot';
import { stepRun, type Run, type RunInput, type RunRules } from '../../../src/core/run';
import { encounters, startPilot, stepPilot, VARIANTS, type Encounter } from '../gen2/harness';

const MINDS = { Rules: '&regultlab=off', 'Patient Gen 2': '' } as const;
export type Mind = keyof typeof MINDS;
export const MINDS_ALL = Object.keys(MINDS) as Mind[];
const CODE = { core: { stepGuardian }, view: { gunAim }, foot: onFoot };

export function rulesFor(seed: number, mind: Mind, more = ''): RunRules {
	const search = `?cityseed=${seed}&death=off${more}${MINDS[mind]}`;
	const data = cityRulesData(search, { seed, lowPower: false, arrival: true });
	let sim = sims.get(seed);
	if (!sim) sims.set(seed, (sim = citySim(search, seed, { lowPower: false, graze: data.graze })));
	return buildCityRules(data, CODE, { sim });
}
/** One city a seed, whichever mind plays in it. */
const sims = new Map<number, CitySim>();

const flat = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.z - b.z);
const STILL: RunInput = {
	launch: () => false,
	intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0, boost: false }),
	foot: () => onFoot.STAND_STILL
};

/** The third wave (a siege pod, five Regults) on its legs: the first Regult where the encounter has it, the rest on crossings two to four blocks round it. */
function wave(e: Encounter, rules: RunRules): Lead[] {
	const { xs, zs } = rules.roam!.world;
	const from = e.lead.position;
	const crossings = xs
		.flatMap((x) => zs.map((z) => ({ x, y: 13, z })))
		.filter((p) => flat(p, from) > 60)
		.sort((a, b) => flat(a, from) - flat(b, from));
	return [from, ...[4, 9, 14, 19, 24].map((k) => crossings[k]!)].map((position, id) => {
		const pod = asWalker(
			{
				id,
				travelled: 0,
				position,
				before: position,
				orientation: id ? { x: 0, y: 0, z: 0, w: 1 } : e.lead.orientation,
				moving: true,
				health: createHealth('grunt'),
				role: id === 5 ? 'siege' : 'tactical'
			},
			PODS
		);
		const down = { ...pod, walker: { ...pod.walker!, grounded: true, ground: 0 } };
		return startRoam(down, rules.roam!, id + 1);
	});
}

function begin(rules: RunRules, foes: readonly Lead[], craft: Vec3): Run {
	const made = startRun(rules, { from: 'chase', speed: 0, stages: [] });
	return {
		...made,
		craft: { ...made.craft, position: craft, speed: 0 },
		lead: foes[0]!,
		waves: { ...made.waves!, index: 2, escorts: foes.slice(1) }
	};
}

const alive = (run: Run) => allFoes(run).filter((f): f is Lead => !!f && leadAlive(f));
const seesNow = (f: Lead) => f.roam?.alert?.state === 'spotted' && !!f.roam.alert.sees;
const knows = (f: Lead) => !!f.roam?.alert?.at || !!f.roam?.buildingSearch;

/** What a group did while watched. */
interface Watch {
	/** Pod-seconds, and those of a pod that knows nothing and stands still or stands within 25 m of another. */
	pods: number;
	idle: number;
	bunched: number;
	quiet: number;
}
const watch = (): Watch => ({ pods: 0, idle: 0, bunched: 0, quiet: 0 });
function look(w: Watch, was: Run, run: Run) {
	const now = alive(run).filter((f) => f.role === 'tactical');
	const before = new Map(allFoes(was).map((f) => [f?.id, f?.position]));
	for (const f of now) {
		w.pods++;
		if (now.some((o) => o !== f && flat(o.position, f.position) < 25)) w.bunched++;
		if (knows(f)) continue;
		w.quiet++;
		const p = before.get(f.id);
		if (p && flat(p, f.position) < (0.3 * STEP_MS) / 1000) w.idle++;
	}
}

export interface Hide {
	readonly variant: string;
	/**
	 * When a pod first saw the pilot again, ms on from his cover, or for one who slips out from
	 * when he left it; null for none by the end, `SLIP_MS` after he left.
	 */
	readonly foundMs: number | null;
	/** Of the last 30 s, the share with any pod within 150 m of him. */
	readonly near: number;
	/** Give-ups in all. */
	readonly gaveUp: number;
	readonly watch: Watch;
}

/** The pilot walks into a building in sight of the first pod, then plays `variant` for `seconds`. */
export function hide(e: Encounter, mind: Mind, variant: string, seconds: number): Hide | null {
	const rules = rulesFor(e.seed, mind);
	const v = VARIANTS.W.find(({ name }) => name === variant)!;
	const { xs, zs } = rules.roam!.world;
	// The machine is left at the far corner of the city, out of it.
	const corner = { x: xs[0]!, y: 300, z: zs.at(-1)! };
	let run = begin(rules, wave(e, rules), corner);
	let pilot = startPilot(e, 'W');
	const w = watch();
	let coverT = -1;
	let leftT = -1;
	const slips = v.after.route.length > 0;
	let foundMs: number | null = null;
	let near = 0;
	let late = 0;
	let gaveUp = 0;
	const steps = Math.round((seconds * 1000) / STEP_MS);
	for (let i = 0; i < steps; i++) {
		const t = i * STEP_MS;
		const first = allFoes(run)[0]!;
		pilot = stepPilot(pilot, e, v, t, first);
		const body = { ...CODE.foot.createPilot(pilot.pos, 0), health: undefined };
		const was: Run = {
			...run,
			foot: { ...(run.foot ?? body), position: pilot.pos },
			craft: { ...run.craft, position: corner }
		} as Run;
		run = stepRun(was, STILL, rules).run;
		if (coverT < 0 && pilot.hiddenMs >= 0) coverT = t;
		if (leftT < 0 && pilot.diverged) leftT = t;
		if (coverT < 0) {
			// He was never seen, or never lost: not this encounter.
			if (t > 40_000) return null;
			continue;
		}
		look(w, was, run);
		const pods = alive(run);
		// Once each: one that holds still a moment keeps the step's word on its record.
		const quit = new Set(alive(was).flatMap((f) => (f.roam?.trial?.gaveUp ? [f.id] : [])));
		gaveUp += pods.filter((f) => f.roam?.trial?.gaveUp && !quit.has(f.id)).length;
		const from = slips ? leftT : coverT;
		if (from >= 0 && foundMs === null && pods.some(seesNow)) foundMs = t - from;
		if (slips && leftT >= 0 && (foundMs !== null || t - leftT > SLIP_MS)) break;
		if (i >= steps - 1800) {
			late++;
			if (pods.some((f) => flat(f.position, pilot.pos) < 150)) near++;
		}
	}
	return { variant, foundMs, near: late ? near / late : 0, gaveUp, watch: w };
}

export interface Clear {
	/** How long the wave took, ms; null: not over by the end. */
	readonly ms: number | null;
	/** ...and till half of it was down. */
	readonly halfMs: number | null;
	readonly left: number;
	readonly watch: Watch;
}

/** A machine that stands still, `away` m from the wave, and brings down what has seen it for 4 s. */
export function wait(e: Encounter, mind: Mind, seconds: number, away: number): Clear {
	const rules = rulesFor(e.seed, mind);
	const { xs, zs } = rules.roam!.world;
	const from = e.lead.position;
	const spots = xs.flatMap((x) => zs.map((z) => ({ x, y: 12, z })));
	const spot = spots.reduce((a, b) =>
		Math.abs(flat(a, from) - away) <= Math.abs(flat(b, from) - away) ? a : b
	);
	const held: RunRules = {
		...rules,
		fly: (state) => ({ ...state, position: spot, velocity: { x: 0, y: 0, z: 0 } })
	};
	let run = begin(held, wave(e, rules), spot);
	const seen = new Map<number, number>();
	let halfMs: number | null = null;
	const w = watch();
	const steps = Math.round((seconds * 1000) / STEP_MS);
	const shoot = <F extends Lead>(f: F): F =>
		(seen.get(f.id!) ?? 0) >= 4000 && leadAlive(f) ? { ...f, health: { ...f.health, left: 0 } } : f;
	for (let i = 0; i < steps; i++) {
		const was: Run = {
			...run,
			craft: { ...run.craft, position: spot },
			lead: run.lead && shoot(run.lead),
			waves: { ...run.waves!, escorts: run.waves!.escorts.map(shoot) }
		};
		const up = alive(was).length;
		if (halfMs === null && up <= 3) halfMs = i * STEP_MS;
		if (!up) return { ms: i * STEP_MS, halfMs, left: 0, watch: w };
		run = stepRun(was, STILL, held).run;
		look(w, was, run);
		for (const f of alive(run)) if (seesNow(f)) seen.set(f.id!, (seen.get(f.id!) ?? 0) + STEP_MS);
	}
	return { ms: null, halfMs, left: alive(run).length, watch: w };
}

/** The wave by its own holes, and a player who flies at the nearest foe and shoots. */
export function hunt(seed: number, mind: Mind, index: number, seconds: number): Clear {
	const rules = rulesFor(seed, mind);
	let run = startRun(rules, { from: 'chase', speed: 150, stages: [] });
	run = {
		...run,
		lead: run.lead && { ...run.lead, health: { ...run.lead.health, left: 0 }, tallied: true },
		waves: {
			...run.waves!,
			index: index - 1,
			phase: 'rumble',
			phaseMs: rules.waves!.rumbleMs - 100,
			escorts: []
		}
	} as Run;
	let t = 0;
	const intent = () => {
		const foes = alive(run);
		const at = run.craft.position;
		const to = foes.reduce<Vec3 | null>(
			(best, f) => (!best || flat(f.position, at) < flat(best, at) ? f.position : best),
			null
		);
		const wander = { pitch: 0, yaw: Math.cos(t / 23) * 0.4, roll: 0, throttle: 0.6, boost: false };
		if (!to) return wander;
		const q = run.craft.orientation;
		const local = rotateVector({ x: -q.x, y: -q.y, z: -q.z, w: q.w }, sub(to, at));
		const n = Math.hypot(local.x, local.y, local.z) || 1;
		const k = (x: number) => Math.max(-1, Math.min(1, (x / n) * 4));
		return { ...wander, pitch: k(local.y), yaw: k(local.x), throttle: 0.7 };
	};
	const input: RunInput = {
		launch: () => false,
		intent,
		fire: () => t % 10 < 9,
		missile: () => t % 50 === 0,
		skip: () => true
	};
	const w = watch();
	let began = -1;
	let most = 0;
	let halfMs: number | null = null;
	for (t = 0; t < seconds * 60; t++) {
		const was = run;
		run = stepRun(run, input, rules).run;
		const { phase, index: now } = run.waves!;
		if (began < 0 && phase === 'fighting' && now === index) began = t;
		if (began < 0) continue;
		const up = alive(run).length;
		most = Math.max(most, up);
		if (halfMs === null && most > 1 && up <= most / 2) halfMs = (t - began) * STEP_MS;
		if (phase !== 'fighting') return { ms: (t - began) * STEP_MS, halfMs, left: 0, watch: w };
		look(w, was, run);
	}
	return { ms: null, halfMs, left: alive(run).length, watch: w };
}

const pct = (a: number, b: number) => (b ? `${((100 * a) / b).toFixed(0)}%` : '-');
const total = (all: readonly Watch[]): Watch =>
	all.reduce(
		(a, b) => ({
			pods: a.pods + b.pods,
			idle: a.idle + b.idle,
			bunched: a.bunched + b.bunched,
			quiet: a.quiet + b.quiet
		}),
		watch()
	);
const watched = (all: readonly Watch[]) => {
	const w = total(all);
	return `${pct(w.bunched, w.pods)} | ${pct(w.quiet, w.pods)} | ${pct(w.idle, w.quiet)}`;
};
const median = (xs: readonly number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
const s = (ms: number | null | undefined) => (ms == null ? 'never' : (ms / 1000).toFixed(0));

function clears(name: string, runs: readonly Clear[]): string {
	const over = runs.filter((r) => r.ms !== null).length;
	// One that never got there counts as longer than any that did.
	const mid = median(runs.map((r) => r.halfMs ?? Infinity))!;
	const left = runs.reduce((n, r) => n + r.left, 0) / runs.length;
	return `| ${name} | ${runs.length} | ${over} | ${Number.isFinite(mid) ? s(mid) : 'never'} | ${runs.map((r) => s(r.halfMs)).join(' ')} | ${left.toFixed(1)} | ${watched(runs.map((r) => r.watch))} |`;
}
const WATCHED = 'Within 25 m of another | Knows nothing | ...of that, standing still';

const PARTS = ['hide', 'wait', 'hunt'] as const;
type Part = (typeof PARTS)[number];
const SLIPS = ['hide', 'slip2', 'slip8'];
const AWAY = [600, 1200];
const WAVES_HUNTED = [1, 2];

/** One seed's runs of a part: `row` names the table's line, `mind` whose. */
interface Row {
	readonly row: string;
	readonly mind: Mind;
	/** Which encounter: only those both minds played are counted. */
	readonly key?: string;
	readonly hide?: Hide | null;
	readonly clear?: Clear;
}
function runSeed(seed: number, part: Part): Row[] {
	const met = part === 'hunt' ? [] : encounters(seed, 2);
	return MINDS_ALL.flatMap((mind): Row[] => {
		if (part === 'hide')
			return SLIPS.flatMap((v) =>
				met.map((e, k) => ({ row: v, mind, key: `${seed}:${k}`, hide: hide(e, mind, v, HIDE_S) }))
			);
		if (part === 'wait')
			return AWAY.flatMap((m) =>
				met.map((e) => ({ row: `${m} m off`, mind, clear: wait(e, mind, WAIT_S, m) }))
			);
		return WAVES_HUNTED.map((k) => ({
			row: `wave ${k + 1}`,
			mind,
			clear: hunt(seed, mind, k, HUNT_S)
		}));
	});
}
const HIDE_S = 90;
/** As long as the one-pod study's look ahead (../gen2 HORIZON_MS). */
const SLIP_MS = 25_000;
const WAIT_S = 240;
const HUNT_S = 180;

/** Every seed's rows, a process each, `availableParallelism` at once. */
async function gather(seeds: readonly number[], part: Part): Promise<Row[]> {
	const out: Row[][] = [];
	const left = [...seeds];
	const worker = async () => {
		for (let seed = left.shift(); seed !== undefined; seed = left.shift()) {
			const args = [...process.execArgv, fileURLToPath(import.meta.url), '--one', `${seed}`, part];
			const child = spawn(process.execPath, args, { stdio: ['ignore', 'pipe', 'inherit'] });
			let text = '';
			child.stdout.on('data', (d) => (text += d));
			const code = await new Promise<number | null>((done) => child.on('close', done));
			if (code !== 0) throw new Error(`Seed ${seed} failed`);
			out.push(JSON.parse(text) as Row[]);
		}
	};
	await Promise.all(Array.from({ length: availableParallelism() }, worker));
	return out.flat();
}

function hidden(name: string, mind: Mind, all: readonly Row[]): string {
	const runs = all.flatMap((r) => (r.hide ? [r.hide] : []));
	const found = runs.flatMap((r) => (r.foundMs === null ? [] : [r.foundMs]));
	const mean = (f: (r: Hide) => number) => runs.reduce((n, r) => n + f(r), 0) / runs.length;
	return `| ${name} | ${mind} | ${runs.length} | ${pct(runs.length - found.length, runs.length)} | ${s(median(found))} | ${mean((r) => r.gaveUp).toFixed(1)} | ${(100 * mean((r) => r.near)).toFixed(0)}% | ${watched(runs.map((r) => r.watch))} |`;
}

async function main(args: readonly string[]) {
	if (args[0] === '--one') {
		process.stdout.write(JSON.stringify(runSeed(Number(args[1]), args[2] as Part)));
		return;
	}
	const word = (name: string) => args[args.indexOf(`--${name}`) + 1];
	const [a, b] = (args.includes('--seeds') ? word('seeds')! : '1-8').split('-').map(Number);
	const seeds = Array.from({ length: (b ?? a!) - a! + 1 }, (_, k) => a! + k);
	const parts = args.includes('--part') ? [word('part') as Part] : PARTS;
	for (const part of parts) {
		const rows = await gather(seeds, part);
		console.log(
			part === 'hide'
				? `\n| Pilot | Mind | Runs | Got away | Found after, median (s) | Give-ups a run | A pod within 150 m, last 30 s | ${WATCHED} |\n|---|---|---|---|---|---|---|---|---|---|`
				: `\n| ${part} | Runs | All down | Half down, median (s) | Half down, each (s) | Left at the end | ${WATCHED} |\n|---|---|---|---|---|---|---|---|---|`
		);
		for (const name of new Set(rows.map((r) => r.row)))
			for (const mind of MINDS_ALL) {
				const missed = rows.filter((r) => r.row === name && r.hide === null).map((r) => r.key);
				const own = rows.filter(
					(r) => r.row === name && r.mind === mind && !(r.key && missed.includes(r.key))
				);
				console.log(
					part === 'hide'
						? hidden(name, mind, own)
						: clears(
								`${name}, ${mind}`,
								own.map((r) => r.clear!)
							)
				);
			}
	}
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main(process.argv.slice(2));
