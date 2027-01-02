/**
 * Minmei's disc and the stereo, marked while you fly (#690). The Veritech has
 * no scope (#415), so from the air the record store and the radio shop are
 * still hard to find in a city this size. While the pilot flies, each has a
 * small, quiet mark on screen over its shop's rooftop billboard, in the spirit
 * of the spare Veritech's (#451, machineMark): over it when it is in view, on
 * the screen's edge with a small dart pointing its way when it is not, so you
 * can fly toward it and land nearby. On foot the scope marks them instead.
 *
 * The disc's goes once it is taken; the stereo's shows only while the disc is
 * carried (#2312: one errand at a time) and goes once the song plays or the
 * stereo is destroyed (the tape's phase is then `playing` or `silent`).
 *
 * Taste call (taste:ui, #690; a guess, not yet seen by David, for a card): the
 * radar's own marks (#556, #690), the tape's pink star and the stereo's pink
 * boombox, ink-outlined, 1.3 rem, steady (never blinking: it is no alarm),
 * a touch see-through. The look is in src/ui/theme.css, the place style.css.
 * `?shopmark=off` is the debug kill switch.
 *
 * The targeting beacon (#998) is marked the same way: every kind the radar
 * always shows (core/onfoot/loot ALWAYS_SHOWN) has its flight mark here, so
 * it can be found from the cockpit in every form as from the scope on foot.
 * The beacon's is the radar's mint X: on its shelf, lying where it was
 * dropped, and planted on its roof until the strike is over. Carried, it is
 * with the pilot, and the pilot carries it on foot only.
 */
import type { BeaconPhase } from '../../core/beacon/beacon';
import { boomboxesMarked, type CassettePhase } from '../../core/cassette/cassette';
import type { RadarKind } from '../../core/onfoot/loot';
import { placeMarker, type Projected } from './targetMarker';

/** `alpha`: the Alpha Fighter's hangar, from the jet (#4473). */
export type ShopMarkKind = 'disc' | 'stereo' | 'beacon' | 'alpha';

/**
 * Each kind the radar always shows (#998), and its mark from the cockpit:
 * none for the spare Veritech, which waits only while the pilot is out of one
 * (from the cockpit it is never sought).
 */
export const FLIGHT_MARK: Readonly<Partial<Record<RadarKind, ShopMarkKind | null>>> = {
	cassette: 'disc',
	stereo: 'stereo',
	beacon: 'beacon',
	spare: null,
	// Its hangar, from the Alpha Fighter itself (#4473).
	alpha: 'alpha'
};

export const SHOP_MARK_KINDS: readonly ShopMarkKind[] = ['disc', 'stereo', 'beacon', 'alpha'];

/** False for `?shopmark=off`, the debug kill switch. */
export function pickShopMarks(search: string): boolean {
	const raw = new URLSearchParams(search).get('shopmark')?.trim().toLowerCase();
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	return !(raw === 'off' || raw === '0' || raw === 'false');
}

/**
 * What is marked: while flying in a run that goes on, the disc till taken, the
 * stereo while the disc is carried (#2312; from the start with `always`, #690)
 * till it plays or falls, and the beacon (#998) till it is spent,
 * unless the pilot carries it.
 */
export function shopMarks(
	phase: CassettePhase | null | undefined,
	{
		flying,
		ended = false,
		beacon = null,
		hangar = false
	}: {
		flying: boolean;
		ended?: boolean;
		beacon?: BeaconPhase | null;
		hangar?: boolean;
	}
): ShopMarkKind[] {
	if (!flying || ended) return [];
	const out: ShopMarkKind[] = phase === 'shelf' ? ['disc'] : [];
	// The boombox only once a disc is in hand (#2312), as on the scope (core/cassette boomboxesMarked).
	if (boomboxesMarked(phase)) out.push('stereo');
	if (beacon === 'shelf' || beacon === 'dropped' || beacon === 'planted') out.push('beacon');
	if (hangar) out.push('alpha');
	return out;
}

/** The element a mark writes to (a fake one in the tests). */
interface El {
	hidden: HTMLElement['hidden'];
	className: string;
	readonly style: { left: string; top: string; setProperty(name: string, value: string): void };
}

export function createShopMarks(
	make: (kind: ShopMarkKind) => El | null,
	aspect: () => number = () => window.innerWidth / Math.max(1, window.innerHeight)
) {
	const els = new Map<
		ShopMarkKind,
		{ el: El; said: string; left: string; top: string; angle: string }
	>();
	for (const kind of SHOP_MARK_KINDS) {
		const el = make(kind);
		if (!el) continue;
		el.hidden = true;
		els.set(kind, { el, said: '', left: '', top: '', angle: '' });
	}
	return {
		/** Each mark shown this frame, where its shop is, projected; the rest hidden. `alert` flashes it red-pink (#4369). */
		update(
			shown: readonly {
				readonly kind: ShopMarkKind;
				readonly at: Projected;
				readonly alert?: boolean;
			}[]
		) {
			for (const [kind, m] of els) {
				const it = shown.find((s) => s.kind === kind);
				if (!it) {
					if (!m.el.hidden) m.el.hidden = true;
					continue;
				}
				const place = placeMarker(it.at, aspect());
				if (m.el.hidden) m.el.hidden = false;
				const said = `shop-mark ${kind} ${place.kind}${it.alert ? ' alert' : ''}`;
				if (said !== m.said) m.el.className = m.said = said;
				const left = place.x * 100 + '%',
					top = place.y * 100 + '%',
					angle = place.angle + 'deg';
				if (left !== m.left) m.el.style.left = m.left = left;
				if (top !== m.top) m.el.style.top = m.top = top;
				if (angle !== m.angle) m.el.style.setProperty('--angle', (m.angle = angle));
			}
		}
	};
}

/** The marks' elements on `parent`, made in the page. */
export function shopMarkElement(parent: HTMLElement) {
	return (kind: ShopMarkKind): HTMLElement => {
		const el = parent.ownerDocument.createElement('div');
		el.id = `shop-mark-${kind}`;
		el.setAttribute('aria-hidden', 'true');
		parent.append(el);
		return el;
	};
}
