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
	// `?hear=on` (core/guide/alert, core/guide/roam): the city's Zentraedi hear and spot you.
	toggle({
		param: 'hear',
		on: 'on',
		label: 'Zentraedi hear you',
		about:
			'The city intruder only knows what it hears or sees: a ? when it hears you, a ! and a sting when it spots you',
		issue: 449
	}),
	// `?death=on` (core/death/death pickDeath, ui/hud/mia): hull hits, MIA and the retry, in the city.
	toggle({
		param: 'death',
		on: 'on',
		label: 'Death',
		about:
			'Shields down, a few hits destroy the Veritech; on foot one hit is enough. MIA, then straight back in through the breach',
		issue: 441
	}),
	// `?spare=on` (core/spare, core/guide/roam, render/city/bayView): the parked Veritech can be lost.
	toggle({
		param: 'spare',
		on: 'on',
		label: 'Spare Veritech',
		about:
			'With Death on: a Zentraedi that sees your parked Veritech wrecks it, and one spare rises from bay doors across the city',
		issue: 451
	}),
	// `?waves=on` (core/waves, core/run, ui/hud/waveHud): the roguelike loop's waves.
	toggle({
		param: 'waves',
		on: 'on',
		label: 'Waves',
		about:
			'Three waves through the ceiling breach, a quiet spell between, a boss on the third; beat it and the run is won',
		issue: 447
	}),
	// `?meters=on` (core/meters, core/run, ui/hud/meterBars): the roguelike loop's meters.
	toggle({
		param: 'meters',
		on: 'on',
		label: 'Run meters',
		about:
			'Fuel that burns only in Fighter, counted missiles (or a rare dumbfire) and a gun pod that recharges, as tick bars in the city',
		issue: 442
	}),
	// `?pickupword=smooth` (ui/hud/pickupWord pickPickupWord): how the pickup word
	// flies into the meters, the #505 card. `?pickupword=off` is its kill switch.
	choice({
		param: 'pickupword',
		label: 'Pickup word',
		about:
			'How PROTOCULTURE moves into the meters when you pick it up (with Run meters on). Pick its motion',
		issue: 505,
		options: [
			{ value: 'twos', label: 'A: On twos' },
			{ value: 'smooth', label: 'B: Smooth glide' }
		]
	}),
	// `?dumbcrate=crate` (render/city/supplyView pickDumbfireCrate): the dumbfire crate's look, for the #445 card.
	choice({
		param: 'dumbcrate',
		label: 'Dumbfire crate',
		about: 'With Run meters on: how the rare dumbfire crate looks at the roadside',
		issue: 445,
		options: [
			{ value: 'tube', label: 'A: One big round' },
			{ value: 'crate', label: 'B: Red-banded crate' }
		]
	}),
	// `?dumbticks=green` (ui/hud/meterBars pickDumbfireTicks): a dumbfire's ticks on the bar, for the #445 card.
	choice({
		param: 'dumbticks',
		label: 'Dumbfire ticks',
		about: 'With Run meters on: the missile bar when the bay holds dumbfires',
		issue: 445,
		options: [
			{ value: 'white', label: 'A: White' },
			{ value: 'green', label: 'B: Green, as salvos' }
		]
	}),
	// `?caralarm=on` (core/audio/carAlarm pickCarAlarm, ui/carAlarmAudio): a dented
	// car's alarm, David's own recordings (his verdict D on #470).
	toggle({
		param: 'caralarm',
		on: 'on',
		label: 'Car alarms',
		about:
			'Dent a car in Macross City and its alarm goes off for 8 s; hit it again to choke it off',
		issue: 430
	}),
	// `?buildings=on` (core/city/ruin pickRuins, render/city/ruinView): buildings take damage and come down.
	toggle({
		param: 'buildings',
		on: 'on',
		label: 'Building destruction',
		about:
			'Macross City buildings take damage by size: badly hurt, every window goes and smoke pours out; finished off, they rumble, then fall into burning rubble',
		issue: 454
	}),
	// `?rubble=b` (render/city/rubble pickRubbleLook): what a fallen building's rubble looks like, for the #537 card.
	choice({
		param: 'rubble',
		label: 'Building destruction: rubble',
		about: 'With Building destruction on: the material of a fallen building’s rubble pile',
		issue: 537,
		options: [
			{ value: 'a', label: 'A: Wall-tinted concrete' },
			{ value: 'b', label: 'B: Plain grey concrete' },
			{ value: 'c', label: 'C: Scorched dark' }
		]
	}),
	// `?cassette=on` (core/cassette, render/city/cassetteView, ui/cassetteAudio): Minmei's cassette.
	toggle({
		param: 'cassette',
		on: 'on',
		label: "Minmei's cassette",
		about:
			'On foot: find the tape in a record store, play it on a stereo across the city, and the Zentraedi in earshot stand transfixed',
		issue: 450
	}),
	// `?tapehud=shell` (ui/hud/tapeMark pickTapeHud): how the tape shows in the HUD
	// while carried, for the #555 card. `?tapehud=off` is its kill switch.
	choice({
		param: 'tapehud',
		label: "Minmei's cassette: tape in the HUD",
		about: "With Minmei's cassette on: how the tape shows in the instruments while you carry it",
		issue: 555,
		options: [
			{ value: 'row', label: 'A: Phosphor row' },
			{ value: 'shell', label: 'B: Cassette shell' }
		]
	}),
	// `?cassettesong=ballad` (core/audio/cassetteSong pickSongStyle): how the tape's
	// placeholder song sounds, for the #524 audio card.
	choice({
		param: 'cassettesong',
		label: "Minmei's cassette: song",
		about: "With Minmei's cassette on: how the placeholder song on the tape sounds",
		issue: 524,
		options: [
			{ value: 'pop', label: 'A: Synth-pop' },
			{ value: 'ballad', label: 'B: Slow ballad' }
		]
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
