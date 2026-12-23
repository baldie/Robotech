/**
 * The street-edge firing scenario (#2671): one grounded Regult, a Veritech in
 * view only from part of the pod's street, on the game's own 60 Hz mover, eyes
 * and guns (`stepRoam`). David's playtest of build 1186 (seed 342230): the pod
 * acquired, backed out of its own view before its wind-up ended, came back and
 * started over, for 48 s, without a shot.
 *
 * Built from the seed's real city and the export's contact state. Every
 * controller starts from the same pod, city, target and random stream; only
 * the policy tables differ. Nothing here is read by the game.
 *
 *   npx tsx tools/regult/occlusion/scenario.ts [--seconds 50] [--salts 4] [--trace] [--json]
 */
import { fileURLToPath } from 'node:url';
import { CITY_BEHAVIOUR } from '../../../src/core/ai/behaviour';
import { macrossCity } from '../../../src/core/city/levels';
import type { CityLayout } from '../../../src/core/city/layout';
import type { Box } from '../../../src/core/collision/proxy';
import { createHealth } from '../../../src/core/combat/damage';
import { asWalker, PODS } from '../../../src/core/foes/pods';
import { createAlert } from '../../../src/core/guide/alert';
import { cityRoam } from '../../../src/core/guide/cityRoam';
import type { Lead } from '../../../src/core/guide/lead';
import {
	experimentOf,
	GENERATIONS,
	loadGeneration,
	type Experiment,
	type Generation
} from '../../../src/core/guide/regultLab';
import {
	inLine,
	muzzleOf,
	nearestNode,
	roamWorld,
	startRoam,
	stepRoam,
	type Quarry,
	type RoamRules,
	type RoamTrace,
	type RoamWorld
} from '../../../src/core/guide/roam';
import { STEP_MS } from '../../../src/core/loop';
import type { Vec3 } from '../../../src/core/math';
import { lookRotation } from '../../../src/core/mission/sequencer';
import { cityWorld } from '../../../src/core/world/city';
import { LAYER } from '../../../src/core/world/layers';
import type { World } from '../../../src/core/world/world';

/** The playtest's export at 59.567 s: the pod has just seen the target again, walking west. */
export const REPORTED = {
	seed: 342230,
	target: { x: 736.981, y: 11.37, z: 4.154 },
	pod: { x: 754.18, y: 13, z: -51.122 },
	vx: -10.133,
	hull: 4
} as const;

export interface Scene {
	readonly world: RoamWorld;
	readonly rules: RoamRules;
	readonly target: Vec3;
	readonly lead: (hull?: number, salt?: number) => Lead;
}

/** The city flipped east for west: the same blocks, streets and corners, handed the other way. */
function flipped(layout: CityLayout, world: World): { layout: CityLayout; world: World } {
	const span = <T extends { x0: number; x1: number }>(r: T): T => ({ ...r, x0: -r.x1, x1: -r.x0 });
	const box = (b: Box): Box => ({
		...b,
		center: { ...b.center, x: -b.center.x },
		orientation: { ...b.orientation, y: -b.orientation.y, z: -b.orientation.z }
	});
	return {
		layout: {
			...layout,
			hull: null,
			superblocks: [],
			streets: layout.streets.map((s) => (s.axis === 'z' ? { ...s, at: -s.at } : s)),
			buildings: layout.buildings.map((b) => ({ ...b, lot: span(b.lot), parts: b.parts.map(span) }))
		},
		world: { ...world, boxes: world.boxes.map((b) => ({ ...b, box: box(b.box) })) }
	};
}

