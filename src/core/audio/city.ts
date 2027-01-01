/**
 * The sound of the city breaking (#225): David's own destruction sounds, which
 * one plays for what, how loud, and how many at once. Engine-free;
 * src/ui/cityAudio.ts plays what this says, on the engine's bus, so the Sound
 * mute and the hidden-tab suspend cover every one.
 *
 * Like the glass (core/audio/glass), a busy landing must read as separate
 * breaks and never a wash: each class of sound has a cooldown (ms) and a cap
 * on voices sounding at once, the oldest let go for a new one.
 *
 * Taste call (taste:audio): the sounds are David's, the levels, cooldowns and
 * distance law are our guesses, cheap to change.
 */

/**
 * The clips as shipped (assets/audio/sfx/<name>.ogg), measured with ffmpeg's
 * ebur128 over the whole file as supplied, less CITY_HEADROOM_DB, which the
 * encode takes off so Vorbis cannot overshoot: integrated loudness, length.
 * All are 48 kHz stereo; the bed is folded to mono when it is encoded.
 */
export const CITY_HEADROOM_DB = 4;
export const CITY_CLIPS = {
	car_damage_1: { lufs: -14.5, seconds: 2.08 },
	car_damage_2: { lufs: -15.8, seconds: 1.48 },
	concrete_damage: { lufs: -18.4, seconds: 1.48 },
	heavy_concrete_damage: { lufs: -11.0, seconds: 3.68 },
	large_tree_damage: { lufs: -17.9, seconds: 1.28 },
	roof_damage: { lufs: -18.2, seconds: 3.0 },
	generic_damage_2: { lufs: -16.2, seconds: 3.2 },
	small_generic_damage: { lufs: -16.1, seconds: 0.88 },
	small_tree_damage: { lufs: -13.0, seconds: 3.08 },
	/**
	 * A building coming down (#581): David's own, -6.3 LUFS and +0.5 dBTP as
	 * supplied, loud from the start, peaking 1 to 1.75 s in, gone by 2.75 s.
	 */
	building_collapse: { lufs: -10.5, seconds: 3.48 },
	/** A wooden house hit (#3454): David's own, three takes. */
	wood_splinter_1: { lufs: -17.7, seconds: 1.28 },
	wood_splinter_2: { lufs: -22.5, seconds: 1.28 },
	wood_splinter_3: { lufs: -22.8, seconds: 0.81 }
} as const;
export type CityClip = keyof typeof CITY_CLIPS;
export const CITY_CLIP_NAMES = Object.keys(CITY_CLIPS) as CityClip[];

/**
 * David's five window shatters (#225), played by src/ui/glassAudio in place
 * of the synthesised placeholders. 48 kHz stereo, 1.5 to 3 s, -12.7 to
 * -15.4 LUFS as supplied (-16.7 to -19.4 shipped, with CITY_HEADROOM_DB off).
 */
export const GLASS_SHATTER_NAMES = [
	'glass_shatter_1',
	'glass_shatter_2',
	'glass_shatter_3',
	'glass_shatter_4',
	'glass_shatter_5'
] as const;

/** What happened, as the sound needs to know it. */
export type CityEvent =
	| 'car'
	| 'carHit'
	| 'treeLarge'
	| 'treeSmall'
	| 'prop'
	/** A wooden crate breaking apart (#4291). */
	| 'crate'
	| 'wall'
	| 'heavy'
	| 'roof'
	| 'ground'
	| 'grass'
	| 'treeHit'
	| 'collapse'
	/** A utility pole's transformer bursting as the pole goes over (#1055). */
	| 'transformerPop'
	/** A street lamp dying after its transformer popped (#1055). */
	| 'lampFizz'
	| 'goodsFall'
	/** A round, or a scrape, on one of the Earth town's wooden homes (#3454, ./timber). */
	| 'timber'
	/** A blast, a slam or an Invid's claws on one, or its windows all going. */
	| 'timberBurst'
	/** One groaning: hurt and shaking, or about to come down. */
	| 'homeGroan'
	/** The parts of one coming down (./timber HOME_FALL): the long crack, boards, the roof's tiles, its weight. */
	| 'homeCrack'
	| 'homeBoards'
	| 'homeRoof'
	| 'homeWeight'
	/** An Enforcer's body hitting the ground on Earth (#4167). */
	| 'giantFalls'
	/** ...and any smaller Invid's (#4333). */
	| 'invidFalls';

/**
 * How an event sounds: its clips, its level at the ear (LUFS, before
 * distance), and optionally a fixed pitch (`rate`, 1 as recorded) and a
 * random spread of level each time (`vary`, 0.15 is up to 15% either way).
 */
