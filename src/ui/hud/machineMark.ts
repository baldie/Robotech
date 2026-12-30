/**
 * Your Veritech, marked while you are out of it (#451): a symbol, never a
 * word (#187). Two cases, and nothing otherwise, so on foot stays as it was:
 *
 * - **under attack**: a Zentraedi is firing on the parked machine. A red-pink
 *   mark over it, blinking once a second, and a dart on the screen's edge when
 *   it is out of view, so you can get back to it (David);
 * - **the spare**: the machine was destroyed and the spare is up at its bay
 *   across the city. An amber mark over it, steady, until you are in it.
 *
 * On Earth (#3830), the dry Cyclone in the yard, once the mission text has had to
 * ask twice for it to be filled: the radar's own mark for it (#3730), steady.
 *
 * The look is in src/ui/theme.css; a plain first version (Scout's call on the
 * issue), a taste:ui card for David once it is in play.
 */
import { placeMarker, type Projected } from './targetMarker';

export type MachineMark = 'attack' | 'spare' | 'cyclone';

/** What to mark: the attack wins; on foot only. */
export function machineMark(
	afoot: boolean,
	attacked: boolean,
	seeking: boolean,
	/** Earth's mission text asks for the Cyclone (#3830). */
	asked = false
): MachineMark | null {
	if (!afoot) return null;
	if (attacked) return 'attack';
	if (seeking) return 'spare';
	return asked ? 'cyclone' : null;
}

export function createMachineMark(parent: HTMLElement) {
	const mark = document.createElement('div');
	mark.id = 'machine-mark';
	mark.setAttribute('aria-hidden', 'true');
	mark.hidden = true;
	parent.append(mark);
	let shown = '';
	let left = '',
		top = '',
		angle = '';
	return {
		/** `at`: the machine's middle, projected; null when there is nothing to mark. */
		update(kind: MachineMark | null, at: Projected | null) {
			if (!kind || !at) {
				if (!mark.hidden) mark.hidden = true;
				return;
			}
			const place = placeMarker(at, window.innerWidth / Math.max(1, window.innerHeight));
			mark.hidden = false;
			const said = `${place.kind} ${kind}`;
			if (said !== shown) {
				shown = said;
				mark.className = said;
			}
			const nextLeft = place.x * 100 + '%';
			const nextTop = place.y * 100 + '%';
			const nextAngle = place.angle + 'deg';
			if (nextLeft !== left) mark.style.left = left = nextLeft;
			if (nextTop !== top) mark.style.top = top = nextTop;
			if (nextAngle !== angle) mark.style.setProperty('--angle', (angle = nextAngle));
		}
	};
}
