/**
 * Experiment C (#3509): named directed command fixtures that isolate Soldier direction,
 * higher-rank precedence (#3432), commander loss and fixed-count replacement on real
 * `stepRun` replays, without touching any held-out test layout (./protocol).
 *
 * Uses the existing Soldier (`core/earth/soldier.ts`, `soldierStep.ts`), Royal Command
 * Battloid (`core/earth/royal.ts`, `royalStep.ts`) and order relay (`invidOrders.ts`)
 * through the simulation harness's order switch adapter (`core/earth/swarm.ts`).
 *
 *   npx tsx tools/invid/swarm/runner.ts --directed list
 *   npx tsx tools/invid/swarm/runner.ts --directed call
 *   npx tsx tools/invid/swarm/runner.ts --directed all
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { calling } from '../../../src/core/earth/decoy';
import { readInstincts, REFERENCE, type InstinctTable } from '../../../src/core/earth/instincts';
import { ORDERS, RANK } from '../../../src/core/earth/invidOrders';
import { openGroundOf, type Spot } from '../../../src/core/earth/openGround';
import { scoutUp, type ScoutWorld } from '../../../src/core/earth/scout';
import { soldierGround } from '../../../src/core/earth/soldier';
import type { OrderEvent } from '../../../src/core/earth/swarm';
import { STEP_MS } from '../../../src/core/loop';
import type { Beat, Pose, Role, ScheduledKill, SwarmCase } from './cases';
import { seedsOf, TOWNS } from './protocol';
import { rulesFor, runCase, type Summary } from './runner';

export const DIRECTED_NAMES = [
	'call',
	'flank',
	'lure-dismiss',
	'out-of-range',
	'conflict',
	'loss-call',
	'loss-approach',
	'rank-priority',
	'replacement'
] as const;
export type DirectedName = (typeof DIRECTED_NAMES)[number];

/** Default burned dev seed (below `TOWNS.from = 10_000`), matching `runner.ts` `BASELINE`. */
export const DEFAULT_DIRECTED_TOWN = 5;

const EAST = Math.PI / 2;
const WORDS = '&saddlegun=off';
const FLANK_SWING = 10;
const CALL_STOP_SPEED = 0.05;
const CALL_TURN_COS = 0.9;
const apart = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.z - b.z);
const cm = (v: number) => Math.round(v * 100) / 100;
const sha = (v: unknown) => createHash('sha256').update(JSON.stringify(v)).digest('hex');

/** Development town seeds allowed here (never validation, final or reserve). */
let devSeeds: ReadonlySet<number> | null = null;
function allowedTown(town: number) {
	if (!Number.isSafeInteger(town) || town < 0)
		throw new Error(`directed town ${town} is not a whole number`);
	if (town < TOWNS.from) return;
	devSeeds ??= new Set(seedsOf('development', { purpose: 'course' }).values());
	if (!devSeeds.has(town))
		throw new Error(`town ${town} is outside development layouts and cannot be consumed`);
}

/** One issued (and optionally delivered) leader command event with its simulation timestamp. */
export interface OrderLogLine {
	readonly tick: number;
	readonly ms: number;
	readonly event: OrderEvent;
}

/** Per-Scout telemetry collected across one directed replay. */
export interface ScoutOutcome {
	readonly id: number;
	readonly start: Spot;
	readonly end: Spot;
	readonly moved: number;
	readonly maxAbsZ: number;
	readonly maxSignedZ: number;
	readonly stoppedOnCall: boolean;
	readonly turnedToCaller: boolean;
	readonly receivedCalls: number;
	readonly receivedGives: number;
	readonly receivedVia: boolean;
	readonly receivedLeave: boolean;
	readonly receivedCuts: number;
	readonly leaders: readonly number[];
	readonly maxRank: number;
	readonly lostMs: number;
	readonly staleAuthority: boolean;
	readonly sawQuarry: boolean;
	readonly firstSawMs: number | null;
	readonly lured: boolean;
	readonly dismissedFromLure: boolean;
	readonly keptOwnSightOnCut: boolean;
	readonly recoveredNaturally: boolean;
	readonly contacted: boolean;
	readonly firstContactMs: number | null;
	readonly flanking: 'scripted' | 'spontaneous' | 'none';
}

export interface OrderTally {
	readonly issued: number;
	readonly received: number;
	readonly muted: number;
	readonly byKind: Readonly<
		Record<OrderEvent['kind'], { readonly issued: number; readonly received: number }>
	>;
	readonly log: readonly OrderLogLine[];
}

export interface DirectedRun {
	readonly label: string;
	readonly arm: 'A' | 'B' | 'C' | 'shipped';
	readonly case: SwarmCase;
	readonly counts: {
		readonly total: number;
		readonly scouts: number;
		readonly soldiers: number;
		readonly royals: number;
	};
	readonly summary: Summary;
	readonly orders: OrderTally;
	/** Scripted flanking (`told.via`) kept separate from spontaneous lateral splitting. */
	readonly flanking: {
		readonly scripted: number;
		readonly spontaneous: number;
		readonly left: number;
		readonly right: number;
	};
	readonly scouts: readonly ScoutOutcome[];
	readonly digest: string;
}

