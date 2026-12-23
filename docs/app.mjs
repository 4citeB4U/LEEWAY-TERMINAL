import { Workspace } from './core.mjs';

const workspace = new Workspace();
const $ = id => document.getElementById(id);
let frame = 0;
let shownTab = null;

const stateLabels = Object.freeze({
  DISCONNECTED: 'Disconnected',
  AUTHENTICATING: 'Authenticating',
  AUTHENTICATED: 'Authenticated · MCP not initialized',
  MCP_INITIALIZED: 'MCP initialized · no authorized session',
  AUTHORIZED_SESSION_AVAILABLE: 'Authorized session available',
  RUNNING: 'Running',
  AUTHORIZATION_EXPIRED: 'Authorization expired',
  CONNECTION_FAILED: 'Connection failed'
});

function notice(message) {
  $('notice').textContent = message;
}

function renderTabs() {
  const fragment = document.createDocumentFragment();

  for (const tab of workspace.tabs.values()) {
    const row = document.createElement('div');
    row.className = 'tab';

    const select = document.createElement('button');
    select.textContent = tab.shell;
    select.setAttribute('aria-pressed', String(tab.id === workspace.active));
    select.onclick = () => {
      workspace.select(tab.id);
      renderTabs();
      render();
    };

    const close = document.createElement('button');
    close.textContent = '×';
    close.setAttribute('aria-label', `Close ${tab.shell} tab`);
    close.onclick = () => {
      try {
        workspace.close(tab.id);
        renderTabs();
        render();
      } catch (error) {
        notice(error.message);
      }
    };

    row.append(select, close);
    fragment.append(row);
  }

  $('tabs').replaceChildren(fragment);
}

function render() {
  const tab = workspace.tab;
  const output = $('output');
  const changedTab = shownTab !== tab.id;
  const followOutput = changedTab ||
    output.scrollHeight - output.scrollTop - output.clientHeight < 30;

  if (changedTab) {
    $('command').value = tab.draft;
    shownTab = tab.id;
  }

  if (output.textContent !== tab.output) output.textContent = tab.output;
  if (followOutput) output.scrollTop = output.scrollHeight;

  $('context').textContent = `${tab.shell} workspace label · ${tab.busy ? 'Running' : 'Idle'}`;
  const state = tab.busy ? 'RUNNING' : workspace.connectionState;
  $('status').dataset.state = state;
  $('status').textContent = stateLabels[state];
  $('connection-detail').textContent = workspace.connectionMessage ||
    'No browser adapter has been qualified.';
  $('run').disabled = !workspace.canRun(tab.id, tab.draft);
  $('cancel').disabled = !workspace.canCancel(tab.id);
}

function scheduleRender() {
  if (!frame) {
    frame = requestAnimationFrame(() => {
      frame = 0;
      render();
    });
  }
}

$('add').onclick = () => {
  workspace.add($('shell').value);
  renderTabs();
  render();
  $('command').focus();
};

$('command').oninput = event => {
  workspace.tab.draft = event.target.value;
  render();
};

async function run() {
  try {
    await workspace.run(workspace.active, workspace.tab.draft, scheduleRender);
  } catch (error) {
    notice(error.message);
  } finally {
    render();
  }
}

$('run').onclick = run;
$('cancel').onclick = async () => {
  try {
    await workspace.cancel(workspace.active);
  } catch (error) {
    notice(error.message);
  } finally {
    render();
  }
};

$('command').onkeydown = event => {
  if (event.ctrlKey && event.key === 'Enter') {
    event.preventDefault();
    run();
  }

  if (event.altKey && ['ArrowUp', 'ArrowDown'].includes(event.key)) {
    event.preventDefault();
    const tab = workspace.tab;
    tab.cursor = Math.max(
      0,
      Math.min(tab.history.length, tab.cursor + (event.key === 'ArrowUp' ? -1 : 1))
    );
    tab.draft = tab.history[tab.cursor] || '';
    $('command').value = tab.draft;
    render();
  }
};

$('space').onclick = () => {
  const codeSpace = $('codespace');
  codeSpace.hidden = !codeSpace.hidden;
  $('space').setAttribute('aria-expanded', String(!codeSpace.hidden));
};

$('code').oninput = event => {
  workspace.code = event.target.value;
};

$('notes').oninput = event => {
  workspace.notes = event.target.value;
};

$('stage').onclick = () => {
  workspace.stage(workspace.code);
  $('command').value = workspace.tab.draft;
  $('command').focus();
  notice('Draft staged; it was not executed.');
};

$('clear').onclick = () => {
  workspace.tab.output = '';
  render();
};

$('copy').onclick = async () => {
  try {
    await navigator.clipboard.writeText(workspace.tab.output);
    notice('Output copied.');
  } catch {
    notice('Clipboard unavailable; select output manually.');
  }
};

$('output').onscroll = () => {
  $('bottom').hidden =
    $('output').scrollHeight - $('output').scrollTop - $('output').clientHeight < 30;
};

$('bottom').onclick = () => {
  $('output').scrollTop = $('output').scrollHeight;
};

$('export').onclick = () => {
  const handoff = new Blob(
    [JSON.stringify(workspace.snapshot(), null, 2)],
    { type: 'application/json' }
  );
  const url = URL.createObjectURL(handoff);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'leeway-handoff.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

window.LeeWayTerminal = Object.freeze({
  snapshot: () => workspace.snapshot(),
  attachAdapter: async adapter => {
    try {
      const state = await workspace.attach(adapter);
      render();
      return state;
    } catch (error) {
      render();
      notice(error.message);
      throw error;
    }
  },
  stage: code => {
    workspace.stage(code);
    $('command').value = workspace.tab.draft;
  },
  run: async (id, command) => {
    try {
      return await workspace.run(id, command, scheduleRender);
    } finally {
      scheduleRender();
    }
  },
  cancel: id => workspace.cancel(id)
});

renderTabs();
render();
