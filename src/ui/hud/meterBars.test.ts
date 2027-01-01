import { describe, expect, it } from 'vitest';
import { baseMeters, meterBars, type MeterBars } from '../../core/meters/meters';
import { barState, createMeterBars, pickHullRow } from './meterBars';

interface Fake {
	tag: string;
	hidden: boolean;
	className: string;
	textContent: string | null;
	dataset: Record<string, string | undefined>;
	attrs: Record<string, string>;
	children: Fake[];
	writes: number;
	setAttribute(name: string, value: string): void;
	removeAttribute(name: string): void;
	append(...nodes: Fake[]): void;
	replaceChildren(...nodes: Fake[]): void;
}

function fakeDoc() {
	let made = 0;
	const createElement = (tag: string): Fake => {
		made++;
		const el: Fake = {
			tag,
			hidden: false,
			className: '',
			textContent: null,
			dataset: {},
			attrs: {},
			children: [],
			writes: 0,
			setAttribute(name, value) {
				el.attrs[name] = value;
			},
			removeAttribute(name) {
				delete el.attrs[name];
			},
			append(...nodes) {
				el.children.push(...nodes);
			},
			replaceChildren(...nodes) {
				el.children = [...nodes];
			}
		};
		return el;
	};
	const doc = { createElement } as unknown as Document;
	return { doc, el: (tag = 'div') => createElement(tag), made: () => made };
}

const bars = (over: Partial<MeterBars> = {}): MeterBars => ({
	...meterBars(baseMeters(), 1, 5),
	...over
});

const ticksOf = (root: Fake, key: string) => {
	const row = root.children.find((r) => r.dataset['meter'] === key)!;
	const ticks = row.children[row.children.length - 1]!.children;
	return { row, total: ticks.length, lit: ticks.filter((t) => t.className === 'tick on').length };
};

describe('the meter bars (#442)', () => {
	it('show no fuel gauge (#1135): missiles, shield and gun pod only', () => {
		const { doc, el } = fakeDoc();
		const root = el();
		createMeterBars(doc, root as unknown as HTMLElement);
		const keys = root.children.map((r) => r.dataset['meter']);
		expect(keys).toEqual(['missiles', 'shield', 'gun']);
		expect(root.children.map((r) => r.attrs['aria-label'])).toEqual([
			'Swarm Missiles',
			'Shield',
			'Gun pod'
		]);
	});

	it('stay hidden until there are bars, and hide again without them', () => {
		const { doc, el } = fakeDoc();
		const root = el();
		const hud = createMeterBars(doc, root as unknown as HTMLElement);
		expect(root.children).toHaveLength(3);
		expect(root.hidden).toBe(true);
		hud.update(bars());
		expect(root.hidden).toBe(false);
		hud.update(null);
		expect(root.hidden).toBe(true);
	});

	it('draw a tick per tick of each bar, lit to its level', () => {
		const { doc, el } = fakeDoc();
		const root = el();
		const hud = createMeterBars(doc, root as unknown as HTMLElement);
		hud.update(bars({ gun: { level: 6.4, max: 10 }, shield: { level: 2, max: 5 } }));
		expect(ticksOf(root, 'gun')).toMatchObject({ total: 10, lit: 7 });
		expect(ticksOf(root, 'shield')).toMatchObject({ total: 5, lit: 2 });
		expect(ticksOf(root, 'gun').row.attrs['aria-valuenow']).toBe('7');
	});

	it('reads low at a third, and empty at none', () => {
		const { doc, el } = fakeDoc();
		const root = el();
		const hud = createMeterBars(doc, root as unknown as HTMLElement);
		hud.update(bars({ missiles: { level: 1, max: 3 }, gun: { level: 0, max: 10 } }));
		expect(ticksOf(root, 'missiles').row.className).toBe('meter low');
		expect(ticksOf(root, 'gun').row.className).toBe('meter empty');
		expect(ticksOf(root, 'shield').row.className).toBe('meter');
	});

	it('grows a bar when its max goes up (protoculture, #444)', () => {
		const { doc, el } = fakeDoc();
		const root = el();
		const hud = createMeterBars(doc, root as unknown as HTMLElement);
		hud.update(bars());
		hud.update(bars({ missiles: { level: 4, max: 4 } }));
		expect(ticksOf(root, 'missiles')).toMatchObject({ total: 4, lit: 4 });
	});

	it('marks what the bay holds on the missiles row (#445, #582)', () => {
		const { doc, el } = fakeDoc();
		const root = el();
		const hud = createMeterBars(doc, root as unknown as HTMLElement);
		hud.update(bars());
		expect(ticksOf(root, 'missiles').row.dataset['bay']).toBe('salvo');
		hud.update(bars({ bay: 'dumbfire' }));
		expect(ticksOf(root, 'missiles').row.dataset['bay']).toBe('dumbfire');
		hud.update(bars());
		expect(ticksOf(root, 'missiles').row.dataset['bay']).toBe('salvo');
	});

	it('names the load on the missiles row: Swm or Hvy (#1298)', () => {
		const { doc, el } = fakeDoc();
		const root = el();
		const hud = createMeterBars(doc, root as unknown as HTMLElement);
		const label = () => ticksOf(root, 'missiles').row.children[0]!.textContent;
		const spoken = () => ticksOf(root, 'missiles').row.attrs['aria-label'];
		expect(label()).toBe('Swm');
		hud.update(bars({ bay: 'dumbfire' }));
		expect([label(), spoken()]).toEqual(['Hvy', 'Heavy Rocket']);
		hud.update(bars());
		expect([label(), spoken()]).toEqual(['Swm', 'Swarm Missiles']);
	});

	it('makes no new elements on a steady frame', () => {
		const { doc, made } = fakeDoc();
		const hud = createMeterBars(doc, doc.createElement('div'));
		hud.update(bars());
		const after = made();
		hud.update(bars());
		expect(made()).toBe(after);
	});
});

