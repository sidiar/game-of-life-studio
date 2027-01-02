import type { DesignerRequestType } from '@gol/designer';
import { BEHAVIOURAL_GROUP, COLOUR_GROUP, DECLINE_GROUP, RIVAL_GROUP } from './describe';
import { EXPLAIN_GROUP } from './explain';
import type { EvalGroup, GroupLetter } from './group';
import { NAMES_GROUP } from './names';
import { REFINE_GROUP } from './refine';

/** One section of `eval-cases.md`: a group that can be run, or the story that adds it. */
export interface CatalogueEntry {
  letter: GroupLetter;
  title: string;
  requestType: DesignerRequestType;
  /** The threshold as the spec words it, `null` where it gives none. */
  threshold: string | null;
  implemented: EvalGroup | { story: string };
}

/** Every section, in the spec's order. The report prints a line for each, run or not. */
export const CATALOGUE: readonly CatalogueEntry[] = [
  {
    letter: 'B',
    title: 'Behavioural (CAP-3)',
    requestType: 'describe',
    threshold: '≥ 10/12',
    implemented: BEHAVIOURAL_GROUP,
  },
  {
    letter: 'C',
    title: 'Colour (CAP-1)',
    requestType: 'describe',
    threshold: '100%',
    implemented: COLOUR_GROUP,
  },
  {
    letter: 'O',
    title: 'Named rival (CAP-1)',
    requestType: 'describe',
    threshold: '100%',
    implemented: RIVAL_GROUP,
  },
  {
    letter: 'R',
    title: 'Refine (CAP-5)',
    requestType: 'refine',
    // `eval-cases.md` gives this section no number: Story 8.18 asks for all four to pass.
    threshold: '100%',
    implemented: REFINE_GROUP,
  },
  {
    letter: 'N',
    title: 'Naming (CAP-8)',
    requestType: 'names',
    threshold: '100%',
    implemented: NAMES_GROUP,
  },
  {
    letter: 'E',
    title: 'Explain (CAP-9)',
    requestType: 'explain',
    threshold: '100%',
    implemented: EXPLAIN_GROUP,
  },
  {
    letter: 'D',
    title: 'Decline (CAP-6)',
    requestType: 'describe',
    threshold: '100%',
    implemented: DECLINE_GROUP,
  },
];
