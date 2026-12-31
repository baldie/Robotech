/**
 * What a set of played cases can and cannot say (#4063): who could be played and who not, what
 * reached them and how, which pairs are whole, where a score has nothing left to show, and
 * whether the controls held. ./scorecard.judge gives the scores and every verdict; nothing here does.
 */
import type { Report as Jams } from '../jams';
import { cardOf, parity, type Card } from './scorecard.judge';
import {
	ARMS,
	AXES,
	cellOf,
	KIND_NAMES,
	planOf,
	type Arm,
	type Axis,
	type Case,
	type KindName
} from './scorecard.plan';
import type { Encounter } from './scorecard.reduce';
import type { Staging } from './scorecard.staging';
import type { CauseName } from './trial.cause';
import type { Provenance, Time, Told, Way } from './trial.tell';

/** One played case as it is written down: all a report needs, and no pose. */
export interface Row {
	readonly case: string;
	readonly arm: Arm;
	readonly encounter: Encounter;
	readonly provenance: Provenance;
	readonly time: Time;
	readonly suspects: readonly Pick<Jams['suspects'][number], 'cause' | 'ids' | 'fromMs' | 'toMs'>[];
	readonly causes: Readonly<Partial<Record<CauseName, number>>>;
}
export const rowOf = (told: Told, causes: Row['causes']): Row => ({
	...{ case: told.encounter.case, arm: told.encounter.arm, encounter: told.encounter },
	...{ provenance: told.provenance, time: told.time, causes },
	suspects: told.jams.suspects.map(({ cause, ids, fromMs, toMs }) => ({
		...{ cause, ids, fromMs, toMs }
	}))
});

/** A score this near an end of its range has nothing more to tell that way. */
const END = 0.02;
export interface Saturation {
	readonly cells: number;
	/** Shares of the cells with a score at the top, and at the bottom. */
	readonly top: number;
	readonly bottom: number;
}
export interface ArmReport {
	readonly arm: Arm;
	readonly composite: number | null;
	readonly axes: Card['axes'];
	readonly played: number;
	/** Cells whose every variant could be scored, of all there were; and the chances they were out of. */
	readonly scored: number;
	readonly cells: number;
	readonly chances: Readonly<Partial<Record<KindName, number>>>;
	readonly missing: readonly string[];
	readonly broken: readonly string[];
	readonly hard: readonly string[];
	readonly saturation: Readonly<Partial<Record<Axis, Saturation>>>;
	/** By kind: the parts of its score that came to the same in every cell. Such a part tells nobody anything. */
	readonly inert: Readonly<Partial<Record<KindName, Readonly<Record<string, number>>>>>;
	/** Guardrail measures that came to the same in every case with a player. */
	readonly flat: Readonly<Record<string, number>>;
	/** Ticks each way was sensed. */
	readonly ways: Readonly<Partial<Record<Way, number>>>;
	readonly causes: Row['causes'];
	readonly choices: number;
	readonly bySight: number;
	readonly told: number;
	readonly dropped: number;
	readonly strays: readonly string[];
	/** Shares of the Scouts' time in cases with nobody after anybody. */
	readonly time: Readonly<Record<Exclude<keyof Time, 'up'>, number>>;
	readonly suspects: readonly string[];
}
export interface Report {
	readonly planned: number;
	readonly eligible: number;
	readonly ineligible: readonly { readonly case: string; readonly why: readonly string[] }[];
	readonly arms: readonly ArmReport[];
	/** For each two arms: cells whole in both and begun alike, of the eligible ones. */
	readonly pairs: readonly {
		readonly arms: readonly [Arm, Arm];
		readonly whole: number;
		readonly of: number;
		readonly parted: readonly string[];
	}[];
	/** What has to be one and the same run in two arms and is not. */
	readonly parity: readonly string[];
}

