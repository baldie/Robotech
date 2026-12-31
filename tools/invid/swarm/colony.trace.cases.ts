/**
 * The cases of ./colony.trace.md (#4062): seven things that go on in the real Earth town, each
 * from the game's own guns, mines, bikes and cells to what the Invid do, with what has to be
 * so of its trace. Every one is Directed C with the colony's evidence and curiosity on.
 *
 * A case is named `<case>@<town>`, and that and a revision are all it takes to play it again.
 */
import { Panes, type Pane } from '../../../src/core/city/glass';
import { withColony } from '../../../src/core/earth/colony';
import { withCuriosity } from '../../../src/core/earth/colony/attend';
import type { Channel } from '../../../src/core/earth/colony/evidence';
import type { Producer } from '../../../src/core/earth/colony/producers';
import { DECOY } from '../../../src/core/earth/decoy';
import { openGroundOf, type Spot } from '../../../src/core/earth/openGround';
import { SCOUT, scoutAt, type Scout } from '../../../src/core/earth/scout';
import { soldierAt } from '../../../src/core/earth/soldier';
import { withSwarm } from '../../../src/core/earth/swarm';
import { clearLine } from '../../../src/core/guide/alert';
import { INVID_SCOUT } from '../../../src/core/guide/skill';
import { STEP_MS } from '../../../src/core/loop';
import { BLASTER } from '../../../src/core/onfoot/blaster';
import { SHOULDER } from '../../../src/core/onfoot/camera';
import { PILOT } from '../../../src/core/onfoot/pilot';
import { placePilot } from '../../../src/core/onfoot/placePilot';
import { applyHit, stepRun, type Run, type RunRules, type RunStep } from '../../../src/core/run';
import type { Beat, SwarmCase } from './cases';
import { looking, mineAt, SAND_X, STREET } from './colony.scenes';
import { recorder, type Reached, type Room, type Trace } from './colony.trace';
import { seedsOf } from './protocol';
import { beginRun, handsAt, make, rulesFor } from './runner';
import { THROW } from './scenarios.sites';

/** A case laid out in a town, ready for its first step. */
export interface Laid {
	readonly rules: RunRules;
	readonly run: Run;
	readonly ticks: number;
	readonly script: readonly Beat[];
	/** What happens to the run just before step `t`, from 0. */
	readonly before?: (run: Run, t: number, rules: RunRules) => Run;
}
export interface Played {
	readonly trace: Trace;
	readonly steps: readonly RunStep[];
	readonly laid: Laid;
}
export interface TraceCase {
	readonly about: string;
	readonly lay: (town: number, tells: boolean, producers?: Remade) => Laid;
	/** What is not as it has to be, each by a word of its own and in words. */
	readonly wrong: (played: Played) => readonly (readonly [what: string, why: string])[];
}
/** The producers changed, by a test that asks whether the Invid can tell. */
export type Remade = (all: readonly Producer[]) => readonly Producer[];

// ---- Laying them out ----

const FAR: Spot = { x: 0, z: -400 };
const down = (d: number, side = 0): Spot => ({ x: STREET.x + d, z: side });

/** The town with nobody in it but the player, where `player` says. */
function town(
	seed: number,
	tells: boolean,
	player: SwarmCase['player'],
	remade: Remade = (all) => all
): { readonly rules: RunRules; readonly run: Run } {
	const c = make({ scenario: 'stand', town: seed, rng: 1, scouts: 1, soldiers: 1 });
	const minded = withSwarm(rulesFor(c), { mind: 'B', ...(tells ? { tells } : {}) });
	const kept = withColony(minded.rules);
	const evident = withColony(minded.rules, remade(kept.scouts!.colony!.producers));
	const { rules, why } = withCuriosity(evident, tells ? { tells } : {});
	if (minded.why ?? why) throw new Error(minded.why ?? why!);
	return { rules, run: { ...beginRun({ ...c, player }, rules), scouts: [] } };
}
const away = { ...FAR, yaw: 0 };

