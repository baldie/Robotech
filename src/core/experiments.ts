/**
 * Experimental features (#255): what David should try before it is decided,
 * switched in the menu's Experimental section rather than hidden in a link.
 *
 * Each experiment stands for one URL word the game already reads (`?at=inside`),
 * so the pickers stay as they are: at boot, what the player
 * stored is added to the link (`experimentSearch`) and the game reads that.
 * The link still wins, so the word stays a debug alias for tests, capture and
 * a shared bug report.
 *
 * Adding one is an entry in `EXPERIMENTS`; removing one, once David has
 * decided, is deleting it (a stale stored value is then ignored). Everything
 * here applies on the next boot: the menu offers the reload.
 */

/** One option of an experiment: its word in the link, null for today's behaviour. */
export interface ExperimentOption {
	readonly value: string | null;
	readonly label: string;
}

export interface Experiment {
	/** The URL parameter it stands for, and its key in the store. */
	readonly param: string;
	readonly label: string;
	/** One line under the control. */
	readonly about: string;
	/** The issue that decides it, and that removes the entry. */
	readonly issue: number;
	/** The first is today's behaviour (no word in the link), and the default. */
	readonly options: readonly ExperimentOption[];
	/** A switch shows On/Off; a choice shows its option's label. */
	readonly kind: 'switch' | 'choice';
}

interface Entry {
	param: string;
	label: string;
	about: string;
	issue: number;
}

/** An off-by-default feature: off is today, on is `?<param>=<on>`. */
export function toggle(entry: Entry & { on: string }): Experiment {
	const { on, ...rest } = entry;
	return {
		...rest,
		kind: 'switch',
		options: [
			{ value: null, label: 'Off' },
			{ value: on, label: 'On' }
		]
	};
}

/**
 * An A/B look for an open card: the first option is what ships today, the
 * others are `?<param>=<value>`.
 */
export function choice(
	entry: Entry & {
		options: readonly [
			ExperimentOption & { value: string },
			...(ExperimentOption & { value: string })[]
		];
	}
): Experiment {
	const [first, ...rest] = entry.options;
	return { ...entry, kind: 'choice', options: [{ value: null, label: first.label }, ...rest] };
}

/** What ships behind the Experimental section. Everything is off by default. */
export const EXPERIMENTS: readonly Experiment[] = [
	// `?aiedit=on` (core/ai/behaviourEdit aiEditEnabled, ui/aiEditor/panel): an AI button
	// and the I key open the intruder's behaviour table over play.
	toggle({
		param: 'aiedit',
		on: 'on',
		label: 'AI behaviour editor',
		about:
			'An AI button (or I) opens the five intruder rules over play: edit them, watch its scores, export',
		issue: 286
	}),
	// `?at=inside`, the interior's own capture pose, opens in the city (core/city/pick);
	// `?interior=<n>` still picks a building. Kept until the pilot can leave the
	// Veritech in the city and walk round (David, 2026-12-09).
	// `?at=chase` (#392, core/city/pick wantsChase, core/run 'chase'): the city,
	// the arrival already over and the intruder ahead.
	choice({
		param: 'at',
		label: 'Start in',
		about: 'Where a new run opens: the usual start, inside a building, or the city mid-chase',
		issue: 392,
		options: [
			{ value: 'normal', label: 'Normal start' },
			{ value: 'inside', label: 'Inside a building' },
			{ value: 'chase', label: 'City chase' }
		]
	}),
	// `?repair=on` (core/depot/depots pickRepair, core/depot/repair, render/city/depotView): the depots and the repair.
	toggle({
		param: 'repair',
		on: 'on',
		label: 'Repair',
		about:
			'UN Spacy depots stand in the city. Get out, take a repair kit from one (one at a time), and hold the button beside the Veritech to mend its hull',
		issue: 446
	}),
	// `?interiors=all` (core/city/pick pickAllInteriors, core/city/stream ALL_INTERIORS,
	// render/city/insideViews, the city's see-through windows): every building's inside,
	// near or far, on foot or from the Veritech. `?interiors=off` stays the debug kill switch.
	toggle({
		param: 'interiors',
		on: 'all',
		label: 'Every building inside',
		about:
			'Every building in Macross City shows its real rooms through its windows, on foot or from the Veritech low over the street. Watch the FPS counter',
		issue: 629
	}),
	// `?learned=on` (core/mind/enabled, core/mind/learned, guide/roam LearnedRules): the
	// Regults on their legs in the city driven by a small net trained headless (tools/mind).
	toggle({
		param: 'learned',
		on: 'on',
		label: 'Learned enemies',
		about:
			'The Regult battle pods think with a small neural net trained in the city, not hand-written rules. Their eyes, ears and legs are built; what they do with them was learned. With nothing seen or heard they roam the streets by the rules, and hold their fire',
		issue: 627
	}),
	// `?avenue=off` (core/city/pick pickAvenue, core/city/layout cityShape): the diagonal
	// avenue and the superblocks are the standard since #664; this brings back the plain
	// grid, the same seed the same blocks, to compare. The kill switch until #664 is settled.
	toggle({
		param: 'avenue',
		on: 'off',
		label: 'Grid city',
		about:
			'Macross City as a plain grid again: no diagonal avenue across it, no superblocks. The same city otherwise, to compare',
		issue: 664
	}),
	// `?hulledge=off` (core/city/pick pickHullEdge, core/city/hull): the hull's rounded
	// corners and bulges, the perimeter street bent round them, are the standard since
	// #672; this brings back the straight walls, the same seed the same blocks. The kill
	// switch until #672 is settled.
	toggle({
		param: 'hulledge',
		on: 'off',
		label: 'Straight hold walls',
		about:
			'Macross City with the straight hold walls of before: no rounded corners, no hull bulging in, the perimeter street straight. The same city otherwise, to compare',
		issue: 672
	}),
	// `?nearradar=off` (core/onfoot/radar pickNearRadar, render/city/biome cassetteKit): the
	// near radar is the standard since #690 (only the nearest 3 protoculture, the disc and
	// the stereo always marked); this brings back the #654 radar to compare, until decided.
	toggle({
		param: 'nearradar',
		on: 'off',
		label: 'Old radar',
		about:
			'The radar as it was: every protoculture building in reach and blipping, the disc blipping, the stereo marked only once the disc is carried',
		issue: 690
	}),
	// `?trees=old` (core/city/pick pickTrees, core/city/dressing pickTree): the grove, Lux
	// Art Studios' ten trees sealed (#632), is the standard; this brings back the old
	// pack's pines and firs in the same spots, the kill switch until #632 is settled.
	toggle({
		param: 'trees',
		on: 'old',
		label: 'Old trees',
		about:
			"Macross City's trees from before the Lux Art Studios grove: the old pines and firs, standing in the same spots",
		issue: 632
	}),
	// `?sdf1=old` (core/sdf1 pickSdf1, render/scene, core/collision/sdf1b, mission/breach
	// sdf1Layout): the new CGTrader SDF-1 is the standard since #595 (verdict B); this
	// brings back the old one, the kill switch, until it is deleted.
	toggle({
		param: 'sdf1',
		on: 'old',
		label: 'Old SDF-1',
		about:
			'The SDF-1 from before the CGTrader model: its panelled hull, and the breach on its right elbow',
		issue: 589
	})
];

