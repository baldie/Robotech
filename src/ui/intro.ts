import { introEnabled, type IntroPhase } from '../core/intro/launch';
import { createPadReplay } from './hud/replay';
import { createMarker, type Marker } from './marker';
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
	/** What is selected on the title, and in the windows over it (#4495). */
	readonly marker: Marker;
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
	/** Triggers a normal single-player launch programmatically (e.g. from the join dialog). */
	launch(): void;
	/** Dismisses the title without launching single player (e.g. joining a multiplayer world). */
	dismiss(): void;
	/** Undoes `dismiss` when the joined world could not load (#2512): the title again, armed, saying why. */
	restore(message: string): void;
	/** Says why the last join came to nothing, ahead of the launch prompt (#3344). */
	say(message: string): void;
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

/** Stub: the tests come first (#4495). */
export function flyHint(_device: InputDevice, _scheme: TouchScheme = 'drag'): string {
	return 'stub';
}

/** index.html's prompt until the models are in; ready() and fail() overwrite it (#115). */
export const LOADING_PROMPT = 'Loading…';
/** The bundle never ran, or threw before it could say why. Mirrored in index.html. */
export const LOAD_FAILED = 'The game could not load. Reload to retry.';
/** No WebGL: reloading will not help, another browser might. */
export const NO_WEBGL = 'This browser cannot draw 3D (WebGL). Try another browser.';
/** index.html's <noscript> line. */
export const NO_SCRIPT = 'Turn on JavaScript to fly.';

/**
 * A run with no title takes down one the page left up (#3302). index.html's own script
 * clears it before the first paint; if the two ever disagree, nothing else would, and the
 * title would hide the world for good.
 */
export function clearLeftoverTitle(page: Document): void {
	page.querySelector('#intro')?.remove();
	page.body.removeAttribute('data-intro');
}

/**
 * The other way round (#3304): the page put its title away and the run would open on
 * one. There is no title to launch from, so the run starts as `?intro=0` does.
 */
export function titleSearch(search: string, page: Pick<Document, 'querySelector'>): string {
	if (!introEnabled(search) || page.querySelector('#intro')) return search;
	const params = new URLSearchParams(search);
	params.set('intro', '0');
	return `?${params.toString()}`;
}

/** Adopts index.html's title (#104): it is the first paint, before this bundle runs. */
export function createIntroOverlay(
	onLaunch: () => void,
	device: InputDevice = 'mouse',
	scheme: () => TouchScheme = () => 'drag'
): IntroOverlay {
	const root = document.querySelector<HTMLElement>('#intro')!;
	const bar = root.querySelector<HTMLElement>('.intro-progress')!;
	const fill = bar.firstElementChild as HTMLElement;
	const prompt = root.querySelector<HTMLElement>('.intro-prompt')!;
	const pad = createPadReplay(PAD.launch);
	const events = new AbortController();
	let shown = 0;
	let armed = false;
	let pressed = false;
	let dismissed = false;
	let phase: IntroPhase = 'title';
	let inUse = device;
	/** What went wrong, said ahead of the launch prompt; '' until something has (#2512). */
	let said = '';
	const offer = () => {
		prompt.textContent = `${said}${launchPrompt(inUse, scheme())}`;
	};
	document.body.dataset['intro'] = phase;

	function launch() {
		if (!armed) return;
		armed = false;
		pressed = true;
		events.abort();
		onLaunch();
	}
	// eslint-disable-next-line robotech/input-through-presses -- the title card's launch key, before any run exists
	window.addEventListener(
		'keydown',
		(event) => {
			const target = event.target as HTMLElement | null;
			if (
				dismissed ||
				event.repeat ||
				target?.closest('button, a, input, select, dialog') ||
				document.querySelector('dialog[open]')
			)
				return;
			if (!(KEYS.launch as readonly string[]).includes(event.code)) return;
			event.preventDefault();
			launch();
		},
		{ signal: events.signal }
	);
	root.addEventListener(
		'click',
		(event) => {
			const target = event.target as HTMLElement | null;
			if (target?.closest('.mp-row, button, a, input, select, dialog')) return;
			launch();
		},
		{ signal: events.signal }
	);

	return {
		marker: createMarker(document, true),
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
			offer();
			armed = true;
		},
		pollPads(pads) {
			// Polled first, dialog or not, so a button held as it closes is not a fresh press (#2509).
			if (pad.pressed(pads) && !document.querySelector('dialog[open]')) launch();
		},
		consume() {
			const was = pressed;
			pressed = false;
			return was;
		},
		launch,
		dismiss() {
			dismissed = true;
			armed = false;
			phase = 'flight';
			document.body.dataset['intro'] = 'flight';
			root.classList.add('gone');
			root.toggleAttribute('inert', true);
			root.setAttribute('aria-hidden', 'true');
		},
		restore(message) {
			if (!dismissed) return;
			dismissed = false;
			said = `${message}\n`;
			this.update('title', inUse);
			offer();
			armed = true;
		},
		say(message) {
			said = `${message}\n`;
			if (armed) offer();
		},
		update(next, device) {
			if (dismissed) return;
			const changed = device !== inUse;
			inUse = device;
			if (armed && changed) offer();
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