export interface CityUse {
	readonly clips: readonly CityClip[];
	readonly lufs: number;
	readonly rate?: number;
	readonly vary?: number;
	/** Seconds into its clip it starts, past a quiet lead-in: what is heard as it is seen. Absent: the beginning. */
	readonly from?: number;
	/**
	 * Metres at which it is at half its level, and past which it is not heard:
	 * CITY_DISTANCE's unless given. A building coming down carries further.
	 */
	readonly halfAt?: number;
	readonly farthest?: number;
	/** The event whose takes these are too: they go by turns together, so none plays twice running. */
	readonly turnsWith?: CityEvent;
}

/**
 * Where each event lands, in LUFS at the ear (before distance), against the
 * mix as it stands: the music -14.8, the jet about -24 at half throttle, a
 * missile burst -25, a kill -19, a footfall -21 (core/audio/film). Crunches of
 * big things sit with the footfalls; the gun's rounds on a wall, which come
 * many a second, sit well under them.
 */
export const CITY_USES = {
	car: { clips: ['car_damage_1', 'car_damage_2'], lufs: -22 },
	/** A round on a car (#479): its panels taking fire, under its crumple, over a round on a wall. */
	carHit: { clips: ['car_damage_1', 'car_damage_2'], lufs: -25 },
	treeLarge: { clips: ['large_tree_damage'], lufs: -23 },
	treeSmall: { clips: ['small_tree_damage'], lufs: -25 },
	prop: { clips: ['small_generic_damage', 'generic_damage_2'], lufs: -26 },
	/**
	 * A crate breaking (#4291), over the splinter of the shot that broke it: the
	 * prop's own crunches, raised to be heard past the gun. A guess (audio).
	 */
	crate: {
		clips: ['small_generic_damage', 'generic_damage_2'],
		lufs: -22,
		turnsWith: 'prop'
	},
	wall: { clips: ['concrete_damage'], lufs: -27 },
	heavy: { clips: ['heavy_concrete_damage'], lufs: -21 },
	roof: { clips: ['roof_damage'], lufs: -25 },
	/**
	 * A round on the street, the sidewalk or a plaza (#561): the concrete of a
	 * wall, a little louder than on a wall, since it is the foe's fire walking
	 * in on the pilot that must be heard. A lawn takes it duller and softer;
	 * a tree's trunk, the small tree's crack, under its fall.
	 */
	ground: { clips: ['concrete_damage'], lufs: -24, vary: 0.15 },
	grass: { clips: ['concrete_damage'], lufs: -28, rate: 0.78, vary: 0.15 },
	treeHit: { clips: ['small_tree_damage'], lufs: -28, vary: 0.15 },
	/**
	 * A building sinking into the ground (#581), from where it stands: the
	 * loudest thing in the city, heard across it. Taste call (audio), a guess.
	 */
	collapse: { clips: ['building_collapse'], lufs: -20, halfAt: 120, farthest: 900 },
	/**
	 * Transformer pops (#1055): a sharp crack as the transformer bursts, then a
	 * small fizz from each lamp as it dies. STAND-INS until David's own arrive
	 * (#1186: `transformer_pop_1..2`, `lamp_fizz_out_1..2`): the small crunch
	 * pitched up, a crack, and further up and quieter, a fizz. When his land,
	 * add them to CITY_CLIPS and CITY_URLS and name them here; nothing else changes.
	 */
	transformerPop: { clips: ['small_generic_damage'], lufs: -22, rate: 1.6, vary: 0.1 },
	lampFizz: { clips: ['small_generic_damage'], lufs: -29, rate: 2.4, vary: 0.2, halfAt: 30 },
	/**
	 * Goods knocked off a shop's shelves hitting the floor (#1061): a tin or a
	 * box, near the pilot. A stand-in until David's own "goods fall" (#1186):
	 * the small knock, pitched up and quieter. When that file is in, give it a
	 * CityClip (`goods_fall`) and put it here in place of this one.
	 * Taste call (audio), a guess.
	 */
	goodsFall: {
		clips: ['small_generic_damage'],
		lufs: -29,
		rate: 1.6,
		vary: 0.25,
		halfAt: 6,
		farthest: 30
	},
	/**
	 * A wooden house hit (#3454), splintering: a round as loud as one on the
	 * street, a blast or a claw over it, a little under the concrete's slam.
	 * Taste call (audio): the sounds are David's, the levels a guess.
	 */
	timber: { clips: ['wood_splinter_1', 'wood_splinter_2', 'wood_splinter_3'], lufs: -26 },
	timberBurst: {
		clips: ['wood_splinter_1', 'wood_splinter_2', 'wood_splinter_3'],
		lufs: -23,
		turnsWith: 'timber'
	},
	/**
	 * One groaning, then coming down (#3454), from David's own city sounds, as
	 * he asked where he brought no file (#3480 A): slowed, a tree's crack and
	 * the splinters are a frame going, and the roof's crunch its tiles landing.
	 * His building_collapse stays in, low, as the weight. Together they are as
	 * loud as `collapse` (-20) and carry as far. Taste call (audio), a guess.
	 */
	homeGroan: { clips: ['large_tree_damage'], lufs: -23, rate: 0.6, vary: 0.15 },
	homeCrack: { clips: ['large_tree_damage'], lufs: -22, rate: 0.75, halfAt: 120, farthest: 900 },
	homeBoards: {
		clips: ['wood_splinter_1', 'wood_splinter_2', 'wood_splinter_3'],
		lufs: -23,
		rate: 0.8,
		halfAt: 120,
		farthest: 900,
		turnsWith: 'timber'
	},
	homeRoof: { clips: ['roof_damage'], lufs: -22, rate: 0.9, halfAt: 120, farthest: 900 },
	homeWeight: { clips: ['building_collapse'], lufs: -29, halfAt: 120, farthest: 900 },
	/**
	 * An Enforcer's 28 t hitting the ground (#4167): David's heavy concrete, a
	 * little slowed, as loud as a building coming down is and carrying as far.
	 * Its first 0.14 s is all but silent. Taste call (audio), a guess.
	 */
	giantFalls: {
		clips: ['heavy_concrete_damage'],
		lufs: -20,
		rate: 0.85,
		from: 0.14,
		halfAt: 120,
		farthest: 900
	},
	/** Any smaller Invid's body (#4333): the same, quicker and a good deal quieter. Taste call (audio), a guess. */
	invidFalls: { clips: ['heavy_concrete_damage'], lufs: -25, rate: 1.2, from: 0.14 }
} as const satisfies Record<CityEvent, CityUse>;

