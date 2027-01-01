/**
 * The gas pumps' part of `stepRun` (#4019; the rules are ./gasPumps): those that
 * go up this step, and what this step's shots and blasts set going.
 *
 * A pump's blast is a mine's (./mineStep), and told as one (`RunStep.mines`):
 * whatever hears, feels, breaks or burns for a mine does for it. The last one of
 * a station finishes the building off (city/ruinSim), which rumbles and comes
 * down as any does.
 *
 * Anybody's fire sets one off (#4345), by the same rules: the pilot's rounds and
 * the Invid's, and a blast beside one, whoever began it. The Invid never aim at
 * one: it goes up because they were shooting at somebody near it. What it does
 * then is nobody's: it hurts whoever is there, and so does the station.
 */
import type { Placement } from '../city/dressing';
import type { CitySim } from '../city/simCity';
import { nearestOn, raycast, type Box } from '../collision/proxy';
import { length, sub, type Vec3 } from '../math';
import type { Run, RunRules, RunStep } from '../run';
import {
	pumpId,
	type GasPump,
	type GasPumpTuning,
	type GasStation,
	type Pumps,
	type PumpState
} from './gasPumps';
import { BEAM } from './enforcerBeam';
import { blastsOf, blastsOnPilot } from './mineStep';
import { scoutUp } from './scout';
import type { ScrapPart } from './scrap';

/** The pumps' rules, on Earth alone. */
export interface GasPumpRules {
	readonly tuning: GasPumpTuning;
	/** Its own code, as the mesa's is: only a run on Earth loads it. */
	readonly code: typeof GAS_PUMP_CODE;
	readonly at: readonly GasStation[];
}

/** The whole gas stations of `sim`'s town, each with its pumps and what else stands on its ground. */
export function gasStations({
	layout,
	dressing,
	world
}: Pick<CitySim, 'layout' | 'dressing' | 'world'>): GasStation[] {
	return layout.buildings.flatMap((b, building) => {
		if (!b.prefab?.whole) return [];
		const { x0, x1, z0, z1 } = b.lot;
		const props = dressing.filter(
			(p) => p.item.startsWith('salvage/') && p.x > x0 && p.x < x1 && p.z > z0 && p.z < z1
		);
		const pumps = props.flatMap((prop): GasPump[] => {
			const box = world.boxes.find((e) => e.placement === prop)?.box;
			return box && prop.item.startsWith('salvage/fuel-pump') ? [{ prop, box }] : [];
		});
		return [{ building, pumps, props }];
	});
}

const FRESH: PumpState = { hits: 0 };
const withPump = (pumps: Pumps | undefined, id: number, change: Partial<PumpState>): Pumps => ({
	...pumps,
	[id]: { ...(pumps?.[id] ?? FRESH), ...change }
});

/**
 * The pumps due go up, each as a mine would, and its neighbour is set going; a
 * station's last brings it down. A station coming down, whatever did it, takes
 * all on its ground with it, and any pump left unblown.
 */
function pumpsGo(step: RunStep, rules: RunRules): RunStep {
	const kit = rules.pumps;
	if (!kit) return step;
	const { clock } = step.run;
	const { up, followMs } = kit.tuning;
	let { pumps } = step.run;
	const blew: number[] = [];
	const at: Vec3[] = [];
	const fells: number[] = [];
	const buried: number[] = [];
	kit.at.forEach((s, station) => {
		const ids = s.pumps.map((_, k) => pumpId(station, k));
		if (rules.ruins?.fallen(s.building)) {
			// Its own pumps' doing or not (#4411), and told once.
			if (ids.every((id) => pumps?.[id]?.buried)) return;
			for (const id of ids) pumps = withPump(pumps, id, { gone: true, buried: true });
			buried.push(station);
			return;
		}
		const left = ids.filter((id) => !pumps?.[id]?.gone);
		const due = left.filter((id) => (pumps?.[id]?.goesAt ?? Infinity) <= clock);
		if (!due.length) return;
		for (const id of due) {
			pumps = withPump(pumps, id, { gone: true });
			const { x, y, z } = s.pumps[ids.indexOf(id)]!.prop;
			blew.push(id);
			at.push({ x, y: y + up, z });
		}
		const next = left.filter((id) => !due.includes(id));
		for (const id of next)
			pumps = withPump(pumps, id, {
				goesAt: Math.min(pumps?.[id]?.goesAt ?? Infinity, clock + followMs)
			});
		if (!next.length) fells.push(s.building);
	});
	if (pumps === step.run.pumps || !pumps) return step;
	const told = {
		...(blew.length ? { blew } : {}),
		...(fells.length ? { fells } : {}),
		...(buried.length ? { buried } : {})
	};
	const hurt = at.length ? blastsOf(step, at, rules) : step;
	return {
		...hurt,
		run: { ...hurt.run, pumps },
		pumps: told,
		...(at.length ? { mines: { ...hurt.mines, blew: [...(hurt.mines?.blew ?? []), ...at] } } : {})
	};
}

