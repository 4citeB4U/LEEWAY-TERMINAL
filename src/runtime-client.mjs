/* LEEWAY HEADER — DO NOT REMOVE
REGION: LEEWAY.TERMINAL.RUNTIME.ADAPTER
TAG: LEEWAY.TERMINAL.RUNTIME.DELEGATION.V1
WHAT: Delegate lifecycle operations to an owner-provided Runtime authority binding.
WHY: Avoid a parallel or guessed execution API.
WHO: Terminal service.
WHERE: src/runtime-client.mjs.
WHEN: 2026-12-20.
HOW: Require an injected contract adapter; otherwise deny every operation.
AUTHORITY: Runtime Fabric owns execution and publishes its own binding.
*/
export class RuntimeUnavailable extends Error {
  constructor() { super('RUNTIME_BINDING_UNAVAILABLE'); this.code = 'RUNTIME_BINDING_UNAVAILABLE'; }
}

const OPERATIONS = new Set(['discover', 'create', 'submit', 'read', 'cancel', 'terminate', 'evidence']);

export class RuntimeClient {
  constructor({ delegate } = {}) { this.delegate = delegate; }
  request(operation, principal, input = {}) {
    if (!OPERATIONS.has(operation) || typeof this.delegate !== 'function') return Promise.reject(new RuntimeUnavailable());
    return Promise.resolve().then(() => this.delegate({ operation, principal, input }));
  }
  discover(principal) { return this.request('discover', principal); }
  create(principal, input) { return this.request('create', principal, input); }
  submit(principal, input) { return this.request('submit', principal, input); }
  read(principal, input) { return this.request('read', principal, input); }
  cancel(principal, input) { return this.request('cancel', principal, input); }
  terminate(principal, input) { return this.request('terminate', principal, input); }
  evidence(principal, input) { return this.request('evidence', principal, input); }
}
