# tv-stremio

A TV app for a 2018 Samsung (Tizen 4, Chromium 56), a model with no official Stremio app. Plain JavaScript (ES5), no framework, built with Claude Code.

It started as a script that made the classic Stremio web app work with the arrow keys. It is now an app of its own, installed on the TV with its own icon.

## What it does

- **Arrow-key navigation.** Focus moves to the closest item in the pressed direction. Each key press went from 94 to 16 ms, measured on a processor 8 times slower.
- **Own interface.** Poster wall, search, title page and player, written for a browser from 2017: no CSS grid, no `gap`.
- **Login by QR code.** The Stremio account is only read. What is watched stays on the TV.
- **Phone remote.** Pick a title on the phone, pause, skip and change subtitles.
- **Network check.** When a link stalls, the TV tests the connection before blaming the link, then resumes by itself.

## Branches

| Branch | Content |
|---|---|
| `main` | Navigation script for the classic Stremio web app (TizenBrew module) |
| `app` | The app: interface, search, account and player |
| `instala` | Signed package and the page that installs it from the TV itself |
| `motor` | BitTorrent streaming engine that runs on the TV's old Node.js, with no dependencies |

The app has no catalog or video of its own: titles and links come from the add-ons in the user's Stremio account. Personal project, not affiliated with Stremio or Samsung.

<details>
<summary>Em português</summary>

<br>

Aplicativo de TV para uma Samsung de 2018 (Tizen 4, Chromium 56), modelo sem o aplicativo oficial do Stremio. JavaScript puro (ES5), sem framework, feito com Claude Code.

Começou como um script que fazia o Stremio obedecer às setas do controle. Hoje é um aplicativo próprio, instalado na TV com ícone.

- **Navegação por setas:** o foco vai para o item mais próximo na direção apertada. De 94 para 16 ms por toque, em processador 8 vezes mais lento.
- **Interface própria:** parede de cartazes, busca, ficha e player.
- **Login por QR code:** a conta do Stremio é só lida.
- **Controle pelo celular:** escolher o título, pausar, pular e trocar a legenda.
- **Teste de rede:** quando o link trava, a TV mede a conexão antes de culpar o link e volta sozinha.

O aplicativo não tem catálogo nem vídeo próprios: títulos e links vêm dos addons da conta do Stremio de quem usa. Projeto pessoal, sem vínculo com Stremio ou Samsung.

</details>

## License

MIT
