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
	// `?speedlines=on` (core/feel/speedLines pickSpeedLines, ui/hud/speedLines).
	toggle({
		param: 'speedlines',
		on: 'on',
		label: 'Speed lines',
		about: 'Thin hand-drawn lines flicker in at the screen�s edges at full boost',
		issue: 270
	}),
	// `?slipstream=on` (core/mission/slipstream pickSlipstream, core/run, main.ts).
	toggle({
		param: 'slipstream',
		on: 'on',
		label: 'Slipstream',
		about: 'Tuck in behind the intruder in the chase and its thruster wake pulls you along',
		issue: 267
	}),
	// `?glint=on` (core/mission/glint pickGlint, render/mission, ui/engineAudio glint).
	toggle({
		param: 'glint',
		on: 'on',
		label: 'Enemy glint',
		about: 'A star glint and a short shing on the intruder’s first sight, once a run',
		issue: 268
	}),
	// `?barrier=on` (core/barrier pickBarrier, render/barrier, main.ts).
	toggle({
		param: 'barrier',
		on: 'on',
		label: 'Pinpoint barrier',
		about: 'A glowing disc slides over the SDF-1’s hull to catch bursts of Zentraedi fire',
		issue: 265
	}),
	// `?office=on` (core/city/pick pickOffices, render/city/officeView).
	toggle({
		param: 'office',
		on: 'on',
		label: 'Office interiors',
		about: 'Macross City’s buildings furnished as offices left in a hurry, from the office pack',
		issue: 317
	}),
	// `?plated=on` (core/city/pick pickPlatedHold, render/city/build holdShell).
	toggle({
		param: 'plated',
		on: 'on',
		label: 'Plated hold walls',
		about: 'The walls round Macross City in tall framed, bolted panels instead of flat plating',
		issue: 359
	}),
	// `?foot=on` (core/city/pick pickFoot): G, the pad's B or the Get out button.
	toggle({
		param: 'foot',
		on: 'on',
		label: 'On foot',
		about:
			'Get out of Guardian or Battloid in Macross City, walk in through a door and climb the stairs',
		issue: 222
	}),
	// `?carcolours=on` (core/city/pick pickCarPaint, core/city/carPaint, render/city/kitView).
	toggle({
		param: 'carcolours',
		on: 'on',
		label: 'Car colours',
		about:
			'Parked cars in a mix of white, silver, black, red, blue and more, not each pack’s one paint',
		issue: 358
	}),
	// `?cityshadows=on` (core/city/pick pickCityShadows, render/city/shadowRig).
	toggle({
		param: 'cityshadows',
		on: 'on',
		label: 'City shadows',
		about:
			'Macross City’s towers, trees and your Veritech cast flat cel shadows, and everything sits on the ground',
		issue: 334
	}),
	// `?evacuation=on` (core/city/pick pickEvacuation, core/city/evacuation, render/city/evacuationView).
	toggle({
		param: 'evacuation',
		on: 'on',
		label: 'Evacuation signs',
		about:
			'Macross City shows its people just left: smoke columns from small fires, jammed cars, dropped suitcases and bikes',
		issue: 336
	}),
	// `?protoculture=on` (core/city/pick pickProtoculture, core/city/protoculture, render/city/pickupView).
	toggle({
		param: 'protoculture',
		on: 'on',
		label: 'Protoculture',
		about:
			'Few and far between, protoculture crystals to pick up on the floors of Macross City’s buildings; needs On foot as well',
		issue: 361
	}),
	// `?glass=on` (core/city/pick pickGlass, core/city/glass, render/city/glassView, ui/glassAudio).
	toggle({
		param: 'glass',
		on: 'on',
		label: 'Breaking glass',
		about:
			'Macross City’s windows and shopfronts shatter when you slam, stomp, burn or shoot close by',
		issue: 363
	}),
	// `?breakables=on` (core/city/pick pickBreakables, core/city/breakables, render/city/breakablesView).
	toggle({
		param: 'breakables',
		on: 'on',
		label: 'City breakables',
		about:
			'Macross City’s cars crumple underfoot, and its poles, signs and trees topple away from a stomp, slam, burn or shot, and stay down',
		issue: 224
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
