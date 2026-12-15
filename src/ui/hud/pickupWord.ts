/**
 * The pickup word (#488, David): pick up protoculture and PROTOCULTURE pops up
 * near the middle of the screen, holds a beat, then shrinks and fades as it
 * flies into the meters, which flash as it lands. It says what you picked up
 * and where it went. Reusable: supplies can send their own word to their bar.
 *
 * The Cel cockpit look (Decisions/0011): amber capitals with an ink outline,
 * like the victory stamp, and motion on twos (stepped, never eased). About
 * 1.2 s in all. Under reduced motion it fades in and out where it is: no
 * flight, no flash. Never takes a touch. Standard; `?pickupword=off` turns it
 * off. The look is in src/ui/theme.css, the place in src/style.css.
 *
 * Every pickup announces itself this way (#840, David: "this will help
 * players know what it is they're getting"): protoculture, each supply into
 * the bar it fills, the repair kit and Minmei's disc onto their marks, or
 * where they are when the mark is not on screen.
 *
 * A supply left lying because its bar is full says so the same way (#868):
 * SHIELDS FULL, smaller, dimmer and shorter, faded where it is (`full`).
 */
import type { MaxGains } from '../../core/meters/gains';
import type { SupplyKind } from '../../core/meters/supplies';
import type { MeterKey } from './meterBars';

/** The timings, ms. A taste guess (ui). */
export const PICKUP_WORD = {
	/** From nothing to full size. */
	popMs: 120,
	/** Held still in the middle, to be read. */
	holdMs: 480,
	/** The flight to the bars: about seven drawings on twos. */
	flyMs: 600,
	/** Drawings in the flight. */
	flySteps: 7,
	/** Its size on landing, of its size in the middle. */
	landScale: 0.3,
	/** How long the bars flash once it lands. */
	pulseMs: 360,
	get totalMs() {
		return this.popMs + this.holdMs + this.flyMs;
	}
};

/**
 * Whether the word shows: on as standard, off for `?pickupword=off`, the kill
 * switch. It moves on twos only (David, card #505 A).
 */
export function pickPickupWord(search: string): boolean {
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	return new URLSearchParams(search).get('pickupword')?.trim().toLowerCase() !== 'off';
}

/**
 * Whether every pickup announces itself (#840): standard; `?announce=off` is
 * the kill switch, and only protoculture, and the disc and the kit onto their
 * marks, say anything, as before.
 */
export function pickAnnounce(search: string): boolean {
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	return new URLSearchParams(search).get('announce')?.trim().toLowerCase() !== 'off';
}

/**
 * What each supply's word says (#840): what it refills, "+" for a top-up
 * (David, card #853 B), naming the weapons as David renamed them (#1298).
 * Capitals come from the word's style.
 */
export const SUPPLY_WORD: Readonly<Record<SupplyKind, string>> = {
	missiles: '+Swarm Missiles',
	dumbfire: '+1 Heavy Rocket',
	shield: '+Shield'
};

/**
 * The line under PROTOCULTURE (#1157, David: "+1 MAX SHLD +1 MAX MSL"): what
 * the pickup raised, read from the gains it carried (core/meters/gains), in
 * David's words and order, two spaces between. Only the shield and the
 * missiles are named, as he named them (the missiles' MSL now SWM, the bar's
 * label since #1298); a bar it left alone is not, and with
 * nothing gained (`?meters=off`) there is no line.
 */
export function gainsLine(g: MaxGains): string {
	const parts: string[] = [];
	if (g.shield > 0) parts.push(`+${g.shield} MAX SHLD`);
	if (g.missiles > 0) parts.push(`+${g.missiles} MAX SWM`);
	return parts.join('  ');
}

/** The repair kit's word (#840, card #853 B): what it is and what it is for. */
export const KIT_WORD = 'Repair kit: mend the hull';

