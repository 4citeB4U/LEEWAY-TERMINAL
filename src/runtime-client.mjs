/* LEEWAY HEADER — DO NOT REMOVE
REGION: LEEWAY.TERMINAL.RUNTIME.ADAPTER
TAG: LEEWAY.TERMINAL.RUNTIME.DELEGATION.V1
5WH: WHAT = Delegate Terminal operations to the canonical Runtime Fabric boundary. WHY = Avoid implementing an alternate executor. WHO = Terminal service. WHERE = src/runtime-client.mjs. WHEN = 2026-12-20. HOW = Fail-closed HTTP adapter with bearer forwarding and bounded requests. LICENSE = MIT (pending owner confirmation).
*/
export class RuntimeUnavailable extends Error { constructor() { super('RUNTIME_BINDING_UNAVAILABLE'); this.code = 'RUNTIME_BINDING_UNAVAILABLE'; } }

export class RuntimeClient {
  constructor({ baseUrl, serviceToken, fetchImpl = fetch, timeoutMs = 5000 } = {}) {
    this.baseUrl = baseUrl?.replace(/\/$/, ''); this.serviceToken = serviceToken; this.fetch = fetchImpl; this.timeoutMs = timeoutMs;
  }
  async request(path, body, principal) {
    if (!this.baseUrl || !this.serviceToken) throw new RuntimeUnavailable();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const response = await this.fetch(`${this.baseUrl}${path}`, { method: 'POST', signal: controller.signal,
        headers: { authorization: `Bearer ${this.serviceToken}`, 'content-type': 'application/json', 'x-leeway-subject': principal.subject, 'x-leeway-tenant': principal.tenantId },
        body: JSON.stringify(body) });
      if (!response.ok) throw Object.assign(new Error(`RUNTIME_REJECTED_${response.status}`), { code: 'RUNTIME_REJECTED' });
      return await response.json();
    } finally { clearTimeout(timer); }
  }
  discover(principal) { return this.request('/terminal/capabilities', {}, principal); }
  create(principal, input) { return this.request('/terminal/sessions', input, principal); }
  submit(principal, input) { return this.request(`/terminal/sessions/${encodeURIComponent(input.sessionId)}/commands`, input, principal); }
  read(principal, input) { return this.request(`/terminal/sessions/${encodeURIComponent(input.sessionId)}/output`, input, principal); }
  cancel(principal, input) { return this.request(`/terminal/sessions/${encodeURIComponent(input.sessionId)}/cancel`, input, principal); }
  terminate(principal, input) { return this.request(`/terminal/sessions/${encodeURIComponent(input.sessionId)}/terminate`, input, principal); }
  evidence(principal, input) { return this.request(`/terminal/sessions/${encodeURIComponent(input.sessionId)}/evidence`, input, principal); }
}
