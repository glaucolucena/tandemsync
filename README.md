# TandemSync

Sync your Obsidian vault in real time with **your own server**. Edit the same note on two devices at once and watch the changes appear as you type, with a coloured cursor for each person.

<img src="https://raw.githubusercontent.com/glaucolucena/tandemsync/main/docs/images/live-editing.png" alt="Two devices editing the same note, each seeing the other's cursor" width="900">

## What it does

- **Live editing** with a coloured cursor and a badge for each person in the note.
- **Real-time sync** of notes, images, PDFs and other files.
- **Works offline.** Edits, deletes and renames are uploaded when you are back online.
- **Keeps your versions.** Conflicting changes are merged line by line, or both are kept.
- **Version history** with preview and restore, including deleted notes.
- **Stops two vaults from being mixed up** by mistake.
- **One link to connect.** No account form, no database to set up.
- **Your own server**, with a web screen to invite and remove devices.

### Version history

<img src="https://raw.githubusercontent.com/glaucolucena/tandemsync/main/docs/images/version-history.png" alt="Older versions of a note with a preview and a restore button" width="760">

### Connect with one code, see the status

<img src="https://raw.githubusercontent.com/glaucolucena/tandemsync/main/docs/images/settings.png" alt="The plugin settings showing the connection status and the connection code field" width="760">

### A guard against uploading the wrong vault

The first time a folder connects to a vault, TandemSync compares the two. If they don't match, nothing is uploaded or downloaded until you choose.

<img src="https://raw.githubusercontent.com/glaucolucena/tandemsync/main/docs/images/different-vault.png" alt="A warning offering to cancel, replace the local files or merge" width="760">

## Install

1. **Run the server** on a VPS (see below).
2. In Obsidian: *Settings → Community plugins → Browse → TandemSync*, install and enable.
3. **Invite your devices** from the management screen.

## Network use and privacy

TandemSync sends your notes, attachments and file names to **the server you configure**, over HTTPS and WebSocket. It does not talk to any other service and has no telemetry or ads. The connection token is kept in Obsidian's secret storage (on Linux systems without a keyring, Obsidian stores it unencrypted and warns you). Whoever runs the server can read what is stored on it, so use your own or one you trust. Nothing is uploaded until you connect a device with a connection code.

## Run your server

You need a VPS with Docker and a domain (or subdomain) pointing to it.

```
git clone https://github.com/glaucolucena/tandemsync.git
cd tandemsync/server
./install.sh sync.example.com
```

The script sets up the server, HTTPS with [Caddy](https://caddyserver.com) and the management screen, and prints its address and password. To update later: `git pull && ./install.sh`. If you already run a reverse proxy (Traefik, Nginx, Coolify), see the [server guide](https://github.com/glaucolucena/tandemsync/blob/main/server/README.md).

## 🖥️ Manage vaults and people

Open `https://your-domain/admin`. On first access use your e-mail and the temporary password shown by the installer, then choose your own. It works on computers and phones.

| | |
|---|---|
| 🔒 **Personal vaults** | Only their owner sees them |
| 👥 **Shared vaults** | Each member is an **admin**, **editor** or **read only** |
| 💻 **Devices** | Connect with a single-use invitation, rename or remove |
| ✉️ **Invitations** | Send by link, WhatsApp, e-mail or QR code; edit or delete |
| 🔑 **Accounts** | No open sign-up: people are added with a temporary password |

Read-only devices need the plugin 0.1.5 or newer.

### 👥 Members and permissions

<img src="https://raw.githubusercontent.com/glaucolucena/tandemsync/main/docs/images/admin.png" alt="A shared vault with its members and their permissions" width="760">

### 💻 Devices, with the same status icons as Obsidian

<img src="https://raw.githubusercontent.com/glaucolucena/tandemsync/main/docs/images/admin-devices.png" alt="Connected devices with a green dot, their owner, system and plugin version" width="760">

### 📱 On the phone

<img src="https://raw.githubusercontent.com/glaucolucena/tandemsync/main/docs/images/admin-mobile.png" alt="The management screen on a phone" width="300">

### 🔐 Sign in

<img src="https://raw.githubusercontent.com/glaucolucena/tandemsync/main/docs/images/admin-login.png" alt="The sign-in screen" width="560">

### ✉️ Invitation

<img src="https://raw.githubusercontent.com/glaucolucena/tandemsync/main/docs/images/invitation.png" alt="The invitation page with three steps and an Open in Obsidian button" width="520">

For a second device, start from an empty vault so it downloads everything from the server.

## Building from source

```
npm ci
npm run build   # produces main.js
npm test
```

## Licence

MIT. See [LICENSE](LICENSE). Parts of this code come from an earlier open-source Obsidian sync plugin; its copyright notice is kept in the licence file, as the MIT licence requires.

## 🗺️ Roadmap

See [ROADMAP.md](ROADMAP.md) for what comes next.
