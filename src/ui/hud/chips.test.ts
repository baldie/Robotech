import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { EXPERIMENTS } from '../../core/experiments';
import {
	chipActions,
	chipRadial,
	glyphDevice,
	pickPrompts,
	transformChips,
	useChips,
	type ChipView
} from './chips';

const read = (path: string) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8');
const brief = (chips: readonly ChipView[]) =>
	chips.map((c) => `${c.key ?? '_'} ${c.word}${c.hold ? ' (hold)' : ''}${c.dim ? ' (dim)' : ''}`);

describe('Input prompts: one language (#1480)', () => {
	it('is an Experimental choice whose first option is today’s two styles', () => {
		const e = EXPERIMENTS.find((x) => x.param === 'prompts');
		expect(e?.kind).toBe('choice');
		expect(e?.label).toBe('Input prompts');
		expect(e?.options[0]?.value).toBeNull();
		expect(e?.options.map((o) => o.value)).toEqual([null, 'chips', 'plate']);
	});

	it('reads ?prompts=: chips or plate, anything else today’s two styles', () => {
		expect(pickPrompts('')).toBe('two');
		expect(pickPrompts('?prompts=chips')).toBe('chips');
		expect(pickPrompts('?prompts=PLATE')).toBe('plate');
		expect(pickPrompts('?prompts=nonsense')).toBe('two');
	});

	it('?glyphs= draws another device’s glyphs, for a capture; else the device in hand', () => {
		expect(glyphDevice('', 'mouse')).toBe('mouse');
		expect(glyphDevice('?glyphs=pad', 'mouse')).toBe('gamepad');
		expect(glyphDevice('?glyphs=touch', 'gamepad')).toBe('touch');
		expect(glyphDevice('?glyphs=keys', 'touch')).toBe('mouse');
	});
});

describe('the centre’s chips: what you can press right now (#1480)', () => {
	it('a key that taps and holds shows two chips, tap on top, the hold under it with its ring', () => {
		expect(brief(useChips('inRepair', null, 'mouse', false, 0))).toEqual([
			'F Get in',
			'F Repair (hold)'
		]);
		expect(brief(useChips('lower', null, 'mouse', false, 0))).toEqual([
			'F Get out',
			'F Lower lift (hold)'
		]);
		// Parked in the hall (#1490): tap F gets out, hold F raises the lift.
		expect(brief(useChips('raise', null, 'mouse', false, 0))).toEqual([
			'F Get out',
			'F Raise lift (hold)'
		]);
	});

	it('a hold alone is one hold chip', () => {
		expect(brief(useChips('repair', null, 'mouse', false, 0))).toEqual(['F Repair (hold)']);
		// Parked in the hall where the pilot can't get out (#1490): the lift's hold alone.
		expect(brief(useChips('raiseOnly', null, 'mouse', false, 0))).toEqual(['F Raise lift (hold)']);
	});

	it('a press is one chip, its glyph the device’s: F, the pad’s B, a bare cap on touch', () => {
		expect(brief(useChips('kit', null, 'mouse', false, 0))).toEqual(['F Take repair kit']);
		expect(brief(useChips('kit', null, 'gamepad', false, 0))).toEqual(['B Take repair kit']);
		expect(brief(useChips('kit', null, 'touch', false, 0))).toEqual(['_ Take repair kit']);
	});

	it('only the hold chip carries the fill and the held look', () => {
		const [tap, hold] = useChips('inRepair', null, 'mouse', true, 0.4);
		expect(tap).toMatchObject({ fill: 0, held: false, role: 'tap' });
		expect(hold).toMatchObject({ fill: 0.4, held: true, role: 'hold' });
		// Not held, the ring still shows how far a repair got.
		expect(useChips('repair', null, 'mouse', false, 0.4)[0]).toMatchObject({
			fill: 0.4,
			held: false
		});
	});

	it('a beacon off a roof is dimmed with its reason, and takes no press', () => {
		const [chip] = useChips('roof', null, 'mouse', false, 0);
		expect(chip).toMatchObject({ word: 'Needs a rooftop', dim: true, role: 'none' });
	});

	it('getting into a car you stand beside is centred (finding 2); getting out is not', () => {
		expect(brief(useChips(null, 'in', 'mouse', false, 0))).toEqual(['F Get in']);
		expect(brief(useChips(null, 'dead', 'mouse', false, 0))).toEqual(['F Get in']);
		expect(useChips(null, 'out', 'mouse', false, 0)).toEqual([]);
		expect(useChips(null, 'slow', 'mouse', false, 0)).toEqual([]);
		// On a roof with the beacon, the car's Get in is the press (the roof takes none).
		expect(brief(useChips('roof', 'in', 'mouse', false, 0))).toEqual(['F Get in']);
	});

	it('nothing to do, nothing shown', () => {
		expect(useChips(null, null, 'mouse', false, 0)).toEqual([]);
	});
});

