---
title: The vault reader for Claude on the web has its own tokens and the user adds it in claude.ai by hand
author: Glauco
date: 2026-12-28
branch: main
id: l-87655795
scope: repo
status: active
src: agent
touches:
  - server/mcp.mjs
  - server/mcp-token.mjs
---

## Decided
Read-only AI access to a synced vault uses separate hashed tokens limited to folders, sent only in a request header, off by default. It is live on the owner's server.
The owner chose create-only writing for the web connector. A token names one write folder; names are never reused, including those of deleted notes.
Only a vault admin creates or removes AI connections. The permission is checked on every request, so a role change needs no cleanup. The token is shown once.

## Tried and ruled out
Reusing sync tokens: they can write. Token in the URL: ends up in proxy logs. Configuring the connector through browser automation: the Claude settings pages are blocked for it, so only the user can do it.
Editing or appending to existing notes: a mistake or injected text read by the AI could change the vault, including the file that instructs Claude Code on the owner's notebook.
Putting this in the Obsidian plugin settings: the web screen already has accounts, vaults and roles.

## Watch out
The live server was updated by copying files from the local commit, which was not pushed. Reinstalling from the public repository before a push removes the endpoint.
In the code: server/mcp.mjs, server/mcp-token.mjs, MCP_ENABLED in the compose file; rollback image tagged antes-mcp on the server.
The write folder must stay inside the folders the token can read. The note goes through the same insert path as the plugin so devices are told at once.
In the code: server/mcp.mjs criar_nota, mcp-token.mjs set-write, rollback image antes-mcp-escrita on the server.
Deleting a vault must delete its connections, or a new vault with the same name would inherit them. The page script lives inside a template literal, so line breaks need double escaping.
In the code: server/mcp.mjs makeGrant, admin-api.mjs ai-create and ai-revoke, admin-page.mjs showAi.
