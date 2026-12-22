/**
 * Signals still running (#2406): Macross City's traffic signals still cycle
 * red, amber and green for streets nobody drives, a machine left running that
 * tells you who just left. Knock one over and its lamp blinks amber; pop the
 * block's transformer (core/city/blackout, #1055) and it dies with the lamps.
 *
 * Engine-free and stateless: a signal's aspect at any moment is a function of
 * the breakables' clock (the fixed step's, as the hazards and the blackout
 * read it), where it stands, when it fell (core/city/breakables) and when its
 * block lost power (`Blackout.cutAt`). render/city/breakablesView only reads
 * it, into the props' per-instance char channel (`SIGNAL_CHAR`), and the prop
 * shader colours the signal's lens by it: no mesh, no draw call of its own.
 * Nothing here changes the game: it only looks.
 *
 * The numbers and colours are colour-lighting and pacing guesses (#2406),
 * logged in Taste.md.
 */
import type { Placement } from './dressing';

export type Aspect = 'red' | 'amber' | 'green' | 'off';

export const SIGNALS = {
	/** Green, then amber, for one direction; the other is red all that time, then its turn. */
	greenMs: 9000,
	amberMs: 2500,
	/**
	 * A green wave (m/s, about 50 km/h): each crossing's cycle starts this much
	 * later the further along its street it stands, so from the air the lights
	 * run down the streets in steps rather than the whole city switching at once.
	 */
	waveMps: 14,
	/** A fallen signal's amber blinks at 1 Hz: on this long, off this long. */
	blinkMs: 500,
	/**
	 * A signal in a blacked-out block goes dark as the lamps do, one lamp's
	 * step (`BLACKOUT.stepMs`) for every this many metres from the pole.
	 */
	lampSpacingM: 12,
	/** The lens colours, lit: a Japanese signal's go is a blue-green (a hidden nod). */
	red: [1.0, 0.16, 0.12],
	amber: [1.0, 0.64, 0.08],
	green: [0.12, 0.92, 0.72]
} as const;

/** The whole cycle: each direction's green and amber in turn. */
const CYCLE_MS = 2 * (SIGNALS.greenMs + SIGNALS.amberMs);

/**
 * An aspect in the props' char channel (render/city/propShader): -1 is the
 * street lamps' "out" (#1055), so a dark signal's lens goes dull as a dead
 * lamp's does; the lit aspects below it.
 */
export const SIGNAL_CHAR: Readonly<Record<Aspect, number>> = {
	off: -1,
	red: -2,
	amber: -3,
	green: -4
};

const SIGNAL_ITEMS: ReadonlySet<string> = new Set(['megaprops/signal', 'lights/signal']);

/** Whether an item is a traffic signal (core/city/streetProps `signal`, either kit). */
export const isSignal = (item: string): boolean => SIGNAL_ITEMS.has(item);

/**
 * Whether a signal's lens faces along x. The kits' lenses face their +z
 * (core/city/dressing turns them a quarter from the layout's arm), so a yaw
 * near pi/2 or 3pi/2 faces along x, for the traffic running along x.
 */
export const facesAlongX = (yaw: number): boolean => Math.abs(Math.sin(yaw)) > 0.5;

const mod = (a: number, n: number) => ((a % n) + n) % n;

/**
 * A running signal's aspect at `now` (ms): the traffic along x gets green and
 * amber while the cross street waits on red, then the other way. Each crossing
 * starts its cycle `waveMps` later along the street its lens faces.
 */
export function cycleAspect(p: Pick<Placement, 'x' | 'z' | 'yaw'>, now: number): Aspect {
	const alongX = facesAlongX(p.yaw);
	const along = alongX ? p.x : p.z;
	const half = SIGNALS.greenMs + SIGNALS.amberMs;
	const t = mod(now - (along / SIGNALS.waveMps) * 1000 + (alongX ? 0 : half), CYCLE_MS);
	if (t < SIGNALS.greenMs) return 'green';
	if (t < half) return 'amber';
	return 'red';
}

/**
 * A signal's aspect at `now` (ms of the breakables' clock): dark from
 * `darkAt` (its block's power cut), else blinking amber from `downAt` (when it
 * began to fall), else running.
 */
export function signalAspect(
	p: Pick<Placement, 'x' | 'z' | 'yaw'>,
	now: number,
	{ downAt, darkAt }: { downAt?: number | undefined; darkAt?: number | undefined } = {}
): Aspect {
	if (darkAt !== undefined && now >= darkAt) return 'off';
	if (downAt !== undefined && now >= downAt)
		return Math.floor((now - downAt) / SIGNALS.blinkMs) % 2 === 0 ? 'amber' : 'off';
	return cycleAspect(p, now);
}

/** `?signals=on` (#2406, the Options toggle): `view`. Off by default, today's still red lenses. */
export function pickSignalsRunning(search: string): boolean {
	const raw = new URLSearchParams(search).get('signals')?.trim().toLowerCase();
	return raw === 'on' || raw === '1' || raw === 'true';
}
