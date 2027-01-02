/**
 * The options a frame capture ran with (#2817): the first thing in its copied
 * result, so a paste says what was on without David typing it. In the frame
 * capture's own chunk (ui/perfCapture), worked out once, before it records.
 *
 * Only what differs from the default is named: Experimental, Graphics and
 * Start in by their menu names with their link words beside them, then any other
 * switch in the link. It reads what the page booted with, so a switch changed
 * in the menu and not yet reloaded does not count, and a link word that
 * overrides a stored pick does. Frame capture itself is always on here: left out.
 *
 * The result is pasted into a public repo, so nothing typed in the link is
 * copied through: a switch shows only when LINK_SWITCHES has its name, and its
 * value only when LINK_WORDS has it or it is a plain number. The word that
 * unlocks David's devices (`dev=`) and a server's address (`mpserver=`) are on
 * neither list and must never be; whatever is not shown is counted.
 */
import { experimentState, type Experiment, type StoredExperiments } from '../core/experiments';
import {
	START_BIOMES,
	startBiomeLink,
	startBiomeSearch,
	type StartPlace
} from '../core/startBiome';
import { startAlphaSearch } from '../core/startAlpha';
import { FIRST_WAVE, startWaveSearch } from '../core/startWave';
import { GRAPHICS, graphicsRows, type GraphicsOff } from '../render/graphics';

/** What the header says with nothing switched: never empty, so it differs from a capture made before #2817. */
export const ALL_DEFAULT = 'all at default';

export interface BootedOptions {
	/** The link as typed, `dev=` already gone (core/devDevice). */
	readonly link: string;
	readonly registry: readonly Experiment[];
	/** The stored picks the page booted with, not what the menu holds now. */
	readonly experiments: StoredExperiments;
	readonly graphics: {
		/** The link and the stored experiments: which effects there are to turn off. */
		readonly search: string;
		readonly lowPower: boolean;
		readonly off: GraphicsOff;
	};
	readonly startBiome: StartPlace;
	/** Start on Wave # (#4045); absent, the first. */
	readonly startWave?: number;
	/** Start with Alpha Fighter (#4509); absent, off. */
	readonly startAlpha?: boolean;
}

const list = (words: string): ReadonlySet<string> => new Set(words.trim().split(/\s+/));

/**
 * The link switches a capture may name. An Experimental or Graphics word needs
 * no entry. One missing here is counted as "not shown", never copied.
 */
export const LINK_SWITCHES = list(`
	acquire acunits aiedit alphahives aim aimarc aimhelp airrush alertsfx ambience announce armour armourfall armourhop armourjets armourmoves armoursalvo arrival at atrium
	autopilot avenue bakedcollision barragewarn battle battloidmoves battloidpace bay beacon beaconcut beaconfire
	beaconpose beam beams bigboom bigger billboard biome biomecard birds boomat boostwake bootdrop bossmoves bosszoom
	brakeslide breach breakables breath bridgedoors buildings bulletholes bump burner camclip canopy caralarm
	carblast carrypose cassette cassettebeat ceilingdust cityair cityink citylights cityseed climb
	collapseshot contact corners crashtest crouch deadends deadradio death deckdetail depot
	depotbeacon depotfall depotmast destroidcut discshow door doorsfx doorspace drive earth earthendless earthres earthwaves
	elevators enddoors enemy engine entry explosions facefire fallback fardoors feetsteer fighterbox fightergun
	fighterkeys film firesound flank floor flowers foeburn foeglass foepath foeshields foesound foot footjets footshake
	footwork fps fullmsg gear glass glassfix glaughop glyphs grapple gravity guardian gunbrass gunfx gunstance
	hand handjobs harm headlook hear highground holddress hop hopcracks hulledge hullrow hulls impactsfx
	insidesmoke interior interiors intro intruder invidbleed invidpose jumpsfx kit kithud kitshow landing landmarks
	lanterns lasers leadclaw learned liftdeckaudio light lightsout lookaround looktilt lootbeam meterbg meters miahush
	miaturn missiles mission motes mouseaim mousefire mouseturn mpchat mpchatdemo mpghosts mphost mplobbydemo muffle
	newsfx occlusion office overheat panes perf pickupword pilot pilotlean pilotshadow pitch pods
	podstep podwalk poseat posecount posespeed poseview posewalk precompile prefabdoors protoculture radarfoes radarloot radarmap radarzoom
	radioshow raidflight raids rau raurig reach reactions regultai regultlab repair repairhud repairkit repairpose retell
	reticle reticledepth roads roam rolloff ruinfloor ruinstages scorch scores search seat seatdist
	shared shelves shield shieldprobe shieldregen shieldsfx shieldtint shimmer shiphits shopboards
	shopmark shotbleed shotblow shotbunch shotcam shotcarside shotcolony shotcrush shotdrive shotenforcer shotflower shotfoes shotgarage shotgrab shothangar shotholes shothull shotinvid shotkills
	shotlift shotmastmarks shotmines shotpeek shotpilot shotregis shotroyal shotruin shotscrap shotsoldier shotsparks shotstore shotswarm shottrooper shottruck shotwrecks shudder shutters siege
	signals signband skid skill skybattle slantroof smoketime songnote songrun songverb spacetransform
	spacing spare sparehangar spareradar sparethrust sparewait startalpha storepause strafe supplies supplydraw supplyseed swarm tactics
	takeoffhint tapeshow telemetry thing tiltall timings tips touch trampose tramride treefire tunnel tvs unhangar
	unstick usekey wave waves wheel wheelie whoosh windowsight wingsweep worldnoise wounded wreck
`);