export interface DirectedResult {
	readonly name: DirectedName;
	readonly description: string;
	readonly town: number;
	readonly weights: string;
	readonly runs: readonly DirectedRun[];
	readonly replay: string;
	readonly comparison: Readonly<Record<string, unknown>>;
}

interface DirectedSpec {
	readonly name: DirectedName;
	readonly description: string;
	readonly build: (
		world: ScoutWorld,
		town: number,
		table?: InstinctTable
	) => readonly {
		readonly label: string;
		readonly arm: DirectedRun['arm'];
		readonly c: SwarmCase;
	}[];
	readonly compare: (runs: readonly DirectedRun[]) => Readonly<Record<string, unknown>>;
}

// ---- Placement helpers ----

/** Snap `spot` to legal ground for `role` in `world`, preserving the street axis. */
function place(world: ScoutWorld, role: Role, spot: Spot, heading: number): Pose {
	const ground =
		role === 'soldier'
			? soldierGround(world.layout, world.world)
			: openGroundOf(world.layout, world.world);
	const free = ground.free(spot);
	if (apart(free, spot) > 3)
		throw new Error(`${role} cannot stand near (${spot.x}, ${spot.z}) in this town`);
	return { role, x: cm(free.x), z: cm(free.z), heading: cm(heading) };
}

/** Main east-west street z coordinate in `world` (0 in town 5). */
function streetZ(world: ScoutWorld): number {
	const [street] = world.layout.streets
		.filter((s) => s.axis === 'x')
		.sort((a, b) => Math.abs(a.at) - Math.abs(b.at));
	return street?.at ?? 0;
}

/** The street the western homes end at: from there west, there are yards to go round by. Downtown stands wall to wall (#3815). */
function yardsX(world: ScoutWorld): number {
	const sides = world.layout.streets.filter((s) => s.axis === 'z').sort((a, b) => a.at - b.at);
	return sides[1]?.at ?? 0;
}

function makeCase(opts: {
	readonly id: string;
	readonly scenario: string;
	readonly town: number;
	readonly arm: DirectedRun['arm'];
	readonly table?: InstinctTable | undefined;
	readonly horizon: number;
	readonly player: SwarmCase['player'];
	readonly invid: readonly Pose[];
	readonly script?: readonly Beat[];
	readonly kills?: readonly ScheduledKill[];
}): SwarmCase {
	const mind = opts.arm === 'C' ? 'B' : opts.arm;
	const muted = opts.arm === 'A' || opts.arm === 'B';
	const scouts = opts.invid.filter((p) => p.role === 'scout').length;
	const soldiers = opts.invid.filter((p) => p.role === 'soldier').length;
	const royals = opts.invid.filter((p) => p.role === 'royalCommand').length;
	return {
		...{ id: opts.id, scenario: opts.scenario, town: opts.town, words: WORDS, rng: 1 },
		...{ mind, ...(mind !== 'shipped' && opts.table ? { table: opts.table } : {}) },
		...(muted ? { orders: 'muted' as const } : {}),
		...{ death: false, scouts, soldiers, ...(royals ? { royals } : {}) },
		...{ horizon: opts.horizon, player: opts.player, invid: opts.invid, script: opts.script ?? [] },
		...(opts.kills?.length ? { kills: opts.kills } : {})
	};
}

