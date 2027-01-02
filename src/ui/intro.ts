import { introEnabled, type IntroPhase } from '../core/intro/launch';
import { MULTIPLAYER_OFFLINE } from '../core/net/host';
import { createMarker, type Marker, type MarkerLayer, type Way } from './marker';
import type { InputDevice } from '../core/input/intent';
import type { TouchScheme } from '../core/input/touch';

/** A side panel on the title (#4496) whose controls share the title's selection marker. */
export interface IntroPanel {
	/** True while the panel is visible. */
	readonly open: boolean;
	/** True while the panel covers the title (e.g. a phone held upright), hiding the buttons behind it. */
	readonly covers?: boolean;
	/** The panel's own rows while open; empty when closed. */
	rows(): readonly (readonly HTMLElement[])[];
	/** Closes the panel (called on B/Esc while open, and when launching or joining). */
	close(restoreFocus?: boolean): void;
	/** Called when arrow or pad navigation moves selection in the title layer. */
	moved?(to: HTMLElement, way: Way, from: HTMLElement | null): void;
}

/**
 * Beat 1's screen: dark, a title, a progress line while the models load, and two
 * ways to play (#4495): the campaign button, which launches, and the multiplayer
 * servers under it (./mp/titleJoin). The press is a real user gesture (key or
 * click), so `onLaunch` runs inside it and can start the music. A gamepad's press
 * is not one to a browser, so music may wait for the next click or key.
 */
export interface IntroOverlay {
	/** What is selected on the title, and in the windows over it (#4495). */
	readonly marker: Marker;
	/** Connects a side panel on the title (#4496); returns its detach. */
	attachPanel(panel: IntroPanel): () => void;
	/** Load progress, 0..1. Never moves backward. */
	progress(fraction: number): void;
	/** The models did not load: say so where the prompt would be. */
	fail(message: string): void;
	/** The models are in: the campaign can be launched. */
	ready(): void;
	/** The server list's code did not come: say multiplayer is offline, not looking for ever (#4495). */
	noServers(): void;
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
	/** Says why the last join came to nothing, under the campaign button (#3344). */
	say(message: string): void;
	/**
	 * Reflects the intro phase on <body data-intro>, which hides the HUD until
	 * flight, and gives the steering hint for the device in use.
	 */
	update(phase: IntroPhase, device: InputDevice): void;
}

/**
 * The one line a touch player needs to fly (#76): no tutorial wall. The buttons
 * say the rest, and the marker shows what a key or a pad would press (#4495).
 */
export function flyHint(device: InputDevice, scheme: TouchScheme = 'drag'): string {
	if (device !== 'touch') return '';
	return scheme === 'tilt' ? 'Tilt to steer' : 'Drag to steer';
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
	const campaign = root.querySelector<HTMLElement>('#campaign')!;
	// A phone has no keys or pad to move a marker with until one is pressed.
	const marker = createMarker(document, device !== 'touch');
	let panel: IntroPanel | null = null;
	const visible = (el: HTMLElement) => {
		for (let at: HTMLElement | null = el; at && at !== root; at = at.parentElement)
			if (at.hidden) return false;
		return typeof getComputedStyle !== 'function' || getComputedStyle(el).visibility !== 'hidden';
	};
	const layer: MarkerLayer = {
		scope: root,
		rows: () => {
			if (panel?.open && panel.covers) return panel.rows();
			const own = [...root.querySelectorAll('button')]
				.filter((b) => !b.disabled && visible(b) && !b.closest('#title-scores'))
				.map((b) => [b]);
			return panel?.open ? [...own, ...panel.rows()] : own;
		},
		get back() {
			return panel?.open
				? () => {
						panel?.close();
					}
				: undefined;
		},
		moved(to, way, from) {
			panel?.moved?.(to, way, from);
		}
	};
	let closeLayer = marker.open(layer, campaign);
	let shown = 0;
	let armed = false;
	let pressed = false;
	let dismissed = false;
	let phase: IntroPhase = 'title';
	let inUse = device;
	/** What went wrong, said on a line of its own; '' until something has (#2512). */
	let said = '';
	const offer = () => {
		prompt.textContent = [said, flyHint(inUse, scheme())].filter(Boolean).join('\n');
	};
	document.body.dataset['intro'] = phase;

	function launch() {
		if (!armed) return;
		armed = false;
		pressed = true;
		panel?.close(false);
		closeLayer();
		onLaunch();
	}
	campaign.addEventListener('click', launch);

	return {
		marker,
		attachPanel(next) {
			panel = next;
			return () => {
				if (panel === next) panel = null;
			};
		},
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
			campaign.setAttribute('aria-disabled', 'false');
		},
		noServers() {
			root.querySelector('.mp-row-label')!.textContent = MULTIPLAYER_OFFLINE;
			root.querySelector<HTMLElement>('.mp-spinner')!.hidden = true;
		},
		pollPads(pads) {
			marker.poll(pads);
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
			panel?.close(false);
			closeLayer();
			phase = 'flight';
			document.body.dataset['intro'] = 'flight';
			root.classList.add('gone');
			root.toggleAttribute('inert', true);
			root.setAttribute('aria-hidden', 'true');
		},
		restore(message) {
			if (!dismissed) return;
			dismissed = false;
			said = message;
			this.update('title', inUse);
			offer();
			armed = true;
			closeLayer = marker.open(layer, campaign);
		},
		say(message) {
			said = message;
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
