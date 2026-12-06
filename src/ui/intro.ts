import type { IntroPhase } from '../core/intro/launch';
import { createPadReplay } from './hud/replay';
import { KEYS, keyOf, PAD, padOf } from '../core/input/bindings';
import type { InputDevice } from '../core/input/intent';
import type { TouchScheme } from '../core/input/touch';

/**
 * Beat 1's screen (spec, "Settled after the builder check"): dark, a title, a
 * progress line while the models load, then one launch press. The press is a
 * real user gesture (key or click), so `onLaunch` runs inside it and can start
 * the music. A gamepad's A or Start also launches, but browsers do not count
 * gamepad input as a gesture, so music may wait for the next click or key.
 */
export interface IntroOverlay {
	/** Load progress, 0..1. Never moves backward. */
	progress(fraction: number): void;
	/** The models did not load: say so where the prompt would be. */
	fail(message: string): void;
	/** The models are in: offer the launch press. */
	ready(): void;
	/** Polled every frame with the gamepads, so a held button is not a fresh press. */
	pollPads(pads: readonly (Gamepad | null)[]): void;
	/** True once per launch press, for the next simulation step. */
	consume(): boolean;
	/**
	 * Reflects the intro phase on <body data-intro>, which hides the HUD until
	 * flight, and names the launch input for the device in use.
	 */
	update(phase: IntroPhase, device: InputDevice): void;
}

/**
 * The launch prompt names only what works on the device in use. A touch player
 * gets the one line they need to fly as well (#76): no tutorial wall.
 */
export function launchPrompt(device: InputDevice, scheme: TouchScheme = 'drag'): string {
	if (device === 'gamepad') return `Press ${padOf('launch')} to launch`;
	if (device === 'touch') return `Tap to launch · ${scheme} to steer`;
	return `Click or press ${keyOf('launch')} to launch`;
}

/** The prompt until the models are in; ready() and fail() overwrite it (#115). */
export const LOADING_PROMPT = 'Loading…';
/** The bundle never ran, or threw before it could say why. Mirrored in index.html. */
export const LOAD_FAILED = 'The game could not load. Reload to retry.';
/** No WebGL: reloading will not help, another browser might. */
export const NO_WEBGL = 'This browser cannot draw 3D (WebGL). Try another browser.';
/** index.html's <noscript> line. */
export const NO_SCRIPT = 'Turn on JavaScript to fly.';

/**
 * The title's contents. index.html carries the same markup so the first paint
 * is the title, not the HUD (#104); index.test.ts holds the two together.
 */
export const INTRO_MARKUP = `
		<p class="intro-eyebrow">SDF-1 · Prometheus flight deck</p>
		<h1 id="intro-title">Robotech</h1>
		<p class="intro-sub">Veritech launch</p>
		<div class="intro-progress" role="progressbar" aria-label="Loading" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><div></div></div>
		<p class="intro-prompt" role="status" aria-live="polite">${LOADING_PROMPT}</p>`;

export function createIntroOverlay(
	parent: HTMLElement,
	onLaunch: () => void,
	device: InputDevice = 'mouse',
	scheme: () => TouchScheme = () => 'drag'
): IntroOverlay {
	// index.html ships the title so it is the first paint (#104); adopt it.
	const root = document.querySelector<HTMLElement>('#intro') ?? document.createElement('section');
	if (!root.isConnected) {
		root.id = 'intro';
		root.setAttribute('aria-labelledby', 'intro-title');
		root.innerHTML = INTRO_MARKUP;
		parent.append(root);
	}
	const bar = root.querySelector<HTMLElement>('.intro-progress')!;
	const fill = bar.firstElementChild as HTMLElement;
	const prompt = root.querySelector<HTMLElement>('.intro-prompt')!;
	const pad = createPadReplay(PAD.launch);
	const events = new AbortController();
	let shown = 0;
	let armed = false;
	let pressed = false;
	let phase: IntroPhase = 'title';
	let inUse = device;
	document.body.dataset['intro'] = phase;

	function launch() {
		if (!armed) return;
		armed = false;
		pressed = true;
		events.abort();
		onLaunch();
	}
	window.addEventListener(
		'keydown',
		(event) => {
			const target = event.target as HTMLElement | null;
			if (event.repeat || target?.closest('button, a, input, select')) return;
			if (!(KEYS.launch as readonly string[]).includes(event.code)) return;
			event.preventDefault();
			launch();
		},
		{ signal: events.signal }
	);
	root.addEventListener('click', launch, { signal: events.signal });

	return {
		progress(fraction) {
			const next = Math.max(shown, Math.min(1, fraction));
			if (next === shown) return;
			shown = next;
			fill.style.transform = `scaleX(${next.toFixed(3)})`;
			bar.setAttribute('aria-valuenow', String(Math.round(next * 100)));
		},
		fail(message) {
			bar.hidden = true;
			prompt.textContent = message;
		},
		ready() {
			// The inline fallback in index.html may have hidden it on a false alarm.
			bar.hidden = false;
			this.progress(1);
			root.classList.add('ready');
			prompt.textContent = launchPrompt(inUse, scheme());
			armed = true;
		},
		pollPads(pads) {
			if (pad.pressed(pads)) launch();
		},
		consume() {
			const was = pressed;
			pressed = false;
			return was;
		},
		update(next, device) {
			if (armed && device !== inUse) prompt.textContent = launchPrompt(device, scheme());
			inUse = device;
			if (next === phase) return;
			phase = next;
			document.body.dataset['intro'] = next;
			root.classList.toggle('gone', next !== 'title');
			// Faded out is not gone for a screen reader: take it out of the tree too.
			root.toggleAttribute('inert', next !== 'title');
			root.setAttribute('aria-hidden', String(next !== 'title'));
		}
	};
}
