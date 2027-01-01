/**
 * The waves' page wiring (#1812, moved out of main.ts): the endless-waves
 * economy's HUD (#1616, #1723), the Victory choice (#1590) and, each frame,
 * the wave pips (#447), the victory screen and the store. Render only reads:
 * every view is built from the run and its rules as they stand; the only way
 * back into the run is the input record (`pressBuy`, `pressReady`) and the
 * page's own act (`endless`).
 */
import { countdownLeft, storeNow, storeRefusal, type Run, type RunRules } from '../../core/run';
import type { RunAct } from '../../core/net/acts';
import {
	STORE_ITEMS,
	TRUCK_ITEMS,
	type EconomyTuning,
	type Goods
} from '../../core/economy/economy';
import type { InputDevice } from '../../core/input/intent';
import { canGoEndless, msSinceVictory } from '../../core/waves/waves';
import {
	createVictory,
	earthVictoryChoices,
	victoryChoices,
	type createWaveHud,
	type VictoryView
} from './waveHud';
import { createStoreHud, readyKey, storeChips, truckChips, type StoreHudView } from './storeHud';

export interface WavesWireDeps {
	readonly hud: HTMLElement;
	/** The wave pips, made by main.ts ahead of the barrage alert to keep the HUD's order. */
	readonly waveHud: ReturnType<typeof createWaveHud>;
	readonly run: () => Run;
	readonly rules: () => RunRules;
	readonly device: () => InputDevice;
	readonly retryDue: () => boolean;
	readonly again: () => void;
	/** The next biome's name (#2907), or null: its button stays hidden. */
	readonly nextBiome: () => string | null;
	/** On to it. */
	readonly onward: () => void;
	/** True on Earth with waves (#3411): Victory offers Finish and Endless, no Continue or Fly again. */
	readonly earth?: boolean;
	/** Earth's Victory "Finish" (#3411): rolls credits, then scores, then title. */
	readonly finish?: () => void;
	/** True while Earth's ending screens (credits or scores) are open: hides Victory behind them. */
	readonly endingActive?: () => boolean;
	readonly act: (act: RunAct) => void;
	readonly refocus: () => void;
	readonly input: {
		pressBuy(item: Goods): void;
		/** What the store lists (#2903): the keys and the pad's cursor follow it. */
		setStock(items: readonly Goods[]): void;
		pressReady(): void;
		/** The line the pad's cursor is on in the store (#1822). */
		storeCursor(): number;
		/** Releases the on-foot pointer lock when Victory or Run over opens (#3757). */
		releaseLook?(): void;
	};
}

/** What a frame's waves HUD reads beyond the run: whether the run ended or the pilot is down. */
export interface WavesFrame {
	readonly ended: number | null;
	readonly down: unknown;
}

export function wireWaves(deps: WavesWireDeps) {
	const { hud, waveHud, run, rules, input } = deps;
	// The endless-waves economy (#1616, on for everyone, #1777 A): the
	// Protoculture held, the countdown and the depot's store, a list in the middle (#1723).
	// Made for every page and hidden without an economy: a page opened in space gets
	// the city's rules later, by the breach or by joining a world (#3035). A click
	// hands focus back to the game, or the pilot could not walk on.
	const storeHud = createStoreHud(hud, {
		buy: (item) => {
			input.pressBuy(item);
			deps.refocus();
		},
		ready: () => {
			input.pressReady();
			deps.refocus();
		}
	});
	// The Victory choice (#1590, #3411): endless waves for a high score, or fly again;
	// on to the next biome (#2907); or Finish on Earth (credits, scores, title).
	const victoryScreen = createVictory(
		hud,
		(choice) => {
			if (choice === 'finish' && deps.retryDue()) deps.finish?.();
			else if (choice === 'endless' && canGoEndless(run().waves, rules().waves))
				deps.act({ kind: 'endless' });
			else if (choice === 'next' && deps.retryDue()) deps.onward();
			else if (choice === 'again' && deps.retryDue()) deps.again();
			if (choice !== 'finish') deps.refocus();
		},
		input.releaseLook ? () => input.releaseLook!() : undefined
	);
	/** The victory screen's view (#447, #1590, #3411): the Victory choice, or End run's screen in endless. */
	function victoryView(): VictoryView | null {
		if (deps.endingActive?.()) return null;
		const w = run().waves;
		if (w?.over === 'quit') {
			const kills = w.kills ?? 0;
			return {
				stamp: 'Run over',
				detail: `Wave ${w.index + 1} · ${kills} down`,
				choices:
					!deps.earth && deps.retryDue()
						? victoryChoices(null).filter((c) => c.id === 'again')
						: null
			};
		}
		if (msSinceVictory(w, rules().waves) === null) return null;
		const endless = canGoEndless(w, rules().waves);
		const list = deps.earth ? earthVictoryChoices() : victoryChoices(deps.nextBiome());
		return {
			stamp: 'Victory',
			detail: '',
			choices: deps.retryDue() ? list.filter((c) => c.id !== 'endless' || endless) : null
		};
	}
	/** The economy's HUD this frame (#1616): the wallet, the countdown, the store at a depot. */
	function storeHudView(economy: EconomyTuning): StoreHudView {
		const device = deps.device();
		const r = run();
		const atStore = storeNow(r, rules()) !== null;
		return {
			dolls: r.wallet?.dolls ?? 0,
			left: countdownLeft(r, rules()),
			readyKey: readyKey(device),
			store:
				atStore && r.wallet
					? storeChips(
							r.wallet,
							r.meters ? { kind: r.meters.bay, level: r.meters.missiles.level } : null,
							(item) => storeRefusal(r, rules(), item),
							device,
							input.storeCursor(),
							economy
						)
					: null
		};
	}
	/** On Earth: the lull's countdown (#2906), and a truck's list (#2903) while the pilot is stopped at its back; null with neither. */
	function truckHudView(): StoreHudView | null {
		const [r, rr] = [run(), rules()];
		const code = rr.trucks?.code;
		const left = rr.invid ? countdownLeft(r, rr) : null;
		const selling = code && code.truckNow(r, rr) !== null ? code : null;
		const shut = !selling && !!code?.truckShut(r, rr);
		if (left === null && !selling && !shut) return null;
		const device = deps.device();
		return {
			dolls: null,
			...(r.scrap ? { scrap: r.scrap.have } : {}),
			left,
			readyKey: left === null ? null : readyKey(device),
			store:
				selling &&
				truckChips(
					selling.truckLines(r, rr),
					(item) => selling.truckRefusal(r, rr, item),
					device,
					input.storeCursor()
				),
			...(shut ? { shut } : {})
		};
	}
	/** Each frame (#447): the pips while the run goes on, the stamp after the boss, the store. */
	function frame({ ended, down }: WavesFrame) {
		const r = run();
		const rr = rules();
		const won = msSinceVictory(r.waves, rr.waves);
		victoryScreen.update(victoryView());
		waveHud.update(
			r.waves && rr.waves && ended === null && down === null && won === null && !r.waves.over
				? {
						// On Earth, its own (#4358): its waves have the city's tuning, not its lineup.
						count: rr.invid?.last ?? rr.waves.lineup.length,
						index: r.waves.index,
						phase: r.waves.phase,
						endless: !!r.waves.endless
					}
				: null
		);
		input.setStock(rr.trucks ? TRUCK_ITEMS : STORE_ITEMS);
		const live = ended === null && down === null && won === null && !r.waves?.over;
		storeHud.update(
			!live ? null : rr.economy && r.wallet ? storeHudView(rr.economy) : truckHudView()
		);
	}
	return { victoryScreen, frame };
}