/** Play one arm of a directed case with full order-event logging and Scout telemetry. */
export function runDirectedArm(
	label: string,
	arm: DirectedRun['arm'],
	c: SwarmCase,
	extraSink?: (
		tick: Parameters<NonNullable<Parameters<typeof runCase>[1]>>[0],
		game: Parameters<NonNullable<Parameters<typeof runCase>[1]>>[1]
	) => void
): DirectedRun {
	const log: OrderLogLine[] = [];
	const byKind: Record<OrderEvent['kind'], { issued: number; received: number }> = {
		call: { issued: 0, received: 0 },
		give: { issued: 0, received: 0 },
		keepOn: { issued: 0, received: 0 },
		dismiss: { issued: 0, received: 0 },
		cut: { issued: 0, received: 0 }
	};
	let issued = 0;
	let received = 0;
	let muted = 0;

	interface Acc {
		start: Spot;
		end: Spot;
		moved: number;
		maxAbsZ: number;
		maxSignedZ: number;
		stoppedOnCall: boolean;
		turnedToCaller: boolean;
		receivedCalls: number;
		receivedGives: number;
		receivedVia: boolean;
		receivedLeave: boolean;
		receivedCuts: number;
		leaders: Set<number>;
		maxRank: number;
		lostMs: number;
		cutAtMs: number | null;
		staleAuthority: boolean;
		sawQuarry: boolean;
		firstSawMs: number | null;
		lured: boolean;
		lureCellId: number | null;
		reachedLure: boolean;
		dismissedFromLure: boolean;
		keptOwnSightOnCut: boolean;
		lostEndedAtMs: number | null;
		recoveredNaturally: boolean;
		contacted: boolean;
		firstContactMs: number | null;
	}
	const acc = new Map<number, Acc>();
	c.invid.forEach((p, k) => {
		if (p.role !== 'scout') return;
		acc.set(k + 1, {
			start: { x: p.x, z: p.z },
			end: { x: p.x, z: p.z },
			moved: 0,
			maxAbsZ: 0,
			maxSignedZ: 0,
			stoppedOnCall: false,
			turnedToCaller: false,
			receivedCalls: 0,
			receivedGives: 0,
			receivedVia: false,
			receivedLeave: false,
			receivedCuts: 0,
			leaders: new Set(),
			maxRank: 0,
			lostMs: 0,
			cutAtMs: null,
			staleAuthority: false,
			sawQuarry: false,
			firstSawMs: null,
			lured: false,
			lureCellId: null,
			reachedLure: false,
			dismissedFromLure: false,
			keptOwnSightOnCut: false,
			lostEndedAtMs: null,
			recoveredNaturally: false,
			contacted: false,
			firstContactMs: null
		});
	});
	const baseZ = c.player.z;

	const summary = runCase(
		c,
		(tick, game) => {
			extraSink?.(tick, game);
			const { was, step } = game;
			const nowScouts = step.run.scouts!;
			const cells = step.run.cells?.thrown ?? [];

			for (const ev of step.orders ?? []) {
				log.push({ tick: tick.tick, ms: tick.ms, event: ev });
				issued++;
				received += ev.received.length;
				if (ev.muted) muted++;
				byKind[ev.kind].issued++;
				byKind[ev.kind].received += ev.received.length;

				for (const r of ev.received) {
					const a = acc.get(r.id);
					if (!a) continue;
					if (ev.kind === 'call') {
						a.receivedCalls++;
						a.leaders.add(ev.by);
						a.maxRank = Math.max(a.maxRank, ev.rank);
					} else if (ev.kind === 'give' || ev.kind === 'keepOn') {
						a.receivedGives++;
						a.leaders.add(ev.by);
						a.maxRank = Math.max(a.maxRank, ev.rank);
						if (r.via) a.receivedVia = true;
						if (ev.leave?.length) a.receivedLeave = true;
					} else if (ev.kind === 'cut') {
						a.receivedCuts++;
						a.cutAtMs ??= tick.ms;
						const s = nowScouts.find((o) => o.id === r.id);
						if (s && s.alert.state === 'spotted' && s.alert.sees) a.keptOwnSightOnCut = true;
					}
				}
			}

			for (let k = 0; k < nowScouts.length; k++) {
				const prev = was.scouts![k]!;
				const s = nowScouts[k]!;
				const a = acc.get(s.id);
				if (!a || !scoutUp(s)) continue;
				const fact = tick.invid[k]!;
				a.end = { x: s.position.x, z: s.position.z };
				a.moved += fact.moved;
				const relZ = s.position.z - baseZ;
				if (Math.abs(relZ) > a.maxAbsZ) {
					a.maxAbsZ = Math.abs(relZ);
					a.maxSignedZ = relZ;
				}
				if (s.told?.phase === 'call') {
					if (s.speed < CALL_STOP_SPEED) a.stoppedOnCall = true;
					const to = Math.atan2(s.told.at.x - s.position.x, s.told.at.z - s.position.z);
					if (Math.cos(s.heading - to) > CALL_TURN_COS) a.turnedToCaller = true;
				}
				if (s.told?.phase === 'lost') a.lostMs += STEP_MS;
				if (prev.told?.phase === 'lost' && !s.told) a.lostEndedAtMs ??= tick.ms;
				if (a.cutAtMs !== null) {
					if (s.told && (s.told.phase === 'call' || s.told.phase === 'go')) {
						// Only stale if the leader who gave `s.told` is down.
						const leader = nowScouts.find((o) => o.id === s.told!.by);
						if (leader && !scoutUp(leader)) a.staleAuthority = true;
					}
					if (tick.ms > a.cutAtMs + ORDERS.lostMs + 200 && s.told?.phase === 'lost')
						a.staleAuthority = true;
				}
				if (a.lostEndedAtMs !== null && tick.ms > a.lostEndedAtMs && !s.told) {
					if (s.speed > 1 || s.alert.sees || s.alert.state !== 'unaware')
						a.recoveredNaturally = true;
				}
				if (fact.sees) {
					a.sawQuarry = true;
					a.firstSawMs ??= tick.ms;
				}
				if (fact.contact) {
					a.contacted = true;
					a.firstContactMs ??= tick.ms;
				}
				if (s.alert.at && !s.alert.sees) {
					const hit = cells.find(
						(cell) => cell.crackedAt !== undefined && apart(cell.at, s.alert.at!) < 1
					);
					if (hit) {
						a.lured = true;
						a.lureCellId ??= hit.id;
					}
				}
				if (a.lured && a.lureCellId !== null) {
					const cell = cells.find((c) => c.id === a.lureCellId);
					if (cell) {
						const dist = apart(s.position, cell.at);
						if (dist < ORDERS.leave) a.reachedLure = true;
						else if (
							a.reachedLure &&
							dist > ORDERS.leave + 4 &&
							calling(cell, step.run.clock, game.rules.decoy?.tuning)
						)
							a.dismissedFromLure = true;
					}
				}
			}
		},
		false,
		true
	);

	const scouts: ScoutOutcome[] = [...acc.entries()].map(([id, a]) => {
		const swung = a.maxAbsZ >= FLANK_SWING;
		const flanking: ScoutOutcome['flanking'] = !swung
			? 'none'
			: a.receivedVia
				? 'scripted'
				: 'spontaneous';
		return {
			id,
			start: a.start,
			end: a.end,
			moved: cm(a.moved),
			maxAbsZ: cm(a.maxAbsZ),
			maxSignedZ: cm(a.maxSignedZ),
			stoppedOnCall: a.stoppedOnCall,
			turnedToCaller: a.turnedToCaller,
			receivedCalls: a.receivedCalls,
			receivedGives: a.receivedGives,
			receivedVia: a.receivedVia,
			receivedLeave: a.receivedLeave,
			receivedCuts: a.receivedCuts,
			leaders: [...a.leaders].sort((x, y) => x - y),
			maxRank: a.maxRank,
			lostMs: Math.round(a.lostMs),
			staleAuthority: a.staleAuthority,
			sawQuarry: a.sawQuarry,
			firstSawMs: a.firstSawMs,
			lured: a.lured,
			dismissedFromLure: a.dismissedFromLure,
			keptOwnSightOnCut: a.keptOwnSightOnCut,
			recoveredNaturally: a.recoveredNaturally,
			contacted: a.contacted,
			firstContactMs: a.firstContactMs,
			flanking
		};
	});

	const flanking = {
		scripted: scouts.filter((s) => s.flanking === 'scripted').length,
		spontaneous: scouts.filter((s) => s.flanking === 'spontaneous').length,
		left: scouts.filter((s) => s.maxSignedZ >= FLANK_SWING).length,
		right: scouts.filter((s) => s.maxSignedZ <= -FLANK_SWING).length
	};

	const royals = c.royals ?? 0;
	return {
		label,
		arm,
		case: c,
		counts: {
			total: c.scouts + c.soldiers + royals,
			scouts: c.scouts,
			soldiers: c.soldiers,
			royals
		},
		summary,
		orders: { issued, received, muted, byKind, log },
		flanking,
		scouts,
		digest: summary.digest
	};
}

