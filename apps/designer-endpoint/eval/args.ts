import type { DesignerRequestType } from '@gol/designer';
import { ACTIVE_PROMPTS } from '../src/prompts/active';
import { RELEASED } from '../src/prompts/released';
import { CATALOGUE, type CatalogueEntry } from './cases/catalogue';
import type { EvalGroup } from './cases/group';
import type { EvalPlan, EvalVersion, PlannedGroup } from './runner';

export type Refusal = { ok: false; error: string };
export type ParsedArgs = { ok: true; plan: EvalPlan } | Refusal;

const refuse = (error: string): Refusal => ({ ok: false, error });

const FLAGS = ['--prompt-version', '--cases'] as const;
type Flag = (typeof FLAGS)[number];

/**
 * The command line as a plan, or why it is refused. No refusal repeats what was typed: a key pasted
 * in the wrong place must not reach a terminal's history or a CI log.
 */
export function parseArgs(
  argv: readonly string[],
  // What the suite offers and what production serves: only a test passes others.
  catalogue: readonly CatalogueEntry[] = CATALOGUE,
  active: Readonly<Partial<Record<DesignerRequestType, { id: string }>>> = ACTIVE_PROMPTS,
): ParsedArgs {
  const flags = readFlags(argv);
  if (!flags.ok) return flags;

  const groups = selectGroups(flags.values.get('--cases'), catalogue);
  if (!groups.ok) return groups;

  const requested = flags.values.get('--prompt-version');
  if (requested !== undefined) {
    const version = releasedVersion(requested);
    if (version === null) {
      return refuse(
        `--prompt-version names no released version. Known: ${Object.keys(RELEASED).join(', ')}.`,
      );
    }
    const other = groups.groups.find(({ requestType }) => requestType !== version.version.type);
    if (other !== undefined) {
      return refuse(
        `${version.version.id} serves ${version.version.type}, and group ${other.letter} runs on ${other.requestType}. Name its groups with --cases.`,
      );
    }
    return { ok: true, plan: groups.groups.map((group) => ({ group, version })) };
  }

  const plan: PlannedGroup[] = [];
  for (const group of groups.groups) {
    const id = active[group.requestType]?.id;
    if (id === undefined) {
      return refuse(`Group ${group.letter}: ${group.requestType} has no active prompt version.`);
    }
    const version = releasedVersion(id);
    if (version === null) return refuse(`The active version ${id} is not a released one.`);
    plan.push({ group, version });
  }
  return { ok: true, plan };
}

/** The provider key, or a refusal that says nothing of its value. */
export function readApiKey(
  env: Readonly<Record<string, string | undefined>>,
): { ok: true; apiKey: string } | Refusal {
  const apiKey = env.ANTHROPIC_API_KEY?.trim();
  return apiKey
    ? { ok: true, apiKey }
    : refuse('ANTHROPIC_API_KEY is not set. Load the development key into this shell first.');
}

function readFlags(
  argv: readonly string[],
): { ok: true; values: ReadonlyMap<Flag, string> } | Refusal {
  const values = new Map<Flag, string>();
  for (let index = 0; index < argv.length; index += 2) {
    const flag = FLAGS.find((known) => known === argv[index]);
    if (flag === undefined) {
      return refuse(
        `Argument ${index + 1} is not a known flag. Use: [--prompt-version <id>] [--cases <letters>].`,
      );
    }
    if (values.has(flag)) return refuse(`${flag} was given twice.`);
    const value = argv[index + 1];
    if (value === undefined || value === '' || value.startsWith('--')) {
      return refuse(`${flag} needs a value.`);
    }
    values.set(flag, value);
  }
  return { ok: true, values };
}

function selectGroups(
  letters: string | undefined,
  catalogue: readonly CatalogueEntry[],
): { ok: true; groups: EvalGroup[] } | Refusal {
  if (letters === undefined) {
    const groups = catalogue.flatMap(({ implemented }) =>
      'story' in implemented ? [] : [implemented],
    );
    // A run of nothing would be a `PASS`: every group of none met its threshold.
    return groups.length === 0 ? refuse('No group is implemented.') : { ok: true, groups };
  }
  const groups: EvalGroup[] = [];
  for (const letter of letters.split(',')) {
    const entry = catalogue.find((known) => known.letter === letter);
    if (entry === undefined) {
      const known = catalogue.map((each) => each.letter).join(', ');
      return refuse(`--cases takes group letters separated by commas, with no spaces: ${known}.`);
    }
    const { implemented } = entry;
    if ('story' in implemented) {
      return refuse(`Group ${entry.letter} is not implemented until ${implemented.story}.`);
    }
    if (groups.includes(implemented)) return refuse(`--cases names group ${entry.letter} twice.`);
    groups.push(implemented);
  }
  return { ok: true, groups };
}

/** `Object.hasOwn`, never a bare index: `constructor` is not a version. */
function releasedVersion(id: string): EvalVersion | null {
  const isReleased = (key: string): key is keyof typeof RELEASED => Object.hasOwn(RELEASED, key);
  return isReleased(id) ? RELEASED[id] : null;
}
