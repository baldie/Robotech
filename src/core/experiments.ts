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
	// `?props=old` (core/city/pick pickProps): the EH98 packs' street props are the
	// standard (#1045, the city upgrade's slice 2); this brings back the old kits, to compare.
	choice({
		param: 'props',
		label: 'Street props',
		about:
			"Packs: lamps, benches, signals and clutter by the street's character (downtown, shotengai, plain), accent trees and park landmarks. Old: the kits before",
		issue: 1045,
		options: [
			{ value: 'packs', label: 'Packs' },
			{ value: 'old', label: 'Old' }
		]
	}),
	// `?bunkerdress=off` (core/city/pick pickBunkerDress): the depot bunker's room dressed as a
	// room inside a warship is the standard (#1214, the city upgrade's slice N5); this leaves it
	// bare, as #1074 built it. `sim`: the pallet rack and the power gear are solid to the pilot.
	choice({
		param: 'bunkerdress',
		label: 'Bunker room',
		about:
			"Kit: the depot bunker's room has pipes, a cable tray, power gear, wall plating, a hatch and a pallet rack, a room inside the SDF-1. Off: the bare concrete room",
		issue: 1214,
		options: [
			{ value: 'kit', label: 'Kit' },
			{ value: 'off', label: 'Off' }
		]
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
	// `?evacthings=old` (core/city/pick pickEvacThings): a `sim` switch. Shopping carts,
	// baskets, hand trucks and boxes outside the shops join what the evacuation left
	// (#1212, the city upgrade's slice N3); this brings back the five old kinds, to compare.
	choice({
		param: 'evacthings',
		label: 'Evacuation: things left',
		about:
			'Shops: carts, baskets, hand trucks and boxes on the pavements outside the shops (a market most), some carts on their side. Old: suitcases, bags, bikes, papers and signs only',
		issue: 1212,
		options: [
			{ value: 'shops', label: 'Shops' },
			{ value: 'old', label: 'Old' }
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
	// `?relief=old` (core/city/pick pickRelief): kit relief on the low-rise streets' walls is
	// the standard (#1051, the city upgrade's slice 4, David's A on #1041); this takes it off, to compare.
	choice({
		param: 'relief',
		label: 'Facade relief',
		about:
			'Kit: window heads and sills, ledges, balconies and shopfronts on the low-rise streets, our walls and glass unchanged. Old: the painted walls alone',
		issue: 1051,
		options: [
			{ value: 'kit', label: 'Kit' },
			{ value: 'old', label: 'Old' }
		]
	}),
	// `?towers=old` (core/city/pick pickTowers): relief on the towers and downtown is the
	// standard (#1052, the city upgrade's slice 5, David's A on #1041); this takes it off, to compare.
	choice({
		param: 'towers',
		label: 'Tower relief',
		about:
			'Kit: fins, spandrel bands, a podium canopy and a crown on the towers and downtown, our walls and glass unchanged. Old: the painted walls alone',
		issue: 1052,
		options: [
			{ value: 'kit', label: 'Kit' },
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
	// `?depotstores=off` (core/city/pick pickDepotStores, core/city/depotStores): the UN Spacy
	// stores round each depot's blockhouse are the standard (#1213, the city upgrade's N4); this
	// takes them off, to compare. `sim`: the big ones are solid to the pilot on foot.
	choice({
		param: 'depotstores',
		label: 'Depot stores',
		about:
			"Stores: containers, a generator, a radio mast, a floodlight, a truck, pallets and a UN-blue flag round each depot's blockhouse, its roundel and landing room clear. Off: the bare apron",
		issue: 1213,
		options: [
			{ value: 'on', label: 'Stores' },
			{ value: 'off', label: 'Off' }
		]
	}),
	// `?roofplant=old` (core/city/pick pickRoofPlant): the rooftop plant from the Utilities &
	// Grime pack is the standard (#1215, the city upgrade's slice N6); this brings back the boxes.
	choice({
		param: 'roofplant',
		label: 'Rooftop plant',
		about:
			'Kit: duct runs, turbine vents, power cabinets and pipes on the roofs, where boxes stood. Old: the boxes',
		issue: 1215,
		options: [
			{ value: 'kit', label: 'Kit' },
			{ value: 'old', label: 'Old' }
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
	// `?usefacing=off` (core/onfoot/facing pickUseFacing, core/run foot): a `sim` switch.
	// On foot, the Use (Get in, Repair, kits, pickups, the tape, the beacon's shelf, the
	// classic tram) acts on a thing only while the pilot faces it, prompt and press alike
	// (David, #1175). It ships on; this is its kill switch.
	choice({
		param: 'usefacing',
		label: 'Use only what you face',
		about:
			'On foot, Get in, Repair and every pick-up show and work only while the pilot faces the thing. Off: anything in reach, facing or not',
		issue: 1175,
		options: [
			{ value: 'on', label: 'Facing' },
			{ value: 'off', label: 'Reach only' }
		]
	}),
	// `?shelves=on` (core/onfoot/shelfGoods pickShelves, render/city/shelfGoodsView): the shop
	// units get stocked wall shelves, and every shake that sifts ceiling dust knocks goods
	// off them. `sim`: the shelves are solid to the pilot (core/onfoot/world).
	toggle({
		param: 'shelves',
		on: 'on',
		label: 'Shelves shake',
		about:
			'On foot in a shop, its shelves are stocked, and every shake from outside knocks a few goods off to bounce across the floor',
		issue: 1061
	}),
	// `?checkpoints=off` (core/city/checkpoints pickCheckpoints, core/city/simCity): the UN
	// Spacy's checkpoints in front of the sealed end doors and the tunnel's mouths ship on
	// (#1211, the city upgrade's N2); this takes them away, to compare. `sim`: their pieces are
	// solid to the pilot.
	choice({
		param: 'checkpoints',
		label: 'Evacuation checkpoints',
		about:
			"On: a UN Spacy checkpoint across each road at the hold's sealed doors and the tunnel's mouths, a way past on foot by its booth. Off: the roads end bare",
		issue: 1211,
		options: [
			{ value: 'on', label: 'On' },
			{ value: 'off', label: 'Off' }
		]
	}),
	// `?alleys=off` (core/city/alleys pickAlleys, render/city/biome): the alleys and building
	// backs' bins, bags, meter boxes and floor stains ship on (#1216, the city upgrade's N7);
	// this takes them away, to compare. `view`: drawn only, walked through.
	choice({
		param: 'alleys',
		label: 'Alleys and building backs',
		about:
			'On: dumpsters, bin bags, cartons, meter boxes and oil stains, cracks and puddles behind the buildings and in the gaps between them. Off: the backs bare',
		issue: 1216,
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
	// `?radarmap=off` (core/onfoot/radarPlan pickRadarMap, ui/hud/radar): the streets and
	// building footprints faint under the enlarged radar while its button is held (#1236).
	// `view`: drawn only. A `ui` guess, not yet seen by David.
	choice({
		param: 'radarmap',
		label: 'Radar map underlay',
		about:
			'Holding the radar button on foot. Streets and buildings: their outlines faint under the marks. Marks only: the enlarged scope bare',
		issue: 1236,
		options: [
			{ value: 'on', label: 'Streets and buildings' },
			{ value: 'off', label: 'Marks only' }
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
