# Claquete

Editor de roteiros que dá vontade de escrever. Um só código para o app do Windows (Electron), o site e o site móvel (PWA instalável).

## O que tem

- **Formatação de roteiro automática**: Cena, Ação, Personagem, Diálogo, Parêntese, Transição e Plano, com recuos de padrão de mercado (Courier Prime 12 pt).
- **Fluxo de teclado**: `Enter` segue o fluxo (Personagem → Diálogo → Ação…), `Tab` alterna o tipo da linha, `Ctrl+1…7` escolhe direto.
- **Detecção inteligente**: `int.`/`ext.` vira cabeçalho de cena, um nome em MAIÚSCULAS + Enter vira personagem, `CORTA PARA:` vira transição e `(` depois de uma fala abre um parêntese.
- **Autocomplete de cabeçalhos**: INT./EXT. → locais já usados (por frequência) → DIA/NOITE/CONTÍNUO… (PT ou EN, conforme o roteiro).
- **Autocomplete de personagens**: sugere quem fala a seguir (alternância de diálogo) e extensões (V.O.), (O.S.), (CONT'D).
- **IA local**, que nunca manda o texto para fora do aparelho:
  - Texto-fantasma enquanto você escreve (`Tab` aceita tudo, `→` aceita uma palavra; no celular, toque no texto ou em "Aceitar").
  - Painel com **Continuar**, **Reescrever** e **Ideias** (`Ctrl+J`).
  - Modelos: Qwen 3.5 (0.8B / 2B / 4B / 9B) via WebGPU, ou qualquer modelo do **Ollama** instalado no PC (detectado sozinho).
- Navegador de cenas, vários roteiros, importação/exportação em **Fountain**, **Final Draft (.fdx)** e **PDF**.
- Tema claro e escuro (troca com revelação circular), animações com mola, suporte a "reduzir movimento".

## Rodar

```bash
npm install
npm run dev          # site em http://localhost:5173
npm run build        # site estático em dist/
npm run electron:dev # app do Windows a partir do build
npm run dist:win     # instalador .exe em release/
```

## IA local: qual escolher

| Onde | Melhor opção |
| --- | --- |
| PC com GPU boa | Ollama com um modelo grande da família Qwen ou Gemma, escolhido no painel de IA |
| PC sem Ollama | Qwen 3.5 · 4B (WebGPU, ~2,6 GB, baixa uma vez) |
| Celular | Qwen 3.5 · 0.8B (precisa de navegador com WebGPU) |

O app do Windows fala com o Ollama sem configurar nada, porque a origem `app://` já é liberada por padrão.
Para usar o Ollama pelo **site**, defina `OLLAMA_ORIGINS=https://seu-dominio` antes de iniciar o Ollama.

## Atualizações automáticas

- **Windows:** cada push na `main` roda o workflow `Release Windows app`, que gera a versão `1.0.<número do build>` e publica em
  [Releases](https://github.com/FabioSilverio/claquete/releases). O app instalado verifica a cada 30 min, baixa em segundo plano,
  mostra o botão **Atualizar** no topo e, se você não clicar, instala sozinho ao fechar.
- **Site / celular:** a Vercel publica cada push. O app instalado no celular baixa a versão nova e troca quando você sai dele
  (ou na hora, pelo botão **Atualizar**).
- Instalador mais recente: [Releases → latest](https://github.com/FabioSilverio/claquete/releases/latest).