/** Max final distance (m) between matched Scouts of two runs. */
function maxScoutEndShift(a: DirectedRun, b: DirectedRun): number {
	const byId = new Map(b.scouts.map((s) => [s.id, s]));
	return cm(
		Math.max(
			0,
			...a.scouts.map((s) => {
				const other = byId.get(s.id);
				return other ? apart(s.end, other.end) : 0;
			})
		)
	);
}

// ---- The nine named directed cases ----

const SPECS: Readonly<Record<DirectedName, DirectedSpec>> = {
	call: {
		name: 'call',
		description:
			'Soldier call and order delivery: B (muted) vs C (live) at identical weights and spawn',
		build(world, town, table) {
			const z = streetZ(world);
			const invid: Pose[] = [
				place(world, 'scout', { x: -24, z: z - 3 }, -EAST),
				place(world, 'scout', { x: -28, z: z + 3 }, -EAST),
				place(world, 'scout', { x: -32, z: z - 3 }, -EAST),
				place(world, 'scout', { x: -36, z: z + 3 }, -EAST),
				place(world, 'soldier', { x: -48, z }, EAST)
			];
			const base = {
				scenario: 'directed/call',
				town,
				table,
				horizon: 360,
				player: { x: 0, z, yaw: -EAST },
				invid
			};
			return [
				{ label: 'B-muted', arm: 'B', c: makeCase({ ...base, id: 'directed/call/B', arm: 'B' }) },
				{ label: 'C-live', arm: 'C', c: makeCase({ ...base, id: 'directed/call/C', arm: 'C' }) }
			];
		},
		compare([b, c]) {
			return {
				issuedCalls: { B: b!.orders.byKind.call.issued, C: c!.orders.byKind.call.issued },
				receivedCalls: { B: b!.orders.byKind.call.received, C: c!.orders.byKind.call.received },
				receivedGives: { B: b!.orders.byKind.give.received, C: c!.orders.byKind.give.received },
				stoppedOnCall: {
					B: b!.scouts.filter((s) => s.stoppedOnCall).length,
					C: c!.scouts.filter((s) => s.stoppedOnCall).length
				},
				turnedToCaller: {
					B: b!.scouts.filter((s) => s.turnedToCaller).length,
					C: c!.scouts.filter((s) => s.turnedToCaller).length
				},
				maxScoutShiftM: maxScoutEndShift(b!, c!)
			};
		}
	},

	flank: {
		name: 'flank',
		description:
			'Two-sided direction (invidOrders via) separating scripted flanking from spontaneous splitting',
		build(world, town, table) {
			const [x, z] = [yardsX(world), streetZ(world)];
			const invid: Pose[] = [
				place(world, 'scout', { x: x - 74, z: z - 3 }, -EAST),
				place(world, 'scout', { x: x - 74, z: z + 3 }, -EAST),
				place(world, 'scout', { x: x - 78, z: z - 3 }, -EAST),
				place(world, 'scout', { x: x - 78, z: z + 3 }, -EAST),
				place(world, 'scout', { x: x - 82, z: z - 3 }, -EAST),
				place(world, 'scout', { x: x - 82, z: z + 3 }, -EAST),
				place(world, 'soldier', { x: x - 88, z }, EAST)
			];
			const base = {
				scenario: 'directed/flank',
				town,
				table,
				horizon: 1200,
				player: { x, z, yaw: -EAST },
				invid
			};
			return [
				{ label: 'B-muted', arm: 'B', c: makeCase({ ...base, id: 'directed/flank/B', arm: 'B' }) },
				{ label: 'C-live', arm: 'C', c: makeCase({ ...base, id: 'directed/flank/C', arm: 'C' }) }
			];
		},
		compare([b, c]) {
			return {
				flanking: { B: b!.flanking, C: c!.flanking },
				receivedVia: {
					B: b!.scouts.filter((s) => s.receivedVia).length,
					C: c!.scouts.filter((s) => s.receivedVia).length
				},
				contacted: {
					B: b!.scouts.filter((s) => s.contacted).length,
					C: c!.scouts.filter((s) => s.contacted).length
				},
				maxScoutShiftM: maxScoutEndShift(b!, c!)
			};
		}
	},

	'lure-dismiss': {
		name: 'lure-dismiss',
		description:
			'Lure dismissal: Scouts crowd a cracked cell first, then Soldier leave order pulls them off in C',
		build(world, town, table) {
			const z = streetZ(world);
			const invid: Pose[] = [
				place(world, 'scout', { x: -30, z: z - 3 }, -EAST),
				place(world, 'scout', { x: -32, z: z + 3 }, -EAST),
				place(world, 'scout', { x: -36, z: z - 3 }, -EAST),
				place(world, 'scout', { x: -38, z: z + 3 }, -EAST),
				// Faces away initially so all Scouts crowd the thrown cell first, then hears the shot at t = 6 s (43 m <= 45 m).
				place(world, 'soldier', { x: -43, z }, -EAST)
			];
			const script: readonly Beat[] = [
				{ from: 0, ticks: 20, foot: { tilt: 0.42 / 20 } },
				{ from: 30, ticks: 1, press: ['exit'] },
				{ from: 31, ticks: 30, hold: true },
				{ from: 240, ticks: 1, press: ['shoot'] }
			];
			const base = {
				scenario: 'directed/lure-dismiss',
				town,
				table,
				horizon: 720,
				player: { x: 0, z, yaw: -EAST, cells: 1 },
				invid,
				script
			};
			return [
				{
					label: 'B-muted',
					arm: 'B',
					c: makeCase({ ...base, id: 'directed/lure-dismiss/B', arm: 'B' })
				},
				{
					label: 'C-live',
					arm: 'C',
					c: makeCase({ ...base, id: 'directed/lure-dismiss/C', arm: 'C' })
				}
			];
		},
		compare([b, c]) {
			const leaveEvents = (r: DirectedRun) =>
				r.orders.log.filter((l) => l.event.kind === 'give' && !!l.event.leave?.length).length;
			return {
				lured: {
					B: b!.scouts.filter((s) => s.lured).length,
					C: c!.scouts.filter((s) => s.lured).length
				},
				leaveOrdersIssued: { B: leaveEvents(b!), C: leaveEvents(c!) },
				receivedLeave: {
					B: b!.scouts.filter((s) => s.receivedLeave).length,
					C: c!.scouts.filter((s) => s.receivedLeave).length
				},
				dismissedFromLure: {
					B: b!.scouts.filter((s) => s.dismissedFromLure).length,
					C: c!.scouts.filter((s) => s.dismissedFromLure).length
				},
				maxScoutShiftM: maxScoutEndShift(b!, c!)
			};
		}
	},

	'out-of-range': {
		name: 'out-of-range',
		description:
			'In-range Scouts (<= 80 m) heed the Soldier; out-of-range Scouts (> 80 m) receive zero orders',
		build(world, town, table) {
			const z = streetZ(world);
			const invid: Pose[] = [
				// In range (14-20 m from Soldier at -48).
				place(world, 'scout', { x: -28, z: z - 3 }, -EAST),
				place(world, 'scout', { x: -34, z: z + 3 }, -EAST),
				// Out of range (> 120 m from Soldier at -48, staying beyond ORDERS.reach = 80 m throughout).
				place(world, 'scout', { x: -170, z: z - 3 }, -EAST),
				place(world, 'scout', { x: -176, z: z + 3 }, -EAST),
				place(world, 'soldier', { x: -48, z }, EAST)
			];
			const base = {
				scenario: 'directed/out-of-range',
				town,
				table,
				horizon: 480,
				player: { x: 0, z, yaw: -EAST },
				invid
			};
			return [
				{
					label: 'B-muted',
					arm: 'B',
					c: makeCase({ ...base, id: 'directed/out-of-range/B', arm: 'B' })
				},
				{
					label: 'C-live',
					arm: 'C',
					c: makeCase({ ...base, id: 'directed/out-of-range/C', arm: 'C' })
				}
			];
		},
		compare([b, c]) {
			const inIds = [1, 2];
			const farIds = [3, 4];
			const shiftOf = (ids: readonly number[]) =>
				cm(
					Math.max(
						...ids.map((id) =>
							apart(
								b!.scouts.find((s) => s.id === id)!.end,
								c!.scouts.find((s) => s.id === id)!.end
							)
						)
					)
				);
			const receivedOf = (r: DirectedRun, ids: readonly number[]) =>
				ids.reduce((sum, id) => {
					const s = r.scouts.find((o) => o.id === id)!;
					return sum + s.receivedCalls + s.receivedGives;
				}, 0);
			return {
				reachM: ORDERS.reach,
				inRangeReceived: { B: receivedOf(b!, inIds), C: receivedOf(c!, inIds) },
				outOfRangeReceived: { B: receivedOf(b!, farIds), C: receivedOf(c!, farIds) },
				inRangeMaxShiftM: shiftOf(inIds),
				outOfRangeMaxShiftM: shiftOf(farIds)
			};
		}
	},

	conflict: {
		name: 'conflict',
		description:
			'Two equal-rank Soldiers issue conflicting orders to different positions; later order supersedes',
		build(world, town, table) {
			const z = streetZ(world);
			const invid: Pose[] = [
				place(world, 'scout', { x: -28, z: z - 3 }, -EAST),
				place(world, 'scout', { x: -32, z: z + 3 }, -EAST),
				place(world, 'scout', { x: -36, z: z - 3 }, -EAST),
				place(world, 'scout', { x: -40, z: z + 3 }, -EAST),
				// Leader 1 (id 5): spots player at (0, z) immediately and issues order 1.
				place(world, 'soldier', { x: -48, z: z - 3 }, EAST),
				// Leader 2 (id 6): faces away initially, hears shot at t = 4.5 s after player jogs east, issues order 2.
				place(world, 'soldier', { x: -16, z: z + 4 }, -EAST)
			];
			const script: readonly Beat[] = [
				{ from: 90, ticks: 180, foot: { forward: 1 } },
				{ from: 270, ticks: 1, press: ['shoot'] }
			];
			const base = {
				scenario: 'directed/conflict',
				town,
				table,
				horizon: 720,
				player: { x: 0, z, yaw: EAST },
				invid,
				script
			};
			return [
				{
					label: 'B-muted',
					arm: 'B',
					c: makeCase({ ...base, id: 'directed/conflict/B', arm: 'B' })
				},
				{ label: 'C-live', arm: 'C', c: makeCase({ ...base, id: 'directed/conflict/C', arm: 'C' }) }
			];
		},
		compare([b, c]) {
			const leadersIssuing = (r: DirectedRun) =>
				[
					...new Set(r.orders.log.filter((l) => l.event.kind === 'give').map((l) => l.event.by))
				].sort((x, y) => x - y);
			const switched = (r: DirectedRun) => r.scouts.filter((s) => s.leaders.length >= 2).length;
			return {
				leadersIssuingGives: { B: leadersIssuing(b!), C: leadersIssuing(c!) },
				scoutsReassignedBetweenLeaders: { B: switched(b!), C: switched(c!) },
				ordersReceived: { B: b!.orders.received, C: c!.orders.received },
				maxScoutShiftM: maxScoutEndShift(b!, c!)
			};
		}
	},

	'loss-call': {
		name: 'loss-call',
		description:
			'Leader death during call vs matched living-leader control: cutStrings pause, no order or private knowledge',
		build(world, town, table) {
			const z = streetZ(world);
			const invid: Pose[] = [
				// Past Scout sight (70 m) and facing away so none sees the player at (0, z) on its own.
				place(world, 'scout', { x: -74, z: z - 3 }, -EAST),
				place(world, 'scout', { x: -78, z: z + 3 }, -EAST),
				place(world, 'scout', { x: -82, z: z - 3 }, -EAST),
				place(world, 'scout', { x: -84, z: z + 3 }, -EAST),
				place(world, 'soldier', { x: -88, z }, EAST)
			];
			const base = {
				scenario: 'directed/loss-call',
				town,
				table,
				horizon: 480,
				player: { x: 0, z, yaw: -EAST },
				invid
			};
			return [
				{
					label: 'C-living',
					arm: 'C',
					c: makeCase({ ...base, id: 'directed/loss-call/living', arm: 'C' })
				},
				{
					label: 'C-loss',
					arm: 'C',
					c: makeCase({
						...base,
						id: 'directed/loss-call/loss',
						arm: 'C',
						kills: [{ id: 5, tick: 55 }]
					})
				}
			];
		},
		compare([living, loss]) {
			return {
				callsReceived: {
					living: living!.orders.byKind.call.received,
					loss: loss!.orders.byKind.call.received
				},
				givesIssued: {
					living: living!.orders.byKind.give.issued,
					loss: loss!.orders.byKind.give.issued
				},
				cutsReceived: {
					living: living!.orders.byKind.cut.received,
					loss: loss!.orders.byKind.cut.received
				},
				sawQuarry: {
					living: living!.scouts.filter((s) => s.sawQuarry).length,
					loss: loss!.scouts.filter((s) => s.sawQuarry).length
				},
				lostPauseMs: loss!.scouts.map((s) => s.lostMs),
				staleAuthority: loss!.scouts.some((s) => s.staleAuthority),
				recoveredNaturally: loss!.scouts.filter((s) => s.recoveredNaturally).length,
				maxScoutShiftM: maxScoutEndShift(living!, loss!)
			};
		}
	},

	'loss-approach': {
		name: 'loss-approach',
		description:
			'Leader death mid-approach vs matched living-leader control: unseeing Scouts pause & recover, seeing Scout keeps its own sight',
		build(world, town, table) {
			const z = streetZ(world);
			const invid: Pose[] = [
				// 3 unseeing Scouts behind Soldier sightline, backs turned.
				place(world, 'scout', { x: -76, z: z - 3 }, -EAST),
				place(world, 'scout', { x: -80, z: z + 3 }, -EAST),
				place(world, 'scout', { x: -84, z: z - 3 }, -EAST),
				// 1 seeing Scout (id 4): directly sees the player at (0, z) with its own eyes (> SCOUT.sure).
				place(world, 'scout', { x: -24, z }, EAST),
				// Soldier (id 5): sees player at 88 m <= 95 m, within 80 m of all 4 Scouts.
				place(world, 'soldier', { x: -88, z }, EAST)
			];
			const base = {
				scenario: 'directed/loss-approach',
				town,
				table,
				horizon: 720,
				player: { x: 0, z, yaw: -EAST },
				invid
			};
			return [
				{
					label: 'C-living',
					arm: 'C',
					c: makeCase({ ...base, id: 'directed/loss-approach/living', arm: 'C' })
				},
				{
					label: 'C-loss',
					arm: 'C',
					c: makeCase({
						...base,
						id: 'directed/loss-approach/loss',
						arm: 'C',
						kills: [{ id: 5, tick: 210 }]
					})
				}
			];
		},
		compare([living, loss]) {
			const unseeing = (r: DirectedRun) => r.scouts.filter((s) => s.id !== 4);
			const seeing = (r: DirectedRun) => r.scouts.find((s) => s.id === 4)!;
			return {
				givesReceived: {
					living: living!.orders.byKind.give.received,
					loss: loss!.orders.byKind.give.received
				},
				cutsReceived: loss!.orders.byKind.cut.received,
				unseeingLostPauseMs: unseeing(loss!).map((s) => s.lostMs),
				unseeingRecoveredNaturally: unseeing(loss!).filter((s) => s.recoveredNaturally).length,
				seeingScoutKeptOwnSightOnCut: seeing(loss!).keptOwnSightOnCut,
				seeingScoutContacted: {
					living: seeing(living!).contacted,
					loss: seeing(loss!).contacted
				},
				staleAuthority: loss!.scouts.some((s) => s.staleAuthority),
				maxScoutShiftM: maxScoutEndShift(living!, loss!)
			};
		}
	},

	'rank-priority': {
		name: 'rank-priority',
		description:
			'Higher-rank precedence (#3432): Royal Command Battloid (rank 2) + Soldier (rank 1) + Scouts (rank 0)',
		build(world, town, table) {
			const z = streetZ(world);
			const invid: Pose[] = [
				place(world, 'scout', { x: -28, z: z - 3 }, -EAST),
				place(world, 'scout', { x: -32, z: z + 3 }, -EAST),
				place(world, 'scout', { x: -36, z: z - 3 }, -EAST),
				place(world, 'scout', { x: -40, z: z + 3 }, -EAST),
				place(world, 'soldier', { x: -48, z }, EAST),
				place(world, 'royalCommand', { x: -56, z }, EAST)
			];
			const base = {
				scenario: 'directed/rank-priority',
				town,
				table,
				horizon: 480,
				player: { x: 0, z, yaw: -EAST },
				invid
			};
			return [
				{
					label: 'B-muted',
					arm: 'B',
					c: makeCase({ ...base, id: 'directed/rank-priority/B', arm: 'B' })
				},
				{
					label: 'C-live',
					arm: 'C',
					c: makeCase({ ...base, id: 'directed/rank-priority/C', arm: 'C' })
				}
			];
		},
		compare([b, c]) {
			const royalEvents = (r: DirectedRun) =>
				r.orders.log.filter((l) => l.event.rank === RANK.royalCommand);
			const soldierEvents = (r: DirectedRun) =>
				r.orders.log.filter((l) => l.event.rank === RANK.soldier);
			const soldierOrderedByRoyal = (r: DirectedRun) =>
				royalEvents(r).some((l) => l.event.received.some((rec) => rec.role === 'soldier'));
			const scoutTookSoldierAfterRoyal = (r: DirectedRun) => {
				const firstRoyalTick = royalEvents(r).find((l) =>
					l.event.received.some((rec) => rec.role === 'scout')
				)?.tick;
				if (firstRoyalTick === undefined) return false;
				return soldierEvents(r).some(
					(l) => l.tick >= firstRoyalTick && l.event.received.some((rec) => rec.role === 'scout')
				);
			};
			return {
				counts: c!.counts,
				royalIssued: { B: royalEvents(b!).length, C: royalEvents(c!).length },
				royalReceived: {
					B: royalEvents(b!).reduce((s, l) => s + l.event.received.length, 0),
					C: royalEvents(c!).reduce((s, l) => s + l.event.received.length, 0)
				},
				soldierOrderedByRoyal: { B: soldierOrderedByRoyal(b!), C: soldierOrderedByRoyal(c!) },
				soldierOverrodeRoyalOnScouts: scoutTookSoldierAfterRoyal(c!),
				maxScoutShiftM: maxScoutEndShift(b!, c!)
			};
		}
	},

	replacement: {
		name: 'replacement',
		description:
			'Fixed total enemy count (5): replacing one ordinary Scout with a Soldier, reporting both counts',
		build(world, town, table) {
			const [x, z] = [yardsX(world), streetZ(world)];
			const four: Pose[] = [
				place(world, 'scout', { x: x - 28, z: z - 3 }, -EAST),
				place(world, 'scout', { x: x - 32, z: z + 3 }, -EAST),
				place(world, 'scout', { x: x - 36, z: z - 3 }, -EAST),
				place(world, 'scout', { x: x - 40, z: z + 3 }, -EAST)
			];
			const fifthScout = place(world, 'scout', { x: x - 48, z }, EAST);
			const fifthSoldier = place(world, 'soldier', { x: x - 48, z }, EAST);
			const base = {
				scenario: 'directed/replacement',
				town,
				table,
				horizon: 900,
				player: { x, z, yaw: -EAST }
			};
			return [
				{
					label: 'B-5s0l',
					arm: 'B',
					c: makeCase({
						...base,
						id: 'directed/replacement/B-5s0l',
						arm: 'B',
						invid: [...four, fifthScout]
					})
				},
				{
					label: 'B-4s1l',
					arm: 'B',
					c: makeCase({
						...base,
						id: 'directed/replacement/B-4s1l',
						arm: 'B',
						invid: [...four, fifthSoldier]
					})
				},
				{
					label: 'C-4s1l',
					arm: 'C',
					c: makeCase({
						...base,
						id: 'directed/replacement/C-4s1l',
						arm: 'C',
						invid: [...four, fifthSoldier]
					})
				}
			];
		},
		compare([b5, b4, c4]) {
			const row = (r: DirectedRun) => ({
				counts: r.counts,
				contacts: r.summary.contacts,
				touched: r.summary.touched,
				firstContactMs: r.summary.firstContactMs,
				flanking: r.flanking,
				ordersIssued: r.orders.issued,
				ordersReceived: r.orders.received
			});
			return {
				'B-5s0l': row(b5!),
				'B-4s1l': row(b4!),
				'C-4s1l': row(c4!),
				directionShiftB4vsC4M: maxScoutEndShift(b4!, c4!)
			};
		}
	}
};