describe('Transform’s chips: tap and hold on one key (#1480)', () => {
	it('names where a tap and a hold take you, the hold under the tap', () => {
		expect(transformChips('fighter', true, 'mouse', 0)).toMatchObject({
			tap: { word: 'Guardian', key: 'X' },
			hold: { word: 'Battloid', key: 'X' }
		});
		expect(transformChips('guardian', true, 'mouse', 0)).toMatchObject({
			tap: { word: 'Fighter' },
			hold: { word: 'Battloid' }
		});
		expect(transformChips('battloid', true, 'mouse', 0)).toMatchObject({
			tap: { word: 'Guardian' },
			hold: { word: 'Fighter' }
		});
	});

	it('no Battloid, no hold chip; the pad’s and touch’s glyphs', () => {
		expect(transformChips('guardian', false, 'mouse', 0).hold).toBeNull();
		expect(transformChips('guardian', true, 'gamepad', 0).tap.key).toBe('Y');
		expect(transformChips('guardian', true, 'touch', 0.5).hold).toMatchObject({
			key: null,
			fill: 0.5
		});
	});
});

describe('a chip under the finger or the mouse (#1480)', () => {
	it('a press chip presses on the way down and holds while down, as the key', () => {
		expect(chipActions('press', 'down')).toEqual(['press', 'holdOn']);
		expect(chipActions('press', 'up')).toEqual(['holdOff']);
	});

	it('a tap chip fires the whole tap on release, never a hold however long it is kept down', () => {
		expect(chipActions('tap', 'down')).toEqual([]);
		expect(chipActions('tap', 'up')).toEqual(['press', 'holdOn', 'holdOff']);
	});

	it('a hold chip only holds: let go early, nothing is pressed', () => {
		expect(chipActions('hold', 'down')).toEqual(['holdOn']);
		expect(chipActions('hold', 'up')).toEqual(['holdOff']);
		expect([...chipActions('hold', 'down'), ...chipActions('hold', 'up')]).not.toContain('press');
	});

	it('a dimmed chip does nothing', () => {
		expect(chipActions('none', 'down')).toEqual([]);
		expect(chipActions('none', 'up')).toEqual([]);
	});
});

describe('Tab reach (#1480)', () => {
	const html = read('../../../index.html');
	it('the centre’s hold chip is no new focusable element: not a button, no tabindex', () => {
		const tag = html.match(/<([a-z]+)[^>]*id="use-hold"[^>]*>/);
		expect(tag?.[1]).toBe('div');
		expect(tag?.[0]).not.toMatch(/tabindex/);
	});

	it('Transform’s hold chip is the Battloid button already in the column', () => {
		expect(html).toMatch(/<button id="battloid" type="button"/);
	});
});

describe('a centre chip drawn by the radial (#1480)', () => {
	it('rings only a hold, and carries the dimmed look', () => {
		const [tap, hold] = useChips('inRepair', null, 'mouse', false, 0.3);
		expect(chipRadial(tap!)).toMatchObject({ label: 'Get in', ring: false, key: 'F' });
		expect(chipRadial(hold!)).toMatchObject({ label: 'Repair', ring: true, fill: 0.3 });
		expect(chipRadial(useChips('roof', null, 'mouse', false, 0)[0]!).dim).toBe(true);
	});
});
