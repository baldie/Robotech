/**
 * The barrage warning's page wiring (#1618; moved out of main.ts, #1812): the
 * red ring round the zone, the siren while it warns, and the HUD alert for a
 * pilot indoors in it. Each reacts to the last step's `barrage` only: render
 * reads it, never the run.
 */
import type { Scene } from '@babylonjs/core/scene';
import type { Ear } from '../../core/audio/intruder';
import { pickBarrageWarn, type BarrageView } from '../../core/beacon/barrage';
import { CITY_FLOOR } from '../../core/guardian/floor';
import type { EngineAudio } from '../../ui/engineAudio';
import type { BarrageSiren } from '../../ui/barrageSiren';
import { createBarrageAlert } from '../../ui/hud/barrageAlert';
import type { BarrageRing } from './barrageRing';

export interface BarrageWireDeps {
	readonly hud: HTMLElement;
	readonly scene: Scene;
	readonly engineSound: Pick<EngineAudio, 'bus'>;
	readonly search: string;
}

export function wireBarrage({ hud, scene, engineSound, search }: BarrageWireDeps) {
	// The barrage's alert (#1618): inside a building in the Destroid's red ring.
	const barrageAlert = createBarrageAlert(hud);
	/** The barrage's warning (#1618): the last step's view of it, and its ring and siren, loaded when first needed. */
	let barrageNow: BarrageView | null = null;
	const barragePick = pickBarrageWarn(search);
	let barrageRing: BarrageRing | null = null;
	let barrageSiren: BarrageSiren | null = null;
	let barrageAsked = false;
	return {
		/** What the step said of it (#1618), for the ring, the siren and the alert. */
		heard(view: BarrageView | null) {
			barrageNow = view;
		},
		/**
		 * The barrage's warning each frame (#1618): the red ring round the zone, the
		 * siren while it warns, the HUD alert for a pilot indoors in it. Each reacts
		 * to the last step's `barrage` only.
		 */
		frame(ear: Ear | null, live: boolean) {
			const view = live ? barrageNow : null;
			if (view && !barrageAsked && barragePick !== 'off') {
				barrageAsked = true;
				void Promise.all([import('./barrageRing'), import('../../ui/barrageSiren')])
					.then(([ring, siren]) => {
						barrageRing = ring.createBarrageRing(scene);
						barrageSiren = siren.createBarrageSiren(engineSound, barragePick);
					})
					.catch((error: unknown) => console.error('The barrage warning could not load', error));
			}
			barrageRing?.frame(view, CITY_FLOOR, performance.now());
			barrageSiren?.frame(view, ear);
			const yaw = ear ? Math.atan2(ear.target.x - ear.eye.x, ear.target.z - ear.eye.z) : 0;
			barrageAlert.update(view, yaw);
			const said = view
				? `${view.warn ? 'warn' : 'live'}:${barrageSiren?.playing ? 'siren' : ''}`
				: '';
			if (document.body.dataset['barrage'] !== said) document.body.dataset['barrage'] = said;
		}
	};
}