/** `scouts` stood where they are till step `t`: what is to come finds them there, and not somewhere on their rounds. */
const stood = (scouts: readonly Scout[], till: number) => (run: Run, t: number) =>
	t <= till ? { ...run, scouts } : run;

/** The pilot at `from`, `pane` under the reticle, which is over the right shoulder. */
export function aimedAt(run: Run, rules: RunRules, pane: Pane, from: Spot): Run {
	const [x, z] = [pane.x - from.x, pane.z - from.z];
	const off = Math.hypot(x, z);
	const yaw = Math.atan2(x, z) - Math.asin(SHOULDER.right / off);
	const placed = placePilot(run, rules, { ...from, y: 0 }, yaw);
	const pitch = Math.atan2(pane.y - (PILOT.height - 0.12 + SHOULDER.up), off);
	return { ...placed, foot: { ...placed.foot!, pitch } };
}

interface Window {
	readonly pane: Pane;
	readonly watcher: Spot;
	/** Places to shoot it from that the Scout has no sight of, whichever way it turns. */
	readonly from: readonly Spot[];
}
/** The windows of a town that look as if they could be shot out so: whether a round gets there is for a shot to say. */
function* windowsOf(rules: RunRules): Generator<Window> {
	const { sight, layout, world } = rules.scouts!.world;
	const ground = openGroundOf(layout, world);
	const free = (p: Spot) => {
		const f = ground.free(p);
		return Math.hypot(f.x - p.x, f.z - p.z) < 1e-6;
	};
	const all = new Panes(layout);
	const sees = (a: Spot, up: number, b: Spot, y: number) =>
		clearLine(sight, { ...a, y: up }, { x: b.x, y, z: b.z });
	const ways = [-2, -1.5, -1, 1, 1.5, 2];
	for (let id = 0; id < layout.buildings.length; id++)
		for (const pane of all.ofBuilding(id)) {
			if (pane.y < 1 || pane.y > 6) continue;
			const at = (off: number, side: number): Spot => ({
				x: pane.x + pane.out[0] * off + pane.along[0] * side,
				z: pane.z + pane.out[1] * off + pane.along[1] * side
			});
			const front = at(0.4, 0);
			for (const side of [0, 5, -5]) {
				const watcher = at(10, side);
				if (!free(watcher) || !sees(watcher, SCOUT.eye, front, pane.y)) continue;
				const from = [35, 42, 50].flatMap((far) =>
					ways.flatMap((slant) => {
						const deep = far / Math.hypot(1, slant);
						const p = at(deep, deep * slant);
						const near = Math.hypot(p.x - watcher.x, p.z - watcher.z) <= BLASTER.ping + 2;
						if (near || !free(p) || !sees(p, 1.6, front, pane.y)) return [];
						// Not its feet, nor its head, nor from a step to either side.
						const seen = [-1, 0, 1].some((dx) =>
							[-1, 0, 1].some((dz) =>
								[0.3, 1, 1.9].some((y) =>
									sees({ x: watcher.x + dx, z: watcher.z + dz }, SCOUT.eye, p, y)
								)
							)
						);
						return seen ? [] : [p];
					})
				);
				if (from.length) yield { pane, watcher, from };
			}
		}
}

/** The first window of town `seed` that a shot from `wanted` such places breaks, each tried in earnest. */
export function hiddenShots(seed: number, wanted = 1): Window | null {
	const afresh = () => town(seed, false, away);
	let scratch = afresh();
	for (const { pane, watcher, from } of windowsOf(scratch.rules)) {
		const good: Spot[] = [];
		for (const p of from) {
			const aimed = aimedAt(scratch.run, scratch.rules, pane, p);
			const shot = stepRun(aimed, handsAt([FIRE], FIRE.from), scratch.rules).blaster?.shot;
			if (shot?.pane === undefined) continue;
			// A town keeps what was broken in it.
			scratch = afresh();
			if (shot.pane === pane.id && good.push(p) === wanted) return { pane, watcher, from: good };
		}
	}
	return null;
}
export const NO_WINDOW = 'this town has no window that can be shot out unseen';

