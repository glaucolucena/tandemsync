# Install the TandemSync server

[Português](INSTALAR.pt-BR.md)

One command installs the server, HTTPS and the management screen.

## 1. What you need

- A **Linux server (VPS)** with Ubuntu or Debian and administrator access (`sudo`).
- A **domain or subdomain**, for example `sync.example.com`.
- **Ports 80 and 443** open in the provider's firewall.

Nothing to install first. If Docker is missing, the installer adds it.

## 2. Point the domain

In your DNS panel, create an **A record** named `sync` with the server's IP. It can take a few minutes to work.

> On Cloudflare, keep the record **DNS only** (grey cloud) while installing.

## 3. Run the command

Log in to the server (`ssh user@server-ip`) and run, with your domain:

```
curl -fsSL https://raw.githubusercontent.com/glaucolucena/tandemsync/main/server/get.sh | sudo bash -s -- sync.example.com
```

It takes a few minutes. At the end it prints:

- the address of the **management screen**;
- the **temporary password**. Write it down.

The files are in `/opt/tandemsync`. To read the script before running it, see [`server/get.sh`](../server/get.sh).

## 4. First access

1. Open `https://sync.example.com/admin`.
2. Sign in with **your e-mail** and the **temporary password**.
3. Choose your own password.

The first account owns the server.

## 5. Connect the first device

1. Click **+ New vault**, give it a name and click **Create vault**.
2. Click **Connect a device**, write who it is (e.g. `Ana phone`) and click **Create invitation**.
3. Send the address to the device, or scan the QR code with the phone.
4. On the device, the invitation page explains: install Obsidian, install the **TandemSync** plugin and tap **Open in Obsidian**.

Each invitation is for **one device**, once.

## Update

Run the command from step 3 again. Notes, accounts and settings are kept.

## Back up

Notes live in the Docker data volume. This copy stops the server for a few seconds so it is complete:

```
cd /opt/tandemsync
sudo docker compose stop tandemsync
sudo docker compose cp tandemsync:/data ./backup-$(date +%F)
sudo docker compose start tandemsync
```

Keep a copy away from the server. It holds your notes and the devices' access tokens.

## I already run a web server (Nginx, Traefik, Coolify)

When port 80 or 443 is taken, the installer **leaves your web server alone**: TandemSync listens on `127.0.0.1:8080` (or the next free port, shown on screen). Point yours at it, WebSocket included.

Nginx, inside the `server` block of a domain that already has HTTPS:

```
location / {
    proxy_pass http://127.0.0.1:8080;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_read_timeout 1h;
    client_max_body_size 64m;
}
```

For Traefik or Coolify in Docker, put your proxy's network and labels in `/opt/tandemsync/docker-compose.override.yml`. Updates keep that file. Do not edit `docker-compose.yml`, which every update replaces.

## Common problems

| What you see | What to do |
|---|---|
| Warning that HTTPS did not answer yet | Check the DNS record and ports 80 and 443. Then: `cd /opt/tandemsync && sudo docker compose logs caddy` |
| Lost the temporary password | `sudo grep ADMIN_PASSWORD /opt/tandemsync/.env` |
| Forgot your password | On the sign-in screen, **I forgot my password**, with `ADMIN_PASSWORD` from `.env` |
| The server does not answer | `cd /opt/tandemsync && sudo docker compose ps` and `sudo docker compose logs tandemsync` |

## Remove

```
cd /opt/tandemsync && sudo docker compose down
```

This stops the server and **keeps** the notes. To delete the data too, with no way back: `sudo docker compose down -v`.
