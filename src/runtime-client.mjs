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

const OPERATIONS = new Set(['discover', 'create', 'submit', 'status', 'read', 'continue', 'cancel', 'terminate', 'evidence']);

export class DeviceBridgeSessionAdapter {
  constructor({ mcpClient, deviceId } = {}) {
    if (!mcpClient || typeof mcpClient.callTool !== 'function' || typeof deviceId !== 'string' || !deviceId) throw new RuntimeUnavailable();
    this.mcpClient = mcpClient;
    this.deviceId = deviceId;
  }
  async call(name, args) {
    let response;
    try { response = await this.mcpClient.callTool({ name, arguments: { deviceId: this.deviceId, ...args } }); }
    catch { throw Object.assign(new Error('DEVICE_BRIDGE_UNAVAILABLE'), { code: 'DEVICE_BRIDGE_UNAVAILABLE' }); }
    if (response?.isError || !Array.isArray(response?.content)) throw Object.assign(new Error('DEVICE_BRIDGE_DENIED'), { code: 'DEVICE_BRIDGE_DENIED' });
    const text = response.content.find(item => item.type === 'text')?.text;
    let envelope;
    try { envelope = JSON.parse(text); } catch { throw Object.assign(new Error('DEVICE_BRIDGE_INVALID_RESPONSE'), { code: 'DEVICE_BRIDGE_INVALID_RESPONSE' }); }
    if (envelope?.ok !== true) throw Object.assign(new Error('DEVICE_BRIDGE_DENIED'), { code: 'DEVICE_BRIDGE_DENIED' });
    return envelope.result;
  }
  async discover() {
    let response;
    try { response = await this.mcpClient.callTool({ name: 'bridge_capabilities', arguments: { deviceId: this.deviceId } }); }
    catch { throw Object.assign(new Error('DEVICE_BRIDGE_UNAVAILABLE'), { code: 'DEVICE_BRIDGE_UNAVAILABLE' }); }
    const text = response?.content?.find(item => item.type === 'text')?.text;
    let result;
    try { result = JSON.parse(text); } catch { throw Object.assign(new Error('DEVICE_BRIDGE_INVALID_RESPONSE'), { code: 'DEVICE_BRIDGE_INVALID_RESPONSE' }); }
    if (response.isError || !result || typeof result !== 'object' || !Array.isArray(result.capabilities)) throw Object.assign(new Error('DEVICE_BRIDGE_DENIED'), { code: 'DEVICE_BRIDGE_DENIED' });
    return { ...result, executionAdmission: result.executionAdmission ?? 'NOT_CONFERRED_BY_DISCOVERY' };
  }
  create(_principal, input) { return this.call('device_session_start', { arguments: { executable: input.executable, arguments: input.arguments ?? [], cwd: input.cwd ?? '.', timeoutMs: input.timeoutMs } }); }
  submit(_principal, input) { return this.call('device_session_input', { arguments: { sessionId: input.sessionId, text: input.command, appendNewline: true, closeInput: false } }); }
  async status(_principal, input) {
    const value = await this.call('device_session_read', { arguments: { sessionId: input.sessionId, stdoutOffset: 0, stderrOffset: 0, maxBytes: 1 } });
    return { state: value.state, exitCode: value.exitCode ?? null, signal: value.signal ?? null, startedAt: value.startedAt ?? null, endedAt: value.endedAt ?? null };
  }
  read(_principal, input) { return this.call('device_session_read', { arguments: { sessionId: input.sessionId, stdoutOffset: input.stdoutOffset ?? 0, stderrOffset: input.stderrOffset ?? 0, maxBytes: input.maxBytes ?? 16384 } }); }
  continue() { return Promise.reject(Object.assign(new Error('DEVICE_BRIDGE_CONTINUATION_UNSUPPORTED'), { code: 'DEVICE_BRIDGE_CONTINUATION_UNSUPPORTED' })); }
  cancel(_principal, input) { return this.call('device_session_stop', { arguments: { sessionId: input.sessionId } }); }
  terminate(_principal, input) { return this.call('device_session_stop', { arguments: { sessionId: input.sessionId } }); }
  evidence() { return Promise.reject(Object.assign(new Error('DEVICE_BRIDGE_RECEIPT_INTERFACE_UNAVAILABLE'), { code: 'DEVICE_BRIDGE_RECEIPT_INTERFACE_UNAVAILABLE' })); }
}

export class RuntimeClient {
  constructor({ delegate } = {}) { this.delegate = delegate; }
  request(operation, principal, input = {}) {
    if (!OPERATIONS.has(operation) || typeof this.delegate !== 'function') return Promise.reject(new RuntimeUnavailable());
    return Promise.resolve().then(() => this.delegate({ operation, principal, input }));
  }
  discover(principal) { return this.request('discover', principal); }
  create(principal, input) { return this.request('create', principal, input); }
  submit(principal, input) { return this.request('submit', principal, input); }
  status(principal, input) { return this.request('status', principal, input); }
  read(principal, input) { return this.request('read', principal, input); }
  continue(principal, input) { return this.request('continue', principal, input); }
  cancel(principal, input) { return this.request('cancel', principal, input); }
  terminate(principal, input) { return this.request('terminate', principal, input); }
  evidence(principal, input) { return this.request('evidence', principal, input); }
}
