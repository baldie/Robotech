/**
 * Editing the intruder's behaviour table (#286): engine-free, so the panel
 * (ui/aiEditor) stays thin and the rules here are tested without a browser.
 *
 * Every edit returns a new table object, which is what the scorer's tree cache
 * (mission/tactics `treeFor`) keys on: the next decision uses it. Numbers are
 * clamped into sane ranges, and a pasted table is rebuilt field by field, so a
 * malformed one is refused with a message and the current table is kept.
 */
import { CITY_ACTIONS, CITY_BEHAVIOUR, INTRUDER_BEHAVIOUR, type CityAction } from './behaviour';
import {
	ACTIONS,
	type Action,
	type Behaviour,
	type Consideration,
	type Curve,
	type Input,
	type Rule
} from './utility';

export const BEHAVIOUR_KEY = 'robotech.ai-behaviour';

/** The inputs a consideration may read, in the order the select lists them. */
export const INPUTS: readonly Input[] = [
	'threat',
	'distance',
	'health',
	'ammo',
	'cover',
	'foe',
	'allies',
	'armed',
	'exposed',
	'whim',
	'spotted'
];
const CAPABILITIES = ['thrusters', 'flying', 'boss'] as const;

export type Range = readonly [min: number, max: number, step: number];

/** A rule's weight: the scorer clamps a score to 0-1, so more than 1 means nothing. */
export const WEIGHT_RANGE: Range = [0, 1, 0.01];

/** What each input's curve ends may be: metres for distance, a count for allies, else 0-1. */
export function inputRange(input: Input): Range {
	if (input === 'distance') return [0, 3000, 5];
	if (input === 'allies') return [0, 8, 1];
	return [0, 1, 0.01];
}

export type CurveKey = 'from' | 'to' | 'low' | 'peak' | 'high';
/** The main clause of a rule, or its `or` clause. */
export type Clause = 'main' | 'or';

export const CURVE_KEYS: Readonly<Record<Curve['kind'], readonly CurveKey[]>> = {
	ramp: ['from', 'to'],
	bell: ['low', 'peak', 'high']
};

const snap = (value: number, [min, max, step]: Range) => {
	const n = Math.round(Math.min(max, Math.max(min, value)) / step) * step;
	return Math.min(max, Math.max(min, Number(n.toFixed(6))));
};

export function cloneBehaviour<A extends string>(b: Behaviour<A>): Behaviour<A> {
	return JSON.parse(JSON.stringify(b)) as Behaviour<A>;
}

/** The shipped table, as a copy nothing else holds. */
export const shippedBehaviour = (): Behaviour => cloneBehaviour(INTRUDER_BEHAVIOUR);

function ruleOf<A extends string>(
	b: Behaviour<A>,
	action: NoInfer<A>,
	clause: Clause
): Rule | undefined {
	return clause === 'main' ? b[action] : b[action].or;
}

function withRule<A extends string>(
	b: Behaviour<A>,
	action: NoInfer<A>,
	clause: Clause,
	change: (rule: Rule) => Rule
): Behaviour<A> {
	const rule = ruleOf(b, action, clause);
	if (!rule) return b;
	const next = change(rule);
	const whole: Rule = clause === 'main' ? next : { ...b[action], or: next };
	return { ...b, [action]: whole };
}

export function setWeight<A extends string>(
	b: Behaviour<A>,
	action: NoInfer<A>,
	clause: Clause,
	weight: number
): Behaviour<A> {
	if (!Number.isFinite(weight)) return b;
	return withRule(b, action, clause, (rule) => ({ ...rule, weight: snap(weight, WEIGHT_RANGE) }));
}

function withConsideration<A extends string>(
	b: Behaviour<A>,
	action: NoInfer<A>,
	clause: Clause,
	index: number,
	change: (c: Consideration) => Consideration
): Behaviour<A> {
	return withRule(b, action, clause, (rule) => {
		const at = rule.considerations[index];
		if (!at) return rule;
		const considerations = rule.considerations.map((c, i) => (i === index ? change(c) : c));
		return { ...rule, considerations };
	});
}

/** Keeps a curve inside the input's range, bells in order, ramps with a slope. */
export function fitCurve(curve: Curve, input: Input, edited?: CurveKey): Curve {
	const range = inputRange(input);
	const step = range[2];
	if (curve.kind === 'ramp') {
		const from = snap(curve.from, range);
		let to = snap(curve.to, range);
		if (to === from)
			to = snap(from + step, range) === from ? snap(from - step, range) : snap(from + step, range);
		return { kind: 'ramp', from, to };
	}
	let low = snap(curve.low, range);
	let high = snap(curve.high, range);
	// The edited end wins: the other one moves aside.
	if (high - low < 2 * step) {
		if (edited === 'high') low = Math.max(range[0], high - 2 * step);
		else high = Math.min(range[1], low + 2 * step);
		if (high - low < 2 * step) low = high - 2 * step;
	}
	const peak = Math.min(high - step, Math.max(low + step, snap(curve.peak, range)));
	return { kind: 'bell', low, peak, high };
}

