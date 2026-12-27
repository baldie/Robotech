import { watchCover } from './ui/coverWatch';
import { installCrashCatcher, startGame } from './ui/crash/catcher';

/**
 * The page's entry (#1429): the crash catcher first, then the game. Loading
 * `main` through `import()` is what lets a boot failure (its bundle 404s, or
 * it throws before it is done) show a plain fallback page with a report link
 * instead of a frozen canvas. A normal boot looks exactly as before.
 */
installCrashCatcher(window);
// Never an endless LOADING (#3304), whatever stopped: it reads only the page.
watchCover(
	document,
	() => performance.getEntriesByType('resource').length,
	() => location.reload()
);

// view: `?crashtest=run` leaves one unhandled rejection as boot starts, so
// the menu's crash line has something to show; `?crashtest=boot` fails the
// boot, to see the fallback. Debug and `npm run shot` only (#1429). (A
// rejection, not a timer's throw: a fake clock would rethrow that.)
const crashTest = new URLSearchParams(location.search).get('crashtest');
if (crashTest === 'run') void Promise.reject(new Error('Crash test (?crashtest=run)'));

// On the old address (#2767) index.html is already on its way to the new one:
// no game starts behind it, or a slow redirect would join an invite's world twice.
if (!document.documentElement.hasAttribute('data-moved'))
	void startGame(
		crashTest === 'boot'
			? () => Promise.reject(new Error('Crash test (?crashtest=boot)'))
			: () => import('./main'),
		window,
		document
	);