describe('barState', () => {
	it('rounds a bar to whole ticks', () => {
		expect(barState({ level: 2.2, max: 10 })).toEqual({ lit: 3, max: 10, state: 'low' });
	});
});

describe('holdGrowth (#488)', () => {
	it('keeps a raised bar at its ticks until the pickup word lands, then grows it', () => {
		const { doc, el } = fakeDoc();
		const root = el();
		let t = 1000;
		const hud = createMeterBars(doc, root as unknown as HTMLElement, { now: () => t });
		hud.update(bars({ missiles: { level: 3, max: 3 } }));
		hud.holdGrowth(1200);
		hud.update(bars({ missiles: { level: 4, max: 4 } }));
		expect(ticksOf(root, 'missiles')).toMatchObject({ total: 3, lit: 3 });
		t += 1199;
		hud.update(bars({ missiles: { level: 4, max: 4 } }));
		expect(ticksOf(root, 'missiles')).toMatchObject({ total: 3, lit: 3 });
		t += 1;
		hud.update(bars({ missiles: { level: 4, max: 4 } }));
		expect(ticksOf(root, 'missiles')).toMatchObject({ total: 4, lit: 4 });
	});

	it('keeps a refilled bar unlit under the same max until the word lands (#1932)', () => {
		const { doc, el } = fakeDoc();
		const root = el();
		let t = 1000;
		const hud = createMeterBars(doc, root as unknown as HTMLElement, { now: () => t });
		hud.update(bars({ missiles: { level: 1, max: 3 } }));
		// A missile crate: core fills the bay (loadBay) and the word flies at the bar.
		hud.holdGrowth(1200);
		hud.update(bars({ missiles: { level: 3, max: 3 } }));
		expect(ticksOf(root, 'missiles')).toMatchObject({ total: 3, lit: 1 });
		t += 1199;
		hud.update(bars({ missiles: { level: 3, max: 3 } }));
		expect(ticksOf(root, 'missiles')).toMatchObject({ total: 3, lit: 1 });
		t += 1;
		hud.update(bars({ missiles: { level: 3, max: 3 } }));
		expect(ticksOf(root, 'missiles')).toMatchObject({ total: 3, lit: 3 });
	});

	it('still lets a held bar drain', () => {
		const { doc, el } = fakeDoc();
		const root = el();
		const hud = createMeterBars(doc, root as unknown as HTMLElement, { now: () => 0 });
		hud.update(bars({ gun: { level: 10, max: 10 } }));
		hud.holdGrowth(500);
		hud.update(bars({ gun: { level: 2, max: 11 } }));
		expect(ticksOf(root, 'gun')).toMatchObject({ total: 10, lit: 2 });
		expect(ticksOf(root, 'gun').row.className).toBe('meter low');
	});
});

