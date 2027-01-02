/**
 * What David's devices send Mach (#3864): one **part** of a session, about five
 * minutes of play cut into short stretches. The page builds it
 * (render/timingsRecorder, ui/timings), the relay keeps it (server/timings) and
 * `npm run timings` reads it; all three hold it to `isPart`.
 *
 * Every session is public in the end (the repo and Mach's ledger are), so this
 * is the whole list of what may be in one: a field that is not here is refused,
 * and nothing here can hold a name, chat, an address, the unlock word or typed
 * text. The day is kept, never the time of day.
 */
import { VSYNC_MS } from './vsync';

export const TIMINGS = {
	/** Seconds of play in one stretch. */
	stretchS: 10,
	/** Stretches in one part: five minutes. */
	stretches: 30,
	/** The worst freezes a part names, and of any one stretch. */
	freezes: 12,
	freezesEach: 3,
	/** A frame this long is a freeze: two vsyncs missed. */
	freezeMs: VSYNC_MS * 2.5,
	/** A foe this close (m) counts as near. */
	nearM: 150,
	/** A building falling this close (m) is noted. */
	fallM: 400,
	/** The loads a part names. */
	loads: 8,
	/** A part's most bytes, as JSON. */
	bytes: 25_088
} as const;

/** Where the live game is served: the only pages that send, and the only origins the relay takes one from. */
export const LIVE_ORIGINS: readonly string[] = [
	'https://robocross.vercel.app',
	'https://robotech.baldie.ai'
];

export const PLACES = ['space', 'city', 'earth'] as const;
export type Place = (typeof PLACES)[number];
export const BODIES = ['fighter', 'guardian', 'battloid', 'foot', 'car', 'cyclone'] as const;
export type Body = (typeof BODIES)[number];
export const KINDS = [
	'intruder',
	'tactical',
	'officer',
	'armour',
	'boss',
	'siege',
	'battlesuit',
	'scout',
	'soldier',
	'shockTrooper',
	'enforcer',
	'royalCommand'
] as const;
export type Kind = (typeof KINDS)[number];
/** How many of each kind were near. A kind with none is left out. */
export type Near = Readonly<Partial<Record<Kind, number>>>;

/** What a device can't measure. */
export type Measured = number | 'unknown';

/**
 * What sets a run's supplies, its raids and the spare's bay beside the city's seed: where the
 * supply seeds start (city/supplies), and how many of them the runs before it had drawn. The
 * link words `supplyseed=` and `supplydraw=` play it again (timings/replay).
 */
export interface SupplyAt {
	readonly seed: number;
	readonly draw: number;
}

/** What is being played, looked at about once a second. */
export interface PlayLook {
	readonly place: Place;
	readonly body: Body;
	/** 1 is the first; null with no waves. */
	readonly wave: number | null;
	readonly players: number;
	readonly near: Near;
	/** How many of those are on screen. */
	readonly shown: number;
	/** Playing alone in a city or on Earth; null in a shared world or in space. A part from before it was sent has none. */
	readonly supply?: SupplyAt | null;
}

export interface Stretch {
	/** The run's clock as it began, s. */
	readonly clock: number;
	/** Seconds of play in it, paused and hidden time left out. */
	readonly seconds: number;
	readonly frames: number;
	/** Frame interval, ms, to 0.1 and rounded up. `p5` is the device's own pace: 33.4 is a phone held to 30 a second. */
	readonly p5: number;
	readonly p50: number;
	readonly p95: number;
	readonly p99: number;
	readonly worst: number;
	/** Whole 60 Hz vsyncs missed, and the most frames in a row that missed one. */
	readonly missed: number;
	readonly slowRun: number;
	/** Frames half as long again as `p5`: drops from the device's own pace, whatever its screen's rate. */
	readonly dropped: number;
	/** Work, p95 ms: the loop's CPU, its step and render parts, and the graphics chip. */
	readonly cpu: Measured;
	readonly step: Measured;
	readonly render: Measured;
	readonly gpu: Measured;
	readonly place: Place;
	readonly bodies: readonly Body[];
	readonly wave: number | null;
	readonly players: number;
	/** The foes near at the busiest look. */
	readonly near: Near;
	/** The most of them on screen at one look. */
	readonly shown: number;
	/** Pixels drawn: turning a phone changes it. */
	readonly drawn: string;
	/** How near the nearest building that fell was, m; null when none did. */
	readonly fell: number | null;
	/** As `PlayLook`'s: a stretch is of one run. */
	readonly supply?: SupplyAt | null;
	/**
	 * How long a small fixed sum took between frames (render/chipSpeed), ms: the chip's own speed,
	 * whatever the game was doing. A part from before it was sent has none, nor a stretch it was not timed in.
	 */
	readonly chip?: number;
}

/**
 * How a place was chosen: by opening the page with no title (a link, Start in, Continue), from
 * the title, by joining a world, or by playing on into it.
 */