const sum = (list: readonly number[]) => list.reduce((a, b) => a + b, 0);
const round = (n: number) => Math.round(n * 1000) / 1000;
function added<K extends string>(all: readonly Readonly<Partial<Record<K, number>>>[]) {
	const out: Partial<Record<K, number>> = {};
	for (const one of all)
		for (const [k, n] of Object.entries(one) as [K, number][]) out[k] = (out[k] ?? 0) + n;
	return out;
}
/** Every key of `list`'s records that has the same value in all of them, given two or more. */
function same(list: readonly Readonly<Record<string, number>>[]): Record<string, number> {
	const [one] = list;
	if (!one || list.length < 2) return {};
	const keys = Object.keys(one).filter((k) => list.every((o) => round(o[k]!) === round(one[k]!)));
	return Object.fromEntries(keys.map((k) => [k, round(one[k]!)]));
}

export function reportOf(
	cases: readonly Case[],
	/** By case id; null for one with no fair staging, and why. */
	staged: ReadonlyMap<
		string,
		{ readonly staging: Staging | null; readonly faults: readonly string[] }
	>,
	rows: readonly Row[]
): Report {
	const ineligible = cases.flatMap((c) => {
		const s = staged.get(c.id);
		return s?.staging && !s.faults.length ? [] : [{ case: c.id, why: s?.faults ?? ['not staged'] }];
	});
	const out = new Set(ineligible.map((i) => i.case));
	// A cell with one case no arm could play is out for all of them: it is no failure of theirs.
	const lost = new Set(cases.filter((c) => out.has(c.id)).map(cellOf));
	const fair = cases.filter((c) => !lost.has(cellOf(c)));
	const stagings = new Map(fair.map((c) => [c.id, staged.get(c.id)!.staging!]));
	const encounters = rows.map((r) => r.encounter);
	const arms = [...new Set(rows.map((r) => r.arm))].sort(
		(a, b) => Object.keys(ARMS).indexOf(a) - Object.keys(ARMS).indexOf(b)
	);
	const cards = new Map(arms.map((a) => [a, cardOf(a, fair, stagings, encounters)]));
	const kindOf = new Map(fair.map((c) => [c.id, c.kind]));

	const armReport = (arm: Arm): ArmReport => {
		const card = cards.get(arm)!;
		const own = rows.filter((r) => r.arm === arm && kindOf.has(r.case));
		const scored = card.cells.filter((c) => c.scored);
		const saturation = Object.fromEntries(
			AXES.flatMap((axis) => {
				const all = scored.filter((c) => planOf(c.kind).axis === axis).map((c) => c.scored!.score);
				if (!all.length) return [];
				const share = (ok: (n: number) => boolean) => round(all.filter(ok).length / all.length);
				const at = { top: share((n) => n >= 1 - END), bottom: share((n) => n <= END) };
				return [[axis, { cells: all.length, ...at }] as const];
			})
		);
		const inert = Object.fromEntries(
			KIND_NAMES.flatMap((kind) => {
				const parts = same(scored.filter((c) => c.kind === kind).map((c) => c.scored!.parts));
				return Object.keys(parts).length ? [[kind, parts] as const] : [];
			})
		);
		const alone = own.filter((r) => planOf(kindOf.get(r.case)!).axis);
		const up = sum(alone.map((r) => r.time.up));
		const share = (k: keyof Time) => (up ? round(sum(alone.map((r) => r.time[k])) / up) : 0);
		return {
			...{ arm, composite: card.composite, axes: card.axes, played: own.length },
			...{ scored: card.cells.length, cells: new Set(fair.map(cellOf)).size },
			chances: added(scored.map((c) => ({ [c.kind]: c.scored!.of }))),
			...{ missing: card.missing, broken: card.broken, hard: card.hard, saturation, inert },
			flat: same(card.cells.flatMap((c) => (c.guard ? [{ ...c.guard }] : []))),
			ways: added(
				own.map((r) =>
					Object.fromEntries(Object.entries(r.provenance.ways).map(([w, v]) => [w, v.ticks]))
				)
			),
			causes: added(own.map((r) => r.causes)),
			choices: sum(own.map((r) => r.provenance.choices)),
			bySight: sum(own.map((r) => r.provenance.bySight)),
			told: sum(own.map((r) => r.provenance.told)),
			dropped: sum(own.map((r) => r.provenance.dropped)),
			strays: own.flatMap((r) => r.provenance.strays.map((s) => `${r.case}: ${s}`)),
			time: {
				...{ resting: share('resting'), jammed: share('jammed'), aimless: share('aimless') },
				...{ tending: share('tending'), moving: share('moving'), noticing: share('noticing') }
			},
			suspects: alone.flatMap((r) =>
				r.suspects.map(
					(s) => `${r.case}: ${s.cause} of ${s.ids.join()} from ${Math.round(s.fromMs)}`
				)
			)
		};
	};
	const cells = [...new Set(fair.map(cellOf))];
	const beganOf = (arm: Arm) =>
		new Map(
			cells.flatMap((cell) => {
				const ids = new Set(fair.filter((c) => cellOf(c) === cell).map((c) => c.id));
				const got = encounters.filter((e) => e.arm === arm && ids.has(e.case));
				return got.length === ids.size ? [[cell, new Set(got.map((e) => e.before))] as const] : [];
			})
		);
	const began = new Map(arms.map((a) => [a, beganOf(a)]));
	const pairs = arms.flatMap((a, k) =>
		arms.slice(k + 1).map((b) => {
			const both = cells.filter((c) => began.get(a)!.has(c) && began.get(b)!.has(c));
			const parted = both.filter(
				(c) => new Set([...began.get(a)!.get(c)!, ...began.get(b)!.get(c)!]).size !== 1
			);
			return {
				...{ arms: [a, b] as const, whole: both.length - parted.length, of: cells.length },
				parted
			};
		})
	);
	return {
		...{ planned: cases.length, eligible: fair.length, ineligible },
		...{ arms: arms.map(armReport), pairs, parity: parity(fair, encounters) }
	};
}

