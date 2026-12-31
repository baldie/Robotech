/** The Invid colony as one setting (#4065). Stub: nothing asks for it yet. */
import type { RunRules } from '../run';

export type ColonyMode = 'reference';
export const pickColony = (search: string): ColonyMode | null => (void search, null);
export const colonised = (rules: RunRules, search: string, table?: unknown): RunRules => (
	void [search, table],
	rules
);
