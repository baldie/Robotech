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
	// `?lookaround=on` (core/foes/lookAround pickLookAround, render/podRig): a standing pod's
	// body turns left and right on its hips, feet planted. `?lookaround=off` stays off.
	toggle({
		param: 'lookaround',
		on: 'on',
		label: 'Enemies look around',
		about:
			'A Zentraedi pod standing in the street turns its body left and right on planted feet, and snaps toward a noise or toward you',
		issue: 805
	}),
	// `?hazards=on` (core/city/hazards pickHazards, render/city/breakablesView): a dented
	// car's lamps blink amber with its alarm. `?hazards=off` is the default, by link too.
	toggle({
		param: 'hazards',
		on: 'on',
		label: 'Car hazard lights',
		about:
			"A dented car's hazard lights blink amber with its alarm, front and back, and stop when it does",
		issue: 807
	}),
	// `?raids=on` (core/waves/raid pickRaids, render/arrival raidHole): each later wave
	// blasts a new hole in a wall and lands somewhere new in a cutscene; the first lands
	// somewhere new too. Off, every wave comes through the doors as #594 has it.
	toggle({
		param: 'raids',
		on: 'on',
		label: 'Wave cutscenes',
		about:
			'Each later wave blasts a new hole somewhere in the walls, flies in while you watch, and lands somewhere new in the city',
		issue: 834
	}),
	// `?muffle=on` (core/audio/muffle pickMuffle, ui/muffleAudio, ui/engineAudio's outside
	// bus): on foot under a roof, the battle outside goes low and dull through the walls.
	toggle({
		param: 'muffle',
		on: 'on',
		label: 'Muffled indoors',
		about:
			'Duck into a building on foot and the battle outside goes low and dull through the walls; step back out and it snaps back',
		issue: 719
	}),
	// `?shiphits=on` (core/city/shipHits, ui/shipHitAudio, render/city/shader SHIP_DIP): every
	// 2 to 4 minutes in the city, a hit on the hull outside: a boom, a shiver, the ceiling's lights blinking.
	toggle({
		param: 'shiphits',
		on: 'on',
		label: 'Ship hits outside',
		about:
			"Every few minutes in Macross City the SDF-1 takes a hit outside: a deep boom through the hull, a soft shiver, the hold's ceiling lights blinking",
		issue: 743
	}),
	// `?ceilingdust=on` (core/onfoot/ceilingDust, render/city/ceilingDustView): on foot indoors,
	// dust sifts from the ceiling with each shake (#791's footfalls and hits, #743, #581).
	toggle({
		param: 'ceilingdust',
		on: 'on',
		label: 'Ceiling dust',
		about:
			'On foot inside a building, fine dust sifts from the ceiling when it shakes: a pod stomping past, a round on the walls, a hit on the ship, the rumble before it falls',
		issue: 806
	}),
	// `?tactics=off` (core/guide/tactics tacticsEnabled): on by default, so the first option
	// is On. The officer waits by the door you went in and calls its grunts; the boss brings
	// down the building it saw you enter, smashes the cars you hide among, leads a sweep.
	choice({
		param: 'tactics',
		label: 'Officer and boss tactics',
		about:
			'The officer waits by the door you went in and calls its grunts over; the boss brings your building down, wrecks the cars you hide among and sweeps the streets with its escorts',
		issue: 910,
		options: [
			{ value: 'on', label: 'On' },
			{ value: 'off', label: 'Off' }
		]
	}),
	// `?hopcracks=on` (core/guardian/hopCracks pickHopCracks, render/city/crackKit): a
	// Battloid landing a thruster hop cracks the street or roof under its feet.
	toggle({
		param: 'hopcracks',
		on: 'on',
		label: 'Hop cracks',
		about:
			'A Battloid landing a thruster hop cracks the street or the roof under its feet in inked lines, and the cracks stay',
		issue: 804
	}),
	// `?beacon=on` (core/beacon beaconEnabled, render/city/beaconView, render/city/destroidView):
	// one targeting beacon a run, found on foot, planted on a roof; a Destroid shells the marked.
	toggle({
		param: 'beacon',
		on: 'on',
		label: 'Targeting beacon',
		about:
			'One targeting beacon each run, in a shop on the radar: carry it on foot to a rooftop and plant it, and a Destroid Monster strides out and shells the Zentraedi it marks',
		issue: 927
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
