/**
 * What David's devices send Mach (#3864): one **part** of a session, about ten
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
	stretchS: 30,
	/** Stretches in one part: ten minutes. */
	stretches: 20,
	/** The worst freezes a part names. */
	freezes: 10,
	/** A frame this long is a freeze: two vsyncs missed. */
	freezeMs: VSYNC_MS * 2.5,
	/** A foe this close (m) counts as near. */
	nearM: 150,
	/** A building falling this close (m) is noted. */
	fallM: 400,
	/** A part's most bytes, as JSON. */
	bytes: 16_384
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

/** What is being played, looked at about once a second. */
export interface PlayLook {
	readonly place: Place;
	readonly body: Body;
	/** 1 is the first; null with no waves. */
	readonly wave: number | null;
	readonly players: number;
	readonly near: Near;
}

export interface Stretch {
	/** The run's clock as it began, s. */
	readonly clock: number;
	/** Seconds of play in it, paused and hidden time left out. */
	readonly seconds: number;
	readonly frames: number;
	/** Frame interval, ms, to 0.1 and rounded up. */
	readonly p50: number;
	readonly p95: number;
	readonly p99: number;
	readonly worst: number;
	/** Whole 60 Hz vsyncs missed, and the most frames in a row that missed one. */
	readonly missed: number;
	readonly slowRun: number;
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
	/** How near the nearest building that fell was, m; null when none did. */
	readonly fell: number | null;
}

export interface Freeze extends PlayLook {
	readonly ms: number;
	/** The run's clock at the frame that ran long, s. */
	readonly clock: number;
	/** The core events of that frame (`RunStep` field names). */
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
	/** CSS pixels, their ratio, and the size drawn. */
	readonly screen: string;
	/** Link words that differ from the default (`optionWords`). */
	readonly options: readonly string[];
	readonly stretches: readonly Stretch[];
	readonly freezes: readonly Freeze[];
}

export const isDay = (x: unknown): x is string => typeof x === 'string' && x === '';

/** Whether `x` is a part and nothing more. */
export function isPart(x: unknown): x is TimingsPart {
	return x === null;
}

/** The link words in a capture's options line (ui/captureOptions), one each. */
export function optionWords(line: string): string[] {
	return line === '' ? [''] : [];
}

/** `Chrome 143 on Android`, from the browser's own long line. */
export function browserName(userAgent: string): string {
	return userAgent.slice(0, 0);
}

/** The graphics chip's name, cut to the characters a part may hold. */
export function chipName(renderer: string): string {
	return renderer.slice(0, 0);
}

/** The day on the device's own calendar. */
export function dayOf(at: Date): string {
	return at.getTime() === 0 ? '' : '-';
}
