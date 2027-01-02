/**
 * The hangar raid HUD alert (#4369): warns every pilot when the Invid are
 * breaking into the Alpha Fighter's hangar across town, counting down to the
 * breach, then telling them to stop the thieves. Reuses the Cel cockpit
 * cut-corner alert language of ./barrageAlert (taste:ui guess, not yet seen
 * by David). Render only reads `HangarRaidAlert` from core.
 */
import type { HangarRaidAlert } from '../../core/earth/hangarRaid';

export interface HangarRaidLook {
	readonly title: string;
	readonly phase: 'warn' | 'breach';
}

export function hangarRaidLook(view: HangarRaidAlert | null): HangarRaidLook | null {
	if (!view) return null;
	if (view.phase === 'warn') {
		const secs = Math.max(1, Math.ceil(view.leftMs / 1000));
		return { title: `Hangar under attack · ${secs} s`, phase: 'warn' };
	}
	return {
		title:
			view.stolen > 0
				? 'Protoculture stolen · Stop the thieves'
				: 'Hangar breached · Stop the thieves',
		phase: 'breach'
	};
}

/** Screen-reader announcement: speaks once when the alert appears or switches phase. */
export function hangarRaidAnnounce(
	look: HangarRaidLook | null,
	prevPhase: 'warn' | 'breach' | null
): string | null {
	return look && look.phase !== prevPhase ? look.title : null;
}

export interface HangarRaidHud {
	update(view: HangarRaidAlert | null): void;
}

export function createHangarRaidAlert(parent: HTMLElement): HangarRaidHud {
	const panel = document.createElement('div');
	panel.id = 'hangar-raid-alert';
	panel.hidden = true;
	const title = document.createElement('strong');
	title.setAttribute('aria-hidden', 'true');
	panel.append(title);
	const said = document.createElement('span');
	said.className = 'barrage-said';
	said.setAttribute('role', 'alert');
	parent.append(panel, said);
	let phase: 'warn' | 'breach' | null = null;
	let words = '';
	return {
		update(view) {
			const look = hangarRaidLook(view);
			const announce = hangarRaidAnnounce(look, phase);
			if (announce !== null) said.textContent = announce;
			const nextPhase = look?.phase ?? null;
			if (nextPhase !== phase) {
				phase = nextPhase;
				panel.hidden = !look;
				panel.classList.toggle('breach', nextPhase === 'breach');
				if (!look) said.textContent = '';
			}
			const nextWords = look?.title ?? '';
			if (nextWords !== words) {
				words = nextWords;
				title.textContent = nextWords;
			}
			const state = nextPhase ?? '';
			if ((document.body.dataset['hangarRaid'] ?? '') !== state)
				document.body.dataset['hangarRaid'] = state;
		}
	};
}
