import { keyOf, padOf } from '../../core/input/bindings';
import type { InputDevice } from '../../core/input/intent';
import { miaPhase } from '../../core/death/death';

/**
 * The death screen (#441), as David chose it on #460 (B): the killing blow
 * plays in slow motion, the frame freezes and drains to an inked sepia comic
 * panel (render/inkPanel.ts) inside a black panel border, and MIA lands as a
 * red stencil rubber stamp. Then a caption box asks for the press to go again.
 * Nothing new is shown: no bars, no stats (David).
 *
 * The stencil letters are this game's own, drawn here as SVG so a phone
 * without a stencil font shows them the same: square military block capitals,
 * each cut by the bridges a stencil plate needs. The look is in ../theme.css,
 * the layout in src/style.css.
 *
 * A tap or click on it retries, as the Use key and the pad's A or Start do (main.ts).
 *
 * Once the frame is a panel, the green phosphor HUD goes (#1286): the body
 * carries `mia-screen` and src/style.css hides every instrument, mark and
 * button under it. On touch the body also carries `mia-touch`, and MENU stays,
 * restyled as one of the panel's captions (ui/theme.css): with no keyboard it is
 * the only way to the menu; the tap on the panel is the restart.
 */

export function miaPrompt(device: InputDevice): string {
	if (device === 'touch') return 'Tap to try again';
	return device === 'gamepad'
		? `Press ${padOf('replay')} to try again`
		: `Press ${keyOf('replay')} to try again`;
}

/** What a player who is down in a world of several waits on (#3032). */
export interface MiaWait {
	/** The wave the world was lost at, once everybody is down; else null. */
	readonly lostAt: number | null;
	/** ...and the score they made together (#4494). */
	readonly score?: string;
	/** The name of whom they watch; null under the stamp. */
	readonly watching: string | null;
	/** There is another to watch: a press goes to them. */
	readonly many: boolean;
	/** The wave is cleared, or nobody is left up to clear it (#3648): they are next through the doors. */
	readonly cleared: boolean;
}

/** The caption while a player waits to come back, or once the world is lost (#3032). */
export function miaWaitLine(
	{ lostAt, score, watching, many, cleared }: MiaWait,
	device: InputDevice
): string {
	if (lostAt !== null) return `World lost at wave ${lostAt}${score ? ` · ${score}` : ''}`;
	if (watching === null) return cleared ? 'Coming back in' : 'Back in when the wave is cleared';
	const press =
		device === 'touch' ? 'tap' : device === 'gamepad' ? padOf('replay') : keyOf('replay');
	return [
		`Watching ${watching}`,
		cleared ? 'coming back in' : 'back in when the wave is cleared',
		...(many ? [`${press} for the next`] : [])
	].join(' · ');
}

/**
 * Whether the MIA screen covers the HUD (#1286): from the freeze to the
 * comic panel on, not during the killing blow's slow motion.
 */
export function miaScreenShown(phase: ReturnType<typeof miaPhase>): boolean {
	return phase === 'panel' || phase === 'stamped';
}

/**
 * M, I and A on a 100-high grid, 12 apart. M's V stands free of its stems,
 * A's legs part at the apex and its bar floats between them.
 */
export const STENCIL_MIA = [
	// M
	'M0 0h20v100H0z',
	'M22 0h15l3 22 3-22h15L48 84H32z',
	'M60 0h20v100H60z',
	// I
	'M92 0h22v100H92z',
	// A
	'M126 100h19l19-100h-12z',
	'M206 100h-19L168 0h12z',
	'M155 62h22v12h-22z'
] as const;

const SVG = 'http://www.w3.org/2000/svg';

/** The stamp: the stencil letters, worn as a rubber stamp is (an SVG filter). */
function stampSvg(id: string): SVGSVGElement {
	const svg = document.createElementNS(SVG, 'svg');
	svg.setAttribute('viewBox', '-6 -6 218 112');
	svg.setAttribute('aria-hidden', 'true');
	svg.setAttribute('class', 'letters');
	const filter = document.createElementNS(SVG, 'filter');
	filter.id = id;
	filter.setAttribute('x', '-5%');
	filter.setAttribute('y', '-5%');
	filter.setAttribute('width', '110%');
	filter.setAttribute('height', '110%');
	// Speckles where the ink missed the paper: noise, thresholded, cut out.
	filter.innerHTML =
		'<feTurbulence type="fractalNoise" baseFrequency="0.3" numOctaves="2" seed="7" result="n"/>' +
		'<feColorMatrix in="n" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -14 10" result="holes"/>' +
		'<feComposite in="SourceGraphic" in2="holes" operator="in"/>';
	const defs = document.createElementNS(SVG, 'defs');
	defs.append(filter);
	const glyphs = document.createElementNS(SVG, 'g');
	glyphs.setAttribute('filter', `url(#${id})`);
	glyphs.setAttribute('fill', 'currentColor');
	for (const d of STENCIL_MIA) {
		const path = document.createElementNS(SVG, 'path');
		path.setAttribute('d', d);
		glyphs.append(path);
	}
	svg.append(defs, glyphs);
	return svg;
}

export function createMia(parent: HTMLElement, onRetry: () => void, onOpen?: () => void) {
	const screen = document.createElement('div');
	screen.id = 'mia';
	const panel = document.createElement('div');
	panel.className = 'panel';
	const stamp = document.createElement('p');
	stamp.className = 'stamp';
	stamp.setAttribute('role', 'img');
	stamp.setAttribute('aria-label', 'MIA');
	stamp.append(stampSvg('mia-worn'));
	const prompt = document.createElement('p');
	prompt.className = 'prompt';
	prompt.setAttribute('role', 'status');
	screen.append(panel, stamp, prompt);
	parent.append(screen);
	let state = '';
	let ready = false;
	screen.addEventListener('click', () => {
		if (ready) onRetry();
	});
	return {
		/**
		 * `ms` since the killing blow, null while the run goes on; `canRetry`
		 * once a press goes again. In a world of several (#3032) `wait` says what
		 * they wait on instead, and with a teammate to watch the panel is lifted
		 * off the picture: only the caption stays, and the press is the next one's.
		 */
		update(ms: number | null, device: InputDevice, canRetry: boolean, wait: MiaWait | null = null) {
			const phase = miaPhase(ms);
			const watching = phase !== null && !!wait && wait.watching !== null;
			ready = ms !== null && (watching ? wait.many : canRetry);
			const text = wait
				? phase === 'stamped'
					? miaWaitLine(wait, device)
					: ''
				: ready
					? miaPrompt(device)
					: '';
			const next = `${phase ?? ''}|${watching}|${text}|${device}`;
			if (next === state) return;
			state = next;
			// On foot the canvas holds the pointer lock (#3757): release it so MIA and Menu can be clicked.
			if (phase !== null) {
				if (onOpen) onOpen();
				else if (document.pointerLockElement) document.exitPointerLock?.();
			}
			screen.classList.toggle('on', phase !== null);
			screen.classList.toggle('panel', !watching && (phase === 'panel' || phase === 'stamped'));
			screen.classList.toggle('stamped', !watching && phase === 'stamped');
			screen.classList.toggle('watching', watching);
			document.body.classList.toggle('mia', phase !== null);
			const shown = miaScreenShown(phase);
			document.body.classList.toggle('mia-screen', shown);
			document.body.classList.toggle('mia-touch', shown && device === 'touch');
			if (prompt.textContent !== text) prompt.textContent = text;
		}
	};
}