/**
 * Rate limits. Events of one class closer together than `gapMs` are one; and
 * at most `voices` of a class sound at once. The two trees and the two cars
 * share a class, so the pair alternating never doubles up.
 */
export type CityClass =
	| 'car'
	| 'carHit'
	| 'tree'
	| 'prop'
	| 'wall'
	| 'heavy'
	| 'roof'
	| 'ground'
	| 'treeHit'
	| 'collapse'
	| 'transformer'
	| 'fizz'
	| 'goods'
	| 'timber'
	| 'homeGroan'
	| 'homeFall'
	| 'giant'
	| 'invid';
export const CITY_CLASS: Readonly<Record<CityEvent, CityClass>> = {
	car: 'car',
	carHit: 'carHit',
	treeLarge: 'tree',
	treeSmall: 'tree',
	prop: 'prop',
	crate: 'prop',
	wall: 'wall',
	heavy: 'heavy',
	roof: 'roof',
	ground: 'ground',
	grass: 'ground',
	treeHit: 'treeHit',
	collapse: 'collapse',
	transformerPop: 'transformer',
	lampFizz: 'fizz',
	goodsFall: 'goods',
	timber: 'timber',
	timberBurst: 'timber',
	homeGroan: 'homeGroan',
	homeCrack: 'homeFall',
	homeBoards: 'homeFall',
	homeRoof: 'homeFall',
	homeWeight: 'homeFall',
	giantFalls: 'giant',
	invidFalls: 'invid'
};
export const CITY_LIMITS: Readonly<
	Record<CityClass, { gapMs: number; voices: { desktop: number; lowPower: number } }>