/** `found`'s window shot out from its place `k`, a Scout stood looking at it till the glass goes. */
export function shotFrom(
	{ rules, run }: Pick<Laid, 'rules' | 'run'>,
	{ pane, watcher, from }: Window,
	k: number
): Laid {
	const scouts = [looking(rules, watcher, pane)];
	// No birds: a shot sends up those near it, and that is something else to look at.
	const aimed = { ...aimedAt(run, rules, pane, from[k]!), scouts, birds: [] };
	// It is stood there till the glass goes, which is a moment after the shot.
	const before = (now: Run) =>
		now.colony?.waiting.length || !now.broken?.includes(pane.id) ? { ...now, scouts } : now;
	// No longer than its look lasts: later its rounds may take it round the corner, to see for itself.
	return { rules, run: aimed, script: [FIRE], ticks: 95, before };
}

// ---- Asking of a trace ----

const tally = (all: readonly (readonly [boolean, string, string])[]) =>
	all.flatMap(([ok, what, why]) => (ok ? [] : [[what, why] as const]));
const of = (t: Trace, start: string) => t.happened.filter((h) => h.key.startsWith(start));
const told = (t: Trace, id: string, who = 1) =>
	t.senses.filter((r) => r.of === id && r.who === who && r.sensed);
const mind = (t: Trace, who = 1) => t.minds.filter((m) => m.who === who);
const minding = (t: Trace, id: string, who = 1) =>
	mind(t, who).filter((m) => m.focus?.of.includes(id));
const chose = (t: Trace, id: string, who = 1) =>
	t.choices.filter((c) => c.who === who && c.of.includes(id)).map((c) => c.chose);
/** Whether its body did anything about it. */
const did = (t: Trace, id: string, who = 1) =>
	minding(t, id, who).some((m) => m.executed && m.went + m.turned > 0);
/** Whether it took anybody for a quarry, or went after anybody. */
const chased = (steps: readonly RunStep[], who = 1) =>
	steps.some(({ run }) =>
		run.scouts!.some((s) => s.id === who && (s.alert.state !== 'unaware' || !!s.claw))
	);

/** Why `r` did not come by `way`. */
const whyNot = (r: Reached | undefined, way: Channel) =>
	typeof r?.missed === 'string' ? r.missed : r?.missed[way];
/** Whether the Scout has it anywhere on its record that there is something about `at`. */
const knows = (steps: readonly RunStep[], at: Spot) =>
	steps.some(({ run }) => {
		const { senses = [], attention, alert } = run.scouts![0]!;
		const minded = [attention?.focus, attention?.before, ...(attention?.known ?? [])];
		const spots = [...senses, ...minded].flatMap((o) => (o?.where.kind === 'patch' ? o.where : []));
		return [...spots, ...(alert.at ? [alert.at] : [])].some(
			(p) => Math.hypot(p.x - at.x, p.z - at.z) < 12
		);
	});

const FIRE: Beat = { from: 5, ticks: 1, press: ['shoot'] };
const MINE_AT = 150;
/** For so many ticks a Scout that has nothing more to go by hunts on (guide/skill). */
const HUNTS = Math.ceil(INVID_SCOUT.heardMs / STEP_MS);

export const CASE_NAMES = [
	...(['hidden-shot', 'late-blast', 'vanishing-bike', 'empty-trigger'] as const),
	...(['decoy', 'loss', 'recovery'] as const)
] as const;
export type CaseName = (typeof CASE_NAMES)[number];

