import { buildLabel, buildTime, DEV_BUILD, prLabel, type BuildInfo } from '../../core/build/builds';

/** The PR links' home. */
const REPO = 'https://github.com/baldie/Robotech';

/** The build baked in by `tools/build-info-plugin.ts`; the dev build when there is none. */
export function runningBuild(): BuildInfo {
	return typeof __ROBOTECH_BUILD__ === 'undefined' || !__ROBOTECH_BUILD__
		? DEV_BUILD
		: __ROBOTECH_BUILD__;
}

/**
 * The menu's build line and its panel (#936). The button, in the actions row
 * between Credits and Resume (#943), names the build; a tap, click or the
 * pad's A shows the last builds in the menu's body, newest first, each PR a
 * link, and scrolls them into view. It folds again on a second press and
 * whenever the menu opens. The button reads only the build's number and time
 * (#1029); the commit is its tooltip and heads each build in the panel, and
 * `aria-expanded` alone says whether the panel is open.
 */
export function mountBuild(dialog: HTMLDialogElement, build: BuildInfo = runningBuild()) {
	const button = dialog.querySelector<HTMLButtonElement>('#build')!;
	const panel = dialog.querySelector<HTMLElement>('#build-info')!;
	const list = panel.querySelector<HTMLOListElement>('#builds-list')!;
	const empty = panel.querySelector<HTMLElement>('#builds-empty')!;
	button.querySelector('#build-label')!.textContent = buildLabel(build);
	button.title = build.known ? `${buildLabel(build)} · ${build.commit}` : buildLabel(build);

	list.replaceChildren(
		...build.builds.map((entry) => {
			const item = document.createElement('li');
			const head = document.createElement('p');
			head.className = 'build-head';
			head.textContent = [
				entry.number === null ? 'Build' : `Build ${entry.number}`,
				entry.commit,
				buildTime(entry.time)
			]
				.filter(Boolean)
				.join(' · ');
			item.append(head);
			if (entry.prs.length === 0) {
				const subject = document.createElement('p');
				subject.className = 'settings-about';
				subject.textContent = entry.subject;
				item.append(subject);
			}
			for (const pr of entry.prs) {
				const link = document.createElement('a');
				link.href = `${REPO}/pull/${pr.number}`;
				link.target = '_blank';
				link.rel = 'noopener';
				link.textContent = prLabel(pr);
				item.append(link);
			}
			return item;
		})
	);
	empty.hidden = build.builds.length > 0;

	function show(open: boolean) {
		panel.hidden = !open;
		button.setAttribute('aria-expanded', String(open));
		if (open) panel.scrollIntoView?.({ block: 'nearest' });
	}
	button.addEventListener('click', () => show(button.getAttribute('aria-expanded') !== 'true'));
	show(false);
	return { fold: () => show(false) };
}