/** `r` to read. */
export function linesOf(r: Report): string[] {
	const pct = (n: number) => `${Math.round(n * 1000) / 10}%`;
	const list = (o: Readonly<Record<string, unknown>>) =>
		Object.entries(o)
			.map(([k, v]) => `${k} ${String(v)}`)
			.join(', ') || 'none';
	const few = (what: string, all: readonly string[]) =>
		all.length ? [`  ${what}: ${all.length}, ${all.slice(0, 3).join('; ')}`] : [];
	return [
		`${r.eligible} of ${r.planned} cases could be played`,
		...r.ineligible.slice(0, 12).map((i) => `  not ${i.case}: ${i.why.join('; ')}`),
		...r.arms.flatMap((a) => [
			`${a.arm}: composite ${a.composite?.toFixed(3) ?? 'none'}; ${AXES.map((x) => `${x} ${a.axes[x]?.toFixed(3) ?? 'none'}`).join(', ')}`,
			`  ${a.played} played, ${a.scored} of ${a.cells} cells whole; chances ${list(a.chances)}`,
			...few('missing', a.missing),
			...few('broken', a.broken),
			...few('hard failures', a.hard),
			...Object.entries(a.saturation).map(
				([axis, s]) =>
					`  ${axis}: ${s.cells} cells, ${pct(s.top)} at the top, ${pct(s.bottom)} at the bottom`
			),
			...Object.entries(a.inert).map(([k, p]) => `  the same in every ${k}: ${list(p)}`),
			`  the same in every case with a player: ${list(a.flat)}`,
			`  sensed (ticks): ${list(a.ways)}; dropped ${a.dropped}`,
			`  whose doing: ${list(a.causes)}`,
			`  ${a.choices} choices about a thing noticed, ${a.bySight} changed by who was in view; told ${a.told} times`,
			`  time: ${Object.entries(a.time)
				.map(([k, v]) => `${k} ${pct(v)}`)
				.join(', ')}`,
			...few('maybe stuck', a.suspects),
			...few('sensed and not staged', a.strays)
		]),
		...r.pairs.map(
			(p) =>
				`${p.arms.join(' and ')}: ${p.whole} of ${p.of} cells whole in both${p.parted.length ? `, ${p.parted.length} begun apart` : ''}`
		),
		...few('runs that should be one', r.parity)
	];
}
