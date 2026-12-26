// A pointer lock the page holds and the browser never sees (#3264). On foot
// the game locks the mouse. While a real lock is held, headless Chromium sends
// the page zero-length mouse moves without end, each answered by another: they
// crowd out the page's own frames, so an on-foot shot took anywhere from 16 s
// to past its whole budget on CI, by luck of the runner. The game asks only
// whether its canvas holds the lock (flightInput.ts `locked`), so it plays the
// same; a shot's own `mouse` steps still reach it as real moves.

/** An init script: `requestPointerLock` always succeeds, and only the page knows. */
export const HELD_LOCK = `(() => {
	let held = null;
	const hold = (element) => {
		if (held === element) return;
		held = element;
		document.dispatchEvent(new Event('pointerlockchange'));
	};
	Object.defineProperty(Document.prototype, 'pointerLockElement', {
		configurable: true,
		get: () => held
	});
	Element.prototype.requestPointerLock = async function () {
		hold(this);
	};
	Document.prototype.exitPointerLock = () => hold(null);
})()`;
