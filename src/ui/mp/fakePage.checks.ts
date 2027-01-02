/**
 * As much of a browser's page as the title (#4495) and the lobby (#4494) need, for tests in node:
 * elements that hold focus, bubble events and answer simple selectors, and the
 * three ways a player has in: keys, a pad and a finger. A key does what a
 * browser does with it: Enter or Space presses the focused button, a letter goes
 * into the focused field.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

type Listener = (event: FakeEvent) => void;

export interface FakeEvent {
	readonly type: string;
	readonly target: El;
	readonly key?: string;
	readonly code?: string;
	readonly repeat?: boolean;
	readonly pointerType?: string;
	readonly movementX?: number;
	readonly relatedTarget?: El | null;
	defaultPrevented: boolean;
	stopped: boolean;
	preventDefault(): void;
	stopPropagation(): void;
}

export class El {
	[key: string]: unknown;
	parent: El | null = null;
	children: El[] = [];
	className = '';
	id = '';
	type = '';
	textContent = '';
	hidden = false;
	disabled = false;
	open = false;
	value = '';
	selectionStart = 0;
	selectionEnd = 0;
	dataset: Record<string, string> = {};
	style: Record<string, string> = {};
	attrs = new Map<string, string>();
	listeners: { type: string; fn: Listener; capture: boolean }[] = [];
	constructor(
		readonly ownerDocument: FakeDoc,
		readonly tagName: string
	) {}
	get parentElement(): El | null {
		return this.parent;
	}
	get classList() {
		const now = () => this.className.split(' ').filter(Boolean);
		const has = (c: string) => now().includes(c);
		const set = (c: string, on: boolean) =>
			(this.className = [...now().filter((x) => x !== c), ...(on ? [c] : [])].join(' '));
		return {
			contains: has,
			add: (c: string) => void set(c, true),
			remove: (c: string) => void set(c, false),
			toggle: (c: string, on = !has(c)) => void set(c, on)
		};
	}
	append(...kids: (El | string)[]) {
		for (const k of kids) {
			if (typeof k === 'string') continue;
			k.remove();
			k.parent = this;
			this.children.push(k);
		}
	}
	prepend(...kids: El[]) {
		for (const k of kids) k.parent = this;
		this.children.unshift(...kids);
	}
	after(...kids: El[]) {
		if (!this.parent) return;
		const at = this.parent.children.indexOf(this);
		if (at < 0) return;
		let offset = 1;
		for (const k of kids) {
			k.remove();
			k.parent = this.parent;
			this.parent.children.splice(at + offset, 0, k);
			offset++;
		}
	}
	replaceChildren(...kids: (El | string)[]) {
		for (const c of this.children) c.parent = null;
		this.children = [];
		this.append(...kids);
	}
	remove() {
		if (this.parent) this.parent.children = this.parent.children.filter((c) => c !== this);
		this.parent = null;
	}
	contains(other: El | null): boolean {
		for (let at = other; at; at = at.parent) if (at === this) return true;
		return false;
	}
	setAttribute(name: string, value: string) {
		this.attrs.set(name, value);
	}
	getAttribute(name: string) {
		return this.attrs.get(name) ?? null;
	}
	removeAttribute(name: string) {
		this.attrs.delete(name);
	}
	toggleAttribute(name: string, on: boolean) {
		if (on) this.attrs.set(name, '');
		else this.attrs.delete(name);
	}
	get firstElementChild(): El | null {
		return this.children[0] ?? null;
	}
	matches(selector: string): boolean {
		return selector.split(',').some((s) => {
			const one = s.trim();
			if (one === 'dialog[open]') return this.tagName === 'dialog' && this.open;
			if (one.startsWith('.')) return this.classList.contains(one.slice(1));
			if (one.startsWith('#')) return this.id === one.slice(1);
			return this.tagName === one;
		});
	}
	closest(selector: string): El | null {
		for (let at: El | null = this as El; at; at = at.parent) if (at.matches(selector)) return at;
		return null;
	}
	querySelectorAll(selector: string): El[] {
		return this.children.flatMap((c) => [
			...(c.matches(selector) ? [c] : []),
			...c.querySelectorAll(selector)
		]);
	}
	querySelector(selector: string): El | null {
		return this.querySelectorAll(selector)[0] ?? null;
	}
	getBoundingClientRect() {
		return { top: 0, height: 0 };
	}
	addEventListener(type: string, fn: Listener, options?: boolean | { capture?: boolean }) {
		const capture = options === true || (typeof options === 'object' && !!options.capture);
		this.listeners.push({ type, fn, capture });
	}
	removeEventListener(type: string, fn: Listener) {
		this.listeners = this.listeners.filter((l) => l.type !== type || l.fn !== fn);
	}
	/** Down to this element, then up from it, as the browser takes an event. */
	fire(type: string, over: Partial<FakeEvent> = {}): FakeEvent {
		const event: FakeEvent = {
			type,
			target: this as El,
			defaultPrevented: false,
			stopped: false,
			preventDefault() {
				event.defaultPrevented = true;
			},
			stopPropagation() {
				event.stopped = true;
			},
			...over
		};
		const path: El[] = [];
		for (let at: El | null = this as El; at; at = at.parent) path.unshift(at);
		for (const [capture, way] of [
			[true, path],
			[false, [...path].reverse()]
		] as const)
			for (const el of way) {
				if (event.stopped) return event;
				for (const l of [...el.listeners])
					if (l.type === type && l.capture === capture) l.fn(event);
			}
		return event;
	}
	click() {
		if (!this.disabled) this.fire('click');
	}
	focus() {
		const was = this.ownerDocument.activeElement;
		if (was === this) return;
		this.ownerDocument.activeElement = this as El;
		was?.fire('focusout', { relatedTarget: this as El });
		this.fire('focusin', { relatedTarget: was });
	}
	blur() {
		if (this.ownerDocument.activeElement !== this) return;
		this.ownerDocument.activeElement = this.ownerDocument.body;
		this.fire('focusout', { relatedTarget: null });
	}
	setSelectionRange(from: number, to: number) {
		this.selectionStart = from;
		this.selectionEnd = to;
	}
	showModal() {
		this.open = true;
	}
	close() {
		this.open = false;
	}
	/** Everything it and what is in it say, hidden parts left out. */
	get said(): string {
		if (this.hidden) return '';
		return [this.textContent, ...this.children.map((c) => c.said)].filter(Boolean).join(' ');
	}
	/** The button shown that says `text`. */
	button(text: string): El | null {
		return (
			this.querySelectorAll('button').find((b) => {
				for (let at: El | null = b; at; at = at.parent) if (at.hidden) return false;
				return b.said.includes(text);
			}) ?? null
		);
	}
}

