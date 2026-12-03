# Fortmodd: compactar Rapier 2D para importar no modd.io (v11)

Esta versão resolve o problema de o modd.io demorar ou não importar a pasta chamada `dist` da cópia local do Rapier.

## Preparar os arquivos

1. Extraia o ZIP em uma pasta local.
2. Execute `Install-Rapier-Local.cmd` no Windows 10/11 com internet.
3. Se a pasta `vendor/rapier2d-deterministic-compat/dist` já existir, o instalador reaproveita esses arquivos localmente. Caso contrário, baixa o pacote oficial `@dimforge/rapier2d-deterministic-compat@0.20.0` e verifica o SHA-512 antes de usar.
4. O instalador copia para `vendor/rapier2d-deterministic-compat/runtime` somente os arquivos JavaScript/MJS, WebAssembly e declarações TypeScript necessários; remove mapas de origem (`.map`) e o build CommonJS duplicado (`rapier.cjs`).
5. Depois que o runtime for verificado, o instalador remove `vendor/rapier2d-deterministic-compat/dist`, ajusta `package.json`, atualiza `.gitignore` para `/dist/` e mantém `sim.ts` apontando para o pacote local.
6. Envie o conteúdo atualizado da pasta `Fortmodd` para o seu repositório e reimporte no modd.io.

## Por que muda

A regra `dist/` no `.gitignore` podia atingir diretórios com esse nome em qualquer nível. A regra `/dist/` exclui apenas o `dist` da raiz, não pastas internas. Além disso, o runtime local passa a usar o nome `runtime`, sem source maps nem o bundle CommonJS duplicado.

O arquivo WebAssembly continua presente localmente; ele não pode ser removido porque faz parte da física. Depois que a pasta `runtime` estiver no repositório, o jogo não precisa baixar Rapier de uma CDN durante a partida.

`predict: 'world'` permanece inalterado. O instalador não altera a lógica do jogo.

## Verificação

O ZIP foi verificado quanto à estrutura, arquivos de configuração e integridade do arquivo. Este ambiente não executa Windows PowerShell nem o SDK completo do modd.io; execute `npx moddio@latest test` no projeto preparado antes de publicar.