export function setCurveEnd<A extends string>(
	b: Behaviour<A>,
	action: NoInfer<A>,
	clause: Clause,
	index: number,
	key: CurveKey,
	value: number
): Behaviour<A> {
	if (!Number.isFinite(value)) return b;
	return withConsideration(b, action, clause, index, (c) => {
		if (!(CURVE_KEYS[c.curve.kind] as readonly string[]).includes(key)) return c;
		const edited = { ...c.curve, [key]: value } as Curve;
		return { input: c.input, curve: fitCurve(edited, c.input, key) };
	});
}

/** Reads a different input: the curve is brought into that input's range. */
export function setInput<A extends string>(
	b: Behaviour<A>,
	action: NoInfer<A>,
	clause: Clause,
	index: number,
	input: Input
): Behaviour<A> {
	if (!INPUTS.includes(input)) return b;
	return withConsideration(b, action, clause, index, (c) => ({
		input,
		curve: fitCurve(c.curve, input)
	}));
}

/** Whether two tables are the same numbers. */
export const sameBehaviour = <A extends string>(a: Behaviour<A>, b: Behaviour<A>) =>
	canonical(a) === canonical(b);

const canonical = (v: unknown): string =>
	JSON.stringify(v, (_, x: unknown) =>
		x && typeof x === 'object' && !Array.isArray(x)
			? Object.fromEntries(Object.entries(x).sort(([p], [q]) => (p < q ? -1 : 1)))
			: x
	);

// --- Reading a table from outside: the store, or a paste ---

export type Parsed<A extends string = Action> =
	{ ok: true; behaviour: Behaviour<A> } | { ok: false; error: string };

const fail = (error: string): { ok: false; error: string } => ({ ok: false, error });
const isObject = (v: unknown): v is Record<string, unknown> =>
	typeof v === 'object' && v !== null && !Array.isArray(v);

class Bad extends Error {}
const bad = (message: string): never => {
	throw new Bad(message);
};

function number(v: unknown, where: string): number {
	if (typeof v !== 'number' || !Number.isFinite(v)) bad(`${where} must be a number`);
	return v as number;
}

function readCurve(v: unknown, input: Input, where: string): Curve {
	if (!isObject(v)) return bad(`${where}: curve is missing`);
	const range = inputRange(input);
	if (v['kind'] === 'ramp') {
		const from = snap(number(v['from'], `${where} from`), range);
		const to = snap(number(v['to'], `${where} to`), range);
		if (from === to) bad(`${where}: a ramp's ends must differ`);
		return { kind: 'ramp', from, to };
	}
	if (v['kind'] === 'bell') {
		const low = snap(number(v['low'], `${where} low`), range);
		const peak = snap(number(v['peak'], `${where} peak`), range);
		const high = snap(number(v['high'], `${where} high`), range);
		if (!(low < peak && peak < high)) bad(`${where}: a bell needs low < peak < high`);
		return { kind: 'bell', low, peak, high };
	}
	return bad(`${where}: curve kind must be "ramp" or "bell"`);
}

function readRule(v: unknown, where: string, nested = false): Rule {
	if (!isObject(v)) return bad(`${where} is missing`);
	const weight = snap(number(v['weight'], `${where} weight`), WEIGHT_RANGE);
	const list = v['considerations'];
	if (!Array.isArray(list)) return bad(`${where} needs a considerations list`);
	const considerations = list.map((c: unknown, i): Consideration => {
		const at = `${where} consideration ${i + 1}`;
		if (!isObject(c)) return bad(`${at} is not an object`);
		const input = c['input'] as Input;
		if (!INPUTS.includes(input)) return bad(`${at}: unknown input "${String(c['input'])}"`);
		return { input, curve: readCurve(c['curve'], input, at) };
	});
	let rule: Rule = { weight, considerations };
	const needs = v['needs'];
	if (needs !== undefined) {
		if (!isObject(needs) || !(CAPABILITIES as readonly unknown[]).includes(needs['capability'])) {
			return bad(`${where}: needs must name thrusters, flying or boss`);
		}
		const without = snap(number(needs['without'], `${where} needs.without`), [0, 1, 0.01]);
		rule = {
			...rule,
			needs: {
				capability: needs['capability'] as (typeof CAPABILITIES)[number],
				without
			}
		};
	}
	if (v['or'] !== undefined) {
		if (nested) bad(`${where}: or clauses do not nest`);
		rule = { ...rule, or: readRule(v['or'], `${where} or`, true) };
	}
	return rule;
}

