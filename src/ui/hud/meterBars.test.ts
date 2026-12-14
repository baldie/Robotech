import { describe, expect, it } from 'vitest';
import { baseMeters, meterBars, type MeterBars } from '../../core/meters/meters';
import { barState, createMeterBars } from './meterBars';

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
	const ticks = row.children[1]!.children;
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