/** The reported street edge, or its mirror image (its buildings solid to sight: the panes are not flipped). */
export function streetEdge({
	mirror = false,
	at: stood = REPORTED.target,
	blocks = []
}: {
	mirror?: boolean;
	/** Where the target stands (before any mirroring), if not where the playtest had it. */
	at?: Vec3;
	/** Things that stop its rounds and not its eyes, as a car does. */
	blocks?: readonly Box[];
} = {}): Scene {
	const city = macrossCity(REPORTED.seed);
	const made = { layout: city, world: cityWorld(city) };
	const { layout, world: solid } = mirror ? flipped(made.layout, made.world) : made;
	const boxes = [...solid.boxes, ...blocks.map((box) => ({ box, layers: LAYER.CAR }))];
	const world = roamWorld(layout, { ...solid, boxes }, !mirror);
	const rules = cityRoam(world, CITY_BEHAVIOUR, '')!;
	const hand = mirror ? -1 : 1;
	const target = { ...stood, x: hand * stood.x };
	const at = { ...REPORTED.pod, x: hand * REPORTED.pod.x };
	const away = Math.hypot(target.x - at.x, target.z - at.z);
	return {
		world,
		rules,
		target,
		lead(hull = REPORTED.hull, salt = 0) {
			const pod = asWalker(
				{
					travelled: 0,
					position: at,
					before: at,
					orientation: lookRotation({
						x: (target.x - at.x) / away,
						y: 0,
						z: (target.z - at.z) / away
					}),
					moving: true,
					health: { ...createHealth('grunt'), left: hull },
					role: 'tactical'
				},
				PODS
			);
			const lead = startRoam(
				{ ...pod, walker: { ...pod.walker!, grounded: true, ground: 0 } },
				rules,
				salt
			);
			// Mid-search on its street, walking back to where it last had the target.
			const column = (x: number) => nearestNode(world, { x: hand * x, z: at.z });
			return {
				...lead,
				roam: {
					...lead.roam!,
					joined: true,
					node: column(729.5),
					from: column(885.1),
					velocity: { x: hand * REPORTED.vx, y: 0, z: 0 },
					alert: { ...createAlert(), state: 'spotted', at: target, unseenMs: 700 }
				}
			};
		}
	};
}

/** The three controllers a device can pick, as the game loads them. */
export async function controllers(): Promise<Record<Generation, Experiment | null>> {
	const out = {} as Record<Generation, Experiment | null>;
	for (const g of GENERATIONS) {
		const trial = await loadGeneration(g);
		out[g] = trial && experimentOf(trial, () => []);
	}
	return out;
}

export interface Tick {
	readonly ms: number;
	readonly lead: Lead;
	readonly trace: RoamTrace;
	readonly sees: boolean;
	readonly shots: number;
}

export interface Outcome {
	/** Ms to its first round, or null. */
	readonly firstShotMs: number | null;
	readonly shots: number;
	/** Rounds fired while it saw the target, from guns with a clear line to it. */
	readonly legalShots: number;
	/** Spells of seeing the target that ended with it losing sight. */
	readonly looks: number;
	/** ...and in which it never fired. */
	readonly emptyLooks: number;
	/** The most empty looks one after another. */
	readonly emptyRun: number;
	/** Times it turned round along its way, over a walking pace of 1 m/s. */
	readonly reversals: number;
	/** ...by what it was doing as it turned. */
	readonly causes: Readonly<Record<string, number>>;
	/** Ms it saw the target and was winding up. */
	readonly windupMs: number;
	readonly end: Lead;
}

