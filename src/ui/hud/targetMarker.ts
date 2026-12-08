/**
 * Beat 5's contact cue without text: a marker over the intruder, and an arrow
 * on the screen edge when it is out of view. The look is in src/ui/theme.css
 * (Decisions/0011, #63).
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

export function createTargetMarker(parent: HTMLElement) {
	const marker = document.createElement('div');
	marker.id = 'target';
	marker.setAttribute('aria-hidden', 'true');
	marker.hidden = true;
	parent.append(marker);
	let kind = '';
	let pings = 0;
	let left = '',
		top = '',
		angle = '';
	return {
		/** The intruder calls (#226): a ring steps out from the marker. */
		ping() {
			marker.dataset['ping'] = pings++ % 2 ? 'b' : 'a';
		},
		update(target: Projected | null) {
			if (!target) {
				marker.hidden = true;
				return;
			}
			const place = placeMarker(target, window.innerWidth / Math.max(1, window.innerHeight));
			marker.hidden = false;
			if (kind !== place.kind) {
				kind = place.kind;
				marker.className = place.kind;
			}
			const nextLeft = place.x * 100 + '%';
			const nextTop = place.y * 100 + '%';
			const nextAngle = place.angle + 'deg';
			if (nextLeft !== left) marker.style.left = left = nextLeft;
			if (nextTop !== top) marker.style.top = top = nextTop;
			if (nextAngle !== angle) marker.style.setProperty('--angle', (angle = nextAngle));
		}
	};
}