/** Run one named directed case on `town` (burned dev seed or development town only). */
export function runDirected(
	name: DirectedName,
	opts: { readonly town?: number | undefined; readonly table?: InstinctTable | undefined } = {}
): DirectedResult {
	const town = opts.town ?? DEFAULT_DIRECTED_TOWN;
	allowedTown(town);
	const spec = SPECS[name];
	if (!spec) throw new Error(`No directed case called ${String(name)}`);
	const world = rulesFor({ town, words: WORDS, rng: 1, death: false, soldiers: 1 }).scouts!.world;
	const entries = spec.build(world, town, opts.table);
	const runs = entries.map((e) => runDirectedArm(e.label, e.arm, e.c));
	const weights = sha(opts.table ?? REFERENCE).slice(0, 16);
	return {
		name,
		description: spec.description,
		town,
		weights,
		runs,
		replay: `npx tsx tools/invid/swarm/runner.ts --directed ${name}${town === DEFAULT_DIRECTED_TOWN ? '' : ` --town ${town}`}`,
		comparison: spec.compare(runs)
	};
}

/** Run every named directed case, or a subset of them. */
export function runDirectedSuite(
	names: readonly DirectedName[] = DIRECTED_NAMES,
	opts: { readonly town?: number | undefined; readonly table?: InstinctTable | undefined } = {}
): readonly DirectedResult[] {
	return names.map((name) => runDirected(name, opts));
}

