// The store on the HUD of a page that opened in space (#3035): the economy
// comes with the city's rules, after the HUD is wired.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { spaceRulesData, type GuardianCode } from '../../core/net';
import { stood } from '../../core/net/useElsewhere.checks';
import { buildSpaceRules } from '../../core/net/rules';
import type { StartStage } from '../../core/net/start';
import { storeNow, type Run, type RunRules } from '../../core/run';
import { wireWaves } from './waves.wire';

/** As much of an element as the waves' HUD uses. */
class El {
	id = '';
	className = '';
	textContent = '';
	hidden = false;
	readonly dataset: Record<string, string> = {};
	readonly children: El[] = [];
	readonly on = new Map<string, () => void>();
	readonly classList = { add() {}, toggle() {} };
	append(...els: El[]) {
		this.children.push(...els);
	}
	after() {}
	setAttribute() {}
	replaceChildren() {}
	addEventListener(type: string, act: () => void) {
		this.on.set(type, act);
	}
	/** Every element under this one that `is` holds for. */
	all(is: (el: El) => boolean): El[] {
		return this.children.flatMap((c) => [...(is(c) ? [c] : []), ...c.all(is)]);
	}
}

/** The page wired in space, as a friend's plain link opens; `into` moves it to a city's run and rules. */
function openedInSpace() {
	vi.stubGlobal('document', { createElement: () => new El(), body: new El() });
	const hud = new El();
	let rules: RunRules = buildSpaceRules(
		spaceRulesData('', { intruderAi: null } as Parameters<typeof spaceRulesData>[1]),
		null as GuardianCode | null
	);
	let run = {} as Run;
	const pressBuy = vi.fn();
	const waves = wireWaves({
		hud: hud as unknown as HTMLElement,
		waveHud: { update() {} } as Parameters<typeof wireWaves>[0]['waveHud'],
		run: () => run,
		rules: () => rules,
		device: () => 'mouse',
		retryDue: () => false,
		again() {},
		act() {},
		refocus() {},
		input: { pressBuy, pressReady() {}, storeCursor: () => 0 }
	});
	return {
		spaceEconomy: rules.economy ?? null,
		pressBuy,
		show(r: Run, rr: RunRules) {
			[run, rules] = [r, rr];
			waves.frame({ ended: null, down: null });
		},
		/** The store's list, when it is on screen. */
		store() {
			const root = hud.all((e) => e.id === 'economy')[0];
			const list = root?.all((e) => e.className === 'store')[0];
			return root && !root.hidden && list && !list.hidden ? list : null;
		}
	};
}

/** The pilot at (`gap` m beside) the first depot's console in the countdown. */
const at =
	(gap: number) =>
	(r: RunRules): StartStage[] => {
		const { at: c } = r.consoles![0]!;
		const [x, z] = [c.x + gap * Math.cos(c.yaw), c.z - gap * Math.sin(c.yaw)];
		return [
			{ kind: 'pilot', at: { x, y: c.y, z }, yaw: 0 },
			{ kind: 'store', left: 30, dolls: 12 }
		];
	};

describe('the depot’s store on a page that opened in space (#3035)', () => {
	afterEach(() => vi.unstubAllGlobals());

	for (const [how, players] of [
		['flown into the city, single player', 1],
		['joined a multiplayer world from the title', 2]
	] as const)
		it(`${how}: shows at the console from either side, hides away from it, comes back, and sells`, () => {
			const page = openedInSpace();
			expect(page.spaceEconomy).toBeNull();
			const { rules: city, run: here } = stood('chase', '', at(0));
			const rules = { ...city, players };
			const away = stood('chase', '', at(6)).run;
			for (const [run, open] of [
				[here, true],
				[stood('chase', '', at(-2)).run, true],
				[stood('chase', '', at(2)).run, true],
				[away, false],
				[here, true]
			] as const) {
				expect(storeNow(run, rules) !== null).toBe(open);
				page.show(run, rules);
				expect(page.store() !== null).toBe(open);
			}
			const chip = page.store()!.all((e) => e.dataset['item'] === 'swarm')[0]!;
			chip.on.get('click')!();
			expect(page.pressBuy).toHaveBeenCalledWith('swarm');
		});
});