/** `step` of a player the world's own step was not of (#4345), with the pumps that went up in that at `blew`: as near one, it is as deadly to them. */
const pumpsReach = (step: RunStep, blew: readonly Vec3[], rules: RunRules): RunStep =>
	blew.length ? blastsOnPilot(step, blew, rules) : step;

/** One shot's way, from where it left to what it met. */
interface Line {
	readonly from: Vec3;
	readonly to: Vec3;
}

/** Whether a round from `from` to `to` met `box`, or came within `pad` of it. */
function struck({ from, to }: Line, box: Box, pad: number): boolean {
	const [x, y, z] = [to.x - from.x, to.y - from.y, to.z - from.z];
	const far = Math.hypot(x, y, z);
	if (far < 1e-6) return false;
	const { half } = box;
	const wide = { ...box, half: { x: half.x + pad, y: half.y + pad, z: half.z + pad } };
	return raycast([wide], from, { x: x / far, y: y / far, z: z / far }, far) !== null;
}

/** What blew this step, and where: the pilot's, a car whoever set it off, and a Royal Command Battloid's missiles. */
const blastsIn = (step: RunStep): Vec3[] => [
	...(step.mines?.blew ?? []),
	...(step.armour?.bursts ?? []).map((b) => b.at),
	...[...(step.carBlasts ?? []), ...(step.street?.blasts ?? [])].map((b) => b.at),
	...(step.scouts?.bursts ?? [])
];

/** Every Enforcer's beam that is on this step: `RunStep.scouts.heavy` tells of one alone. */
const beamsIn = ({ run, scouts }: RunStep): Line[] =>
	scouts?.heavy?.beam
		? (run.scouts ?? []).flatMap((s) =>
				scoutUp(s) && s.enforcer?.phase === 'beam' && s.enforcer.line ? [s.enforcer.line] : []
			)
		: [];

/** What the whole step set going, last of all: enough rounds in one, or a blast beside it. */
function pumpsStruck(step: RunStep, rules: RunRules): RunStep {
	const kit = rules.pumps;
	if (!kit) return step;
	const shots: Line[] = [
		...[step.blaster?.shot, step.armour?.shot].filter((s) => s !== undefined),
		...(step.scouts?.beams ?? [])
	];
	const discs = (step.scouts?.discs ?? []).filter((d) => !d.hit);
	const beams = beamsIn(step);
	const blasts = blastsIn(step);
	if (![shots, discs, beams, blasts].some((all) => all.length)) return step;
	const { run } = step;
	const { hits: enough, pad, near, fuseMs, up } = kit.tuning;
	let { pumps } = run;
	kit.at.forEach((s, station) =>
		s.pumps.forEach(({ prop: p, box }, k) => {
			const id = pumpId(station, k);
			const was = pumps?.[id] ?? FRESH;
			if (was.gone || was.goesAt !== undefined) return;
			const hits =
				was.hits +
				shots.filter((shot) => struck(shot, box, pad)).length +
				discs.filter((d) => length(sub(d.at, nearestOn(box, d.at))) <= pad).length +
				// As thick as it is, and a hit for every step it is on.
				beams.filter((beam) => struck(beam, box, BEAM.radius)).length;
			const caught = blasts.some((b) => Math.hypot(b.x - p.x, b.y - p.y - up, b.z - p.z) <= near);
			if (caught) pumps = withPump(pumps, id, { hits, goesAt: run.clock + fuseMs });
			else if (hits >= enough) pumps = withPump(pumps, id, { hits, goesAt: run.clock });
			else if (hits !== was.hits) pumps = withPump(pumps, id, { hits });
		})
	);
	return pumps === run.pumps || !pumps ? step : { ...step, run: { ...run, pumps } };
}

/** The props this step took off the street: each pump that went up, and all that stood at a station already down. */
function pumpsCleared(step: RunStep, rules: RunRules): Placement[] {
	const kit = rules.pumps;
	const { blew, buried, fells } = step.pumps ?? {};
	if (!kit || !(blew ?? buried ?? fells)) return [];
	return kit.at.flatMap((s, station) =>
		buried?.includes(station)
			? s.props
			: s.pumps.flatMap(({ prop }, k) => (blew?.includes(pumpId(station, k)) ? [prop] : []))
	);
}

/** Whether the pump of building `building` that `part` is in has gone. */
function pumpGone(run: Run, rules: RunRules, building: number | undefined, part: ScrapPart) {
	if (!run.pumps || part.kind !== 'pump') return false;
	return !!rules.pumps?.at.some(
		(s, station) =>
			s.building === building &&
			s.pumps.some(
				({ prop: p }, k) =>
					Math.hypot(p.x - part.x, p.z - part.z) < 1.5 && run.pumps![pumpId(station, k)]?.gone
			)
	);
}

/** What `RunRules.pumps` brings with it, for `stepRun` and the city's own steps. */
export const GAS_PUMP_CODE = { pumpsGo, pumpsReach, pumpsStruck, pumpsCleared, pumpGone } as const;