> = {
	car: { gapMs: 90, voices: { desktop: 4, lowPower: 2 } },
	// A burst on a car lands twenty rounds a second, as on a wall: one in every few is heard.
	carHit: { gapMs: 160, voices: { desktop: 2, lowPower: 1 } },
	tree: { gapMs: 120, voices: { desktop: 3, lowPower: 2 } },
	prop: { gapMs: 70, voices: { desktop: 4, lowPower: 2 } },
	// A gatling burst lands twenty rounds a second: one in every few is heard.
	wall: { gapMs: 140, voices: { desktop: 3, lowPower: 2 } },
	heavy: { gapMs: 250, voices: { desktop: 2, lowPower: 1 } },
	roof: { gapMs: 300, voices: { desktop: 2, lowPower: 1 } },
	// The foe's burst walking in (#561), a round every 60 ms or so: most are heard, never a wash.
	ground: { gapMs: 110, voices: { desktop: 3, lowPower: 2 } },
	treeHit: { gapMs: 200, voices: { desktop: 2, lowPower: 1 } },
	// Two buildings coming down at once are both heard; one sound a building.
	collapse: { gapMs: 300, voices: { desktop: 2, lowPower: 1 } },
	// A missile felling two poles at once: both pops heard.
	transformer: { gapMs: 120, voices: { desktop: 2, lowPower: 1 } },
	// The lamps die 120 ms apart: every other one fizzes, never a buzz.
	fizz: { gapMs: 200, voices: { desktop: 2, lowPower: 1 } },
	// A handful of goods landing at once (#1061): a patter, never a wash.
	goods: { gapMs: 60, voices: { desktop: 3, lowPower: 1 } },
	// As a wall's: the armour's gun, or a beam, on one house.
	timber: { gapMs: 140, voices: { desktop: 3, lowPower: 2 } },
	homeGroan: { gapMs: 250, voices: { desktop: 2, lowPower: 1 } },
	// One home's parts come further apart than the gap, up to four sounding at once; two homes' overlap.
	homeFall: { gapMs: 100, voices: { desktop: 8, lowPower: 4 } },
	// Two going down one after the other are both heard.
	giant: { gapMs: 200, voices: { desktop: 2, lowPower: 1 } },
	// A salvo drops several at once: a clatter, not a wall of it.
	invid: { gapMs: 120, voices: { desktop: 3, lowPower: 2 } }
};
/** Voices sounding at once, across every class. */
export const CITY_VOICES = { desktop: 10, lowPower: 5 } as const;

export const CITY_DISTANCE = {
	/** Metres from the ear at which a sound is at half its level. */
	halfAt: 45,
	/** Further than this (m) and it is not worth a voice. */
	farthest: 400,
	/** Pitch falls this much by 200 m: far things sound duller. */
	dullBy: 0.1,
	/** And a little either way each time. */
	rateJitter: 0.05
} as const;

/** A thing breaking, as the ear hears it. */
export interface CityHeard {
	readonly event: CityEvent;
	/** Metres from the ear. */
	readonly distance: number;
	/** How hard, 0..1 (default 1): a graze is softer than a slam. */
	readonly force?: number;
	/** Left (-1) to right (1) of the ear (#561); default 0, the middle. */
	readonly pan?: number;
	/** On the building the pilot is hiding in (#719, core/audio/muffle): a thump, not muffled. */
	readonly inside?: boolean;
}

/** One sound to play. */
export interface CityPlay {
	readonly clip: CityClip;
	readonly cls: CityClass;
	readonly gain: number;
	readonly rate: number;
	/** Left (-1) to right (1). */
	readonly pan: number;
	/** Seconds into the clip it starts; absent: its beginning. */
	readonly from?: number;
	/** Heard `inside` (#719): present, and true, only then. */
	readonly inside?: true;
}

export interface CityState {
	/** When each class last sounded (ms). */
	readonly lastAt: Readonly<Partial<Record<CityClass, number>>>;
	/** The index of the clip each event played last: the next is never the same one. */
	readonly lastClip: Readonly<Partial<Record<CityEvent, number>>>;
}
export const CITY_IDLE: CityState = { lastAt: {}, lastClip: {} };

/** The linear gain that lands `clip` at `lufs`. */
export function cityGain(clip: CityClip, lufs: number): number {
	return 10 ** ((lufs - CITY_CLIPS[clip].lufs) / 20);
}

/** A tree this tall (m, scale included) is a large one: pine, fir and spruce are, a sapling is not. */
export const LARGE_TREE_M = 7;

/** Whether `item` is one of the wooden crates that break (#1210): they splinter where they are hit, and crunch as they go (#4291). */
export const isCrate = (item: string): boolean => /^breakprops\/crate(-large|-long)?$/.test(item);

/** The event a toppling tree of this height makes. */
export function treeEvent(heightM: number): 'treeLarge' | 'treeSmall' {
	return heightM >= LARGE_TREE_M ? 'treeLarge' : 'treeSmall';
}

/**
 * Takes the events heard at `now` (ms), in order, and says what plays: an
 * event inside its class's gap is dropped, never held. `random` is 0..1.
 */
