# TandemSync

Sync your Obsidian vault in real time with **your own server**. Edit the same note on two devices at once and watch the changes appear as you type, with a coloured cursor for each person.

## What it does

- **Live editing.** Open the same note on two devices and type on either. Changes show up right away, with cursors and a badge for who else is in the note.
- **Real-time sync.** Every change is sent to your server and pushed to your other devices within a second or two.
- **Works offline.** Edits made without a connection are kept and uploaded when you are back online, including deletes and renames. On phones it reconnects when the app comes back.
- **Never loses a version.** If a note changed on two devices before they could sync, the changes are merged line by line; when that is not possible both versions are kept.
- **Version history and restore.** Older versions of each note are kept on the server. Preview one and restore it, or bring back a deleted note.
- **Attachments.** Images, PDFs and other files sync too.
- **One code to connect.** Paste one link or code and you are connected. No account form, no database to set up.
- **Status at a glance.** A coloured icon in the status bar and the sidebar: green synced, cyan live with someone, blue syncing, yellow connecting, orange offline, red error.

## Install

- **From the community list** (once accepted): *Settings → Community plugins → Browse → TandemSync*.
- **Beta, on desktop and phone, with BRAT**: install the BRAT plugin, choose *Add beta plugin* and paste `glaucolucena/tandemsync`.
- **By hand**: download `main.js`, `manifest.json` and `styles.css` from the [latest release](https://github.com/glaucolucena/tandemsync/releases/latest) into `<your vault>/.obsidian/plugins/tandemsync/` and enable the plugin.

## Network use and privacy

TandemSync sends your notes, attachments and file names to **the server you configure**, over HTTPS and WebSocket. It does not talk to any other service and has no telemetry or ads. The connection token is kept in Obsidian's secret storage (on Linux systems without a keyring, Obsidian stores it unencrypted and warns you). Whoever runs the server can read what is stored on it, so use your own or one you trust. Nothing is uploaded until you connect a device with a connection code.

## Connect a device

1. Install TandemSync in Obsidian and turn it on.
2. Open *Settings → TandemSync* and paste the **connection code** you were given (or click the `obsidian://tandemsync?...` link).
3. Press **Connect**. The first sync brings the vault down, or sends it up if the server is empty.

For a second device, start from an empty folder so it downloads everything from the server instead of merging two separate copies.

## Running the server

The server lives in [`server/`](server): a small Node program (HTTP + WebSocket + SQLite, one dependency) that runs well in a container.

```
node admin.mjs add my-vault "Anna laptop"     # prints the connection link
node admin.mjs list
node admin.mjs revoke "Anna laptop"
```

Put it behind HTTPS (a reverse proxy such as Traefik or Caddy) so phones can reach it.

## Building from source

```
npm ci
npm run build   # produces main.js
npm test
```

## Licence

MIT. See [LICENSE](LICENSE). Parts of this code come from an earlier open-source Obsidian sync plugin; its copyright notice is kept in the licence file, as the MIT licence requires.
