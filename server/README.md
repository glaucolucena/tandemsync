# TandemSync server

The server the TandemSync plugin talks to. A small Node program (HTTP + WebSocket + SQLite, two runtime dependencies) that needs no external database and fits in 256 MB of memory.

## What it stores

- **Notes and metadata** in one SQLite file (`sync.db`), plus up to 50 older versions per note.
- **Attachments** (images, PDFs) as plain files in `blobs/`.
- **Accesses** in `tokens.json`: one token per person or device, each bound to one vault.
- **Invitations** in the same SQLite file.

Everything lives in one folder (`DATA_DIR`). Backing up that folder backs up the server.

## Quick install (VPS)

```
curl -fsSL https://raw.githubusercontent.com/glaucolucena/tandemsync/main/server/get.sh | sudo bash -s -- sync.example.com
```

Full guide: [English](../docs/INSTALL.md) · [Português](../docs/INSTALAR.pt-BR.md). From a clone of the repository, `./install.sh sync.example.com` does the same without installing Docker.

It writes `.env` (with a random admin password), builds the server and starts it. When ports 80 and 443 are free it also starts Caddy, which gets the HTTPS certificate. Otherwise the server listens on `127.0.0.1:8080` and you point your own proxy at it, WebSocket included.

Coolify/Traefik in another Docker network: add your proxy's network and labels to `docker-compose.yml`.

Data lives in the `data` volume: `docker compose cp tandemsync:/data ./backup`.

## Management screen

`https://your-domain/admin` is where you create vaults, connect devices and manage invitations. It exists only when `ADMIN_PASSWORD` has at least 12 characters.

- **First access:** your e-mail and `ADMIN_PASSWORD` as the temporary password. You choose your own right away.
- **Other people:** add their e-mail under *Account*; the screen gives a temporary password to send them. There is no open sign-up.
- **Forgot the password:** *I forgot my password* asks for `ADMIN_PASSWORD`.

Everyone with an account manages the whole server. Ten wrong passwords lock that address out for 10 minutes. It relies on your proxy setting `X-Forwarded-For`, and must only be reached over HTTPS.

## Run with Docker

```
docker build -t tandemsync-server .
docker run -d --name tandemsync --restart unless-stopped \
  -p 127.0.0.1:8080:8080 \
  -v /srv/tandemsync/data:/data \
  -e PUBLIC_URL=https://sync.example.com \
  tandemsync-server
```

`PUBLIC_URL` is the address people use to reach the server. It goes into connection links and invitation pages.

### HTTPS is required

Obsidian on phones only talks to `https` addresses. Put a reverse proxy (Caddy, Traefik, Nginx) in front that terminates HTTPS and forwards to port 8080, **WebSocket included**. With Caddy:

```
sync.example.com {
    reverse_proxy 127.0.0.1:8080
}
```

## Environment variables

| Variable | Purpose | Default |
|---|---|---|
| `PUBLIC_URL` | Public address of the server (links and invitations) | empty (invitations off) |
| `ADMIN_PASSWORD` | Turns on the management screen at `/admin` (12 characters or more) | empty (off) |
| `DATA_DIR` | Database, attachments and tokens | `./data` |
| `PORT` | Listening port | `8080` |
| `TOKENS_FILE` | Accesses file | `$DATA_DIR/tokens.json` |
| `PLUGIN_DIR` | Folder with `main.js`, `manifest.json`, `styles.css`, so invitation pages can offer the plugin as a download | empty |
| `BRAT_REPO` | `user/repo` of the plugin on GitHub; invitation pages then explain the BRAT install | empty |
| `INSTALL_MODE` | Force the "install the plugin" step text: `store`, `brat` or `manual` | automatic |

## Giving someone access

Inside the container (`docker exec tandemsync ...`) or directly with Node:

```
node admin.mjs invite my-vault "Anna phone"        # single-use invitation, valid 7 days; prints the page address
node admin.mjs invite my-vault "Anna phone" 14     # valid 14 days
node admin.mjs invites                             # list invitations and whether they were used
node admin.mjs uninvite K7P2-XQ9M-4TRB             # delete an invitation

node admin.mjs add my-vault "Anna laptop"          # create the access right away and print the connection link
node admin.mjs link "Anna laptop"                  # print the link of an existing access again
node admin.mjs list                                # list accesses (token masked)
node admin.mjs revoke "Anna laptop"                # remove access; the device loses its connection
```

