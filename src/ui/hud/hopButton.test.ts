import { expect, it } from 'vitest';
import { bindHopButton } from './hopButton';

function setup() {
	const button = new EventTarget() as unknown as HTMLElement;
	button.hidden = true;
	const calls: string[] = [];
	const hop = bindHopButton(button, { pressHop: () => calls.push('hop') }, () =>
		calls.push('refocus')
	);
	const emit = (type: string, fields = {}) => {
		const event = Object.assign(new Event(type, { cancelable: true }), fields);
		button.dispatchEvent(event);
		return event;
	};
	return { button, calls, emit, hop };
}

it('hops on the press, and hands focus back on the release (#705)', () => {
	const { calls, emit } = setup();
	emit('pointerdown', { pointerType: 'touch' });
	emit('pointerup', { pointerType: 'touch' });
	emit('click', { detail: 1 });
	expect(calls).toEqual(['hop', 'refocus', 'refocus']);
});

it('never takes focus, and brings up no callout', () => {
	const { emit } = setup();
	for (const type of ['pointerdown', 'mousedown', 'touchstart', 'contextmenu', 'selectstart'])
		expect(emit(type).defaultPrevented).toBe(true);
});

it('hops once from the keyboard on the focused button', () => {
	const { calls, emit } = setup();
	emit('click', { detail: 0 });
	expect(calls).toEqual(['hop', 'refocus']);
});

it('shows and hides', () => {
	const { button, hop } = setup();
	hop.show(true);
	expect(button.hidden).toBe(false);
	hop.show(false);
	expect(button.hidden).toBe(true);
});

it('holds jump from pointerdown until release, cancel, lost capture or hiding (#3596)', () => {
	for (const release of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
		const button = Object.assign(new EventTarget(), { hidden: false }) as unknown as HTMLElement;
		const events: string[] = [];
		bindHopButton(
			button,
			{
				pressHop: () => events.push('press'),
				holdHop: (down) => events.push(down ? 'down' : 'up')
			},
			() => events.push('refocus')
		);
		button.dispatchEvent(new Event('pointerdown', { cancelable: true }));
		button.dispatchEvent(new Event('pointerleave', { cancelable: true }));
		expect(events, release).toEqual(['press', 'down']);
		button.dispatchEvent(new Event(release, { cancelable: true }));
		expect(events, release).toEqual(
			release === 'pointerup' ? ['press', 'down', 'up', 'refocus'] : ['press', 'down', 'up']
		);
	}
	// Hiding releases a held jump, and keyboard click stays a tap.
	const button = Object.assign(new EventTarget(), { hidden: true }) as unknown as HTMLElement;
	const holds: boolean[] = [];
	const hop = bindHopButton(
		button,
		{ pressHop: () => {}, holdHop: (down) => holds.push(down) },
		() => {}
	);
	hop.show(true);
	button.dispatchEvent(new Event('pointerdown', { cancelable: true }));
	hop.show(false);
	expect(holds).toEqual([true, false]);
	button.dispatchEvent(Object.assign(new Event('click', { cancelable: true }), { detail: 0 }));
	expect(holds).toEqual([true, false]);
});
