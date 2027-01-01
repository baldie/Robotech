import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { before, bikeBeside, cellBySeized, rules } from '../../core/earth/flowers.checks';
import {
	at as atScrap,
	placeOf as scrapPlaceOf,
	rules as scrapRules
} from '../../core/earth/scrap.checks';
import type { PartOffer } from '../../core/earth/alphaPile';
import { driveOffer, offersBike, useOffer, type Run } from '../../core/run';
import {
	chipActions,
	chipRadial,
	glyphDevice,
	transformChips,
	useChips,
	type ChipView
} from './chips';
import type { ExitOffer } from './exitButton';
import { useView } from './usePrompt';

const read = (path: string) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8');
const brief = (chips: readonly ChipView[]) =>
	chips.map((c) => `${c.key ?? '_'} ${c.word}${c.hold ? ' (hold)' : ''}${c.dim ? ' (dim)' : ''}`);

describe('Input prompts: one language (#1480)', () => {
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
	});

	it('a press is one chip, its glyph the device’s: F, the pad’s B, a bare cap on touch', () => {
		expect(brief(useChips('kit', null, 'mouse', false, 0))).toEqual(['F Take repair kit']);
		// A bike (#2894) is got on.
		expect(brief(useChips(null, 'in', 'mouse', false, 0, null, true))).toEqual(['F Get on']);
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

describe('the Alpha Fighter’s repair (#4362)', () => {
	it('pulls the cloth and repairs by a hold, and says what is still to pay', () => {
		for (const device of ['mouse', 'gamepad', 'touch'] as const) {
			const chips = (offer: 'uncover' | 'mendAlpha' | 'mendShort', price: number | null) =>
				useChips(offer, null, device, true, 0.4, null, false, price);
			const held = { hold: true, fill: 0.4, held: true, role: 'pressHold' };
			expect(chips('uncover', null)).toMatchObject([{ word: 'Pull the cloth', ...held }]);
			expect(chips('mendAlpha', 8)).toMatchObject([{ word: 'Repair · 8 scrap', ...held }]);
			expect(chips('mendShort', 3)).toMatchObject([{ word: 'Needs 3 scrap', dim: true }]);
			const word = (offer: 'mendAlpha' | 'mendShort', price: number) =>
				useView(offer, device, true, 0.4, null, price);
			expect(word('mendAlpha', 8)).toMatchObject({ label: 'Hold: Repair · 8 scrap', ring: true });
			expect(word('mendShort', 3)).toMatchObject({ label: 'Needs 3 scrap', ring: false });
		}
	});

	it('with something at the pilot’s feet, a tap picks it up over the hold (#4468)', () => {
		for (const device of ['mouse', 'gamepad', 'touch'] as const) {
			const pick = { word: 'Pick up', hold: false, role: 'tap' };
			const held = { hold: true, fill: 0.4, held: true, role: 'pressHold' };
			for (const [offer, price, word] of [
				['pickUncover', null, 'Pull the cloth'],
				['pickMend', 8, 'Repair · 8 scrap']
			] as const) {
				const chips = useChips(offer, null, device, true, 0.4, null, false, price);
				expect(chips).toMatchObject([pick, { word, ...held }]);
				const view = useView(offer, device, true, 0.4, null, price);
				expect(view).toMatchObject({ label: `Pick up · Hold: ${word}`, ring: true });
			}
		}
	});

	it('says what a part would cost over the tap that gets in, and what is stored at the bench (#4368)', () => {
		const first = { part: 'guns', cans: 5, scrap: 0, short: false } as const;
		const big = { part: 'shields', cans: 10, scrap: 50, short: true } as const;
		const says = (offer: ExitOffer, stored: number, part: PartOffer | null = null) =>
			useChips(offer, null, 'mouse', false, 0, null, false, null, { stored, part }).map(
				(c) => `${c.role}: ${c.word}`
			);
		expect(says('upgrade', 7, first)).toEqual([
			'tap: Get in',
			'pressHold: Upgrade guns · 5 canisters'
		]);
		expect(says('pickUpgrade', 7, first)[0]).toBe('tap: Pick up');
		expect(says('in', 4, big)).toEqual([
			'press: Get in',
			'none: Upgrade shields: needs 10 canisters + 50 scrap (4 stored)'
		]);
		// With nothing to buy it is only got into.
		expect(says('in', 4)).toEqual(['press: Get in']);
		expect(says('takeCan', 7)).toEqual(['pressHold: Take canister · 7 stored']);
		expect(says('pileIs', 1)).toEqual(['none: 1 canister stored']);
		expect(says('pileIs', 0)).toEqual(['none: Bring Protoculture here']);
		const old = (offer: ExitOffer, part: PartOffer | null) =>
			useView(offer, 'mouse', true, 0.5, null, null, { stored: 7, part });
		expect(old('upgrade', first)).toMatchObject({
			label: 'Get in · Hold: Upgrade guns · 5 canisters',
			ring: true
		});
		expect(old('takeCan', null)).toMatchObject({ label: 'Hold: Take canister · 7 stored' });
	});

	it('with no scrap, the bike beside it still says Get on (#4437)', () => {
		for (const drive of ['in', 'dead'] as const) {
			const chips = useChips('mendShort', drive, 'touch', false, 0, null, true, 8);
			expect(chips).toMatchObject([{ word: 'Get on', role: 'press', dim: false }]);
		}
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

	it('the beacon’s plant chip (#1868) is a hold timed from the press: down presses and holds, with its ring', () => {
		const [chip] = useChips('plant', null, 'touch', false, 0.4);
		expect(chip).toMatchObject({ word: 'Plant beacon', hold: true, fill: 0.4, role: 'pressHold' });
		// A mine's (#2901) is the same.
		const [mine] = useChips('mine', null, 'touch', false, 0.4);
		expect(mine).toEqual({ ...chip, word: 'Plant mine' });
		// Core arms the plant on the press (core/beacon/step beaconHold): the chip must send one.
		expect(chipActions('pressHold', 'down')).toEqual(['press', 'holdOn']);
		expect(chipActions('pressHold', 'up')).toEqual(['holdOff']);
	});

	it('a mine’s drop off the Cyclone (#4017) is the plant’s, in its own word', () => {
		const [plant] = useChips('mine', null, 'touch', true, 0.4);
		for (const drive of ['out', 'slow'] as const)
			expect(useChips('dropMine', drive, 'touch', true, 0.4)).toEqual([
				{ ...plant, word: 'Drop mine' }
			]);
	});

	it('the throw’s chip (#2900) is the plant’s; with something at the pilot’s feet a tap’s is over it', () => {
		const [alone] = useChips('throw', null, 'touch', false, 0.4);
		expect(alone).toMatchObject({ word: 'Throw', hold: true, fill: 0.4, role: 'pressHold' });
		const [tap, hold] = useChips('pickThrow', null, 'touch', false, 0.4);
		expect(tap).toMatchObject({ word: 'Pick up', hold: false, role: 'tap' });
		expect(hold).toEqual(alone);
	});

	it('the pull’s chip (#3227) is a hold with a ring, on every device, under a tap’s when there is one', () => {
		for (const device of ['mouse', 'gamepad', 'touch'] as const) {
			const pull = { word: 'Pull', hold: true, fill: 0.4, held: true, role: 'pressHold' };
			expect(useChips('pull', null, device, true, 0.4)).toMatchObject([pull]);
			expect(useChips('pickPull', null, device, true, 0.4)).toMatchObject([
				{ word: 'Pick up', role: 'tap' },
				pull
			]);
			// The Cyclone beside it still takes a tap.
			const [ride, ...rest] = useChips('pull', 'in', device, true, 0.4, null, true);
			expect([ride!.role, ride!.hold]).toEqual(['tap', false]);
			expect(rest).toMatchObject([pull]);
		}
	});

	it('a shining part’s chip (#3438) says Salvage, a hold with a ring, on every device, over nothing a tap does', () => {
		for (const device of ['mouse', 'gamepad', 'touch'] as const) {
			const salvage = { word: 'Salvage', hold: true, fill: 0.4, held: true, role: 'pressHold' };
			expect(useChips('salvage', null, device, true, 0.4)).toMatchObject([salvage]);
			expect(useChips('pickSalvage', null, device, true, 0.4)).toMatchObject([
				{ word: 'Pick up', role: 'tap' },
				salvage
			]);
			const [ride, ...rest] = useChips('salvage', 'in', device, true, 0.4, null, true);
			expect([ride!.role, ride!.hold]).toEqual(['tap', false]);
			expect(rest).toMatchObject([salvage]);
		}
	});

	it('beside a ripe Flower of Life and the Cyclone, the run’s own offers draw Get on over Pull (#3343)', () => {
		const drawn = (run: Run) => {
			const drive = driveOffer(run, rules);
			return brief(
				useChips(useOffer(run, rules), drive, 'mouse', false, 0, null, offersBike(run, rules))
			);
		};
		const run = before('street');
		expect(drawn(run)).toEqual(['F Pull (hold)']);
		expect(drawn(bikeBeside(run))).toEqual(['F Get on', 'F Pull (hold)']);
		// A dead one still takes the tap, as does a car that never starts beside a cell to throw.
		expect(brief(useChips('pull', 'dead', 'mouse', false, 0, null, true))).toEqual([
			'F Get on',
			'F Pull (hold)'
		]);
		expect(drawn(cellBySeized())).toEqual(['F Get in', 'F Throw (hold)']);
	});

	it('beside a shining part and the Cyclone, or at a wrecked car, the run’s own offers draw Get on / Get in over Salvage (#3942)', () => {
		const drawn = (run: Run, device: 'mouse' | 'gamepad' | 'touch' = 'mouse') => {
			const drive = driveOffer(run, scrapRules);
			return brief(
				useChips(
					useOffer(run, scrapRules),
					drive,
					device,
					false,
					0,
					null,
					offersBike(run, scrapRules)
				)
			);
		};
		const pump = atScrap(scrapPlaceOf('pump'));
		const { position, yaw } = pump.foot!;
		const side = { x: position.x + Math.cos(yaw) * 0.95, z: position.z - Math.sin(yaw) * 0.95 };
		const bike = scrapRules.drive!.standing![0]!.id;
		const byBike: Run = {
			...pump,
			cars: pump.cars!.map((c) => (c.id === bike ? { ...c, ...side } : c))
		};
		expect(drawn(pump)).toEqual(['F Salvage (hold)']);
		expect(drawn(byBike)).toEqual(['F Get on', 'F Salvage (hold)']);
		expect(drawn(byBike, 'touch')).toEqual(['_ Get on', '_ Salvage (hold)']);
		// Empty too (#4095).
		expect(drawn({ ...byBike, tank: { ...byBike.tank!, level: 0 } })).toEqual([
			'F Get on',
			'F Salvage (hold)'
		]);
		const wreck = atScrap(scrapPlaceOf('car'));
		expect(drawn(wreck)).toEqual(['F Get in', 'F Salvage (hold)']);
		expect(drawn(wreck, 'touch')).toEqual(['_ Get in', '_ Salvage (hold)']);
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

describe('the grapple’s ring (#2418)', () => {
	it('is the ring of the struggle in a Shock Trooper’s claw too (#4073)', () => {
		const [chip] = useChips('struggle', null, 'mouse', false, 0, 0.42);
		expect(chip).toMatchObject({ key: 'F', word: 'Press repeatedly to break free', fill: 0.42 });
		expect(chip).toMatchObject({ role: 'press', held: true });
		expect(useChips('struggle', null, 'touch', false, 0, 0.1)[0]?.word).toBe(
			'Tap fast to break free'
		);
	});

	it('is the mash’s meter: the ring drawn round the cap at the grip’s fill, a press chip still', () => {
		const [chip] = useChips('wrestle', null, 'mouse', false, 0, 0.42);
		expect(chip).toMatchObject({ word: 'Mash to throw', key: 'F', role: 'press', fill: 0.42 });
		expect(chipRadial(chip!)).toMatchObject({ ring: true, fill: 0.42, held: true });
		expect(useChips('wrestle', null, 'touch', false, 0, 0.1)[0]?.word).toBe('Tap fast to throw');
	});

	it('no grip, no meter: the plain press as before', () => {
		expect(brief(useChips('wrestle', null, 'mouse', false, 0))).toEqual(['F Mash to throw']);
	});
});
