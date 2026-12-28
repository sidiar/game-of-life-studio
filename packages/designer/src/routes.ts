/**
 * The endpoint's two routes the app calls (RFC-009 Decision 1). In the contract and not in either
 * side, because each side's tests stub the other: two copies could drift with every test green.
 */
export const DESIGN_PATH = '/v1/design';
export const STATUS_PATH = '/v1/status';
