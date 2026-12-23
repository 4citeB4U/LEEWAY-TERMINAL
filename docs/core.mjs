export const endpoint = 'https://terminal-mcp-staging.up.railway.app/mcp';

export const CONNECTION_STATES = Object.freeze([
  'DISCONNECTED',
  'AUTHENTICATING',
  'AUTHENTICATED',
  'MCP_INITIALIZED',
  'AUTHORIZED_SESSION_AVAILABLE',
  'RUNNING',
  'AUTHORIZATION_EXPIRED',
  'CONNECTION_FAILED'
]);

const connectionStates = new Set(CONNECTION_STATES);
const permittedCommands = new Set(['node.version', 'node.help']);

export class Workspace {
  constructor() {
    this.tabs = new Map();
    this.seq = 0;
    this.active = this.add('PowerShell');
    this.adapter = null;
    this.connectionState = 'DISCONNECTED';
    this.connectionMessage = 'No authenticated adapter attached.';
    this.cancellationAvailable = false;
    this.code = '';
    this.notes = '';
  }

  add(shell = 'PowerShell') {
    if (!['PowerShell', 'Bash', 'CMD'].includes(shell)) {
      throw Error('Unsupported workspace profile');
    }

    const id = String(++this.seq);
    this.tabs.set(id, {
      id,
      shell,
      draft: '',
      output: '',
      history: [],
      cursor: 0,
      busy: false,
      result: null
    });
    this.active = id;
    return id;
  }

  get tab() {
    return this.tabs.get(this.active);
  }

  select(id) {
    if (!this.tabs.has(id)) throw Error('Unknown tab');
    this.active = id;
  }

  close(id) {
    if (this.tabs.get(id)?.busy) throw Error('Execution active');
    this.tabs.delete(id);

    if (!this.tabs.size) {
      this.add();
    } else if (this.active === id) {
      this.active = this.tabs.keys().next().value;
    }
  }

  append(id, value) {
    const tab = this.tabs.get(id);
    if (tab) tab.output = (tab.output + String(value)).slice(-500000);
  }

  stage(code) {
    this.tab.draft = String(code);
  }

  setConnectionState(state, message = '') {
    if (!connectionStates.has(state)) {
      throw Error('Unknown connection state');
    }

    this.connectionState = state;
    this.connectionMessage = String(message);
  }

  async attach(adapter) {
    if (
      !adapter ||
      typeof adapter.execute !== 'function' ||
      typeof adapter.getConnectionState !== 'function' ||
      typeof adapter.hasAuthorizedSession !== 'function'
    ) {
      this.adapter = null;
      this.cancellationAvailable = false;
      this.setConnectionState(
        'CONNECTION_FAILED',
        'Adapter must expose execution, fresh connection state and a per-tab authorized session check.'
      );
      throw Error('Verified connection-state adapter required');
    }

    this.adapter = adapter;
    this.cancellationAvailable = false;
    this.setConnectionState('AUTHENTICATING', 'Checking authenticated MCP connection state.');
    return this.refreshConnectionState();
  }

  async refreshConnectionState() {
    if (!this.adapter) {
      this.cancellationAvailable = false;
      this.setConnectionState('DISCONNECTED', 'No authenticated adapter attached.');
      return this.connectionState;
    }

    let status;
    try {
      status = await this.adapter.getConnectionState();
    } catch (error) {
      const code = error?.code ?? error?.message;
      const expired = code === 'AUTHORIZATION_EXPIRED' ||
        code === 'ACCESS_TOKEN_EXPIRED';
      this.cancellationAvailable = false;
      this.setConnectionState(
        expired ? 'AUTHORIZATION_EXPIRED' : 'CONNECTION_FAILED',
        expired
          ? 'Authorization expired. Reconnect through the approved OAuth host.'
          : 'Connection-state verification failed.'
      );
      throw error;
    }

    if (!status || !connectionStates.has(status.state)) {
      this.cancellationAvailable = false;
      this.setConnectionState(
        'CONNECTION_FAILED',
        'Adapter returned an unknown connection state.'
      );
      throw Error('Invalid adapter connection state');
    }

    this.cancellationAvailable =
      status.cancellationAvailable === true &&
      typeof this.adapter.cancel === 'function';

    if (status.state === 'AUTHORIZED_SESSION_AVAILABLE') {
      const verified = status.authenticated === true &&
        status.mcpInitialized === true &&
        status.authorizedSessionAvailable === true;

      if (!verified) {
        const state = status.mcpInitialized === true
          ? 'MCP_INITIALIZED'
          : status.authenticated === true
            ? 'AUTHENTICATED'
            : 'AUTHENTICATING';
        this.setConnectionState(
          state,
          'Execution remains disabled until authentication, MCP initialization and session authorization are all verified.'
        );
        return this.connectionState;
      }

      let hasMappedSession;
      try {
        hasMappedSession = [...this.tabs.keys()].some(id =>
          this.hasAuthorizedSession(id)
        );
      } catch (error) {
        this.setConnectionState(
          'CONNECTION_FAILED',
          'The adapter could not verify its server-session mapping.'
        );
        throw error;
      }

      if (!hasMappedSession) {
        this.setConnectionState(
          'MCP_INITIALIZED',
          'MCP is initialized, but no authorized server session is mapped to a UI tab.'
        );
        return this.connectionState;
      }
    } else if (
      (status.state === 'AUTHENTICATED' || status.state === 'MCP_INITIALIZED') &&
      status.authenticated !== true
    ) {
      this.setConnectionState(
        'AUTHENTICATING',
        'Authentication has not been verified.'
      );
      return this.connectionState;
    }

    this.setConnectionState(
      status.state,
      typeof status.message === 'string' ? status.message : ''
    );
    return this.connectionState;
  }

