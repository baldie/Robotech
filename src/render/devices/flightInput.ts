import type { InputIntent } from '../../core/input/intent';

type Commands = Omit<InputIntent, 'throttle'> & { throttleRate: number };
const flightKeys = new Set([
	'ArrowUp',
	'ArrowDown',
	'ArrowLeft',
	'ArrowRight',
	'KeyQ',
	'KeyE',
	'KeyW',
	'KeyS',
	'ShiftLeft',
	'ShiftRight'
]);
const clampAxis = (value: number) => Math.max(-1, Math.min(1, value));

function stick(value = 0) {
	if (Math.abs(value) <= 0.15) return 0;
	return Math.sign(value) * ((Math.min(1, Math.abs(value)) - 0.15) / 0.85);
}

function readPad(pad: Gamepad): Commands {
	const button = (index: number) => pad.buttons[index]?.value ?? 0;
	return {
		yaw: stick(pad.axes[0]),
		pitch: stick(-(pad.axes[1] ?? 0)),
		roll: button(5) - button(4),
		throttleRate: button(7) - button(6),
		boost: pad.buttons[0]?.pressed ?? false
	};
}

function active(command: Commands) {
	return !!(command.yaw || command.pitch || command.roll || command.throttleRate || command.boost);
}

// Compare with the last deliberate position so stick jitter cannot steal control.
function moved(a: Commands, b: Commands) {
	return (
		a.boost !== b.boost ||
		(['yaw', 'pitch', 'roll', 'throttleRate'] as const).some(
			(key) => Math.abs(a[key] - b[key]) > 0.025
		)
	);
}

export function createFlightInput(canvas: HTMLCanvasElement) {
	const events = new AbortController();
	const options = { signal: events.signal };
	const keys = new Set<string>();
	const history = new Map<number, { last: Commands; sequence: number }>();
	const blocked = new Set<number>();
	let sequence = 0;
	let activePad: number | null = null;
	let padCommands: Commands | undefined;
	let throttle = 0.5;
	let reticle = { x: 0, y: 0 };
	let awaitRelease = false;

	const flightFocused = () =>
		!document.hidden &&
		document.hasFocus() &&
		(document.activeElement === canvas || document.activeElement === document.body);
	function useMouse() {
		activePad = null;
		padCommands = undefined;
	}
	function center() {
		reticle = { x: 0, y: 0 };
	}
	function clear() {
		keys.clear();
		center();
		useMouse();
		history.clear();
		blocked.clear();
		awaitRelease = true;
	}

	canvas.addEventListener('pointerdown', () => canvas.focus({ preventScroll: true }), options);
	canvas.addEventListener(
		'mousemove',
		(event) => {
			if (!flightFocused()) return;
			const box = canvas.getBoundingClientRect();
			if (box.width === 0 || box.height === 0) return;
			reticle = {
				x: clampAxis(((event.clientX - box.left) * 2) / box.width - 1),
				y: clampAxis(((event.clientY - box.top) * 2) / box.height - 1)
			};
			useMouse();
		},
		options
	);
	canvas.addEventListener('mouseleave', center, options);
	canvas.addEventListener(
		'keydown',
		(event) => {
			if (
				!flightFocused() ||
				event.ctrlKey ||
				event.altKey ||
				event.metaKey ||
				!flightKeys.has(event.code)
			)
				return;
			event.preventDefault();
			if (!event.repeat) {
				keys.add(event.code);
				useMouse();
			}
		},
		options
	);
	canvas.addEventListener(
		'keyup',
		(event) => {
			keys.delete(event.code);
		},
		options
	);
	canvas.addEventListener('blur', clear, options);
	window.addEventListener('blur', clear, options);
	document.addEventListener(
		'focusin',
		() => {
			if (!flightFocused()) clear();
		},
		options
	);
	document.addEventListener(
		'visibilitychange',
		() => {
			if (document.hidden) clear();
		},
		options
	);

	function pollFrame() {
		if (!flightFocused()) return;
		let pads: (Gamepad | null)[];
		try {
			pads = navigator.getGamepads?.() ?? [];
		} catch {
			// Embedded previews can disable the Gamepad API via Permissions Policy.
			pads = [];
		}
		const connected = new Map<number, Commands>();
		for (const pad of pads) {
			if (!pad?.connected || pad.mapping !== 'standard') continue;
			const commands = readPad(pad);
			connected.set(pad.index, commands);
			if (awaitRelease && active(commands)) blocked.add(pad.index);
			if (!active(commands)) blocked.delete(pad.index);
			if (blocked.has(pad.index)) continue;
			const prev = history.get(pad.index);
			if (active(commands) && (!prev || !active(prev.last) || moved(commands, prev.last))) {
				history.set(pad.index, { last: commands, sequence: ++sequence });
				activePad = pad.index;
				center();
			} else if (!active(commands) && prev) {
				prev.last = commands;
			}
		}
		awaitRelease = false;
		for (const index of blocked) if (!connected.has(index)) blocked.delete(index);
		for (const index of history.keys()) if (!connected.has(index)) history.delete(index);
		if (activePad !== null && !connected.has(activePad)) {
			activePad = null;
			let latest = 0;
			for (const [index, previous] of history) {
				if (previous.sequence > latest && active(connected.get(index)!)) {
					activePad = index;
					latest = previous.sequence;
				}
			}
		}
		padCommands = activePad === null ? undefined : connected.get(activePad);
	}

	const held = (key: string) => Number(keys.has(key));
	function sampleStep(dtMs: number): InputIntent {
		const commands = padCommands ?? {
			pitch: clampAxis(-reticle.y + held('ArrowUp') - held('ArrowDown')),
			yaw: clampAxis(reticle.x + held('ArrowRight') - held('ArrowLeft')),
			roll: held('KeyE') - held('KeyQ'),
			boost: keys.has('ShiftLeft') || keys.has('ShiftRight'),
			throttleRate: held('KeyW') - held('KeyS')
		};
		throttle = Math.max(0, Math.min(1, throttle + (commands.throttleRate * dtMs) / 2000));
		const { pitch, yaw, roll, boost } = commands;
		return { pitch, yaw, roll, boost, throttle };
	}
	return {
		pollFrame,
		sampleStep,
		clear,
		reset() {
			clear();
			throttle = 0.5;
		},
		dispose() {
			events.abort();
			clear();
		},
		get device(): 'mouse' | 'gamepad' {
			return activePad === null ? 'mouse' : 'gamepad';
		},
		get throttle() {
			return throttle;
		},
		get reticle() {
			return reticle;
		}
	};
}
