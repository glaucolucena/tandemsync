# Instalar o servidor TandemSync

[English](INSTALL.md)

Um comando instala o servidor, o HTTPS e a tela de gestão.

## 1. O que você precisa

- Um **servidor Linux (VPS)** com Ubuntu ou Debian e acesso de administrador (`sudo`).
- Um **domínio ou subdomínio**, por exemplo `sync.seudominio.com`.
- As **portas 80 e 443** liberadas no firewall do provedor.

Não precisa instalar nada antes. Se faltar o Docker, o instalador instala.

## 2. Aponte o domínio

No painel do seu domínio, crie um registro **DNS do tipo A** com o nome `sync` e o IP do servidor. Pode levar alguns minutos para valer.

> Na Cloudflare, deixe o registro como **Somente DNS** (nuvem cinza) durante a instalação.

## 3. Rode o comando

Entre no servidor (`ssh usuario@IP-do-servidor`) e rode, trocando o domínio:

```
curl -fsSL https://raw.githubusercontent.com/glaucolucena/tandemsync/main/server/get.sh | sudo bash -s -- sync.seudominio.com
```

Leva alguns minutos. No final aparecem:

- o endereço da **tela de gestão**;
- a **senha temporária**. Anote-a.

Os arquivos ficam em `/opt/tandemsync`. Se quiser ler o script antes de rodar, ele está em [`server/get.sh`](../server/get.sh).

## 4. Primeiro acesso

1. Abra `https://sync.seudominio.com/admin`.
2. Entre com **seu e-mail** e a **senha temporária**.
3. Escolha a sua senha.

A primeira conta é a dona do servidor.

## 5. Conecte o primeiro aparelho

1. Clique em **+ Novo cofre**, dê um nome e clique em **Criar cofre**.
2. Clique em **Conectar aparelho**, escreva quem é (ex.: `Ana celular`) e clique em **Criar convite**.
3. Envie o endereço para o aparelho, ou leia o QR code com o celular.
4. No aparelho, a página do convite explica: instalar o Obsidian, instalar o plugin **TandemSync** e tocar em **Abrir no Obsidian**.

Cada convite vale para **um aparelho**, uma única vez.

## Atualizar

Rode o mesmo comando do passo 3. Suas notas, contas e configurações são mantidas.

## Fazer backup

As notas ficam no volume de dados do Docker. Esta cópia para o servidor por alguns segundos, para sair inteira:

```
cd /opt/tandemsync
sudo docker compose stop tandemsync
sudo docker compose cp tandemsync:/data ./backup-$(date +%F)
sudo docker compose start tandemsync
```

Guarde uma cópia fora do servidor. Ela contém suas notas e os acessos dos aparelhos.

## Já tenho um servidor web (Nginx, Traefik, Coolify)

Se as portas 80 ou 443 estiverem ocupadas, o instalador **não mexe no seu servidor web**: o TandemSync atende em `127.0.0.1:8080` (ou na próxima porta livre, mostrada na tela). Aponte o seu para lá, com WebSocket.

Nginx, dentro do bloco `server` do domínio que já tem HTTPS:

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

Para Traefik ou Coolify em Docker, coloque a rede e os rótulos do seu proxy em `/opt/tandemsync/docker-compose.override.yml`. A atualização não apaga esse arquivo. Não edite o `docker-compose.yml`, que é substituído a cada atualização.

## Problemas comuns

| O que aparece | O que fazer |
|---|---|
| Aviso de que o HTTPS ainda não respondeu | Confira o registro DNS e as portas 80 e 443. Depois: `cd /opt/tandemsync && sudo docker compose logs caddy` |
| Perdi a senha temporária | `sudo grep ADMIN_PASSWORD /opt/tandemsync/.env` |
| Esqueci a minha senha | Na tela de login, **Esqueci minha senha**, e use o `ADMIN_PASSWORD` do `.env` |
| O servidor não responde | `cd /opt/tandemsync && sudo docker compose ps` e `sudo docker compose logs tandemsync` |

## Remover

```
cd /opt/tandemsync && sudo docker compose down
```

Isso para o servidor e **mantém** as notas. Para apagar também os dados, sem volta: `sudo docker compose down -v`.
