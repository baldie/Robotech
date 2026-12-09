import { experimentState, type Experiment, type StoredExperiments } from '../../core/experiments';

/** What one row of the menu's Experimental section shows (#255). */
export interface ExperimentRow {
	/** The lamp label: On/Off for a switch, the option's label for a choice. */
	state: string;
	/** aria-checked for a switch; null for a choice, which is a plain button. */
	checked: boolean | null;
	/** The link holds it for this visit: shown, not flippable. */
	locked: boolean;
	/** The next boot would run something else: the reload button shows. */
	pending: boolean;
	about: string;
}

/**
 * `search` is the link as typed, `booted` what was stored when the page
 * loaded (what is running), `stored` what is stored now.
 */
export function experimentRow(
	experiment: Experiment,
	search: string,
	booted: StoredExperiments,
	stored: StoredExperiments
): ExperimentRow {
	const now = experimentState(experiment, search, stored);
	const running = experimentState(experiment, search, booted).index;
	const option = experiment.options[now.index]!;
	const pending = now.index !== running;
	const words = [experiment.about, `#${experiment.issue}`];
	if (now.link) words.push(`set by the link (${now.link})`);
	else if (pending) {
		const said = experiment.kind === 'switch' ? option.label.toLowerCase() : option.label;
		words.push(`${said} after reload`);
	}
	return {
		state: option.label,
		checked: experiment.kind === 'switch' ? now.index > 0 : null,
		locked: now.link !== null,
		pending,
		about: words.join(' · ')
	};
}

/** The Experimental section's rows: one per registry entry, in its order (menu.ts). */
export function experimentRows(
	registry: readonly Experiment[],
	search: string,
	booted: StoredExperiments,
	stored: StoredExperiments
): (ExperimentRow & { readonly param: string; readonly label: string })[] {
	return registry.map((experiment) => ({
		param: experiment.param,
		label: experiment.label,
		...experimentRow(experiment, search, booted, stored)
	}));
}

/**
 * Where focus goes when the Reload button hides (#290): the toggle that was
 * changed, or failing that (it is disabled) the next enabled row, then the
 * one before. `disabled` is each row's state in order; null when none can take it.
 */
export function focusAfterHide(disabled: readonly boolean[], changed: number): number | null {
	if (changed >= 0 && changed < disabled.length && !disabled[changed]) return changed;
	for (let i = changed + 1; i < disabled.length; i++) if (!disabled[i]) return i;
	for (let i = Math.min(changed, disabled.length) - 1; i >= 0; i--) if (!disabled[i]) return i;
	return null;
}