/** The values a capture may show, beside plain numbers and the Experimental options' own words. */
export const LINK_WORDS = list(`
	a all always arrival b backtohull backtowall bay big black blown box breach building bunker bunkerstair
	c cars carside ceiling chase checkpoint city classic clean close craft current cut d dead deck deckin
	depotair destroid doors drag dumbfire dying e endless enforcer evening false fighter fire flank flat foe
	gen gen2 green grid guardianstreet hangar high highway hit hold hullbulge hunt inside invert kanada keys
	landing landingroof last lineup low lowrise near new ng no normal off old on open outside pad patient
	pilot pink playing rack ram reach rigid roofline roofplant round rules scene sealed shed shotengai side
	smooth soft soldier song space stereo street strike tape tilt torn touch towers trooper true ultra utility walk
	waves whole window windowdoll windowdollfar windowdollfly won worn wound yes
`);

/** A plain number: an address has more dots, a port's colon, or letters. */
const NUMBER = /^-?\d{1,10}(\.\d{1,4})?$/;

/** The options line: what differed from the default, or ALL_DEFAULT. Pure; call it before recording. */
export function captureOptions(booted: BootedOptions): string {
	const { link, registry, graphics } = booted;
	const params = new URLSearchParams(link);
	const words = new Set(LINK_WORDS);
	for (const e of registry) for (const { value } of e.options) if (value) words.add(value);
	/** `cityseed=5`; a value on no list is said to be there, not shown. */
	const said = (name: string) => {
		const value = params.get(name)!.trim().toLowerCase();
		return `${name}=${words.has(value) || NUMBER.test(value) ? value : '(not shown)'}`;
	};
	const parts: string[] = [];
	/** Link words a menu name already speaks for. */
	const named = new Set<string>();

	for (const e of registry) {
		const { index } = experimentState(e, link, booted.experiments);
		if (index === 0) continue;
		const option = e.options[index]!;
		parts.push(`${e.label}: ${option.label} (?${e.param}=${option.value})`);
		named.add(e.param);
	}

	for (const row of graphicsRows(
		link,
		graphics.search,
		graphics.lowPower,
		graphics.off,
		graphics.off
	)) {
		if (row.on) continue;
		const effect = GRAPHICS.find(({ id }) => id === row.id)!;
		const spoken = effect.params.filter((name) => params.has(name));
		const off = row.locked ? spoken.map(said) : effect.params.map((name) => `${name}=off`);
		parts.push(`${row.label}: Off (?${off.join('&')})`);
		for (const name of spoken) named.add(name);
	}

	const start = START_BIOMES.find(({ id }) => id === booted.startBiome);
	const startWords = Object.entries(start?.words ?? {});
	if (start && startWords.length > 0 && startBiomeLink(link) === null)
		parts.push(`Start in: ${start.label} (?${startWords.map((w) => w.join('=')).join('&')})`);

	const wave = booted.startWave ?? FIRST_WAVE;
	const placed = startBiomeSearch(link, booted.startBiome);
	if (startWaveSearch(placed, wave) !== placed)
		parts.push(`Start on Wave #: ${wave} (?wave=${wave})`);
	if (startAlphaSearch(placed, booted.startAlpha ?? false) !== startAlphaSearch(placed, false))
		parts.push('Start with Alpha Fighter: On (?startalpha=on)');

	const known = new Set([
		...LINK_SWITCHES,
		...registry.map((e) => e.param),
		...GRAPHICS.flatMap((effect) => effect.params)
	]);
	const others: string[] = [];
	let hidden = 0;
	for (const name of new Set(params.keys())) {
		if (named.has(name)) continue;
		if (!known.has(name)) hidden++;
		// `perf=on` is the capture's own switch; `perf=hold` freezes the run, so it is said.
		else if (name !== 'perf' || said(name) === 'perf=hold') others.push(said(name));
	}
	if (hidden > 0) others.push(`${hidden} not shown`);
	if (others.length > 0) parts.push(`in the link: ${others.join(', ')}`);
	return parts.length > 0 ? parts.join('; ') : ALL_DEFAULT;
}
