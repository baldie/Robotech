/**
 * The intruder's star glint (#268): the anime "kira" of an enemy's canopy
 * catching light, once per run, at first contact. Engine-free: the rules for
 * when it fires and the shape of its 300 ms; render/mission draws it.
 *
 * Options > Experimental > Enemy glint (`?glint=on`, the debug word).
 */

/** Off by default: on only with the Options toggle or `?glint=on`. */
export function pickGlint(search: string): boolean {
	const raw = new URLSearchParams(search).get('glint')?.trim().toLowerCase();
	return raw === 'on' || raw === '1' || raw === 'true';
}

/** How long the glint lasts, ms. */
export const GLINT_MS = 300;
/** Its biggest size on screen, px across. The first held step is half of it. */
export const GLINT_PEAK_PX = 140;
/** The least it may ever be while it is up, px (the motes' `minPixels` rule). */
export const GLINT_MIN_PX = 48;
/** Its turn over the 300 ms, radians (15 degrees). */
export const GLINT_TURN = (15 * Math.PI) / 180;

/** Held steps, as cel animation: [until ms, share of the peak size]. */
const STEPS: readonly (readonly [number, number])[] = [
	[90, 0.5],
	[170, 1],
	[230, 0.65],
	[270, 0.35]
];

/** Size share (0 to 1 of the peak) and turn at `ageMs`; null once it is over. */
export function glintLook(
	ageMs: number
): { readonly scale: number; readonly angle: number } | null {
	if (ageMs < 0 || ageMs >= GLINT_MS) return null;
	const step = STEPS.find(([until]) => ageMs < until);
	return { scale: step ? step[1] : 0.15, angle: (ageMs / GLINT_MS) * GLINT_TURN };
}

/** One run's glint: waiting for first contact, waiting to be seen, or running. */
export interface GlintState {
	/** The run is still in free flight: the edge to contact has not come. */
	readonly armed: boolean;
	/** Contact came but the intruder was not in view yet. */
	readonly pending: boolean;
	/** ms since it fired; null when it is not showing. */
	readonly age: number | null;
}

export const GLINT_START: GlintState = { armed: false, pending: false, age: null };

export interface GlintInput {
	/** The mission phase now (core/mission/sequencer `Phase`). */
	readonly phase: string;
	/** The intruder is drawn, on screen, and in front of the camera. */
	readonly visible: boolean;
	readonly dtMs: number;
}

/**
 * Advances the glint one frame. It fires once per run: free flight arms it,
 * contact starts it when the intruder is in view, else it waits for the first
 * frame in view within contact and is skipped when contact ends. A restart is
 * a new run (the mission returns to free flight), so it arms again.
 */
export function stepGlint(
	state: GlintState,
	{ phase, visible, dtMs }: GlintInput
): { readonly state: GlintState; readonly fire: boolean } {
	let { armed, pending, age } = state;
	if (age !== null) age = age + dtMs >= GLINT_MS ? null : age + dtMs;
	if (phase === 'free-flight') {
		// Back in free flight (a restart): this is a new run.
		return { state: { armed: true, pending: false, age: null }, fire: false };
	}
	if (phase === 'contact' && armed) {
		armed = false;
		pending = true;
	}
	if (phase !== 'contact') pending = false;
	let fire = false;
	if (pending && visible) {
		pending = false;
		fire = true;
		age = 0;
	}
	return { state: { armed, pending, age }, fire };
}
