import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ACTIONS } from '../../core/ai/utility';
import { shippedBehaviour } from '../../core/ai/behaviourEdit';
import { mountAiEditor } from './panel';

/**
 * A just-enough DOM: the repo's tests run in node with no browser library, and
 * the panel only builds elements, nests them and listens for `change`.
 */
class Node_ {
	children: Node_[] = [];
	listeners = new Map<string, ((e: unknown) => void)[]>();
	attrs = new Map<string, string>();
	className = '';
	hidden = false;
	id = '';
	type = '';
	min = '';
	max = '';
	step = '';
	inputMode = '';
	selected = false;
	disabled = false;
	style: Record<string, string> = {};
	classList = { toggle: () => {}, add: () => {}, remove: () => {} };
	value = '';
	private text = '';
	constructor(readonly tag: string) {}
	get textContent() {
		return this.text + this.children.map((c) => c.textContent).join('');
	}
	set textContent(t: string) {
		this.text = t;
		this.children = [];
	}
	get valueAsNumber() {
		return this.value.trim() === '' ? NaN : Number(this.value);
	}
	append(...n: (Node_ | string)[]) {
		for (const x of n) if (typeof x !== 'string') this.children.push(x);
	}
	prepend(...n: Node_[]) {
		this.children.unshift(...n);
	}
	replaceChildren(...n: Node_[]) {
		this.children = [...n];
		this.text = '';
	}
	setAttribute(k: string, v: string) {
		this.attrs.set(k, v);
	}
	removeAttribute(k: string) {
		this.attrs.delete(k);
	}
	getAttribute(k: string) {
		return this.attrs.get(k) ?? null;
	}
	addEventListener(t: string, f: (e: unknown) => void) {
		this.listeners.set(t, [...(this.listeners.get(t) ?? []), f]);
	}
	dispatch(t: string) {
		for (const f of this.listeners.get(t) ?? []) f({ target: this });
	}
	focus() {}
	add(n: Node_) {
		this.children.push(n);
	}
	querySelector(sel: string): Node_ | null {
		for (const c of this.children) {
			if (c.tag === sel) return c;
			const d = c.querySelector(sel);
			if (d) return d;
		}
		return null;
	}
	all(): Node_[] {
		return this.children.flatMap((c) => [c, ...c.all()]);
	}
}

const body = new Node_('body');
const nav = new Node_('nav');

beforeEach(() => {
	body.children = [];
	vi.stubGlobal('document', {
		createElement: (tag: string) => new Node_(tag),
		querySelector: (sel: string) => (sel === 'nav' ? nav : null),
		body
	});
	vi.stubGlobal('Option', function (text: string, value: string) {
		const o = new Node_('option');
		o.textContent = text;
		o.value = value;
		return o;
	});
	vi.stubGlobal('window', { addEventListener() {} });
});
afterEach(() => vi.unstubAllGlobals());

describe('the AI panel weight field', () => {
	it('falls back to the weight in force, not the one the panel was built with', () => {
		const initial = shippedBehaviour();
		let table = initial;
		mountAiEditor({
			sheets: [
				{
					label: 'Space',
					actions: ACTIONS,
					initial,
					shipped: shippedBehaviour,
					onChange: (b) => (table = b),
					persist: () => {},
					brain: () => null,
					idle: 'idle'
				}
			],
			returnFocus() {},
			copy: async () => true
		});
		const weight = body
			.all()
			.find((n) => n.tag === 'label' && n.children[0]?.textContent === 'weight')!.children[1]!;
		const before = initial.approach.weight;
		expect(weight.value).toBe(String(before));

		weight.value = '0.5';
		weight.dispatch('change');
		expect(table.approach.weight).toBe(0.5);
		expect(weight.value).toBe('0.5');

		weight.value = '';
		weight.dispatch('change');
		expect(table.approach.weight).toBe(0.5);
		expect(weight.value).toBe('0.5');
	});
});
