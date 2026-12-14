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
	// `?transformers=on` (core/city/blackout pickTransformers, render/city/breakablesView): a
	// felled utility pole's transformer pops in blue sparks and its street's lamps die one by one.
	// A `view` switch: it only looks and sounds. `?transformers=off` is the default, by link too.
	toggle({
		param: 'transformers',
		on: 'on',
		label: 'Transformer pops',
		about:
			'Knock over a utility pole and its transformer pops in blue sparks, then the street lamps along its block flicker and go dark one by one, for the run',
		issue: 1055
	}),
	// `?holdjoin=off` (core/city/pick pickHoldJoin): the hold's wall base and end doors plated,
	// vented and piped from the Kitbash pack is the standard (#1217, the city upgrade's slice N8);
	// this leaves the wall as #670 and #863 built it. `view`: nothing of it is solid.
	choice({
		param: 'holdjoin',
		label: 'Hold wall base',
		about:
			"Kit: the hold's walls wear a plated skirt at street level, and every closed end door is framed in armour plates, vents, a radiator, pistons over its lintel and a pipe. Off: the plain wall",
		issue: 1217,
		options: [
			{ value: 'kit', label: 'Kit' },
			{ value: 'off', label: 'Off' }
		]
	}),
	// `?rooms=old` (core/city/pick pickRooms): furnished flats on the upper floors of low
	// buildings off the boulevard are the standard (#1290, the city upgrade's slice 7); this
	// keeps every upper floor offices, as before. `sim`: the furniture is solid to the pilot.
	choice({
		param: 'rooms',
		label: 'Homes',
		about:
			'Kit: low buildings off the boulevard have flats upstairs, each room furnished for its use: a kitchen run along a wall, a sofa facing the TV, a bed against a wall. Old: offices on every floor',
		issue: 1290,
		options: [
			{ value: 'kit', label: 'Kit' },
			{ value: 'old', label: 'Old' }
		]
	}),
	// `?signs=old` (core/city/pick pickSigns): a shop's kit shopfront follows its English sign
	// (#1292, the city upgrade's slice 8): its Japanese partner's fascia where the label has one,
	// the awning alone where not. This brings back any shopfront on any shop. `view`: the relief
	// has no collision.
	choice({
		param: 'signs',
		label: 'Shop signs',
		about:
			'Partners: a noodle shop, cafe, bakery, bookshop, florist or market wears its Japanese sign beside the English one; every other shop the awning alone, so no shop says two trades. Old: any shopfront on any shop',
		issue: 1292,
		options: [
			{ value: 'kit', label: 'Partners' },
			{ value: 'old', label: 'Old' }
		]
	}),
	// `?shopfit=off` (core/city/pick pickShopFit): the shop units' floor fixtures by shop
	// kind are the standard (#1218, the city upgrade's slice N9); this leaves the units with
	// the office pack's pieces only. `sim`: the counters, cases and aisles are solid to the pilot.
	choice({
		param: 'shopfit',
		label: 'Shop fixtures',
		about:
			'Kit: shop units have fixtures by their sign: aisles and a checkout in a market, a bakery case, a coffee bar and tables, a counter. Off: none',
		issue: 1218,
		options: [
			{ value: 'kit', label: 'Kit' },
			{ value: 'off', label: 'Off' }
		]
	}),
	// `?prefabs=old` (core/city/prefabs pickPrefabs): a `sim` switch. A few lots take Low Poly
	// Tactical City's whole buildings, sealed (#1295); this keeps the generated ones everywhere.
	choice({
		param: 'prefabs',
		label: 'Pre-built buildings',
		about:
			"Pre-built: a few lots hold a whole modelled building from a pack (a bank, city hall, shops, flats, a warehouse, a cafe, a parking garage), sealed shut. Old: every building the generator's",
		issue: 1295,
		options: [
			{ value: 'prefab', label: 'Pre-built buildings' },
			{ value: 'old', label: 'Old' }
		]
	}),
	// `?landmarks=off` (core/city/prefabs pickTowers): a `sim` switch. A few downtown lots take River
	// City's landmark towers whole, sealed (#1294, David's A on #1310); this keeps the generated towers.
	choice({
		param: 'landmarks',
		label: 'Landmark towers',
		about:
			"Landmarks: a few downtown lots hold one of River City's towers whole (the twist, the sail, the diagrid) or its town hall, sealed shut. Off: the generator's towers there",
		issue: 1294,
		options: [
			{ value: 'on', label: 'Landmarks' },
			{ value: 'off', label: 'Off' }
		]
	}),
	// `?breakprops=old` (core/city/pick pickBreakProps): crates, cartons and pallets that break
	// into a drawn heap are the standard (#1210, the city upgrade's slice N1); this brings back the old boxes.
	choice({
		param: 'breakprops',
		label: 'Broken props',
		about:
			"Pieces: the street's crates, cartons and pallets break into a heap of their own pieces when hit or run through. Old: the boxes before, which stand whatever hits them",
		issue: 1210,
		options: [
			{ value: 'pieces', label: 'Pieces' },
			{ value: 'old', label: 'Old' }
		]
	}),
	// `?reliefdamage=off` (core/city/pick pickReliefDamage, core/city/reliefRuin): the relief
	// reacting to damage is the standard (#1291, the city upgrade's slice 6); this takes it off, to
	// compare. `view`: relief has no collision.
	choice({
		param: 'reliefdamage',
		label: 'Relief damage',
		about:
			"Reacts: a hurt building's relief chars and its balconies hang, it shakes and sinks with the building, a shot tears a shopfront's awning, a few pieces lie on the rubble. Old: it stands clean until the building falls",
		issue: 1291,
		options: [
			{ value: 'on', label: 'Reacts' },
			{ value: 'off', label: 'Old' }
		]
	}),
	// `?falldeath=off` (core/onfoot/fall pickFallDeath, core/run foot): on foot, a fall of
	// more than three storeys is MIA (David, #1127, raised in #1174). It ships on; this is its kill switch.
	// `?death=off` takes it with every other death.
	choice({
		param: 'falldeath',
		label: 'Fall damage',
		about:
			'On foot, a fall of more than three storeys is MIA; anything shorter does nothing. Off: the pilot walks away from any fall',
		issue: 1127,
		options: [
			{ value: 'on', label: 'On' },
			{ value: 'off', label: 'Off' }
		]
	}),
	// `?canopy=soft` (render/canopy pickCanopy): what the canopy glass refracts in
	// the city (#1240). Fighter only ships; the whole city cost a second city draw every other frame.
	choice({
		param: 'canopy',
		label: 'City canopy',
		about:
			'What the canopy glass refracts in the city. Fighter only: its own parts. Whole scene: the city behind it too, drawn again every other frame',
		issue: 1264,
		options: [
			{ value: 'fighter', label: 'Fighter only' },
			{ value: 'soft', label: 'Whole scene' }
		]
	}),
	// `?drive=on` (core/city/pick pickDrive, core/drive): on foot, the Use (#1383) beside a
	// parked car gets in, and the stick drives it (#810). `sim`: the rules change.
	toggle({
		param: 'drive',
		on: 'on',
		label: 'Drivable cars',
		about:
			'On foot, get into a parked car and drive it across the city: the Use button (F, or B on a pad) gets in and out. A dented car takes you but will not start',
		issue: 810
	}),
	// `?whitedragon=on` (core/city/pick pickWhiteDragon, core/city/whiteDragon): the White
	// Dragon's units as a small family restaurant left mid-meal (#1318). `sim`: its tables,
	// chairs and counters are solid to the pilot.
	toggle({
		param: 'whitedragon',
		on: 'on',
		label: 'White Dragon interior',
		about:
			'Walk in under the White Dragon sign: red paper lanterns over tables left mid-meal, a till by the door, a kitchen pass at the back. The lanterns swing when the hull is hit',
		issue: 1318
	}),
	// `?bodytalk=on` (core/foes/mien pickMien): the intruders show what they are thinking
	// (#1394): a beat before acting, a look skyward at a far noise, a limp on a lamed leg,
	// facing and gesturing when two talk, peeking in windows and prodding cars, and hops
	// only for a reason (guide/roam `reasonedHops`). `sim`: the beat delays what a foe does.
	toggle({
		param: 'bodytalk',
		on: 'on',
		label: 'Intruder body language',
		about:
			'Intruders pause a beat before acting, look skyward at distant noises, limp when hit in a leg, face each other and point or nod when they talk, squat to peek in windows and prod cars, and hop only for a reason',
		issue: 1394
	}),
	// `?podshade=` (render/foeShade pickFoeShade, render/foeCel): card #1297's three
	// pod shadings side by side, for every intruder on the pods' kit (#1323). Smooth is
	// the standard (#1256); Cel bands puts the city's inked, banded shader on them,
	// bending with their walking legs. `view`: only how they are drawn.
	choice({
		param: 'podshade',
		label: 'Pod shading',
		about:
			'Smooth: the standard, shaded like the VF-1. Flat: every facet its own shade. Cel bands: inked, three light bands, like the city',
		issue: 1323,
		options: [
			{ value: 'smooth', label: 'Smooth' },
			{ value: 'flat', label: 'Flat' },
			{ value: 'cel', label: 'Cel bands' }
		]
	}),
	// `?unhangar=on` (core/city/spacyHangar, core/spacy/lift): one depot's apron gets a lift door
	// with the U.N. Spacy roundel and four lights; held on it in Guardian, it rides down to a hall
	// under the street. `sim`: the hall is dug out of the floor.
	toggle({
		param: 'unhangar',
		on: 'on',
		label: 'U.N. Spacy hangar',
		about:
			'One depot gets a lift door with the U.N. Spacy roundel. Stand on it still in Guardian: green lights, tap Use to get out, hold to ride down to the hangar',
		issue: 1258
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