export const CASES: Readonly<Record<CaseName, TraceCase>> = {
	'hidden-shot': {
		about: 'a window shot out by somebody a Scout beside it has no sight of',
		lay(seed, tells, remade) {
			const { rules, run } = town(seed, tells, away, remade);
			const found = hiddenShots(seed);
			if (!found) throw new Error(NO_WINDOW);
			return shotFrom({ rules, run }, found, 0);
		},
		wrong({ trace: t, steps, laid }) {
			const [muzzle] = of(t, 'hand:muzzle');
			const [glass] = of(t, 'pane:');
			if (!muzzle || !glass) return [['no-shot', 'no window was shot out']];
			const seen = told(t, glass.id);
			const pilot = laid.run.foot!.position;
			const { where } = seen[0]?.sensed ?? {};
			const near =
				where?.kind === 'patch' && Math.hypot(where.x - glass.at.x, where.z - glass.at.z);
			const looks = minding(t, glass.id);
			return tally([
				[of(t, 'hand:muzzle').length === 1, 'shots', 'one press was not one shot'],
				[told(t, muzzle.id).length === 0, 'saw-muzzle', 'it was told of the muzzle'],
				[t.senses.some((r) => r.of === muzzle.id && !r.sensed), 'no-refusal', 'no word of why not'],
				[
					seen.length === 1 && seen[0]!.from === glass.onset,
					'late',
					'the glass did not reach it once, that tick'
				],
				[near !== false && near < 6, 'where', 'it was not told about where the glass was'],
				[looks[0]?.from === glass.onset + 1, 'unmoved', 'its mind was not on it the tick after'],
				[chose(t, glass.id).length > 0 && did(t, glass.id), 'no-look', 'it did not look'],
				[!chased(steps), 'found-out', 'it went after somebody'],
				[!knows(steps, pilot), 'leak', 'where the shooter stood is on its record']
			]);
		}
	},
	'late-blast': {
		about:
			'a mine that goes off long after it was laid, seen by one Scout and behind the back of another',
		lay(seed, tells, remade) {
			const { rules, run } = town(seed, tells, away, remade);
			const scouts = [
				looking(rules, down(-30), STREET, 1),
				looking(rules, down(-34, 4), down(-90, 4), 2)
			];
			return {
				...{ rules, script: [], ticks: 700, before: stood(scouts, MINE_AT) },
				run: mineAt({ ...run, scouts }, STREET, MINE_AT)
			};
		},
		wrong({ trace: t, steps }) {
			const all = of(t, 'mine:');
			const [mine] = all;
			if (!mine) return [['no-blast', 'the mine did not go off']];
			const went = steps.findIndex((s) => s.mines?.blew?.length) + 1;
			const [first] = told(t, mine.id);
			const behind = t.senses.find((r) => r.of === mine.id && r.who === 2);
			return tally([
				[all.length === 1, 'twice', 'one mine was not one blast'],
				[mine.onset === went, 'tick', 'it is not on the tick it went'],
				[!t.senses.some((r) => r.from < went), 'early', 'one was told of it before'],
				[
					first?.from === went && !!first.sensed!.by.includes('flash'),
					'unseen',
					'the flash did not reach the one that looked'
				],
				[
					whyNot(behind, 'flash') === 'not in front',
					'back',
					'the other was not left out for its back being turned'
				],
				[
					whyNot(behind, 'sound') === 'no such sense',
					'deaf',
					'a Scout was not left out of the noise for being deaf'
				],
				[did(t, mine.id), 'no-look', 'it did not look to it'],
				[mind(t).at(-1)?.focus === null, 'stuck', 'its mind is on it still at the end'],
				[!chased(steps), 'found-out', 'it went after somebody']
			]);
		}
	},
	'vanishing-bike': {
		about:
			'dust still hanging where a Cyclone went by, its tank run dry since, to a Scout that comes once it is gone',
		lay(seed, tells, remade) {
			const { rules, run } = town(seed, tells, { x: SAND_X, z: 0, yaw: 0, ride: 45 }, remade);
			const script: Beat[] = [{ from: 0, ticks: 60, foot: { gas: true } }];
			// Any engine in town is felt all over it, so this one stops; by the time the Scout comes it is some 80 m on.
			const late = looking(rules, { x: SAND_X + 30, z: -5 }, { x: SAND_X, z: 5 });
			const before = (now: Run, t: number) =>
				t === 60
					? { ...now, tank: { ...now.tank!, level: 0 } }
					: t === 100
						? { ...now, scouts: [late] }
						: now;
			return { rules, run, script, before, ticks: 500 };
		},
		wrong({ trace: t, steps }) {
			const dust = of(t, 'dust:');
			const seen = dust.filter((d) => told(t, d.id).length);
			const minds = seen.filter((d) => minding(t, d.id).length);
			const after = steps.slice(100);
			const bikes = after.map(({ run }) => run.drive!);
			const there = after.flatMap(({ run }, k) =>
				(run.scouts![0]?.senses ?? []).flatMap(({ where: w }) =>
					w.kind === 'patch' ? [Math.hypot(w.x - bikes[k]!.x, w.z - bikes[k]!.z)] : []
				)
			);
			return tally([
				[dust.length > 1, 'no-dust', 'the bike left none'],
				[seen.length > 0, 'unseen', 'the Scout was told of none of it'],
				[
					t.senses.every((r) => !r.sensed || r.sensed.by.join() === 'sight'),
					'more',
					'it had more than something to see'
				],
				[there.every((d) => d > 20), 'leak', 'what it was told is about where the bike is now'],
				[minds.some((d) => chose(t, d.id).length > 0), 'unmoved', 'it did nothing about it'],
				[!!mind(t).find((m) => m.ended), 'stuck', 'it was never done with it'],
				[
					mind(t).at(-1)?.focus === null,
					'held-on',
					'its mind is on it still, the dust long settled'
				],
				[!chased(steps), 'found-out', 'it went after somebody']
			]);
		}
	},
	'empty-trigger': {
		about: 'an empty blaster pressed again and again behind a Scout',
		lay(seed, tells, remade) {
			const { rules, run } = town(seed, tells, { ...down(-46), yaw: Math.PI / 2 }, remade);
			const blaster = {
				...{ gun: { level: 0, max: BLASTER.gun.base }, gunIdleMs: 0, waitMs: 0, fired: 6 },
				gunLocked: true
			};
			const script = [0, 1, 2, 3].map((k): Beat => ({ ...FIRE, from: 2 + k * 6 }));
			// Stood with its back to them all the while: turned about on its rounds, it would see who is there.
			const scouts = [looking(rules, down(-30), STREET)];
			const before = stood(scouts, script.at(-1)!.from + 1);
			return { rules, script, before, ticks: 30, run: { ...run, blaster, scouts } as Run };
		},
		wrong({ trace: t, steps }) {
			const dry = steps.filter((s) => s.blaster?.cue === 'dry').length;
			return tally([
				[dry > 0, 'no-press', 'the trigger was never pressed on nothing'],
				[!steps.some((s) => s.blaster?.shot), 'fired', 'it was not empty'],
				[t.happened.length === 0, 'made-up', 'something is said to have happened'],
				[t.senses.length === 0, 'told', 'somebody was told of something'],
				[
					mind(t).every((m) => !m.focus && m.origin === null),
					'moved',
					'the Scout made something of it'
				]
			]);
		}
	},
	decoy: {
		about:
			'a cell thrown down the street: the old call draws a Scout, it finds nothing, and lets it be',
		lay(seed, tells, remade) {
			const { rules, run } = town(
				seed,
				tells,
				{ ...down(-20, 2), yaw: Math.PI / 2, cells: 1 },
				remade
			);
			const script: Beat[] = [
				{ from: 0, ticks: 20, foot: { tilt: THROW.pitch / 20 } },
				{ from: 30, ticks: 1, press: ['exit'] },
				{ from: 31, ticks: 30, hold: true }
			];
			// The player is gone by the time it cracks: it is the cell that calls.
			const scouts = [looking(rules, down(45), down(120))];
			const before = (now: Run, t: number, r: RunRules) =>
				t === 65 ? placePilot({ ...now, scouts }, r, { ...FAR, y: 0 }, 0) : now;
			return { rules, run, script, before, ticks: Math.ceil(DECOY.callMs / STEP_MS) + HUNTS + 500 };
		},
		wrong({ trace: t, steps }) {
			const drawn = mind(t).filter((m) => m.stimulus === 'cell');
			const spots = drawn.length ? steps.flatMap((s) => s.cells?.cracked ?? []) : [];
			return tally([
				[steps.some((s) => s.cells?.cracked), 'no-cell', 'no cell cracked'],
				[
					drawn.some((m) => m.alert === 'heard' && m.origin === 'older path'),
					'undrawn',
					'the call did not draw it, by the older path'
				],
				[
					!t.happened.some((h) => h.key.includes('cell')),
					'twice',
					'the call was told a second time'
				],
				[!drawn.some((m) => m.focus), 'both', 'it was curious about what it was already called by'],
				[mind(t).at(-1)?.alert === 'unaware', 'stuck', 'it never let it be'],
				[
					!steps.some(({ run }) => run.scouts?.some((s) => s.alert.state === 'spotted')),
					'found-out',
					'it saw somebody'
				],
				[spots.length > 0, 'nowhere', 'where it cracked is not known']
			]);
		}
	},
	loss: {
		about: 'a Soldier that hears a mine sends a Scout, and is shot down in front of it',
		lay(seed, tells, remade) {
			const { rules, run } = town(seed, tells, away, remade);
			const { world } = rules.scouts!;
			const scouts = [
				looking(rules, down(-40), STREET, 1),
				soldierAt(world, down(-28, 3), Math.PI / 2, 2)
			];
			const kill = (now: Run, t: number, r: RunRules) => {
				if (t !== 120) return now;
				const victim = { kind: 'scout', id: 2 } as const;
				return applyHit(now, { victim, damage: 99, source: { ...down(0), y: 1 } }, r).run;
			};
			const mined = mineAt({ ...run, scouts }, down(20), 5);
			return { rules, run: mined, script: [], before: kill, ticks: 1200 };
		},
		wrong({ trace: t, steps }) {
			const [fell] = of(t, 'fell:2');
			const word = t.orders.filter((o) => o.by === 2);
			const under = mind(t).filter((m) => m.order?.by === 2);
			const free = Math.max(0, ...mind(t).flatMap((m) => (m.order ? m.to : [])));
			return tally([
				[!!fell, 'no-loss', 'the Soldier did not fall, or nothing says so'],
				[
					word.some((o) => o.received.some((r) => r.startsWith('1 '))),
					'no-order',
					'it gave the Scout no order'
				],
				[word.some((o) => o.kind === 'cut'), 'no-cut', 'its order did not end with it'],
				[!!fell && told(t, fell.id).length > 0, 'unseen', 'the Scout did not see it fall'],
				[
					under.length > 0 && under.every((m) => m.origin === 'commanded' || m.executed),
					'origin',
					'what it did under orders is not put down to them'
				],
				[under.some((m) => m.order!.phase === 'lost'), 'no-pause', 'it did not stop at the loss'],
				[free > 0 && free < steps.length - 60, 'leaderless', 'it never had its own mind back'],
				[
					!word.some((o) => !!fell && o.from > fell.onset && o.kind !== 'cut'),
					'ghost',
					'the dead gave an order'
				],
				[mind(t).at(-1)?.order === null, 'stuck', 'it is under orders still at the end']
			]);
		}
	},
	recovery: {
		about:
			'struck on its way to a blast, a Scout hunts, gives up, and later goes to see another blast',
		lay(seed, tells, remade) {
			const { rules, run } = town(seed, tells, away, remade);
			const scouts = [looking(rules, down(-30), STREET)];
			const before = (now: Run, t: number, r: RunRules) => {
				if (t === 60) {
					const from = { ...down(-80), y: 1 };
					const victim = { kind: 'scout', id: 1 } as const;
					return applyHit(now, { victim, damage: 0.1, source: from, shooter: from }, r).run;
				}
				// The first step it is calm again, and only once.
				const [s] = now.scouts!;
				if (t < 60 || s!.alert.state !== 'unaware' || now.mines!.next > 1) return now;
				// Back where it began, with all it is used to.
				const back = scoutAt(r.scouts!.world, down(-30), Math.PI / 2, 1);
				const { attention } = s!;
				const scouts = [attention ? { ...back, attention } : back];
				const { mines, ...laid } = mineAt({ ...now, scouts }, down(-16, 2), 5);
				return { ...laid, mines: { ...mines!, next: 2 } };
			};
			return {
				rules,
				run: mineAt({ ...run, scouts }, STREET, 5),
				script: [],
				before,
				ticks: HUNTS + 700
			};
		},
		wrong({ trace: t, steps }) {
			const [first, second] = of(t, 'mine:');
			if (!first || !second)
				return [['no-calm', 'it was still after somebody when the second was due']];
			const alerted = mind(t).filter((m) => m.alert !== 'unaware');
			const hit = alerted[0]?.from ?? 0;
			return tally([
				[chose(t, first.id).length > 0, 'unmoved', 'the first did not interest it'],
				[hit > first.onset, 'no-blow', 'the blow did not rouse it'],
				[
					mind(t).some((m) => m.ended === 'interrupted'),
					'not-dropped',
					'it went on with what it was about'
				],
				[
					alerted.every((m) => !m.focus && !m.doing),
					'both',
					'it was curious and after somebody at once'
				],
				[hit > 0 && alerted.at(-1)!.to < second.onset, 'no-calm', 'it never calmed down'],
				[did(t, second.id), 'dulled', 'the second did not move it'],
				[mind(t).at(-1)?.focus === null, 'stuck', 'its mind is on it still at the end'],
				[steps.at(-1)!.run.scouts!.length === 1, 'gone', 'it is not there any more']
			]);
		}
	}
};