export function stepCity(
	state: CityState,
	now: number,
	heard: readonly CityHeard[],
	random: () => number
): { state: CityState; plays: CityPlay[] } {
	const plays: CityPlay[] = [];
	let lastAt = state.lastAt;
	let lastClip = state.lastClip;
	for (const h of heard) {
		const use: CityUse = CITY_USES[h.event];
		if (!(h.distance <= (use.farthest ?? CITY_DISTANCE.farthest))) continue;
		const cls = CITY_CLASS[h.event];
		if (now - (lastAt[cls] ?? -Infinity) < CITY_LIMITS[cls].gapMs) continue;
		// Two takes or more of one sound: at random, never the same one twice in a row
		// (two takes, the cars, therefore alternate).
		const n = use.clips.length;
		const turns = use.turnsWith ?? h.event;
		const last = lastClip[turns] ?? -1;
		let turn = Math.min(n - 1, Math.floor(random() * n));
		if (n > 1 && turn === last) turn = (turn + 1 + Math.floor(random() * (n - 1))) % n;
		const clip: CityClip = use.clips[turn]!;
		lastClip = { ...lastClip, [turns]: turn };
		lastAt = { ...lastAt, [cls]: now };
		const force = Math.min(1, Math.max(0, h.force ?? 1));
		const halfAt = use.halfAt ?? CITY_DISTANCE.halfAt;
		const near = halfAt / (halfAt + Math.max(0, h.distance));
		const far = Math.min(1, h.distance / 200);
		const rate =
			(use.rate ?? 1) *
			(1 - CITY_DISTANCE.dullBy * far) *
			(1 + (random() * 2 - 1) * CITY_DISTANCE.rateJitter);
		const vary = use.vary ? 1 + (random() * 2 - 1) * use.vary : 1;
		plays.push({
			clip,
			cls,
			gain: cityGain(clip, use.lufs) * near * (0.7 + 0.3 * force) * vary,
			rate,
			pan: Math.min(1, Math.max(-1, h.pan ?? 0)),
			...(use.from ? { from: use.from } : {}),
			...(h.inside ? { inside: true as const } : {})
		});
	}
	return { state: { lastAt, lastClip }, plays };
}

/** What a hit on a building's surface is: its wall or its roof (core/city/surface). */
export type Surface = 'wall' | 'roof';
/** What hit it: the glass's causes (core/city/glass GlassCause). */
export type StrikeCause =
	'slam' | 'scrape' | 'burner' | 'stomp' | 'landing' | 'round' | 'missile' | 'dumbfire';

/**
 * The sound a strike on a building makes, or null for none. A round or a
 * scrape: concrete on a wall, the roof's on a roof. A slam or a missile
 * burst: the heavy one on either. A landing or a stomp: the roof's, if it is
 * on a roof; beside a wall it is the street's, not the building's.
 */
export function buildingEvent(cause: StrikeCause, surface: Surface): CityEvent | null {
	switch (cause) {
		case 'round':
		case 'scrape':
			return surface === 'roof' ? 'roof' : 'wall';
		case 'slam':
		case 'missile':
		case 'dumbfire':
			return 'heavy';
		case 'stomp':
		case 'landing':
			return surface === 'roof' ? 'roof' : null;
		default:
			return null;
	}
}

/** What a building-free spot is underfoot: core/city/surface groundSurface. */
export type Ground = 'grass' | 'concrete';

/**
 * The sound of a strike anywhere in the city (#561): on a building, its
 * buildingEvent; else, for a round only, the tree it struck, the lawn or the
 * street. A burst, a slam or a foot on the street has its own sound already.
 */
export function impactEvent(
	cause: StrikeCause,
	surface: Surface | null,
	ground: Ground,
	onTree: boolean
): CityEvent | null {
	if (surface) return buildingEvent(cause, surface);
	if (cause !== 'round') return null;
	if (onTree) return 'treeHit';
	return ground === 'grass' ? 'grass' : 'ground';
}

/** Rounds sound where they land on the street, a lawn and a tree (#561) unless `?impactsfx=off` (debug). */
export function pickImpactSound(search: string): boolean {
	const raw = new URLSearchParams(search).get('impactsfx')?.trim().toLowerCase();
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	return !(raw === 'off' || raw === '0' || raw === 'false');
}

/*
 * The city's bed: David's 30 s street ambience, -27.3 LUFS as supplied (peak
 * -12 dBFS), looped. At 0.28 (-11 dB) it lands near -38 LUFS: about 14 dB
 * under the half-throttle jet and 3 dB over the far battle at sea, there as a
 * room tone, never competing. Taste call (taste:audio).
 */
export const CITY_BED_GAIN = 0.28;
/** Seconds the bed takes to fade in on arriving in the city, and out on leaving or ending. */
export const CITY_BED_FADE_IN_S = 3;
export const CITY_BED_FADE_OUT_S = 1.5;

/** The bed's gain target: up in the city while the run is on, else silent. */
export function cityBedTarget(inCity: boolean, ended: boolean): number {
	return inCity && !ended ? CITY_BED_GAIN : 0;
}
