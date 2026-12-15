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
	// `?skyhold=still` (core/city/skyBattle pickSkyHold, cityTilt; main.ts): a `view` switch.
	// The city's battle never re-seats while any of the window can be on screen (#1511).
	choice({
		param: 'skyhold',
		label: 'Battle through the window',
		about:
			'Re-seats: the battle climbs over the sill as you come down toward the glass. Still: it never moves while the window shows, and may sit behind the sill until you look away',
		issue: 1532,
		options: [
			{ value: 'reseat', label: 'Re-seats' },
			{ value: 'still', label: 'Still' }
		]
	}),
	// `?prompts=chips|plate` (ui/hud/chips pickPrompts; main.ts): a `view` choice. One design
	// language for what you can press right now (#1480): round chips, centre and side alike.
	choice({
		param: 'prompts',
		label: 'Input prompts',
		about:
			'Two styles: cut-corner side panels and a centred cap. Chips: every press one round cap with its word, a hold ringed, tap over hold. Plates: the same chips, each word on a dark plate',
		issue: 1480,
		options: [
			{ value: 'two', label: 'Two styles' },
			{ value: 'chips', label: 'Chips' },
			{ value: 'plate', label: 'Chips on plates' }
		]
	}),
	// `?mptabs=on` (core/net/mpTabs pickMpTabs, render/mp/tabs): a `sim` switch. Multiplayer
	// phase 1a's tracer (#1556): open two windows, and each sees the other's Veritech; each
	// page's own run is a city visit with the waves off while it is on.
	toggle({
		param: 'mptabs',
		on: 'on',
		label: 'Multiplayer tracer: two tabs',
		about:
			"Open the game in two windows side by side: each sees the other's Veritech, tinted and named. A city visit with no waves; one pilot at a time (the window you clicked flies)",
		issue: 1556
	}),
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
	// `?boss=armour` (core/foes/pods pickBossModel): a `sim` switch (her guns sit on her own
	// forearms). The final boss is Miriya's Queadluun-Rau (#1289); this dresses her as before.
	choice({
		param: 'boss',
		label: 'Final boss',
		about:
			'Miriya: her red Queadluun-Rau, as tall as a battle pod, walking on her own legs and firing from the tri-barrel guns under her forearms. Armour: the Female Power Armor the boss was before',
		issue: 1289,
		options: [
			{ value: 'miriya', label: 'Miriya' },
			{ value: 'armour', label: 'Armour' }
		]
	}),
	// `?miriyavoice=a|b|c` (core/audio/miriyaVoice pickMiriyaVoice): a `view` switch, sound only.
	// The final boss in Miriya's Queadluun-Rau calls out in a female voice (#1462's card).
	choice({
		param: 'miriyavoice',
		label: "Miriya's voice",
		about:
			"The final boss's call-outs in her red Female Power Armor. Today: the Zentraedi chatter unchanged. A: 4 semitones higher. B: 5 higher, a lighter voice. C: A over a thin radio",
		issue: 1462,
		options: [
			{ value: 'today', label: 'Today' },
			{ value: 'a', label: 'A' },
			{ value: 'b', label: 'B' },
			{ value: 'c', label: 'C' }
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
	// `?prefabdoors=open` (core/city/prefabs pickPrefabDoors): a `sim` switch. The bank, the cafe
	// pavilion, the shops row, the flats and city hall get street doors, floors at our storey and
	// see-through glass (#1381); sealed today.
	choice({
		param: 'prefabdoors',
		label: 'Pre-built doors',
		about:
			'Sealed: the pre-built buildings are shut. Enterable: the bank, cafe, shops, flats and city hall have street doors and floors inside, seen through their glass',
		issue: 1381,
		options: [
			{ value: 'sealed', label: 'Sealed' },
			{ value: 'open', label: 'Enterable' }
		]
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
	// `?foeshade=` (render/foeShade pickFoeShade and shadeFoes, render/foeCel): every
	// intruder kind (pods, officer, boss; in the city, the battle and the chase) in
	// one of three shadings, side by side (#1419, after #1297 and #1323). Smooth is the
	// standard (#1256); Flat facets takes the normals off; Cel bands puts the city's
	// inked, banded shader on them, bending with the pods' walking legs. `?podshade=`,
	// the old word, still works. `view`: only how they are drawn.
	choice({
		param: 'foeshade',
		label: 'Intruder shading',
		about:
			'Every intruder, pods and boss. Smooth: the standard, shaded like the VF-1. Flat facets: every facet its own shade. Cel bands: inked, three light bands, like the city',
		issue: 1419,
		options: [
			{ value: 'smooth', label: 'Smooth' },
			{ value: 'flat', label: 'Flat facets' },
			{ value: 'cel', label: 'Cel bands like the city' }
		]
	}),
	// `?windowdolls=on` (core/city/windowDolls pickWindowDolls, core/guardian/windowCut): a `sim`
	// switch. One or two protoculture dolls a run stand just behind a second-floor window and glint
	// through it to the Veritech; Battloid punches in for one in a short cut from inside (#1483).
	toggle({
		param: 'windowdolls',
		on: 'on',
		label: 'Window dolls',
		about:
			'One or two protoculture dolls a run sit just behind a second-floor window and glint through the glass while you are in the Veritech. In Battloid, Use punches through the window and grabs one, in a short cut from inside the room; any button skips it',
		issue: 1483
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
	}),
	// `?spacing=off` (core/guide/spacing spacingEnabled): a `sim` switch. Two foes coming down
	// one street at the Veritech take opposite sides of it (#1150); this keeps them in a column.
	choice({
		param: 'spacing',
		label: 'Intruder spacing',
		about:
			'Spread out: two intruders coming down one street at your Veritech take its two sides, so the one behind has a line past the one ahead; a Regult late and slowly, a Glaug at once, the boss never. Column: nose to tail down the middle',
		issue: 1150,
		options: [
			{ value: 'on', label: 'Spread out' },
			{ value: 'off', label: 'Column' }
		]
	}),
	// `?search=off` (core/guide/search searchEnabled): a `sim` switch. A foe that has lost you
	// looks round the next corners past where it had you (#1150); this keeps it standing there.
	choice({
		param: 'search',
		label: 'Intruder search',
		about:
			'Corners: an intruder that has lost you walks to where it had you, then on round the next corners; a Regult one, half the time, a Glaug three, the boss two. One spot: it stands where it had you',
		issue: 1150,
		options: [
			{ value: 'on', label: 'Corners' },
			{ value: 'off', label: 'One spot' }
		]
	}),
	// `?raidflight=rigid` (core/waves/flight pickRaidFlight): a `sim` switch. A raid's foes
	// fly in on one curve, easing their speed and their turns (#1471); this keeps the straight legs.
	choice({
		param: 'raidflight',
		label: 'Raid flight',
		about:
			"Smooth: a raid's foes speed up out of the hole, curve round to their spots and slow into the drop, banking a little as they turn. Rigid: three straight legs at one speed, snapping round at each corner",
		issue: 1471,
		options: [
			{ value: 'smooth', label: 'Smooth' },
			{ value: 'rigid', label: 'Rigid' }
		]
	}),
	// `?bosszoom=off` (core/waves/flight pickBossZoom, main.ts raidShot): a `view` switch. The
	// raid's cut camera pushes in on the boss as she clears the hole (#1471); this keeps the follow shot.
	choice({
		param: 'bosszoom',
		label: 'Boss entrance zoom',
		about:
			'On: as the boss clears the hole the cut camera pushes in tight on her for a moment, then pulls back to follow her down. Off: the usual follow shot',
		issue: 1471,
		options: [
			{ value: 'on', label: 'On' },
			{ value: 'off', label: 'Off' }
		]
	}),
	// `?midturn=off` (core/guide/midturn midturnEnabled): a `sim` switch. A foe deciding to turn
	// round mid-street counts the street left to each end (#1150); this turns it by the ends alone.
	choice({
		param: 'midturn',
		label: 'Intruder mid-street turn',
		about:
			'Counted: an intruder that decides to turn round mid-street counts how far along it is, and near the next corner goes on; a Regult would rather plod on. Ends: it turns by which end is nearer its goal, however far it has come',
		issue: 1150,
		options: [
			{ value: 'on', label: 'Counted' },
			{ value: 'off', label: 'Ends' }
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
