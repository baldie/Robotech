import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { controlRows, setUseKeyScheme } from '../../core/input/bindings';
import type { ExitOffer } from './exitButton';
import { bindRepairRadial, type RadialElement } from './repairRadial';
import {
	buttonKey,
	cornerOffer,
	labelThumbButtons,
	pickUse,
	useGlyph,
	useLabel,
	useView,
	type KeyedElement
} from './usePrompt';
import { bindDriveButton, driveLabel } from './driveButton';
import { MODE_CAPS } from '../../core/playerMode';

const read = (path: string) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8');

afterEach(() => setUseKeyScheme('new'));

describe('the Use prompt (#920)', () => {
	it('shows the glyph for the device: F on a keyboard, the pad’s B, a plain cap on touch', () => {
		expect(useGlyph('mouse')).toBe('F');
		expect(useGlyph('gamepad')).toBe('B');
		expect(useGlyph('touch')).toBeNull();
	});

	it('says what the Use does here and now', () => {
		const said: [ExitOffer, string][] = [
			['in', 'Get in'],
			['out', 'Get out'],
			['kit', 'Take repair kit'],
			['reach', 'Reach in'],
			['take', 'Take disc'],
			['play', 'Play disc']
		];
		for (const [offer, words] of said) expect(useLabel(offer)).toBe(words);
	});

	it('names press and hold both where they differ, and the hold alone out of the seat’s reach', () => {
		expect(useLabel('inRepair')).toBe('Get in · Hold: Repair');
		expect(useLabel('repair')).toBe('Hold: Repair');
	});

	it('is hidden when the Use would do nothing', () => {
		expect(useLabel(null)).toBeNull();
		expect(useView(null, 'mouse', true, 0.5)).toBeNull();
	});

	it('draws the ring only while a hold fills, and never for a press', () => {
		expect(useView('inRepair', 'mouse', false, 0.4)).toEqual({
			fill: 0,
			held: false,
			key: 'F',
			label: 'Get in · Hold: Repair',
			ring: false
		});
		expect(useView('inRepair', 'mouse', true, 0.4)).toMatchObject({
			fill: 0.4,
			held: true,
			ring: true
		});
		// Get in has no hold: holding the key draws no ring.
		expect(useView('in', 'gamepad', true, 0.4)).toEqual({
			fill: 0,
			held: false,
			key: 'B',
			label: 'Get in',
			ring: false
		});
	});

	it('follows the binding table: under `?usekey=old` the glyph is G', () => {
		setUseKeyScheme('old');
		expect(useGlyph('mouse')).toBe('G');
	});

	it('writes the words beside the cap, and the bare cap without a ring', () => {
		const attrs = new Map<string, boolean>([['hidden', true]]);
		const classes = new Set<string>();
		const letter = { textContent: '' as string | null };
		const words = { textContent: '' as string | null, hidden: true };
		const arc = { style: { setProperty: () => {} } };
		const el: RadialElement = {
			toggleAttribute: (name, on) => void attrs.set(name, on),
			classList: { toggle: (name, on) => void (on ? classes.add(name) : classes.delete(name)) },
			querySelector: (s) =>
				s === '.fill' ? arc : s === '.key' ? letter : s === '.say' ? words : null
		};
		const prompt = bindRepairRadial(el);
		prompt.show(useView('in', 'mouse', false, 0));
		expect(attrs.get('hidden')).toBe(false);
		expect(letter.textContent).toBe('F');
		expect(words).toEqual({ textContent: 'Get in', hidden: false });
		expect(classes.has('bare')).toBe(true);
		prompt.show(useView('inRepair', 'mouse', true, 0.5));
		expect(classes.has('bare')).toBe(false);
		expect(classes.has('held')).toBe(true);
		prompt.show(null);
		expect(attrs.get('hidden')).toBe(true);
		// #754's radial, as `?usekey=old` draws it: no words, the ring always.
		prompt.show({ fill: 0.2, held: false, key: 'G' });
		expect(words.hidden).toBe(true);
		expect(classes.has('bare')).toBe(false);
	});

	it('has its words in the page, placed to the right of the cap', () => {
		const html = read('../../../index.html');
		expect(html).toMatch(/<span class="say" hidden><\/span>/);
		const style = read('../../style.css');
		expect(style).toMatch(/#repair-radial \.say \{[^}]*left: calc\(100% \+ 0\.5rem\);/);
		const theme = read('../theme.css');
		expect(theme).toMatch(
			/#repair-radial\.bare :is\(\.edge, \.track, \.fill\) \{[^}]*display: none;/
		);
	});
});

describe('the thumb buttons show their key (#920 item 7)', () => {
	it('on a keyboard: Transform (X), Fire (Q), Missiles (Z), Jump (Space)', () => {
		expect(buttonKey('transform', 'mouse')).toBe('X');
		expect(buttonKey('fire', 'mouse')).toBe('Q');
		expect(buttonKey('missile', 'mouse')).toBe('Z');
		expect(buttonKey('hop', 'mouse')).toBe('Space');
	});

	it('on a pad: Y, RT on the legs and B in Fighter, X, X', () => {
		expect(buttonKey('transform', 'gamepad')).toBe('Y');
		expect(buttonKey('fire', 'gamepad')).toBe('RT');
		expect(buttonKey('fire', 'gamepad', true)).toBe('B');
		expect(buttonKey('missile', 'gamepad')).toBe('X');
		// In the Cyclone's armour the missiles are RB, not X (#4245).
		expect(buttonKey('missile', 'gamepad', false, true)).toBe('RB');
		expect(buttonKey('missile', 'mouse', false, true)).toBe('Z');
		expect(buttonKey('hop', 'gamepad')).toBe('X');
	});

	it('none on touch, where the button is the control', () => {
		for (const id of ['transform', 'fire', 'missile', 'hop'] as const)
			expect(buttonKey(id, 'touch')).toBeNull();
	});

	it('writes data-key only when it changes, and takes it away on touch', () => {
		const attrs = new Map<string, string>();
		let writes = 0;
		const el: KeyedElement = {
			getAttribute: (n) => attrs.get(n) ?? null,
			setAttribute: (n, v) => {
				writes++;
				attrs.set(n, v);
			},
			removeAttribute: (n) => void attrs.delete(n)
		};
		labelThumbButtons({ transform: el, fire: null }, 'mouse', false);
		labelThumbButtons({ transform: el }, 'mouse', false);
		expect(attrs.get('data-key')).toBe('X');
		expect(writes).toBe(1);
		labelThumbButtons({ transform: el }, 'touch', false);
		expect(attrs.has('data-key')).toBe(false);
	});

	it('the CSS shows it after the name, "Transform (X)"', () => {
		const style = read('../../style.css');
		expect(style).toMatch(/\[data-key\]::after \{\s*content: ' \(' attr\(data-key\) '\)';/);
	});
});

describe('the Drop button and the hand’s prompt (#924)', () => {
	it('the Drop button shows G on a keyboard, the pad’s Y, nothing on touch', () => {
		expect(buttonKey('drop', 'mouse')).toBe('G');
		expect(buttonKey('drop', 'gamepad')).toBe('Y');
		expect(buttonKey('drop', 'touch')).toBeNull();
	});

	it('under `?usekey=old` it is V, never the Use key', () => {
		setUseKeyScheme('old');
		expect(buttonKey('drop', 'mouse')).toBe('V');
		expect(useGlyph('mouse')).toBe('G');
	});

	it('Pick up takes the Use; no full-hand prompt is left (#1254)', () => {
		expect(useView('pick', 'mouse', false, 0)).toMatchObject({ key: 'F', label: 'Pick up' });
	});

	it('labels the Drop button with the others, and its key shows after the name', () => {
		const attrs = new Map<string, string>();
		const el: KeyedElement = {
			getAttribute: (n) => attrs.get(n) ?? null,
			setAttribute: (n, v) => void attrs.set(n, v),
			removeAttribute: (n) => void attrs.delete(n)
		};
		labelThumbButtons({ drop: el }, 'mouse', false);
		expect(attrs.get('data-key')).toBe('G');
		labelThumbButtons({ drop: el }, 'touch', false);
		expect(attrs.has('data-key')).toBe(false);
		expect(read('../../style.css')).toMatch(/#hop, #drop, #exit\)\[data-key\]::after/);
	});
});

describe('the centre is for what is in front of you, not what is always there (#942)', () => {
	it('in the Veritech standing still: no centred prompt, a Get out (F) side button', () => {
		expect(pickUse('out')).toEqual({ centre: null, side: 'out' });
		expect(useView(pickUse('out').centre, 'mouse', false, 0)).toBeNull();
		expect(buttonKey('exit', 'mouse')).toBe('F');
		expect(buttonKey('exit', 'gamepad')).toBe('B');
		expect(buttonKey('exit', 'touch')).toBeNull();
	});

	it('on foot beside the Veritech: the centred "F Get in", and no side button', () => {
		expect(pickUse('in')).toEqual({ centre: 'in', side: null });
		expect(useView(pickUse('in').centre, 'mouse', false, 0)).toMatchObject({
			key: 'F',
			label: 'Get in'
		});
	});

	it('Battloid offers only Get out on the side: no cover offers (#1108)', () => {
		expect(MODE_CAPS.battloid.side).toEqual(['out']);
		expect(pickUse('out', MODE_CAPS.battloid.side)).toEqual({ centre: null, side: 'out' });
	});

	it('keeps the proximity actions centred: the repair, pickups, reaching in', () => {
		for (const offer of ['inRepair', 'repair', 'kit', 'pick', 'take', 'reach'] as const)
			expect(pickUse(offer)).toEqual({ centre: offer, side: null });
		expect(pickUse(null)).toEqual({ centre: null, side: null });
	});

	it('the side button shows its key after the name, "Get out (F)"', () => {
		const attrs = new Map<string, string>();
		const el: KeyedElement = {
			getAttribute: (n) => attrs.get(n) ?? null,
			setAttribute: (n, v) => void attrs.set(n, v),
			removeAttribute: (n) => void attrs.delete(n)
		};
		labelThumbButtons({ exit: el }, 'mouse', false);
		expect(attrs.get('data-key')).toBe('F');
		expect(read('../../style.css')).toMatch(/#drop, #exit\)\[data-key\]::after/);
	});
});

describe('the car’s button is the Use (#1383)', () => {
	it('says Get in and Get out, never Drive', () => {
		expect(driveLabel('in')).toBe('Get in');
		expect(driveLabel('dead')).toBe('Get in');
		expect(driveLabel('out')).toBe('Get out');
		for (const offer of ['in', 'dead', 'out'] as const)
			expect(driveLabel(offer)).not.toMatch(/drive/i);
	});

	it('carries the Use’s glyph: F, the pad’s B, nothing on touch', () => {
		expect(buttonKey('drive', 'mouse')).toBe('F');
		expect(buttonKey('drive', 'gamepad')).toBe('B');
		expect(buttonKey('drive', 'touch')).toBeNull();
		expect(buttonKey('drive', 'mouse')).toBe(buttonKey('exit', 'mouse'));
	});

	it('shows no button at all while too fast to get out (#1473)', () => {
		const button = {
			hidden: true,
			textContent: '',
			classList: { toggle() {} },
			addEventListener() {}
		} as unknown as HTMLElement;
		const drive = bindDriveButton(button, { pressExit() {} });
		drive.show('out');
		expect(button.hidden).toBe(false);
		expect(button.textContent).toBe('Get out');
		drive.show('slow');
		expect(button.hidden).toBe(true);
		expect(button.textContent).not.toMatch(/slow/i);
		drive.show('out');
		expect(button.hidden).toBe(false);
	});

	it('the Use’s glyph on the car button is the Use’s key, never dropped for Slow down', () => {
		const attrs = new Map<string, string>();
		const el: KeyedElement = {
			getAttribute: (n) => attrs.get(n) ?? null,
			setAttribute: (n, v) => void attrs.set(n, v),
			removeAttribute: (n) => void attrs.delete(n)
		};
		labelThumbButtons({ drive: el }, 'mouse', false);
		expect(attrs.get('data-key')).toBe('F');
	});

	it('lists the Use as the way in and out of a car', () => {
		const rows = controlRows('tilt', false, true, true, false, false, true, true);
		const car = rows.find((r) => r.action === 'On foot: get in / out of a car');
		expect(car?.keys).toBe('F beside a car');
		expect(car?.pad).toBe('B beside a car');
		expect(JSON.stringify(rows)).not.toMatch(/Drive button|\bE beside/);
	});
});

describe('the grapple’s mash on touch (#2355)', () => {
	it('says tap on touch, where the prompt is the button; mash elsewhere', () => {
		expect(useView('wrestle', 'touch', false, 0)).toMatchObject({
			key: null,
			label: 'Tap fast to throw'
		});
		expect(useView('wrestle', 'mouse', false, 0)?.label).toBe('Mash to throw');
		// The ring round the cap is the mash's meter (#2418): drawn the whole grip, at its fill.
		expect(useView('wrestle', 'mouse', false, 0, 0.6)).toMatchObject({
			ring: true,
			fill: 0.6,
			key: 'F',
			label: 'Mash to throw'
		});
		expect(useView('grab', 'touch', false, 0)?.label).toBe('Grab');
	});
});

describe('the way out of a Shock Trooper’s claw (#4073)', () => {
	it('is the Use on every device, pressed again and again, the ring how near it is', () => {
		const shown = (device: 'mouse' | 'gamepad' | 'touch') =>
			useView('struggle', device, false, 0, 0.4);
		const ring = { ring: true, fill: 0.4, held: true };
		expect(shown('mouse')).toMatchObject({
			...ring,
			key: 'F',
			label: 'Press repeatedly to break free'
		});
		expect(shown('gamepad')).toMatchObject({ ...ring, key: 'B' });
		// The prompt is the button there: no key to name.
		expect(shown('touch')).toMatchObject({ ...ring, key: null, label: 'Tap fast to break free' });
		expect(pickUse('struggle').centre).toBe('struggle');
	});
});

describe('the canister Throw prompt (#3820)', () => {
	it('moves to the corner only for a canister to throw', () => {
		expect(cornerOffer('throw')).toBe(true);
		expect(cornerOffer('pickThrow')).toBe(true);
		for (const o of [
			'out',
			'in',
			'repair',
			'plant',
			'mine',
			'pull',
			'wrestle',
			'carry',
			null
		] as const)
			expect(cornerOffer(o as ExitOffer)).toBe(false);
	});
});
