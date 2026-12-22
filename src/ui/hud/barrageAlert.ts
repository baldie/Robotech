/**
 * The barrage's HUD alert (#1618, #1727): every pilot sees it while the
 * Destroid's barrage is on, wherever they are. Plain words and a countdown;
 * red while the pilot is in the blast zone, with an arrow pointing out of the
 * ring. Whether they are in the zone is core's (`BarrageView.inZone`, stepped
 * on the tick): this only reads it. The look is in ../theme.css (taste:ui).
 */
import type { BarrageView } from '../../core/beacon/barrage';

/** What the alert shows. Null: no alert. */
export interface AlertLook {
	/** The headline, counting down. */
	readonly title: string;
	/** In the blast zone: the panel goes red and the arrow shows. */
	readonly red: boolean;
}

export function alertLook(view: BarrageView | null): AlertLook | null {
	if (!view) return null;
	return {
		title: view.warn
			? `Destroid barrage in ${Math.ceil(view.left / 1000)} s`
			: 'Destroid barrage landing',
		red: !!view.inZone
	};
}

/**
 * What screen readers hear this frame (#1719): the headline once, as the alert
 * appears; nothing as it counts down or turns red and back. `shown` says
 * whether it showed last frame. Null: say nothing new.
 */
export function alertAnnounce(look: AlertLook | null, shown: boolean): string | null {
	return look && !shown ? look.title : null;
}

/**
 * The arrow's turn on screen (radians, clockwise from straight up): the way
 * out (`away`, a heading about +y) seen from a camera facing `cameraYaw`.
 */
export function arrowTurn(away: number, cameraYaw: number): number {
	const d = away - cameraYaw;
	return Math.atan2(Math.sin(d), Math.cos(d));
}

export interface BarrageAlertHud {
	/** Each frame: the last step's barrage and the camera's heading on plan (radians, 0 = +z). */
	update(view: BarrageView | null, cameraYaw: number): void;
}

/**
 * The alert panel, top centre under the waves: a cut-corner frame, amber out
 * of the zone and red in it, the headline, and in the zone an arrow out of the
 * ring. Never takes a touch. The visible headline is hidden from screen
 * readers; a static alert region hears it once, as the alert appears.
 */
export function createBarrageAlert(parent: HTMLElement): BarrageAlertHud {
	const panel = document.createElement('div');
	panel.id = 'barrage-alert';
	panel.hidden = true;
	const title = document.createElement('strong');
	title.setAttribute('aria-hidden', 'true');
	const arrow = document.createElement('span');
	arrow.className = 'arrow';
	arrow.setAttribute('aria-hidden', 'true');
	arrow.textContent = '↑';
	arrow.hidden = true;
	panel.append(title, arrow);
	// Outside the panel so it is never hidden with it: a live region must exist before it speaks.
	const said = document.createElement('span');
	said.className = 'barrage-said';
	said.setAttribute('role', 'alert');
	parent.append(panel, said);
	let shown = false;
	let words = '';
	let red = false;
	let turned = NaN;
	return {
		update(view, cameraYaw) {
			const look = alertLook(view);
			const announce = alertAnnounce(look, shown);
			if (announce !== null) said.textContent = announce;
			if (!!look !== shown) {
				shown = !!look;
				panel.hidden = !look;
				if (!look) said.textContent = '';
			}
			const next = look?.title ?? '';
			if (next !== words) {
				words = next;
				title.textContent = next;
			}
			const nowRed = look?.red ?? false;
			if (nowRed !== red) {
				red = nowRed;
				panel.classList.toggle('in-zone', nowRed);
				arrow.hidden = !nowRed;
			}
			// For the checks and shots: '' none, 'clear' out of the zone, 'zone' in it.
			const state = look ? (nowRed ? 'zone' : 'clear') : '';
			if (document.body.dataset['barrageAlert'] !== state)
				document.body.dataset['barrageAlert'] = state;
			if (!look || !view?.inZone) return;
			// Stepped to a sixteenth of a turn, on twos (theme.css): never a smooth spin.
			const turn = Math.round((arrowTurn(view.inZone.away, cameraYaw) / (Math.PI * 2)) * 16) / 16;
			if (turn !== turned) {
				turned = turn;
				arrow.style.transform = `rotate(${turn}turn)`;
			}
		}
	};
}
