import { crashStorage, storedReport } from './catcher';
import { clearCrashes } from './crashLog';

/** The menu's crash line's words (#1429). */
export const CRASH_LINE = 'Something broke. Report it';

/**
 * The menu's quiet crash line (#1429): shown at the top of the menu while
 * errors are stored on this device. "Something broke. Report it" opens a
 * prefilled GitHub issue for the newest one in a new tab; Clear empties the
 * list and hides the line. Re-read each time the menu renders.
 */
export function mountCrashLine(dialog: HTMLDialogElement, onCleared: () => void) {
	const line = dialog.querySelector<HTMLElement>('#crash-line')!;
	const report = line.querySelector<HTMLAnchorElement>('#crash-report')!;
	const clear = line.querySelector<HTMLButtonElement>('#crash-clear')!;
	const storage = () => crashStorage(window);

	function render() {
		const { count, url } = storedReport(storage());
		line.hidden = !url;
		if (!url) return;
		report.href = url;
		report.textContent = CRASH_LINE;
		report.title = count > 1 ? `The newest of ${count} stored errors` : 'One stored error';
	}
	clear.addEventListener('click', () => {
		clearCrashes(storage());
		render();
		onCleared();
	});
	render();
	return { render };
}
