# Triagem de Sanções — Lista Consolidada ONU / INTERPOL

Ferramenta web para verificar se um nome (pessoa ou empresa) consta na **Lista Consolidada
de Sanções do Conselho de Segurança da ONU**, com link direto para a **Notificação Especial
INTERPOL-ONU** do registro.

Roda 100% offline no navegador — sem servidor, sem build, sem dependências.

## Como usar

Abra `index.html` no navegador (duplo clique já funciona).

Digite um nome no campo. A busca é instantânea e compara a consulta contra:

- o nome oficial do registro;
- **todas** as grafias alternativas (`a.k.a.`) registradas pela ONU;
- número de passaporte e de documento nacional;
- a referência do Comitê (ex.: `QDi.371`).

### Resultado da consulta

A cada busca a página monta um bloco de resultado com **data**, **hora**, **nome consultado**
e o **veredito**, pronto para imprimir (botão *Imprimir consulta*) e anexar ao processo:

| Veredito | Quando aparece |
|---|---|
| 🟢 **Nada consta** | nenhum registro, ou apenas semelhanças remotas (abaixo de 55 pontos) |
| 🟡 **Verificar semelhança** | melhor pontuação entre 55 e 71 |
| 🔴 **Consta possível correspondência** | melhor pontuação 72 ou mais |

### Consultas salvas

As **10 últimas consultas** ficam gravadas no navegador (`localStorage`) com nome, data, hora
e resultado. Pressione `Enter` para salvar a consulta atual; clique numa linha do histórico
para repetir a busca. O botão *Apagar histórico* limpa tudo.

### Atalhos

| Tecla | Ação |
|---|---|
| `/` | foca o campo de busca |
| `Enter` | salva a consulta no histórico |
| `↓` `↑` | navega entre os resultados |
| `Esc` | fecha o dossiê / limpa a consulta |

## Como o motor de comparação funciona

Nomes em listas de sanção vêm transliterados do árabe, russo, coreano etc. — a mesma pessoa
aparece como *Mohamed*, *Muhammad* ou *Mohammed*. Comparar texto puro não serve. O motor
(`js/busca.js`) faz, em ordem:

1. **Normalização** — remove acentos, pontuação e caixa.
2. **Comparação token a token**, cada palavra da consulta contra cada palavra do alvo:
   - igualdade exata → 1,00
   - prefixo → 0,92
   - distância de Levenshtein dentro do limite → até 0,90
   - **chave fonética** igual → 0,85 (`MOHAMED` e `MUHAMMAD` viram `MHMD`)
3. **Partículas ignoradas** — `AL`, `BIN`, `IBN`, `OULD`, `DE`, `DA` etc. não pesam na média.
4. **Cobertura** — buscar 1 nome dentro de um registro de 4 nomes pontua menos que a
   correspondência completa.

O resultado é uma pontuação de 0 a 100:

| Pontuação | Faixa | Leitura |
|---|---|---|
| 90–100 | **Correspondência forte** | tratar como possível *hit*; verificar documentos |
| 72–89 | Correspondência provável | revisar manualmente |
| 55–71 | Semelhança parcial | provável homônimo |
| < 55 | Semelhança remota | ruído |

O controle **Sensibilidade** define a pontuação mínima exibida (padrão 45). Abaixar amplia a
busca por grafias distantes; subir reduz falsos positivos.

> **Pontuação alta não confirma identidade.** Nome semelhante é apenas um indício — a
> confirmação exige conferir data e local de nascimento, nacionalidade e documento, e
> consultar a fonte oficial. A ferramenta é apoio de triagem, não fonte jurídica.

## Estrutura

```
├── index.html              página única (raiz, para o deploy servir direto)
├── css/estilo.css          tema, componentes, impressão
├── img/logo.png            logo Desenvolve Roraima
├── js/busca.js             motor de comparação (sem dependência de DOM)
├── js/app.js               interface: render, recibo, histórico, dossiê
├── data/
│   ├── lista.js            base gerada (carregada via <script>)
│   └── lista.json          mesma base, para consumo por outros sistemas
├── tools/parse-list.js     conversor do HTML oficial da ONU → base
└── _extract/               HTML original descompactado do .zip
```

