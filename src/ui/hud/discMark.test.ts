import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
	DISC_NAME,
	PANEL_HEIGHT_VAR,
	createDiscMark,
	discForced,
	discShown,
	pickDiscHud,
	trackPanelHeight
} from './discMark';

const read = (f: string) => readFileSync(fileURLToPath(new URL(f, import.meta.url)), 'utf8');

describe('pickDiscHud (#548)', () => {
	it('is on as standard', () => {
		expect(pickDiscHud('')).toBe(true);
		expect(pickDiscHud('?cassette=on')).toBe(true);
		expect(pickDiscHud('?dischud=nonsense')).toBe(true);
	});
	it('?dischud=off is the kill switch, and its first word ?tapehud=off still works', () => {
		expect(pickDiscHud('?dischud=off')).toBe(false);
		expect(pickDiscHud('?dischud= OFF ')).toBe(false);
		expect(pickDiscHud('?tapehud=off')).toBe(false);
	});
});

describe('discForced', () => {
	it('is only for a capture: ?discshow=1, or the old ?tapeshow=1', () => {
		expect(discForced('')).toBe(false);
		expect(discForced('?discshow=0')).toBe(false);
		expect(discForced('?discshow=1')).toBe(true);
		expect(discForced('?tapeshow=1')).toBe(true);
	});
});

describe('discShown', () => {
	it('shows while the pilot carries the disc', () => {
		expect(discShown('carried')).toBe(true);
	});
	it('not before it is taken, nor once it is in the stereo or the stereo is gone', () => {
		expect(discShown('shelf')).toBe(false);
		expect(discShown('playing')).toBe(false);
		expect(discShown('silent')).toBe(false);
	});
	it('not without a cassette, nor once the run is over', () => {
		expect(discShown(null)).toBe(false);
		expect(discShown(undefined)).toBe(false);
		expect(discShown('carried', { ended: true })).toBe(false);
	});
	it('always for a capture, unless the run is over', () => {
		expect(discShown(null, { forced: true })).toBe(true);
		expect(discShown('shelf', { forced: true })).toBe(true);
		expect(discShown('carried', { forced: true, ended: true })).toBe(false);
	});
});

function fakeEl() {
	let writes = 0;
	let hidden = false;
	return {
		get hidden() {
			return hidden;
		},
		set hidden(v: boolean) {
			writes++;
			hidden = v;
		},
		writes: () => writes
	};
}

describe('createDiscMark', () => {
	it('starts hidden, and shows and hides with the disc', () => {
		const el = fakeEl();
		const mark = createDiscMark(el as unknown as HTMLElement);
		expect(el.hidden).toBe(true);
		expect(mark.shown()).toBe(false);
		mark.update(true);
		expect(el.hidden).toBe(false);
		expect(mark.shown()).toBe(true);
		mark.update(false);
		expect(el.hidden).toBe(true);
	});
	it('a steady frame writes nothing', () => {
		const el = fakeEl();
		const mark = createDiscMark(el as unknown as HTMLElement);
		mark.update(true);
		const after = el.writes();
		for (let i = 0; i < 10; i++) mark.update(true);
		expect(el.writes()).toBe(after);
	});
	it('off (no element), it does nothing', () => {
		const mark = createDiscMark(null);
		expect(() => mark.update(true)).not.toThrow();
		expect(mark.shown()).toBe(false);
	});
});

describe('trackPanelHeight', () => {
	it('keeps the panel’s height on the root, and again whenever it changes', () => {
		const panel = { offsetHeight: 120.4 } as HTMLElement;
		const props = new Map<string, string>();
		const root = {
			style: {
				getPropertyValue: (k: string) => props.get(k) ?? '',
				setProperty: (k: string, v: string) => void props.set(k, v)
			}
		} as unknown as HTMLElement;
		let changed: (() => void) | null = null;
		class Observer {
			constructor(cb: () => void) {
				changed = cb;
			}
			observe() {}
		}
		trackPanelHeight(panel, root, Observer as unknown as typeof ResizeObserver);
		expect(props.get(PANEL_HEIGHT_VAR)).toBe('120px');
		(panel as { offsetHeight: number }).offsetHeight = 64;
		changed!();
		expect(props.get(PANEL_HEIGHT_VAR)).toBe('64px');
	});
});

describe('outside the panel, the pilot’s own (#555, #552)', () => {
	const html = read('../../../index.html');
	const css = read('../../style.css') + '\n' + read('../theme.css');

	it('stands outside the instruments’ panel, not in it', () => {
		const panel = html.slice(html.indexOf('<aside id="instruments"'), html.indexOf('</aside>'));
		expect(panel).not.toContain('id="disc"');
		expect(html).toContain('id="disc"');
	});
	it('no telemetry rule hides it or boots it up: it stays on foot', () => {
		const telemetryRules = css
			.split('}')
			.filter((rule) => rule.includes('data-telemetry'))
			.join('}');
		expect(telemetryRules).toContain('#meters');
		expect(telemetryRules).not.toContain('#disc');
	});
	it('says disc, never cassette or tape, to the player', () => {
		expect(DISC_NAME).toBe("Minmei's disc");
		const mark = html.slice(
			html.indexOf('id="disc"'),
			html.indexOf('</div>', html.indexOf('id="disc"'))
		);
		expect(mark.toLowerCase()).toContain('disc');
		expect(mark.toLowerCase()).not.toMatch(/cassette|tape/);
	});
});