/** Runs one encounter. `quarry` is the Veritech at each step; `each` may change the pod before a step. */
export function encounter(
	scene: Scene,
	start: Lead,
	lab: Experiment | null,
	{
		seconds = 50,
		quarry = () => ({ position: scene.target, afoot: false, forward: null }),
		each = (lead) => lead,
		tick
	}: {
		seconds?: number;
		quarry?: (ms: number) => Quarry;
		each?: (lead: Lead, ms: number) => Lead;
		tick?: (t: Tick) => void;
	} = {}
): Outcome {
	let trace!: RoamTrace;
	const rules: RoamRules = { ...scene.rules, lab, observe: (_, t) => (trace = t) };
	let lead = start;
	let firstShotMs: number | null = null;
	let shots = 0;
	let legalShots = 0;
	let looks = 0;
	let emptyLooks = 0;
	let streak = 0;
	let emptyRun = 0;
	let reversals = 0;
	let windupMs = 0;
	let saw = false;
	let firedThisLook = false;
	let way = { x: 0, z: 0 };
	const causes: Record<string, number> = {};
	const steps = Math.round((seconds * 1000) / STEP_MS);
	for (let k = 0; k < steps; k++) {
		const ms = k * STEP_MS;
		const q = quarry(ms);
		const out = stepRoam(each(lead, ms), rules, q, STEP_MS);
		lead = out.lead;
		const sees = !!lead.roam!.alert?.sees;
		const fired = out.shots.length;
		if (sees && !saw) firedThisLook = false;
		if (fired) {
			firstShotMs ??= ms;
			shots += fired;
			firedThisLook = true;
			if (sees) legalShots += out.shots.filter((s) => inLine(scene.world, s.from, q)).length;
		}
		if (saw && !sees) {
			looks++;
			streak = firedThisLook ? 0 : streak + 1;
			if (!firedThisLook) emptyLooks++;
			emptyRun = Math.max(emptyRun, streak);
		}
		saw = sees;
		if (sees && trace.gun === 'winding up') windupMs += STEP_MS;
		const v = lead.roam!.velocity;
		if (Math.hypot(v.x, v.z) > 1) {
			if (v.x * way.x + v.z * way.z < 0) {
				reversals++;
				const why = `${trace.backing ? 'backs up' : trace.action === 'hunt' ? 'closes' : 'searches'}, ${sees ? 'in sight' : 'out of sight'}`;
				causes[why] = (causes[why] ?? 0) + 1;
			}
			way = { x: v.x, z: v.z };
		}
		tick?.({ ms, lead, trace, sees, shots: fired });
	}
	return {
		firstShotMs,
		shots,
		legalShots,
		looks,
		emptyLooks,
		emptyRun,
		reversals,
		causes,
		windupMs,
		end: lead
	};
}

/** Whether the pod's guns, where it stands, have a clear line to the target. */
export const hasLine = (scene: Scene, lead: Lead, q: Quarry): boolean =>
	inLine(scene.world, muzzleOf(lead.position, lead.orientation, null), q);

async function main(args: readonly string[]) {
	const num = (name: string, d: number) => {
		const i = args.indexOf(`--${name}`);
		const n = i < 0 ? d : Number(args[i + 1]);
		if (!Number.isFinite(n) || n <= 0) throw new Error(`--${name} needs a number over 0`);
		return n;
	};
	const seconds = num('seconds', 50);
	const salts = num('salts', 1);
	const labs = await controllers();
	const rows: Record<string, unknown>[] = [];
	for (const mirror of [false, true]) {
		const scene = streetEdge({ mirror });
		for (const hull of [REPORTED.hull, 6])
			for (let salt = 0; salt < salts; salt++)
				for (const g of GENERATIONS) {
					let said = '';
					const name = `${mirror ? 'mirror' : 'street'} ${hull}/6 salt ${salt} ${g}`;
					const o = encounter(scene, scene.lead(hull, salt), labs[g], {
						seconds,
						tick({ ms, lead, trace, sees }) {
							const say = `${trace.action} ${sees ? 'sees' : 'blind'}${trace.backing ? ' backing' : ''}: ${trace.gun}`;
							if (args.includes('--trace') && say !== said) {
								const { position: p, roam } = lead;
								console.log(
									`${name} ${(ms / 1000).toFixed(2)}s x=${p.x.toFixed(2)} z=${p.z.toFixed(2)} v=${roam!.velocity.x.toFixed(1)},${roam!.velocity.z.toFixed(1)} to ${trace.waypoint.x.toFixed(0)},${trace.waypoint.z.toFixed(0)} ${say}`
								);
							}
							said = say;
						}
					});
					rows.push({
						case: mirror ? 'mirror' : 'street',
						hull,
						salt,
						policy: g,
						'first shot s': o.firstShotMs === null ? '-' : +(o.firstShotMs / 1000).toFixed(2),
						shots: o.shots,
						legal: o.legalShots,
						looks: o.looks,
						empty: o.emptyLooks,
						'empty run': o.emptyRun,
						reversals: o.reversals,
						'wind-up s': +(o.windupMs / 1000).toFixed(1),
						causes: Object.entries(o.causes)
							.map(([why, n]) => `${why} ×${n}`)
							.join('; ')
					});
				}
	}
	if (args.includes('--json')) console.log(JSON.stringify(rows, null, 2));
	else console.table(rows);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main(process.argv.slice(2));
