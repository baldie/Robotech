/** What played rows come to (#4068): one arm's card, as the study's own judge makes it, beside Directed's. */
import { cardFrom, type Rows } from '../invid/swarm/v2/pilot.report';
import { rangeOf, type Card } from '../invid/swarm/v2/scorecard.judge';
import { AXES, BARS, type Arm, type Case } from '../invid/swarm/v2/scorecard.plan';
import type { Guard } from '../invid/swarm/v2/scorecard.reduce';
import { stagingHash, type Staging } from '../invid/swarm/v2/scorecard.staging';
import type { TrialResult } from '../invid/swarm/v2/trial.job';
import type { Row } from '../invid/swarm/v2/trial.report';
import { groundOf, seedFor, stage } from '../invid/swarm/v2/trial.sites';
import { sha, type Result } from './plan';

const mean = (list: readonly number[]) =>
	list.length ? list.reduce((a, b) => a + b, 0) / list.length : 0;
export const GUARDS = Object.keys(BARS.guard) as readonly (keyof Guard)[];

/** What is staged in `cases`, all of them development's. Throws if one has no fair ground. */
export function staged(cases: readonly Case[]): ReadonlyMap<string, Staging> {
	return new Map(
		cases.map((c) => {
			const { fixture, faults } = stage(c, groundOf(seedFor(c)));
			if (!fixture || faults.length) throw new Error(`${c.id}: ${faults.join('; ')}`);
			return [c.id, fixture.staging] as const;
		})
	);
}
export const stagingsHash = (all: ReadonlyMap<string, Staging>) =>
	sha(JSON.stringify([...all].map(([id, s]) => [id, stagingHash(s)])));

export function rowsBy(results: readonly TrialResult[]): ReadonlyMap<string, Rows> {
	const by = new Map<string, Map<string, Row>>();
	for (const { id, vector, row } of results) {
		if (!row) throw new Error(`${id}: nobody could play it`);
		by.set(vector, (by.get(vector) ?? new Map<string, Row>()).set(row.case, row));
	}
	return by;
}

/** Each guardrail of `card`, every kind the same and then every town. */
export function guardsOf(card: Card): Readonly<Record<keyof Guard, number>> {
	const towns = new Map<string, Map<string, Guard[]>>();
	for (const { town, kind, guard } of card.cells) {
		if (!guard) continue;
		const kinds = towns.get(town) ?? new Map<string, Guard[]>();
		towns.set(town, kinds.set(kind, [...(kinds.get(kind) ?? []), guard]));
	}
	return Object.fromEntries(
		GUARDS.map((g) => [
			g,
			mean(
				[...towns.values()].map((k) =>
					mean([...k.values()].map((all) => mean(all.map((o) => o[g]))))
				)
			)
		])
	) as Record<keyof Guard, number>;
}
const beganOf = (card: Card) =>
	new Map(card.cells.map((c) => [`${c.town}/${c.kind}/${c.total}`, c.before]));

/** `rows`, played as `arm`, beside Directed's card of the same cases. */
export function resultOf(
	arm: Arm,
	cases: readonly Case[],
	stagings: ReadonlyMap<string, Staging>,
	rows: Rows,
	directed: Card | null
): Result & { readonly card: Card } {
	const card = cardFrom(arm, cases, stagings, rows);
	const was = directed && beganOf(directed);
	const apart = was
		? [...beganOf(card)].flatMap(([k, b]) => (was.get(k) === b ? [] : [`${k} began otherwise`]))
		: [];
	const why = [...card.missing, ...card.broken, ...card.hard, ...apart];
	const control = directed && guardsOf(directed);
	return {
		...{ card, why, axes: card.axes, score: why.length ? null : card.composite },
		guards: control
			? Object.fromEntries(
					Object.entries(guardsOf(card)).map(([g, n]) => [g, n - control[g as keyof Guard]])
				)
			: {},
		digest: sha(JSON.stringify(cases.map((c) => [c.id, rows.get(c.id)?.encounter.digest])))
	};
}

/** What came its way in `rows`, and what it did with it: to report, and never to score by. */
export function opportunities(rows: Rows) {
	const all = [...rows.values()].map((r) => r.provenance);
	const sum = (f: (p: (typeof all)[number]) => number) => all.reduce((n, p) => n + f(p), 0);
	const chose: Record<string, number> = {};
	for (const p of all)
		for (const [act, n] of Object.entries(p.acts.chose)) chose[act] = (chose[act] ?? 0) + n;
	return {
		runs: all.length,
		choices: sum((p) => p.choices),
		open: sum((p) => p.acts.open),
		bySight: sum((p) => p.bySight),
		chose
	};
}

/** `a` less `b` over whole towns, on the composite, each axis and each guardrail, with the study's own ranges. */
export function differences(
	arms: readonly [Arm, Arm],
	cases: readonly Case[],
	stagings: ReadonlyMap<string, Staging>,
	a: Rows,
	b: Rows
) {
	const towns = [...new Set(cases.map((c) => c.town))];
	const of = (arm: Arm, rows: Rows) =>
		towns.map((t) => {
			const own = cases.filter((c) => c.town === t);
			const ids = new Set(own.map((c) => c.id));
			const few = new Map([...rows].filter(([id]) => ids.has(id)));
			const card = cardFrom(arm, own, stagings, few);
			return { composite: card.composite ?? NaN, ...card.axes, ...guardsOf(card) };
		});
	const [x, y] = [of(arms[0], a), of(arms[1], b)] as Record<string, number>[][];
	return Object.fromEntries(
		['composite', ...AXES, ...GUARDS].map((k) => [
			k,
			rangeOf(new Map(towns.map((t, n) => [t, x![n]![k]! - y![n]![k]!])))
		])
	);
}
