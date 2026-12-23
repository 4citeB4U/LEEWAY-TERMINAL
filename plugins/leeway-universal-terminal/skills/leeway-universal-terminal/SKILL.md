---
name: leeway-universal-terminal
description: Operate the independent LeeWay Universal Terminal MCP through its authenticated native tools.
---

# LeeWay Universal Terminal

Use the independent Universal Terminal MCP directly.

Do not route commands through LeeWay Device Bridge.

Discover the actual authenticated tools before execution.

Expected native tools:

- terminal_capabilities
- terminal_session_create
- terminal_command_submit
- terminal_session_status
- terminal_output_read
- terminal_evidence_get
- terminal_session_terminate

Use only supported commands and authorized sessions.

For initial qualification, execute node.version.

Retrieve actual output, exit status and execution evidence.

Terminate the session after completion.

Follow canonical LeeWay engineering and authorization
requirements.

Never invent execution results, credentials, grants,
receipts or independent Veritas approval.

Remain agent-agnostic, LLM-agnostic and OS-agnostic.