  hasAuthorizedSession(tabId) {
    const mapped = this.adapter?.hasAuthorizedSession(tabId);
    if (typeof mapped !== 'boolean') {
      this.cancellationAvailable = false;
      this.setConnectionState(
        'CONNECTION_FAILED',
        'The adapter returned an invalid server-session mapping state.'
      );
      throw Error('Invalid authorized-session mapping status');
    }

    return mapped;
  }

  canRun(tabId, command) {
    const tab = this.tabs.get(tabId);
    if (
      this.adapter &&
      this.connectionState === 'AUTHORIZED_SESSION_AVAILABLE' &&
      tab &&
      !tab.busy &&
      permittedCommands.has(String(command).trim())
    ) {
      try {
        return this.hasAuthorizedSession(tabId);
      } catch {
        return false;
      }
    }

    return false;
  }

  canCancel(tabId) {
    const tab = this.tabs.get(tabId);
    if (
      this.adapter &&
      this.cancellationAvailable &&
      tab?.busy &&
      typeof this.adapter.cancel === 'function'
    ) {
      try {
        return this.hasAuthorizedSession(tabId);
      } catch {
        return false;
      }
    }

    return false;
  }

  snapshot() {
    return {
      endpoint,
      connectionState: this.connectionState,
      active: this.active,
      tabs: [...this.tabs.values()].map(tab => ({
        id: tab.id,
        shell: tab.shell,
        busy: tab.busy,
        draft: tab.draft,
        result: tab.result
      })),
      code: this.code,
      notes: this.notes
    };
  }

  async run(id, command, onUpdate = () => {}) {
    const tab = this.tabs.get(id);
    const submittedCommand = String(command).trim();

    if (!this.adapter) {
      throw Error('No authenticated execution adapter attached');
    }

    await this.refreshConnectionState();

    if (!permittedCommands.has(submittedCommand)) {
      throw Error('Only the documented node.version and node.help command IDs are supported.');
    }

    if (!this.canRun(id, submittedCommand)) {
      throw Error('An authenticated MCP connection and authorized server session for this tab are required.');
    }

    if (!tab || tab.busy) throw Error('Invalid execution request');

    tab.busy = true;
    tab.history.push(submittedCommand);
    if (tab.history.length > 100) tab.history.shift();
    tab.cursor = tab.history.length;
    this.setConnectionState('RUNNING', 'A supported native command is running.');

    try {
      const result = await this.adapter.execute(
        { tabId: id, shell: tab.shell, command: submittedCommand },
        chunk => {
          this.append(id, chunk);
          onUpdate();
        }
      );

      if (!result || !Number.isInteger(result.exitCode)) {
        throw Error('Execution result did not include a verified integer exit code.');
      }

      tab.result = result;
      return result;
    } finally {
      tab.busy = false;
      onUpdate();
      await this.refreshConnectionState();
    }
  }

  async cancel(id) {
    if (!this.adapter || typeof this.adapter.cancel !== 'function') {
      throw Error('Cancellation is not available in the verified MCP tool set.');
    }

    await this.refreshConnectionState();
    if (!this.canCancel(id)) {
      throw Error('No verified cancellable execution session is available for this tab.');
    }

    return this.adapter.cancel({ tabId: id });
  }
}