export class FakeDoc extends El {
	activeElement: El | null = null;
	body: El;
	defaultView = null;
	constructor() {
		super(null as never, '#document');
		(this as { ownerDocument: FakeDoc }).ownerDocument = this;
		this.body = new El(this, 'body');
		this.append(this.body);
		this.activeElement = this.body;
	}
	createElement(tag: string) {
		return new El(this, tag);
	}
}

/** index.html's title as the page first paints it, before any script: in `doc`'s body, and returned. */
export function firstPaint(doc: FakeDoc): El {
	const html = readFileSync(resolve(__dirname, '../../../index.html'), 'utf8');
	const section = /<section id="intro"[\s\S]*?\n\t\t<\/section>/.exec(html)![0];
	const plain = section
		.replace(/<!--[\s\S]*?-->/g, '')
		.replace(/<noscript>[\s\S]*?<\/noscript>/g, '');
	let at: El = doc.body;
	for (const [, close, tag, attrs, text] of plain.matchAll(/<(\/?)(\w+)([^>]*)>|([^<]+)/g)) {
		if (text !== undefined) {
			const said = text.replace(/\s+/g, ' ').trim();
			if (said) at.textContent = `${at.textContent} ${said}`.trim();
		} else if (close) at = at.parent!;
		else {
			const el = doc.createElement(tag!);
			for (const [, name, value] of attrs!.matchAll(/([\w-]+)(?:="([^"]*)")?/g)) {
				el.setAttribute(name!, value ?? '');
				if (name === 'class') el.className = value!;
				if (name === 'id') el.id = value!;
				if (name === 'hidden' || name === 'disabled') el[name] = true;
				if (name!.startsWith('data-')) el.dataset[name!.slice(5)] = value ?? '';
			}
			at.append(el);
			at = el;
		}
	}
	return doc.body.querySelector('#intro')!;
}

/** A key pressed and let go at whatever has the focus. */
export function key(doc: FakeDoc, name: string, code = name) {
	const at = doc.activeElement ?? doc.body;
	const down = at.fire('keydown', { key: name, code });
	if (!down.defaultPrevented) {
		if (at.tagName === 'button' && (name === 'Enter' || name === ' ')) at.click();
		if (at.tagName === 'input' && [...name].length === 1) {
			at.value += name;
			at.fire('input');
		}
	}
	at.fire('keyup', { key: name, code });
}

/** A finger on `el`. */
export function tap(el: El) {
	el.fire('pointerdown');
	if (el.tagName === 'input') el.focus();
	el.click();
}

/** Its standard buttons: A, B, X and Start, and the D-pad. */
const BUTTON = { A: 0, B: 1, X: 2, start: 9, up: 12, down: 13, left: 14, right: 15 } as const;
export type PadButton = keyof typeof BUTTON;

/** One pad, and what is held on it. */
export function fakePad() {
	const held = new Set<PadButton>();
	return {
		held,
		now: (): readonly (Gamepad | null)[] => [
			{
				connected: true,
				mapping: 'standard',
				axes: [0, 0, 0, 0],
				buttons: Array.from({ length: 17 }, (_, i) => ({
					pressed: [...held].some((b) => BUTTON[b] === i)
				}))
			} as unknown as Gamepad
		]
	};
}
