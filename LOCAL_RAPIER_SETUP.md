# Fortmodd: preparar Rapier 2D local (v10)

Esta versão corrige a falha do instalador `ConvertFrom-Json: não é possível processar o argumento porque o valor do argumento "name" não é válido`.

## Como executar

1. Extraia o ZIP v10 em uma pasta limpa.
2. Execute `Install-Rapier-Local.cmd` no Windows 10/11 com internet.
3. O instalador baixa a versão fixa `@dimforge/rapier2d-deterministic-compat@0.20.0`, verifica o SHA-512 oficial e confere `dist/rapier.mjs`, `dist/rapier.cjs`, `dist/rapier_wasm2d_bg.wasm` e os metadados da versão.
4. Os arquivos são copiados para `vendor/rapier2d-deterministic-compat`; `sim.ts` passa a importar a cópia local, e os manifests em `npm/` deixam de listar Rapier como dependência.
5. Envie a pasta `vendor/` e os arquivos atualizados ao seu repositório.

O instalador foi alterado para **não chamar `ConvertFrom-Json` nem `ConvertTo-Json`**: ele valida a identidade do pacote com verificações de texto e arquivos conhecidos e escreve manifests simples sem dependências. Isso contorna o erro de análise JSON visto no ambiente PowerShell anterior.

A primeira execução ainda precisa de internet para obter o arquivo oficial. Depois dela, o Rapier fica dentro do repositório e não precisa de CDN durante a partida. O ambiente modd.io ainda precisa compilar o código do jogo; execute `npx moddio@latest test` antes de publicar.

`predict: 'world'` permanece inalterado pelo instalador.

## Limites de verificação

O ZIP foi inspecionado e os arquivos do script foram verificados estaticamente neste ambiente. O instalador não foi executado em Windows, então a instalação completa e o build do modd.io ainda precisam de confirmação no computador onde você executar o script.