### How an invitation works

1. You run `invite` and send the address (`https://sync.example.com/entrar/K7P2-XQ9M-4TRB`) to the person.
2. The page explains the steps (install Obsidian, install the plugin, connect), in Portuguese or English according to the device, and shows a QR code to open the same page on a phone. When `PLUGIN_DIR` is set it offers the plugin as a single `tandemsync.zip`.
3. When the person presses **Open in Obsidian**, the server creates their access and Obsidian connects by itself.
4. An invitation is for **one device** and **expires**. After use, the page re-delivers the connection for 15 minutes (in case Obsidian did not open), then stops working.

The real token **never appears in the page or the QR code**: it is created at redemption. One invitation per device lets you revoke one without touching the others. Attempts are rate limited per address (30 per 10 minutes); pages are sent with no-cache and no-index headers.

## Security

- A token sees **only its own vault**.
- `tokens.json` is written with mode 600; keep the data folder readable only by its owner.
- Every request needs `Authorization: Bearer <token>`, except invitation pages, the plugin download and the `/admin` page itself (its actions need a signed-in account).
- Do not expose port 8080 directly: always use the HTTPS proxy.
- Whoever administers the server can read the notes stored on it. If that matters, host it yourself.

## Backup

Copy `DATA_DIR`. For SQLite make a consistent copy instead of copying the open file:

```
python3 -c "import sqlite3;a=sqlite3.connect('/srv/tandemsync/data/sync.db');b=sqlite3.connect('/backup/sync.db');a.backup(b)"
```

plus `blobs/` and `tokens.json`.

## Tests

```
npm ci
npm test
```

The tests start the real server on random ports and also exercise the plugin's client against it.

## 👥 Permissions

- A **personal** vault is seen only by its owner. A **shared** vault has members: **admin** (members and devices), **editor** (reads and writes) or **read only** (receives changes; the server refuses anything it sends).
- A device follows the permission of the account that owns it.
- The first account manages the other accounts. It does not get into other people's personal vaults.
- Vaults and devices created before accounts, or with `tokens.mjs`, are personal to the first account and can write.
- These rules apply to the screen and the API. Whoever runs the server can still read its files and database.

## ☁️ Off-site backup (Cloudflare R2)

`backup/offsite-r2.sh` encrypts the newest `.tar` in `/root/backups` and sends it to an R2 bucket. It does not create that archive: your own backup job does.

1. In Cloudflare: **R2** → create a bucket, then **Manage API tokens** → token with *Object Read & Write* on that bucket.
2. On the server: `./offsite-r2.sh setup`. It asks for the keys and an encryption password, sends, downloads again and compares.

Keep the encryption password outside the server: without it the copies cannot be opened.

## Access for AI clients (MCP)

Vault admins can create and remove these connections on the management screen (`/admin`, tab **AI connections**); the token is shown once, ready to paste into Claude, Hermes, OpenClaw or Claude Code. A connection made there stops working when its author is no longer an admin of the vault.

Off by default. With `MCP_ENABLED=1` the server answers on `POST /mcp` with three tools: list, search and read notes. A token can also be allowed to create new notes in one folder; nothing is ever changed or deleted.

```bash
# token for one vault (tenant), limited to some folders; shown only once
node mcp-token.mjs create <tenant> claude --folders 00_cerebro --exclude 00_cerebro/06_memoria-claude
node mcp-token.mjs set-write claude 00_cerebro/entrada-web   # optional
node mcp-token.mjs list
node mcp-token.mjs revoke claude
```

In Docker, prefix with `docker compose exec tandemsync`. In claude.ai, add a custom connector with `https://your-domain/mcp` and the request header `Authorization: Bearer <token>`.

What the client reads is sent to the AI provider. Only hashes of the tokens are stored (`mcp-tokens.json`), sync tokens do not work on `/mcp`, and the token is never accepted in the URL.