describe('the hull in the shield row (#1823)', () => {
	const hullOf = (root: Fake) => {
		const row = root.children.find((r) => r.dataset['meter'] === 'shield')!;
		const part = row.children.find((c) => c.className === 'ticks hull');
		const ticks = part?.children ?? [];
		return {
			row,
			part,
			total: ticks.length,
			lit: ticks.filter((t) => t.className === 'tick on').length
		};
	};

	it('sits between the label and the shield ticks, hidden with no hull', () => {
		const { doc, el } = fakeDoc();
		const root = el();
		const hud = createMeterBars(doc, root as unknown as HTMLElement);
		hud.update(bars());
		const { row, part } = hullOf(root);
		expect(row.children.map((c) => c.className)).toEqual(['label', 'ticks hull', 'ticks']);
		expect(part?.hidden).toBe(true);
		expect(row.children[0]!.textContent).toBe('Shld');
		expect(row.dataset['hull']).toBeUndefined();
	});

	it('draws one solid tick per hull hit left, darkening from the right', () => {
		const { doc, el } = fakeDoc();
		const root = el();
		const hud = createMeterBars(doc, root as unknown as HTMLElement);
		hud.update(bars({ hull: { level: 2, max: 3 }, shield: { level: 5, max: 5 } }));
		const h = hullOf(root);
		expect(h).toMatchObject({ total: 3, lit: 2 });
		expect(h.part?.hidden).toBe(false);
		expect(h.part?.children.map((t) => t.className)).toEqual(['tick on', 'tick on', 'tick']);
		expect(ticksOf(root, 'shield')).toMatchObject({ total: 5, lit: 5 });
		expect(h.row.children[0]!.textContent).toBe('Hull');
		expect(h.row.attrs['aria-label']).toBe('Hull and shield');
		expect(h.row.attrs['aria-valuetext']).toBe('Hull 2 of 3, shield 5 of 5');
		expect(h.row.dataset['hull']).toBe('hull');
	});

	it('marks the row last with one hull hit left, and grows with plating (#1822)', () => {
		const { doc, el } = fakeDoc();
		const root = el();
		const hud = createMeterBars(doc, root as unknown as HTMLElement);
		hud.update(bars({ hull: { level: 1, max: 3 }, shield: { level: 0, max: 5 } }));
		expect(hullOf(root).row.dataset['hull']).toBe('last');
		hud.update(bars({ hull: { level: 6, max: 6 } }));
		expect(hullOf(root)).toMatchObject({ total: 6, lit: 6 });
		expect(hullOf(root).row.dataset['hull']).toBe('hull');
		hud.update(bars());
		expect(hullOf(root).part?.hidden).toBe(true);
		expect(hullOf(root).row.attrs['aria-valuetext']).toBeUndefined();
	});
});

describe('pickHullRow (#1823)', () => {
	it('is on unless ?hullrow=off', () => {
		expect(pickHullRow('')).toBe(true);
		expect(pickHullRow('?hullrow=off')).toBe(false);
		expect(pickHullRow('?hullrow=0')).toBe(false);
	});
});

