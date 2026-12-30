/**
 * Beat 5's contact cue without text: a marker over the intruder, and an arrow
 * on the screen edge when it is out of view. The look is in src/ui/theme.css
 * (Decisions/0011, #63).
 *
 * Target acquire (#266, standard since David kept it, #1326): at first contact
 * (the core's `acquired` event) the four brackets fly in from the screen's
 * corners on twos, overshoot and snap on with the seeker's two pips; leaving
 * the view, the box collapses into the edge arrow in two steps.
 */

/** A projected point: normalised device coordinates (y up), and whether it is behind the camera. */
export interface Projected {
	x: number;
	y: number;
	behind: boolean;
}

export interface Placement {
	kind: 'box' | 'arrow';
	/** Screen fractions, 0..1, y down. */
	x: number;
	y: number;
	/** Arrow heading in CSS degrees: 0 points right, 90 down. */
	angle: number;
}

/**
 * `aspect` is the viewport's width over its height: the edge point is found in
 * normalised coordinates, but the arrow's heading must be measured in pixels or
 * it drifts up to ~30 degrees off on a wide or portrait screen.
 */
export function placeMarker(target: Projected, aspect = 1, inset = 0.06): Placement {
	const edge = 1 - inset;
	if (!target.behind && Math.abs(target.x) <= edge && Math.abs(target.y) <= edge) {
		return { kind: 'box', x: (target.x + 1) / 2, y: (1 - target.y) / 2, angle: 0 };
	}
	// Behind the camera the projection is mirrored through the centre.
	let dx = target.behind ? -target.x : target.x;
	let dy = target.behind ? -target.y : target.y;
	if (Math.hypot(dx, dy) < 1e-6) {
		dx = 0;
		dy = -1;
	}
	const k = edge / Math.max(Math.abs(dx), Math.abs(dy));
	const ex = dx * k;
	const ey = dy * k;
	return {
		kind: 'arrow',
		x: (ex + 1) / 2,
		y: (1 - ey) / 2,
		angle: (Math.atan2(-ey, ex * aspect) * 180) / Math.PI
	};
}

/**
 * Target acquire is standard (#266, kept by David on #1326); `?acquire=off` is
 * the URL-only debug kill switch that draws the plain marker.
 * view: it only changes how the marker looks and sounds, never the rules.
 */
export function pickAcquire(search: string): boolean {
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	return new URLSearchParams(search).get('acquire') !== 'off';
}

/** One held drawing, on twos at 60 Hz (#63). */
export const ACQUIRE_STEP_MS = 1000 / 30;
/** The brackets' way in: the share of the way out to the screen's corners, one per held step. */
export const FLY_STEPS: readonly number[] = [1, 0.62, 0.3, 0.08];
/** How far past the box the brackets go before they snap back, px. */
export const OVERSHOOT_PX = 4;
/** The snap, and the pips: after the four steps in (about 130 ms). */
export const SNAP_MS = FLY_STEPS.length * ACQUIRE_STEP_MS;
/** The whole fly-in: the steps in, then one step overshot. */
export const ACQUIRE_MS = SNAP_MS + ACQUIRE_STEP_MS;
/** The box's two steps into the edge arrow: its size, and how far it has gone toward the arrow. */
export const COLLAPSE_STEPS: readonly { readonly scale: number; readonly toward: number }[] = [
	{ scale: 0.6, toward: 1 / 3 },
	{ scale: 0.3, toward: 2 / 3 }
];
export const COLLAPSE_MS = COLLAPSE_STEPS.length * ACQUIRE_STEP_MS;

export interface AcquireState {
	/** First contact came and the intruder has not been boxed since. */
	readonly pending: boolean;
	/** ms into the fly-in; null when it is not playing. */
	readonly age: number | null;
	/** ms into the collapse; null when it is not playing. */
	readonly collapse: number | null;
	/** Where the box last stood, screen fractions: where the collapse starts. */
	readonly from: { readonly x: number; readonly y: number } | null;
	readonly kind: Placement['kind'] | null;
}

export const ACQUIRE_START: AcquireState = {
	pending: false,
	age: null,
	collapse: null,
	from: null,
	kind: null
};

export type AcquireLook =
	/** Flying in: `spread` of the way out to the screen corners, `overshoot` px inside the box. */
	| { readonly kind: 'fly'; readonly spread: number; readonly overshoot: number }
	/** Collapsing: the box at this size, here (screen fractions). */
	| { readonly kind: 'collapse'; readonly scale: number; readonly x: number; readonly y: number };

export interface AcquireInput {
	/** The core's first contact (#266) came since the last frame. */
	readonly acquired: boolean;
	/** Where the marker is this frame; null when it is hidden. */
	readonly place: Placement | null;
	readonly dtMs: number;
	/** False under reduced motion: no fly-in and no collapse, the pips still sound. */
	readonly motion: boolean;
}

/**
 * Advances target acquire one frame. First contact arms it; the first frame
 * the intruder is boxed after that plays the fly-in (once per contact), and
 * `snap` is true the frame the brackets land. A box that turns into an arrow
 * collapses into it.
 */
