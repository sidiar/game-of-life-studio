import type { Env as WorkerEnv } from '../../src/env';

// `env` and `exports` from `cloudflare:workers` are typed from these: the Worker's own bindings,
// and its entry module (so `exports.default.fetch` is the Worker's handler).
declare global {
  namespace Cloudflare {
    // An empty `extends` is the only way to merge into the platform's `Cloudflare.Env`.
    // eslint-disable-next-line @typescript-eslint/no-empty-object-type
    interface Env extends WorkerEnv {}
    interface GlobalProps {
      mainModule: typeof import('../../src/index');
      durableNamespaces: 'DesignerLedger';
    }
  }
}
