/**
 * The barrage's HUD alert (#1618): for a pilot inside a building in the red
 * ring, who cannot see the ring. Plain words, a countdown, and an arrow
 * pointing out of the ring. The look is in ../theme.css (taste:ui).
 */
import type { BarrageView } from '../../core/beacon/barrage';

/** What the alert says: its headline and the line under it. Null: no alert. */
export interface AlertWords {
	readonly title: string;
	readonly line: string;
}

export function alertWords(view: BarrageView | null): AlertWords | null {
	if (!view?.alert) return null;
	return {
		title: view.warn
			? `Destroid barrage in ${Math.ceil(view.left / 1000)} s`
			: 'Destroid barrage landing',
		line: `Get out of the building: clear the red ring, ${Math.round(view.alert.clear)} m`
	};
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
 * The alert panel, top centre under the waves: an amber cut-corner frame, the
 * headline, the line, and an arrow out of the ring. Never takes a touch;
 * screen readers hear the headline once, as it appears.
 */
export function createBarrageAlert(parent: HTMLElement): BarrageAlertHud {
	const panel = document.createElement('div');
	panel.id = 'barrage-alert';
	panel.hidden = true;
	panel.setAttribute('role', 'alert');
	const title = document.createElement('strong');
	const row = document.createElement('span');
	row.className = 'line';
	const arrow = document.createElement('span');
	arrow.className = 'arrow';
	arrow.setAttribute('aria-hidden', 'true');
	arrow.textContent = '↑';
	const line = document.createElement('span');
	row.append(arrow, line);
	panel.append(title, row);
	parent.append(panel);
	let said = '';
	let turned = NaN;
	return {
		update(view, cameraYaw) {
			const words = alertWords(view);
			const next = words ? `${words.title}|${words.line}` : '';
			if (next !== said) {
				said = next;
				panel.hidden = !words;
				document.body.dataset['barrageAlert'] = words ? String(view!.alert!.building) : '';
				if (words) {
					title.textContent = words.title;
					line.textContent = words.line;
				}
			}
			if (!words || !view?.alert) return;
			// Stepped to a sixteenth of a turn, on twos (theme.css): never a smooth spin.
			const turn = Math.round((arrowTurn(view.alert.away, cameraYaw) / (Math.PI * 2)) * 16) / 16;
			if (turn !== turned) {
				turned = turn;
				arrow.style.transform = `rotate(${turn}turn)`;
			}
		}
	};
}