export const LOADED_FROM = ['page', 'title', 'join', 'play'] as const;
export type LoadedFrom = (typeof LOADED_FROM)[number];

/** One wait for a place, over by the end of the part. */
export interface Load {
	readonly from: LoadedFrom;
	readonly place: Place;
	/** From the choice to the first frame the run plays in, ms. */
	readonly ms: Measured;
}

export interface Freeze extends PlayLook {
	readonly ms: number;
	/** The run's clock at the frame that ran long, s. */
	readonly clock: number;
	/** Seconds of play since the place opened or the body last changed. */
	readonly since: number;
	/** The core events of the second before it (`RunStep` field names), newest first. */
	readonly after: readonly string[];
}

export interface TimingsPart {
	readonly v: 1;
	/** One page load: random, kept nowhere. */
	readonly id: string;
	/** 0 is the session's first. */
	readonly part: number;
	/** The day it was played, on the device's calendar. */
	readonly day: string;
	readonly build: string;
	readonly device: 'phone' | 'pc';
	readonly browser: string;
	readonly chip: string;
	/** CSS pixels and their ratio. */
	readonly screen: string;
	/** The city's seed, playing alone; null in a shared world, or with no city. */
	readonly seed: number | null;
	/** From opening the page to the game's first frame, ms. */
	readonly firstFrame: Measured;
	/** The places loaded, in order. A part from before they were sent has none. */
	readonly loads?: readonly Load[];
	/** Link words that differ from the default (`optionWords`). */
	readonly options: readonly string[];
	readonly stretches: readonly Stretch[];
	readonly freezes: readonly Freeze[];
}

type Check = (x: unknown) => boolean;

const text =
	(shape: RegExp): Check =>
	(x) =>
		typeof x === 'string' && shape.test(x);
const oneOf =
	(words: readonly string[]): Check =>
	(x) =>
		typeof x === 'string' && words.includes(x);
const number =
	(most: number): Check =>
	(x) =>
		typeof x === 'number' && x >= 0 && x <= most;
const whole =
	(most: number, least = 0): Check =>
	(x) =>
		Number.isInteger(x) && (x as number) >= least && (x as number) <= most;
const or =
	(other: unknown, check: Check): Check =>
	(x) =>
		x === other || check(x);
const listOf =
	(check: Check, most: number, least = 0): Check =>
	(x) =>
		Array.isArray(x) && x.length >= least && x.length <= most && x.every(check);
const isRecord = (x: unknown): x is Record<string, unknown> =>
	typeof x === 'object' && x !== null && !Array.isArray(x);
/** Exactly these fields, each as its check says; `later` ones came after the first parts were kept, and may be missing. */
const record =
	<T>(
		fields: { readonly [K in keyof Required<T>]: Check },
		later: readonly (keyof T)[] = []
	): Check =>
	(x) => {
		if (!isRecord(x)) return false;
		const names = Object.keys(fields);
		return (
			Object.keys(x).every((k) => names.includes(k)) &&
			names.every((k) =>
				Object.hasOwn(x, k) ? fields[k as keyof T](x[k]) : later.includes(k as keyof T)
			)
		);
	};

const near: Check = (x) =>
	isRecord(x) &&
	Object.entries(x).every(([k, n]) => (KINDS as readonly string[]).includes(k) && whole(999, 1)(n));
const DAY = /^\d{4}-\d{2}-\d{2}$/;
/** A link word and its value: a plain number, or one word. An address is neither; the unlock's `dev` is never one. */
const OPTION = /^(?!dev=)[a-zA-Z0-9]{1,24}=(-?\d{1,10}(\.\d{1,4})?|[a-zA-Z][a-zA-Z0-9]{0,23})$/;
const OPTIONS_MOST = 40;
const EVENTS_MOST = 10;
const ms = number(1e6);
const measured = or('unknown', ms);

