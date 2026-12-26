/**
 * Pads the browser reports without its standard mapping, whose layout is known
 * (#3256). The game reads the standard order (`PAD`, `PAD_AXES` in bindings); a
 * pad in this table is put into it, and any other is left as it came, so the
 * menu's line still says it cannot be read.
 *
 * Add a pad only with its raw order from a public source or a capture, never a
 * guess, and name the source beside it.
 */
export interface RawPad {
	readonly id: string;
	readonly index: number;
	readonly connected: boolean;
	readonly mapping: string;
	readonly axes: readonly number[];
	readonly buttons: readonly { readonly pressed: boolean; readonly value: number }[];
}

interface PadLayout {
	/** What the id says: the name it starts with, and the hex ids Chromium writes after it. */
	readonly name: string;
	readonly vendor: string;
	readonly product: string;
	/** The raw button behind each standard one, in the standard order. */
	readonly buttons: readonly number[];
	/** The raw axis behind each standard one. */
	readonly axes: readonly number[];
	/** Buttons the browser may leave off the end: 16 without a Home button. */
	readonly leastButtons: number;
}

/**
 * Chrome on Android, for a pad it has no entry for. It puts the buttons and
 * sticks in the standard order from Android's key codes, but does not call the
 * mapping standard, and may add the device's spare buttons and axes at the end:
 * `UnknownGamepadMappings` in Chromium's device/gamepad GamepadMappings.java.
 */
const CHROME_ANDROID = {
	buttons: Array.from({ length: 17 }, (_, i) => i),
	axes: [0, 1, 2, 3],
	leastButtons: 16
};

const LAYOUTS: readonly PadLayout[] = [
	// The built-in pad of a Retroid Pocket, an Android handheld (David's, #3048). Its key
	// layout is Android's Generic.kl: A, B, X, Y and the rest carry their own key codes.
	{ name: 'Xbox Wireless Controller', vendor: '2022', product: '3002', ...CHROME_ANDROID }
];

function layoutOf(pad: RawPad): PadLayout | undefined {
	const [, name, vendor, product] =
		/^(.*) \(Vendor: ([0-9a-f]{4}) Product: ([0-9a-f]{4})\)$/i.exec(pad.id) ?? [];
	return LAYOUTS.find(
		(l) =>
			l.name === name &&
			l.vendor === vendor?.toLowerCase() &&
			l.product === product?.toLowerCase() &&
			// The same id on another system (desktop Linux gives fewer buttons) is another order.
			pad.buttons.length >= l.leastButtons &&
			pad.axes.length >= l.axes.length
	);
}

const UP = { pressed: false, touched: false, value: 0 };

/** `pad` as a standard one when its layout is known, else `pad` itself. */
export function standardPad<P extends RawPad>(pad: P): P {
	if (pad.mapping === 'standard') return pad;
	const layout = layoutOf(pad);
	if (!layout) return pad;
	// Named one by one: a browser's Gamepad keeps its fields on its prototype, out of a spread's reach.
	const read: RawPad = {
		id: pad.id,
		index: pad.index,
		connected: pad.connected,
		mapping: 'standard',
		axes: layout.axes.map((i) => pad.axes[i]!),
		buttons: layout.buttons.map((i) => pad.buttons[i] ?? UP)
	};
	return read as P;
}