// ---- Playing them ----

/** `laid` from start to end, each step told to `after` before the next. */
export function playLaid(laid: Laid, after?: (step: RunStep) => void): RunStep[] {
	const { rules, script, before, ticks } = laid;
	const steps: RunStep[] = [];
	let { run } = laid;
	for (let t = 0; t < ticks; t++) {
		const step = stepRun(before?.(run, t, rules) ?? run, handsAt(script, t), rules);
		after?.(step);
		steps.push(step);
		run = step.run;
	}
	return steps;
}

/** `laid` played with a recorder on it. */
export function traced(
	laid: Laid,
	more?: { readonly from?: number; readonly room?: Room }
): Played {
	const { after, trace } = recorder(laid.rules, more);
	const steps = playLaid(laid, after);
	return { laid, steps, trace: trace() };
}

/** `development-01` and on, or any `?cityseed`: `5`. No other town is opened. */
export function seedOf(name: string): number {
	const seed = /^\d+$/.test(name)
		? Number(name)
		: seedsOf('development', { purpose: 'course' }).get(name);
	if (seed === undefined) throw new Error(`No development town is called ${name}`);
	return seed;
}

export const COMMAND = 'npx tsx tools/invid/swarm/colony.trace.cli.ts';
export interface Verdict extends Played {
	/** `<case>@<town>`. */
	readonly id: string;
	/** `<id>/<what>: <why>`, each with the command that shows it again. None: all is as it has to be. */
	readonly failures: readonly string[];
}
export function judge(name: CaseName, town = '5', more?: Parameters<typeof traced>[1]): Verdict {
	const id = `${name}@${town}`;
	const c = CASES[name];
	const played = traced(c.lay(seedOf(town), true), more);
	const wrong = [
		...c.wrong(played),
		...played.trace.faults.map((why) => ['fault', why] as const),
		...Object.entries(played.trace.cut).map(([k, n]) => ['cut', `no room for ${n} ${k}`] as const)
	];
	const failures = wrong.map(([what, why]) => `${id}/${what}: ${why} (${COMMAND} --id ${id})`);
	return { ...played, id, failures };
}
