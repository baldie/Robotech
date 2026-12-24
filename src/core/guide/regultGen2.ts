/**
 * Regult Gen 2 (#2133): when a grounded Regult has lost contact, whether it
 * keeps searching or gives up. Trained offline from paired city encounters
 * (tools/regult/gen2), shipped as a small lookup over observations only.
 *
 * Observation schema `regult-gen2/obs-v1`, shared with #2100:
 * - `lost`: 0 no lost contact; 1 ordinary lost sight (a remembered point, no
 *   witnessed entry); 2 witnessed building entry (guide/buildingSearch).
 * - `age`: elapsed search since contact was lost, in AGE_EDGES_MS buckets.
 * - hard gates, never learned: it sees the quarry, it was just shot, it is
 *   retreating, or it has orders. Any of these makes giving up illegal.
 *
 * The policy never reads the quarry's position or a hidden exit: the
 * encounter harness checks identical observations give identical choices.
 */
export const GEN2_SCHEMA = 'regult-gen2/obs-v1';
/** Upper edges (ms) of age buckets 0..2; bucket 3 is everything older. */
export const AGE_EDGES_MS = [3000, 8000, 15000] as const;
export const AGE_BUCKETS = AGE_EDGES_MS.length + 1;
/** Choices this policy scores, in row order. */
export const GEN2_CHOICES = ['search', 'patrol'] as const;
export type LostKind = 0 | 1 | 2;

export interface Gen2Obs {
	readonly lost: LostKind;
	readonly age: number;
	readonly seen: boolean;
	readonly shot: boolean;
	readonly retreating: boolean;
}

export interface Gen2Policy {
	readonly schema: typeof GEN2_SCHEMA;
	/** Candidate label, e.g. `gen2-60-s1`. */
	readonly id: string;
	/** Rows by `gen2Row`: [search, patrol] scores summing to 10000. */
	readonly rows: readonly (readonly number[])[];
}

export const GEN2_ROWS = 2 * AGE_BUCKETS;

export function ageBucket(ms: number): number {
	let b = 0;
	while (b < AGE_EDGES_MS.length && ms >= AGE_EDGES_MS[b]!) b++;
	return b;
}

/** Row of a lost-contact observation; -1 when there is nothing to give up. */
export function gen2Row(o: Pick<Gen2Obs, 'lost' | 'age'>): number {
	return o.lost === 0 ? -1 : (o.lost - 1) * AGE_BUCKETS + o.age;
}

/** Giving up is a real choice only while contact is lost and nothing harder applies. */
export function giveUpLegal(o: Gen2Obs): boolean {
	return o.lost !== 0 && !o.seen && !o.shot && !o.retreating;
}

export function validGen2(p: unknown): p is Gen2Policy {
	if (!p || typeof p !== 'object') return false;
	const q = p as Partial<Gen2Policy>;
	return (
		q.schema === GEN2_SCHEMA &&
		typeof q.id === 'string' &&
		Array.isArray(q.rows) &&
		q.rows.length === GEN2_ROWS &&
		q.rows.every(
			(row) =>
				Array.isArray(row) &&
				row.length === GEN2_CHOICES.length &&
				row.every((n) => Number.isInteger(n) && n >= 0 && n <= 10000) &&
				Math.abs(row[0]! + row[1]! - 10000) <= 2
		)
	);
}

/** Does the policy give up here? Ties keep searching. */
export function gen2GivesUp(policy: Gen2Policy, o: Gen2Obs): boolean {
	if (!giveUpLegal(o)) return false;
	const row = policy.rows[gen2Row(o)];
	return !!row && row[1]! > row[0]!;
}

/** How long the patient Gen 2 searches a building it watched you enter. Set by hand; an AGE_EDGES_MS edge. */
export const PATIENT_MS = 8000;

/**
 * The patient Gen 2 (#2887): the given table, except that a witnessed building
 * is searched until `PATIENT_MS` and then left. Every other row is untouched.
 */
export function patientGen2(base: Gen2Policy): Gen2Policy {
	const first = gen2Row({ lost: 2, age: 0 });
	const leaves = gen2Row({ lost: 2, age: ageBucket(PATIENT_MS) });
	return {
		schema: base.schema,
		id: `${base.id}-patient-8s`,
		rows: base.rows.map((row, k) => (k < first ? row : k < leaves ? [10000, 0] : [0, 10000]))
	};
}

/** A table that always makes the same choice: the harness's controls. */
export function constantGen2(choice: (typeof GEN2_CHOICES)[number]): Gen2Policy {
	const row = choice === 'search' ? [10000, 0] : [0, 10000];
	return {
		schema: GEN2_SCHEMA,
		id: `always-${choice}`,
		rows: Array.from({ length: GEN2_ROWS }, () => row)
	};
}