const isSupply = record<SupplyAt>({ seed: whole(2 ** 32 - 1), draw: whole(9999) });
const look = {
	supply: or(null, isSupply),
	place: oneOf(PLACES),
	wave: or(null, whole(9999)),
	players: whole(99),
	near,
	shown: whole(999)
};
const isStretch = record<Stretch>(
	{
		...look,
		clock: number(1e6),
		seconds: number(3600),
		frames: whole(1e6),
		p5: ms,
		p50: ms,
		p95: ms,
		p99: ms,
		worst: ms,
		missed: whole(1e6),
		slowRun: whole(1e6),
		dropped: whole(1e6),
		cpu: measured,
		step: measured,
		render: measured,
		gpu: measured,
		bodies: listOf(oneOf(BODIES), BODIES.length),
		drawn: text(/^\d{1,5}x\d{1,5}$/),
		fell: or(null, whole(9999)),
		chip: number(1000)
	},
	['supply', 'chip']
);
const isLoad = record<Load>({
	from: oneOf(LOADED_FROM),
	place: oneOf(PLACES),
	ms: measured
});
const isFreeze = record<Freeze>(
	{
		...look,
		ms,
		clock: number(1e6),
		body: oneOf(BODIES),
		since: number(1e6),
		after: listOf(text(/^[a-zA-Z]{1,24}$/), EVENTS_MOST)
	},
	['supply']
);
const checkPart = record<TimingsPart>(
	{
		v: (x) => x === 1,
		id: text(/^[0-9a-f]{12}$/),
		part: whole(999),
		day: (x) => isDay(x),
		build: text(/^[\w#.-]{1,40}$/),
		device: oneOf(['phone', 'pc']),
		browser: text(
			/^(unknown|(Chrome|Edge|Firefox|Safari|Samsung|Opera) \d{1,4} on (Android|iOS|Windows|macOS|Linux|ChromeOS))$/
		),
		chip: text(/^(?!.*\/\/)[\w .,:()/+-]{1,120}$/),
		screen: text(/^\d{1,5}x\d{1,5} at \d{1,2}(\.\d{1,2})?$/),
		seed: or(null, whole(2 ** 32)),
		firstFrame: measured,
		loads: listOf(isLoad, TIMINGS.loads),
		options: listOf(text(OPTION), OPTIONS_MOST),
		stretches: listOf(isStretch, TIMINGS.stretches, 1),
		freezes: listOf(isFreeze, TIMINGS.freezes)
	},
	['loads']
);

export const isDay = (x: unknown): x is string =>
	typeof x === 'string' && DAY.test(x) && !Number.isNaN(Date.parse(x));

/** Whether `x` is a part and nothing more. */
export function isPart(x: unknown): x is TimingsPart {
	return checkPart(x);
}

/** The core events a freeze may name, at most as many as a part holds. */
export const eventNames = (events: Iterable<string>): string[] => [...events].slice(0, EVENTS_MOST);

/**
 * The link words in a capture's options line (ui/captureOptions, which copies
 * nothing typed), one each. A value a part may not hold is said to be hidden.
 */
export function optionWords(line: string): string[] {
	const words = new Set<string>();
	for (const [, name, value] of line.matchAll(/([a-zA-Z0-9]+)=(\(not shown\)|[^\s&,;)]+)/g)) {
		const said = `${name}=${value}`;
		const word = OPTION.test(said) ? said : `${name}=hidden`;
		if (OPTION.test(word)) words.add(word);
	}
	return [...words].slice(0, OPTIONS_MOST);
}

/** Link words that hold a seed: a link's own, but a shared world may have been made from it. */
export const SEED_WORDS: readonly string[] = ['cityseed', 'supplyseed', 'supplydraw'];

/** The options a session in a shared world may name: no seed, which could say which world it is. */
export function sharedOptions(options: readonly string[]): readonly string[] {
	return options.filter((o) => !SEED_WORDS.includes(o.split('=')[0]!));
}

const BROWSERS: readonly (readonly [string, RegExp])[] = [
	['Edge', /Edg(?:A|iOS)?\/(\d{1,4})/],
	['Opera', /OPR\/(\d{1,4})/],
	['Samsung', /SamsungBrowser\/(\d{1,4})/],
	['Firefox', /(?:Firefox|FxiOS)\/(\d{1,4})/],
	['Chrome', /(?:Chrome|CriOS)\/(\d{1,4})/],
	['Safari', /Version\/(\d{1,4}).*Safari/]
];
const SYSTEMS: readonly (readonly [string, RegExp])[] = [
	['Android', /Android/],
	['iOS', /iPhone|iPad|iPod/],
	['Windows', /Windows/],
	['ChromeOS', /CrOS/],
	['macOS', /Mac OS X/],
	['Linux', /Linux/]
];

/** `Chrome 143 on Android`, from the browser's own long line. */
export function browserName(userAgent: string): string {
	const system = SYSTEMS.find(([, shape]) => shape.test(userAgent))?.[0];
	for (const [name, shape] of BROWSERS) {
		const version = shape.exec(userAgent)?.[1];
		if (version && system) return `${name} ${version} on ${system}`;
	}
	return 'unknown';
}

/** The graphics chip's name, cut to the characters a part may hold. */
export function chipName(renderer: string): string {
	const name = renderer
		.replace(/[^\w .,:()/+-]+/g, ' ')
		.replace(/\/{2,}/g, ' ')
		.trim()
		.slice(0, 120);
	return name || 'unknown';
}

/** A wait's length, ms (the first frame's, a place's): unknown if the page was in the background during it, or it is past belief. */
export function firstFrameOf(ms: number | null, hidden: boolean): Measured {
	return hidden || !measured(ms) ? 'unknown' : (ms as number);
}

/** The day on the device's own calendar. */
export function dayOf(at: Date): string {
	const two = (n: number) => String(n).padStart(2, '0');
	return `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())}`;
}