export function stepAcquire(
	state: AcquireState,
	{ acquired, place, dtMs, motion }: AcquireInput
): { readonly state: AcquireState; readonly look: AcquireLook | null; readonly snap: boolean } {
	let { pending, age, collapse, from } = state;
	let snap = false;
	if (acquired) pending = true;
	if (age !== null) {
		const next = age + dtMs;
		if (age < SNAP_MS && next >= SNAP_MS) snap = true;
		age = next >= ACQUIRE_MS ? null : next;
	}
	if (collapse !== null) collapse = collapse + dtMs >= COLLAPSE_MS ? null : collapse + dtMs;
	if (!place) {
		return {
			state: { pending, age: null, collapse: null, from: null, kind: null },
			look: null,
			snap
		};
	}
	if (place.kind === 'box') {
		collapse = null;
		from = { x: place.x, y: place.y };
		if (pending) {
			pending = false;
			if (motion) age = 0;
			else snap = true;
		}
	} else {
		// Gone out of view before the snap: no brackets land, so no pips.
		age = null;
		if (state.kind === 'box' && motion && from) collapse = 0;
	}
	const next: AcquireState = { pending, age, collapse, from, kind: place.kind };
	return { state: next, look: acquireLook(next, place), snap };
}

function acquireLook(state: AcquireState, place: Placement): AcquireLook | null {
	if (state.age !== null) {
		const i = Math.floor(state.age / ACQUIRE_STEP_MS);
		return i < FLY_STEPS.length
			? { kind: 'fly', spread: FLY_STEPS[i]!, overshoot: 0 }
			: { kind: 'fly', spread: 0, overshoot: OVERSHOOT_PX };
	}
	if (state.collapse !== null && state.from) {
		const step =
			COLLAPSE_STEPS[
				Math.min(COLLAPSE_STEPS.length - 1, Math.floor(state.collapse / ACQUIRE_STEP_MS))
			]!;
		return {
			kind: 'collapse',
			scale: step.scale,
			x: state.from.x + (place.x - state.from.x) * step.toward,
			y: state.from.y + (place.y - state.from.y) * step.toward
		};
	}
	return null;
}

export interface TargetMarkerOptions {
	/** Target acquire (#266): off draws today's marker. */
	readonly acquire?: boolean;
	/** False under reduced motion. */
	readonly motion?: () => boolean;
	/** The brackets landed: the acquisition pips. */
	readonly onSnap?: () => void;
}

/** The corners, as signs: top left, top right, bottom right, bottom left. */
const CORNERS = [
	[-1, -1],
	[1, -1],
	[1, 1],
	[-1, 1]
] as const;

export function createTargetMarker(parent: HTMLElement, options: TargetMarkerOptions = {}) {
	const marker = document.createElement('div');
	marker.id = 'target';
	marker.setAttribute('aria-hidden', 'true');
	marker.hidden = true;
	parent.append(marker);
	const corners = options.acquire
		? CORNERS.map(() => marker.appendChild(document.createElement('i')))
		: [];
	let acquire = ACQUIRE_START;
	let acquired = false;
	let className = '';
	let left = '',
		top = '',
		angle = '';
	const setClass = (next: string) => {
		if (next !== className) marker.className = className = next;
	};
	const setPlace = (x: number, y: number) => {
		const nextLeft = x * 100 + '%';
		const nextTop = y * 100 + '%';
		if (nextLeft !== left) marker.style.left = left = nextLeft;
		if (nextTop !== top) marker.style.top = top = nextTop;
	};
	return {
		element: marker,
		/** The core's first contact (#266), from the step that made it. */
		acquire() {
			acquired = true;
		},
		update(target: Projected | null, dtMs = 0) {
			const place = target
				? placeMarker(target, window.innerWidth / Math.max(1, window.innerHeight))
				: null;
			let look: AcquireLook | null = null;
			if (options.acquire) {
				const step = stepAcquire(acquire, {
					acquired,
					place,
					dtMs,
					motion: options.motion?.() ?? true
				});
				acquired = false;
				acquire = step.state;
				look = step.look;
				if (step.snap) options.onSnap?.();
			}
			if (!place) {
				marker.hidden = true;
				return;
			}
			marker.hidden = false;
			if (look?.kind === 'collapse') {
				setClass('box collapsing');
				setPlace(look.x, look.y);
				marker.style.setProperty('--collapse', String(look.scale));
				return;
			}
			setClass(look?.kind === 'fly' ? 'box acquiring' : place.kind);
			setPlace(place.x, place.y);
			const nextAngle = place.angle + 'deg';
			if (nextAngle !== angle) marker.style.setProperty('--angle', (angle = nextAngle));
			if (look?.kind === 'fly') {
				const w = window.innerWidth;
				const h = window.innerHeight;
				const half = marker.offsetWidth / 2;
				const cx = place.x * w;
				const cy = place.y * h;
				corners.forEach((corner, i) => {
					const [sx, sy] = CORNERS[i]!;
					const dx = ((sx < 0 ? 0 : w) - (cx + sx * half)) * look.spread - sx * look.overshoot;
					const dy = ((sy < 0 ? 0 : h) - (cy + sy * half)) * look.spread - sy * look.overshoot;
					corner.style.setProperty('--dx', dx.toFixed(1) + 'px');
					corner.style.setProperty('--dy', dy.toFixed(1) + 'px');
				});
			}
		}
	};
}
