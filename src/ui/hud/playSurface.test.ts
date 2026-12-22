import { expect, it } from 'vitest';
import { guardPlaySurface } from './playSurface';

function target(inside: string | null) {
	const node = new EventTarget() as EventTarget & { closest(s: string): unknown };
	node.closest = (selector: string) => (inside && selector.includes(inside) ? {} : null);
	return node;
}
function fire(doc: EventTarget, type: string, on: EventTarget) {
	const event = new Event(type, { cancelable: true });
	Object.defineProperty(event, 'target', { value: on });
	doc.dispatchEvent(event);
	return event.defaultPrevented;
}

it('cancels the browser menu and selection on the play surface during play (#324)', () => {
	const doc = new EventTarget();
	let playing = true;
	guardPlaySurface(doc as Document, () => playing);
	expect(fire(doc, 'contextmenu', target(null))).toBe(true);
	expect(fire(doc, 'selectstart', target(null))).toBe(true);
	// The menu is open: the page is the browser's again.
	playing = false;
	expect(fire(doc, 'contextmenu', target(null))).toBe(false);
});

it("leaves the menu's dialog, links and text fields alone", () => {
	const doc = new EventTarget();
	guardPlaySurface(doc as Document, () => true);
	expect(fire(doc, 'contextmenu', target('dialog'))).toBe(false);
	expect(fire(doc, 'contextmenu', target('a[href]'))).toBe(false);
	expect(fire(doc, 'selectstart', target('input'))).toBe(false);
});

it('stops when disposed', () => {
	const doc = new EventTarget();
	const guard = guardPlaySurface(doc as Document, () => true);
	guard.dispose();
	expect(fire(doc, 'contextmenu', target(null))).toBe(false);
});
