/**
 * Scrap's page wiring (#3438): the parts that shine and the pieces that fly from
 * them, fetched on Earth alone; the count beside the Cyclone's tank, and the word
 * for what was got. Render only reads the run and its rules.
 */
import type { Scene } from '@babylonjs/core/scene';
import { landed, pieceAt } from '../../core/earth/scrap';
import type { Vec3 } from '../../core/math';
import type { Run, RunRules, RunStep } from '../../core/run';
import { createScrapCount, gotWord } from '../../ui/hud/scrapCount';
import type { ScrapView } from './scrapView';

export interface ScrapWireDeps {
	readonly scene: Scene;
	readonly run: () => Run;
	readonly rules: () => RunRules;
	/** The meters' panel, which the count stands in. */
	readonly meters: HTMLElement | null;
	/** Says a pickup's word, into `to`. */
	readonly say: (word: string, to: HTMLElement | null) => void;
}

export function wireScrap({ scene, run, rules, meters, say }: ScrapWireDeps) {
	let view: ScrapView | null = null;
	let asked = false;
	const count = meters && createScrapCount(document, meters);
	/** What has come in since the last word, so four pieces say one. */
	let got = 0;
	return {
		/** One step of the run, for what the pilot got. */
		step({ scrap, run: { scrap: now } }: RunStep) {
			got += scrap?.got ?? 0;
			if (!got || now?.loose) return;
			say(gotWord(got), count?.el ?? null);
			got = 0;
		},
		frame(eye: Vec3, clock: number) {
			const r = run();
			const kit = rules().scrap;
			count?.update(kit && r.scrap ? r.scrap.have : null);
			if (!kit || !r.scrap) return view?.frame([], [], clock, eye);
			if (!asked) {
				asked = true;
				Promise.all([import('./scrapView'), import('./kitView')])
					.then(async ([m, k]) => {
						const v = m.createScrapView(scene);
						view = v;
						try {
							v.attachKit(await k.loadKit(scene, 'salvage'));
						} catch (error: unknown) {
							console.error('The salvage kit could not be loaded', error);
						}
					})
					.catch((error: unknown) => console.error('The scrap could not be drawn', error));
			}
			const shown = kit.code.scrapShown(r, rules());
			const { x, y, z } = r.drive ?? r.foot?.position ?? r.craft.position;
			const loose = (r.scrap.loose ?? []).filter((p) => p.since <= clock && !landed(p, clock));
			view?.frame(
				shown,
				loose.map((p) => pieceAt(p, { x, y: y + 0.95, z }, clock)),
				clock,
				eye
			);
			// What the pilot has, how many shine, and where those worked out are, for a headless check.
			const lit = shown.filter((s) => s.shines);
			const live = r.scrap.spots.filter((s) => s.emptiedAt === undefined).length;
			const said = `${r.scrap.have}:${live}:${lit.map(({ part: p }) => `${p.kind},${p.x.toFixed(1)},${p.y.toFixed(1)},${p.z.toFixed(1)}`).join('|')}`;
			if (document.body.dataset['scrap'] !== said) document.body.dataset['scrap'] = said;
		}
	};
}