/** Compact JSON-friendly summary of one directed result (omitting the full case poses/log for terminal readability). */
export function compactResult(r: DirectedResult) {
	return {
		name: r.name,
		description: r.description,
		town: r.town,
		weights: r.weights,
		replay: r.replay,
		runs: r.runs.map((run) => ({
			label: run.label,
			arm: run.arm,
			counts: run.counts,
			digest: run.digest,
			end: run.summary.end,
			ticks: run.summary.ticks,
			contacts: run.summary.contacts,
			touched: run.summary.touched,
			firstContactMs: run.summary.firstContactMs,
			flanking: run.flanking,
			orders: {
				issued: run.orders.issued,
				received: run.orders.received,
				muted: run.orders.muted,
				byKind: run.orders.byKind
			}
		})),
		comparison: r.comparison
	};
}

// ---- Standalone CLI ----

const HERE = fileURLToPath(import.meta.url);
if (process.argv[1] === HERE) {
	const args = process.argv.slice(2);
	const word = (flag: string) => {
		const k = args.indexOf(flag);
		return k < 0 ? undefined : args[k + 1];
	};
	const pick = word('--case') ?? 'all';
	if (pick === 'list') {
		for (const name of DIRECTED_NAMES) console.log(`${name}\t${SPECS[name].description}`);
	} else {
		const town = word('--town') ? Number(word('--town')) : DEFAULT_DIRECTED_TOWN;
		const weightsPath = word('--weights');
		let table: InstinctTable | undefined;
		if (weightsPath) {
			const read = readInstincts(JSON.parse(readFileSync(weightsPath, 'utf8')));
			if (!read.ok) throw new Error(`${weightsPath}: ${read.why}`);
			table = read.table;
		}
		const names: readonly DirectedName[] =
			pick === 'all' ? DIRECTED_NAMES : (pick.split(',') as DirectedName[]);
		for (const n of names)
			if (!DIRECTED_NAMES.includes(n))
				throw new Error(`No directed case called ${n}; try: ${DIRECTED_NAMES.join(', ')}`);
		for (const r of runDirectedSuite(names, { town, table }))
			console.log(JSON.stringify(compactResult(r)));
	}
}
