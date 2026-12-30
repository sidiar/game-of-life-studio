import type { Page, Request, Route } from '@playwright/test';
import {
  DESIGN_PATH,
  DesignerRequestSchema,
  STATUS_PATH,
  type DesignerAbortSignal,
  type DesignerRequest,
  type DesignerResult,
  type ExplainInput,
  type ExplainOutput,
} from '@gol/designer';
import { createFakeDesigner, type FakeDesigner, type FakeDesignerScript } from '@gol/test-utils';
import { E2E_DESIGNER_ENDPOINT } from './designerEndpoint';

const NEVER_ABORTED: DesignerAbortSignal = {
  aborted: false,
  addEventListener: () => {},
  removeEventListener: () => {},
};

/** Answers computed from the request, where a script cannot know them. */
export interface DesignerAnswers {
  /**
   * The app checks an explanation against what it measured, so its answer has to be made from the
   * request (`faithfulExplanation`). Used instead of the script's `explain`.
   */
  explain?(input: ExplainInput): DesignerResult<ExplainOutput>;
}

export interface RoutedDesigner extends FakeDesigner {
  /** What `answers.explain` was asked, in order. The fake's `calls` do not hold these. */
  readonly explainInputs: readonly ExplainInput[];
}

/**
 * Answers the designer endpoint from a `createFakeDesigner` script (RFC-009 Decision 2), so an e2e
 * response is one the contract allows, and returns the fake so a spec can assert on its `calls`.
 *
 * Shared, unlike the house's file-local e2e helpers: several specs route this one endpoint, and a
 * copy in each would drift from the contract.
 *
 * It is strict, because the real Worker would hide these behind an `unavailable`: a request the
 * contract refuses, an unknown path or method, or a call past the end of the script throws here,
 * which fails the test. Every answer carries the CORS headers the Worker sends (RFC-009
 * Decision 1): the endpoint is another origin, and without them the browser discards the answer.
 */
export async function routeDesigner(
  page: Page,
  script: FakeDesignerScript,
  answers: DesignerAnswers = {},
): Promise<RoutedDesigner> {
  const explainInputs: ExplainInput[] = [];
  const scripted = createFakeDesigner(script);
  const { explain } = answers;
  const fake: RoutedDesigner = {
    ...scripted,
    explainInputs,
    ...(explain && {
      async explain(input: ExplainInput) {
        explainInputs.push(input);
        return explain(input);
      },
    }),
  };
  await page.route(`${E2E_DESIGNER_ENDPOINT}/**`, async (route) => {
    const request = route.request();
    // The request's own `Origin`, as the Worker echoes it, and never `page.url()`: that is still
    // `about:blank` (whose origin is the string "null"), or the previous page, for a request made
    // while a navigation is under way. A request with no `Origin` is not a cross-origin one, and
    // the browser asks for no header on its answer.
    const origin = await request.headerValue('origin');
    const cors: Record<string, string> =
      origin === null
        ? { Vary: 'Origin' }
        : { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' };
    // Whether a preflight reaches a route differs by browser engine, so it is answered if it does.
    if (request.method() === 'OPTIONS') {
      await route.fulfill({
        status: 204,
        headers: {
          ...cors,
          'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type',
        },
      });
      return;
    }
    await answerJson(route, cors, await answer(fake, request));
  });
  return fake;
}

function answerJson(route: Route, headers: Record<string, string>, body: unknown): Promise<void> {
  return route.fulfill({
    status: 200,
    contentType: 'application/json; charset=utf-8',
    headers,
    body: JSON.stringify(body),
  });
}

async function answer(fake: FakeDesigner, request: Request): Promise<unknown> {
  const { pathname, search } = new URL(request.url());
  const call = `${request.method()} ${pathname}${search}`;
  if (call === `GET ${STATUS_PATH}`) return fake.status(NEVER_ABORTED);
  if (call !== `POST ${DESIGN_PATH}`) throw new Error(`routeDesigner: no such route, ${call}`);

  // The Worker answers 415 to anything else.
  const contentType = (await request.headerValue('content-type')) ?? '';
  if (!contentType.startsWith('application/json')) {
    throw new Error(`routeDesigner: the content type is "${contentType}", not JSON`);
  }
  const parsed = DesignerRequestSchema.safeParse(JSON.parse(request.postData() ?? 'null'));
  if (!parsed.success) {
    throw new Error(`routeDesigner: the app sent an invalid request. ${parsed.error.message}`);
  }
  return dispatch(fake, parsed.data);
}

function dispatch(fake: FakeDesigner, request: DesignerRequest): Promise<unknown> {
  switch (request.type) {
    case 'describe':
      return fake.describe(portInput(request), NEVER_ABORTED);
    case 'refine':
      return fake.refine(portInput(request), NEVER_ABORTED);
    case 'names':
      return fake.suggestNames(portInput(request), NEVER_ABORTED);
    case 'explain':
      return fake.explain(portInput(request), NEVER_ABORTED);
  }
}

/** The request as the port's caller wrote it: without what the HTTP client added. */
function portInput<T extends DesignerRequest>(request: T): Omit<T, 'type' | 'visitor'> {
  const input: Partial<T> = { ...request };
  delete input.type;
  delete input.visitor;
  return input as Omit<T, 'type' | 'visitor'>;
}