/** The bar a supply's word flies into: a dumbfire is the bay, the missiles' row. */
export const supplyBar = (kind: SupplyKind): MeterKey => (kind === 'dumbfire' ? 'missiles' : kind);

/**
 * Whether a supply left lying because its bar is full says so (#868, David):
 * standard; `?fullmsg=off` is the kill switch. When it shows is
 * core/meters/fullNotice.
 */
export function pickFullMsg(search: string): boolean {
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	return new URLSearchParams(search).get('fullmsg')?.trim().toLowerCase() !== 'off';
}

/**
 * What a full supply's word says (#868): what is full, in David's words
 * ("shields full", "missile bays full"), cased like the pickup words (card
 * #853 B). A dumbfire goes in the missile bay, so its word is the bay's. A ui
 * guess (Taste.md).
 */
export const FULL_WORD: Readonly<Record<SupplyKind, string>> = {
	missiles: 'Missile bays full',
	dumbfire: 'Missile bays full',
	shield: 'Shields full'
};

/**
 * The full word's look (#868): told apart from a pickup by never flying into a
 * bar, a shorter hold, and dimmer (`opacity` at its peak; it is drawn smaller
 * too, theme.css `#pickup-word.full`). A ui guess.
 */
export const FULL_WORD_LOOK = {
	popMs: 120,
	holdMs: 400,
	fadeMs: 280,
	opacity: 0.75
};

/** A box on screen, px: what getBoundingClientRect gives. */
export interface Box {
	readonly left: number;
	readonly top: number;
	readonly width: number;
	readonly height: number;
}

/** From the word's centre to the target's, px; none when there is no target on screen. */
export function flightOffset(word: Box, target: Box | null): { dx: number; dy: number } {
	if (!target || target.width <= 0 || target.height <= 0) return { dx: 0, dy: 0 };
	return {
		dx: target.left + target.width / 2 - (word.left + word.width / 2),
		dy: target.top + target.height / 2 - (word.top + word.height / 2)
	};
}

/** A keyframe, with what every one of the word's has. */
export type Frame = Keyframe & { offset: number; opacity: number; transform: string };

/** The word's centring, which every frame keeps (style.css #pickup-word sits at its middle). */
const at = (dx: number, dy: number, scale: number) =>
	`translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(${scale})`;

/**
 * The word's keyframes for the Web Animations API: in, held, flown `offset`
 * px and gone; or, under `reducedMotion`, faded in and out in place.
 * `landsAtMs` is when the bars should flash, null when they should not.
 */
export function pickupWordFlight(
	offset: { dx: number; dy: number },
	reducedMotion: boolean,
	t = PICKUP_WORD
): { keyframes: Frame[]; duration: number; landsAtMs: number | null } {
	const total = t.totalMs;
	const shown = t.popMs / total;
	const held = (t.popMs + t.holdMs) / total;
	if (reducedMotion) {
		const still = at(0, 0, 1);
		return {
			duration: total,
			landsAtMs: null,
			keyframes: [
				{ offset: 0, opacity: 0, transform: still, easing: 'steps(2, end)' },
				{ offset: shown, opacity: 1, transform: still, easing: 'steps(1, end)' },
				{ offset: held, opacity: 1, transform: still, easing: 'steps(4, end)' },
				{ offset: 1, opacity: 0, transform: still }
			]
		};
	}
	return {
		duration: total,
		landsAtMs: total,
		keyframes: [
			{ offset: 0, opacity: 0, transform: at(0, 0, 1.35), easing: 'steps(2, end)' },
			{ offset: shown, opacity: 1, transform: at(0, 0, 1), easing: 'steps(1, end)' },
			{ offset: held, opacity: 1, transform: at(0, 0, 1), easing: `steps(${t.flySteps}, end)` },
			{ offset: 1, opacity: 0, transform: at(offset.dx, offset.dy, t.landScale) }
		]
	};
}