export const EXPERIMENTS_KEY = 'robotech.experiments';

/** Stored experiments: param to its option's word. Off (today) is never stored. */
export type StoredExperiments = Readonly<Record<string, string>>;

type Store = Pick<Storage, 'getItem' | 'setItem'>;

const word = (value: string | null | undefined) => value?.trim().toLowerCase() ?? null;

/** The index of the option `value` names, or 0 (today) for a word no option has. */
function optionIndex(experiment: Experiment, value: string | null | undefined): number {
	const said = word(value);
	if (said === null) return 0;
	const index = experiment.options.findIndex((option) => option.value === said);
	return index < 0 ? 0 : index;
}

/**
 * What is stored, keeping only what the registry offers. A missing, blocked
 * or corrupt store reads as nothing stored: every experiment off.
 */
export function loadExperiments(
	store: Store | null | undefined,
	registry: readonly Experiment[] = EXPERIMENTS
): StoredExperiments {
	let parsed: unknown = {};
	try {
		const raw = store?.getItem(EXPERIMENTS_KEY);
		parsed = raw ? JSON.parse(raw) : {};
	} catch {
		// Private mode, a sandboxed iframe or a hand-edited value: nothing stored.
	}
	if (!parsed || typeof parsed !== 'object') return {};
	const raw = parsed as Record<string, unknown>;
	const stored: Record<string, string> = {};
	for (const experiment of registry) {
		const value = raw[experiment.param];
		if (typeof value !== 'string') continue;
		const index = optionIndex(experiment, value);
		if (index > 0) stored[experiment.param] = experiment.options[index]!.value!;
	}
	return stored;
}

/** Never throws: a store that refuses just forgets, and the change holds for this visit. */
export function saveExperiments(store: Store | null | undefined, stored: StoredExperiments): void {
	try {
		store?.setItem(EXPERIMENTS_KEY, JSON.stringify(stored));
	} catch {
		// Nothing to do.
	}
}

/**
 * The query the game boots with: the link, plus each stored experiment the
 * link does not already speak to.
 */
export function experimentSearch(
	search: string,
	stored: StoredExperiments,
	registry: readonly Experiment[] = EXPERIMENTS
): string {
	const params = new URLSearchParams(search);
	let added = false;
	for (const experiment of registry) {
		const value = stored[experiment.param];
		if (value === undefined || params.has(experiment.param)) continue;
		if (optionIndex(experiment, value) === 0) continue;
		params.set(experiment.param, value);
		added = true;
	}
	if (!added) return search;
	const text = params.toString();
	return text ? `?${text}` : '';
}

/** What the menu shows for one experiment. */
export interface ExperimentState {
	/** The option in force. */
	index: number;
	/** The link's word (`?biome=city`) when the link holds it: shown, locked. */
	link: string | null;
}

export function experimentState(
	experiment: Experiment,
	search: string,
	stored: StoredExperiments
): ExperimentState {
	const said = new URLSearchParams(search).get(experiment.param);
	if (said !== null) {
		return { index: optionIndex(experiment, said), link: `?${experiment.param}=${said}` };
	}
	return { index: optionIndex(experiment, stored[experiment.param]), link: null };
}

/** The stored experiments after a tap: the next option, wrapping to today. */
export function stepExperiment(
	stored: StoredExperiments,
	experiment: Experiment
): StoredExperiments {
	const next =
		experiment.options[
			(optionIndex(experiment, stored[experiment.param]) + 1) % experiment.options.length
		]!;
	const rest = Object.fromEntries(
		Object.entries(stored).filter(([param]) => param !== experiment.param)
	);
	return next.value === null ? rest : { ...rest, [experiment.param]: next.value };
}

/** Whether the next boot would run something other than what is running. */
export function needsReload(
	search: string,
	booted: StoredExperiments,
	stored: StoredExperiments,
	registry: readonly Experiment[] = EXPERIMENTS
): boolean {
	return registry.some(
		(experiment) =>
			experimentState(experiment, search, booted).index !==
			experimentState(experiment, search, stored).index
	);
}