O `index.html` fica na **raiz** de propósito: é onde Vercel, Netlify e GitHub Pages procuram
a página inicial. Com ele numa subpasta, o endereço do deploy responde 404.

`lista.js` é usado em vez de `fetch()` de JSON porque o navegador bloqueia requisições
`file://` — assim a página também funciona com duplo clique, sem servidor local.

## Publicação

O projeto é estático puro: sem build, sem dependências, sem variáveis de ambiente.

- **Vercel** — importe o repositório e mande implantar. Framework: *Other*. Deixe
  *Root Directory* em branco (a raiz) e *Build Command* / *Output Directory* vazios.
- **GitHub Pages** — *Settings → Pages*, origem `main` / raiz.

## Atualizando a base

A lista da ONU muda com frequência. Para atualizar:

1. Baixe o HTML mais recente em
   <https://www.un.org/securitycouncil/content/un-sc-consolidated-list>
   (formato *Consolidated List by Name*, o mesmo do arquivo original).
2. Rode:

```bash
node tools/parse-list.js "caminho/para/consolidatedLegacyByNAME.html"
```

O script regrava `data/lista.js` e `data/lista.json` e imprime um resumo.

### Base atual

| | |
|---|---|
| Fonte | UN Security Council Consolidated List |
| Gerada em | 25 July 2026 |
| Registros | 1011 (736 indivíduos, 275 entidades) |
| Com notificação INTERPOL | 643 |
| Regimes/comitês | 14 |

## Formato de cada registro

```json
{
  "ref": "QDi.371",
  "tipo": "individuo",
  "comite": "ISIL (Da'esh) e Al-Qaida",
  "nome": "ABD AL-BASET AZZOUZ",
  "nomeOriginal": "",
  "titulo": "", "cargo": "",
  "nascimento": "7 Feb. 1966", "anosNascimento": [1966],
  "localNascimento": "Doma, Libya",
  "apelidosFortes": ["Abdelbassed Azouz", "Abdul Baset Azouz"],
  "apelidosFracos": ["AA (initials)"],
  "nacionalidade": "Libya",
  "passaporte": "Libya number 223611 | British passport number C00146605",
  "documento": "", "endereco": "Libya (last known location)",
  "listadoEm": "29 Feb. 2016", "alteradoEm": ["24 Nov. 2020"],
  "outrasInfos": "Key operative in Al-Qaida (QDe.004)...",
  "interpolUrl": "https://www.interpol.int/en/How-we-work/Notices/View-UN-Notices-Individuals"
}
```

## Identidade visual

Tema claro sobre branco, com a paleta lida direto da logo Desenvolve Roraima:

| | Hex | Uso |
|---|---|---|
| Verde | `#48BB90` | ações, foco, veredito *nada consta* |
| Ciano | `#26C0D8` | notificações INTERPOL, faixa do topo |
| Amarelo | `#FFE61C` | destaque dos trechos que casaram, faixa do topo |
| Preto | `#0F1113` | títulos, nomes e dados |

Tipografia: **Outfit** (títulos e nomes), **Manrope** (texto) e **JetBrains Mono** (dados,
referências e carimbos). Carregadas do Google Fonts, com fallback para as fontes do sistema
caso a máquina esteja sem internet.

## Limitações conhecidas

- O link da INTERPOL na fonte da ONU aponta para a **página de índice** das Notificações
  Especiais, não para a ficha individual — é o que consta no documento oficial. Lá é preciso
  filtrar pelo nome.
- 368 registros não possuem notificação INTERPOL publicada (o filtro *Só com notificação
  INTERPOL* isola os que possuem).
- A base é um retrato da data da geração; não se atualiza sozinha.