/** The full word's keyframes (#868): in, held, and faded where it is, on twos. It lands nowhere. */
export function fullWordFade(t = FULL_WORD_LOOK): {
	keyframes: Frame[];
	duration: number;
	landsAtMs: null;
} {
	const total = t.popMs + t.holdMs + t.fadeMs;
	const still = at(0, 0, 1);
	return {
		duration: total,
		landsAtMs: null,
		keyframes: [
			{ offset: 0, opacity: 0, transform: still, easing: 'steps(2, end)' },
			{ offset: t.popMs / total, opacity: t.opacity, transform: still, easing: 'steps(1, end)' },
			{
				offset: (t.popMs + t.holdMs) / total,
				opacity: t.opacity,
				transform: still,
				easing: 'steps(3, end)'
			},
			{ offset: 1, opacity: 0, transform: still }
		]
	};
}

/** Whether an element is on screen to fly to. */
function onScreen(el: HTMLElement | null): el is HTMLElement {
	if (!el || el.hidden) return false;
	const r = el.getBoundingClientRect();
	return r.width > 0 && r.height > 0;
}

/**
 * The word's element, appended to `parent` (hidden until shown), and the way
 * to show one. `reducedMotion` is read at each show, so a change to the
 * system setting applies to the next pickup.
 */
export function createPickupWord(parent: HTMLElement, reducedMotion: () => boolean) {
	const word = document.createElement('div');
	word.id = 'pickup-word';
	// A screen reader hears what was picked up.
	word.setAttribute('role', 'status');
	word.hidden = true;
	parent.append(word);
	let flight: Animation | null = null;
	let landing = 0;

	function pulse(bars: HTMLElement) {
		bars.classList.remove('pulse');
		void bars.offsetWidth;
		bars.classList.add('pulse');
		window.setTimeout(() => bars.classList.remove('pulse'), PICKUP_WORD.pulseMs);
	}

	return {
		/**
		 * Shows `text` and flies it into `target`, which flashes as it lands.
		 * With no target on screen, or under reduced motion, it fades where it
		 * is. Returns the ms until it lands, or null when it will not.
		 * `line`, when given, is a smaller second line under it (#1157).
		 */
		show(text: string, to: HTMLElement | null, line = ''): number | null {
			flight?.cancel();
			window.clearTimeout(landing);
			word.textContent = text;
			// The smaller line under it (#1157): what the pickup granted.
			if (line) {
				const sub = document.createElement('span');
				sub.className = 'gains';
				sub.textContent = line;
				word.append(sub);
			}
			word.classList.remove('full');
			word.hidden = false;
			word.style.transform = at(0, 0, 1);
			const target = onScreen(to) ? to : null;
			const offset = flightOffset(
				word.getBoundingClientRect(),
				target?.getBoundingClientRect() ?? null
			);
			const plan = pickupWordFlight(offset, reducedMotion());
			flight = word.animate(plan.keyframes, { duration: plan.duration, fill: 'forwards' });
			const done = flight;
			done.onfinish = () => {
				if (flight !== done) return;
				word.hidden = true;
				flight = null;
			};
			if (!target || plan.landsAtMs === null) return null;
			landing = window.setTimeout(() => pulse(target), plan.landsAtMs);
			return plan.landsAtMs;
		},
		/**
		 * Shows a full supply's word (#868): smaller, dimmer and shorter, faded
		 * where it is. Never over a pickup's word still in the air.
		 */
		full(text: string): void {
			if (flight && !word.classList.contains('full')) return;
			flight?.cancel();
			word.textContent = text;
			word.classList.add('full');
			word.hidden = false;
			word.style.transform = at(0, 0, 1);
			const plan = fullWordFade();
			flight = word.animate(plan.keyframes, { duration: plan.duration, fill: 'forwards' });
			const done = flight;
			done.onfinish = () => {
				if (flight !== done) return;
				word.hidden = true;
				flight = null;
			};
		}
	};
}
