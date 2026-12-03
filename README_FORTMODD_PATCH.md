# Fortmodd — pacote de melhorias (patch)

Este pacote adiciona um overlay de HUD mais útil ao cliente: contador de jogadores vivos, fase/tempo da partida, indicador de tempestade, estatísticas de eliminações e botão de pausa/retorno. Como não tenho acesso de escrita ao seu GitHub e a leitura pública não expôs o conteúdo completo dos arquivos do cliente, este ZIP é um patch independente e seguro para integrar — não substitui arquivos existentes.

## Conteúdo
- `client/fortmodd-hud.css` — estilos do overlay.
- `client/fortmodd-hud.js` — módulo JavaScript independente para montar/atualizar o HUD.

## Integração
1. Extraia os arquivos mantendo a pasta `client/` e copie-os para a pasta `client/` do repositório.
2. Em `client/index.html`, carregue o CSS no `<head>` e o script depois do conteúdo do jogo:
   ```html
   <link rel="stylesheet" href="./fortmodd-hud.css">
   <script src="./fortmodd-hud.js"></script>
   ```
3. No ponto em que o cliente já recebe/atualiza o estado sincronizado, invoque `window.FortmoddHUD.update(state)`. Os campos são opcionais; adapte o objeto aos nomes reais usados no cliente.
4. Execute os testes do projeto e valide em uma sala multiplayer antes de publicar.

## Exemplo de atualização
```js
window.FortmoddHUD.update({
  phase: 'playing',
  secondsLeft: 245,
  alive: 8,
  kills: 2,
  health: 75,
  shield: 50,
  storm: 'A tempestade está se aproximando'
});
```

O HUD também expõe `window.FortmoddHUD.show()` e `window.FortmoddHUD.hide()`. Integração de dados precisa usar os nomes/eventos reais do SDK; o pacote não altera a simulação autoritativa do servidor.