/** Rebuilds a table from untrusted data: clamps numbers, refuses anything malformed. */
export function parseBehaviour<A extends string = Action>(
	data: unknown,
	actions: readonly A[] = ACTIONS as unknown as readonly A[]
): Parsed<A> {
	try {
		if (!isObject(data)) return fail('The table must be a JSON object with one rule per action');
		const table = {} as Record<A, Rule>;
		for (const action of actions) {
			if (!(action in data)) return fail(`Missing the ${action} rule`);
			table[action] = readRule(data[action], action);
		}
		return { ok: true, behaviour: table };
	} catch (error) {
		if (error instanceof Bad) return fail(error.message);
		throw error;
	}
}

export function parseBehaviourText<A extends string = Action>(
	text: string,
	actions: readonly A[] = ACTIONS as unknown as readonly A[]
): Parsed<A> {
	let data: unknown;
	try {
		data = JSON.parse(text);
	} catch {
		return fail('That is not valid JSON');
	}
	return parseBehaviour(data, actions);
}

/** The export: JSON, two-space indented, for pasting back into the import or a bug report. */
export const exportBehaviour = <A extends string>(b: Behaviour<A>): string =>
	JSON.stringify(b, null, 2);

/** The export as TypeScript, to drop over `INTRUDER_BEHAVIOUR` in core/ai/behaviour.ts. */
export const exportBehaviourTs = (b: Behaviour): string =>
	`export const INTRUDER_BEHAVIOUR: Behaviour = ${exportBehaviour(b)};\n`;

// --- Persistence ---

type Store = Pick<Storage, 'getItem' | 'setItem'> & Partial<Pick<Storage, 'removeItem'>>;

/** What is stored, or null for nothing, a corrupt value, or a blocked store. */
export function loadBehaviour<A extends string = Action>(
	store: Store | null | undefined,
	key = BEHAVIOUR_KEY,
	actions: readonly A[] = ACTIONS as unknown as readonly A[]
): Behaviour<A> | null {
	try {
		const raw = store?.getItem(key);
		if (!raw) return null;
		const parsed = parseBehaviourText(raw, actions);
		return parsed.ok ? parsed.behaviour : null;
	} catch {
		return null;
	}
}

/** Never throws: a store that refuses just forgets, and the edit holds for this visit. */
export function saveBehaviour<A extends string>(
	store: Store | null | undefined,
	b: Behaviour<A>,
	key = BEHAVIOUR_KEY
): void {
	try {
		store?.setItem(key, JSON.stringify(b));
	} catch {
		// Nothing to do.
	}
}

export function clearBehaviour(store: Store | null | undefined, key = BEHAVIOUR_KEY): void {
	try {
		store?.removeItem?.(key);
	} catch {
		// Nothing to do.
	}
}

/** `?aiedit=on` (or the Experimental switch, which stores it as that word). */
export function aiEditEnabled(search: string): boolean {
	const value = new URLSearchParams(search).get('aiedit')?.trim().toLowerCase();
	return value === 'on' || value === '1' || value === 'true';
}

/**
 * The table the intruder flies with: the stored edits only with the editor on;
 * otherwise the shipped table itself, whatever the store holds.
 */
export function pickBehaviour(search: string, store: Store | null | undefined): Behaviour {
	if (!aiEditEnabled(search)) return INTRUDER_BEHAVIOUR;
	return loadBehaviour(store) ?? INTRUDER_BEHAVIOUR;
}

/** The city intruder's table (#411): stored on its own, beside the space intruder's. */
export const CITY_BEHAVIOUR_KEY = 'robotech.ai-behaviour.city';

/** The shipped city table, as a copy nothing else holds. */
export const shippedCityBehaviour = (): Behaviour<CityAction> => cloneBehaviour(CITY_BEHAVIOUR);

/** The table the city intruder roams with: as `pickBehaviour`, for the city's own. */
export function pickCityBehaviour(
	search: string,
	store: Store | null | undefined
): Behaviour<CityAction> {
	if (!aiEditEnabled(search)) return CITY_BEHAVIOUR;
	return loadBehaviour(store, CITY_BEHAVIOUR_KEY, CITY_ACTIONS) ?? CITY_BEHAVIOUR;
}