describe("the Cyclone's tank on Earth (#2897)", () => {
	const TANK = { level: 3.5, max: 10 };
	const shown = (root: Fake) =>
		root.children.filter((r) => !r.hidden).map((r) => r.dataset['meter']);

	it('reads Protoculture, alone, and low at about a third', () => {
		const { doc, el } = fakeDoc();
		const root = el();
		const hud = createMeterBars(doc, root as unknown as HTMLElement);
		hud.update(null, TANK);
		expect(root.hidden).toBe(false);
		expect(shown(root)).toEqual(['tank']);
		const { row, total, lit } = ticksOf(root, 'tank');
		expect(row.children[0]!.textContent).toBe('Protoculture');
		expect({ total, lit, look: row.className }).toEqual({ total: 10, lit: 4, look: 'meter' });
		hud.update(null, { level: 3, max: 10 });
		expect(row.className).toBe('meter low');
		hud.update(null, { level: 0, max: 10 });
		expect(row.className).toBe('meter empty');
	});

	it('shows how full its last tick is, and what the pilot carries (#3436)', () => {
		const { doc, el } = fakeDoc();
		const root = el();
		const hud = createMeterBars(doc, root as unknown as HTMLElement);
		const parts = (box: Fake) => box.children.map((t) => t.dataset['part'] ?? '');
		hud.update(null, { level: 2 + 1 / 9, max: 4 }, { level: 1.5, max: 3 });
		const row = root.children.find((r) => r.dataset['meter'] === 'tank')!;
		const [, ticks, cans] = row.children;
		expect(parts(ticks!)).toEqual(['', '', '1', '']);
		expect(cans!.children.map((c) => c.className)).toEqual(['can on', 'can on', 'can']);
		expect(parts(cans!)).toEqual(['', '2', '']);
		hud.update(null, { level: 3, max: 4 }, { level: 0, max: 3 });
		expect([...parts(ticks!), ...parts(cans!)].join('')).toBe('');
		expect(cans!.children.every((c) => c.className === 'can')).toBe(true);
		expect(row.children).toHaveLength(3);
	});

	it('shows for a moment that whoever got on found it empty', () => {
		const { doc, el } = fakeDoc();
		const root = el();
		let t = 0;
		const hud = createMeterBars(doc, root as unknown as HTMLElement, { now: () => t });
		hud.update(null, { level: 10, max: 10 });
		hud.refuse('empty');
		hud.update(null, { level: 10, max: 10 });
		const row = root.children.find((r) => r.dataset['meter'] === 'tank');
		expect(row?.dataset['refused']).toBe('empty');
		expect(row?.children[0]?.textContent).toBe('Protoculture');
		t = 1000;
		hud.update(null, { level: 10, max: 10 });
		expect(row?.dataset['refused']).toBeUndefined();
	});
});

describe("the Cyclone's hull row (#4335)", () => {
	const bike = (hull: number): MeterBars => ({
		missiles: { level: 0, max: 0 },
		bay: 'salvo',
		shield: { level: 0, max: 0 },
		hull: { level: hull, max: 3 },
		gun: { level: 0, max: 0 }
	});
	it('shows only the hull, named for the Cyclone, and follows its damage', () => {
		const { doc, el } = fakeDoc();
		const root = el();
		const hud = createMeterBars(doc, root as unknown as HTMLElement);
		hud.update(bike(3));
		const shown = () => root.children.filter((r) => !r.hidden).map((r) => r.dataset['meter']);
		expect(shown()).toEqual(['shield']);
		const row = root.children.find((r) => r.dataset['meter'] === 'shield')!;
		expect(row.children[0]!.textContent).toBe('Hull');
		expect(row.attrs['aria-label']).toBe('Cyclone hull');
		expect(row.attrs['aria-valuetext']).toBe('Hull 3 of 3');
		hud.update(bike(1));
		expect(row.dataset['hull']).toBe('last');
		expect(row.attrs['aria-valuetext']).toBe('Hull 1 of 3');
	});
});
