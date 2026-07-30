# Triagem de Sanções — Lista Consolidada ONU / INTERPOL + PEP

Ferramenta web que verifica um nome em duas bases ao mesmo tempo:

1. **Lista Consolidada de Sanções do Conselho de Segurança da ONU (CSNU)** — com link direto
   para a **Notificação Especial INTERPOL-ONU** do registro;
2. **PEP — Pessoas Expostas Politicamente** (Portal da Transparência), incluindo checagem por
   **sobrenome**, para identificar possíveis pessoas relacionadas a PEP.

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

O recibo traz **dois vereditos independentes**, um para cada base (CSNU e PEP) — as listas são
distintas e uma pessoa pode constar em uma e não na outra. A moldura do recibo reflete o pior
dos dois.

### Triagem PEP

Além das sanções, a mesma consulta varre a base de **Pessoas Expostas Politicamente** do
Portal da Transparência — 106.467 pessoas e 133.905 vínculos (mandatos e cargos).

O resultado sai em dois blocos:

- **Por nome** — pessoas cujo nome completo se aproxima da consulta. Mostra CPF mascarado,
  função, órgão, período do mandato e a situação: *no exercício do cargo*, *em período de
  carência* (os 5 anos seguintes à saída, em que a pessoa continua sendo PEP) ou *encerrado*.
- **Por sobrenome** — pessoas com o **mesmo sobrenome** da consulta. Serve para levantar
  *pessoa relacionada a PEP* (parentes). Coincidência de sobrenome **não** prova parentesco:
  é ponto de partida para checagem, não conclusão.

O sobrenome considerado é o último termo relevante do nome, ignorando partículas (`DA`, `DE`,
`DOS`) e sufixos (`NETO`, `FILHO`, `JUNIOR`). Quando o sobrenome é muito comum, o total é
exibido e apenas os mais relevantes aparecem — priorizando quem está no exercício do cargo.

> **Ser PEP não é irregularidade.** A classificação apenas exige diligência reforçada, nos
> termos da Circular BCB 3.978/2020 e da Resolução COAF 40/2021.

A base PEP tem 8,8 MB e é carregada **depois** da primeira pintura da página, para não atrasar
a busca nas sanções. Enquanto ela carrega e é indexada, uma barra de progresso aparece na
seção PEP; a triagem de sanções já funciona normalmente nesse intervalo.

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

   A chave fonética só é aceita a partir de **3 consoantes**. Nomes curtos geram chaves
   genéricas demais — `MARIA`, `MOURÃO` e `MOREIRA` viram todas `MR`, e `SOUZA` vira `S`;
   sem esse piso, meia base casaria com qualquer consulta.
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
├── js/pep.js               índice invertido e triagem da base PEP
├── js/app.js               interface: render, recibo, histórico, dossiê
├── data/
│   ├── lista.js            base ONU gerada (carregada via <script>)
│   ├── lista.json          mesma base, para consumo por outros sistemas
│   └── pep.js              base PEP gerada (8,8 MB, carregada sob demanda)
├── tools/
│   ├── parse-list.js       conversor do HTML oficial da ONU → base
│   └── parse-pep.js        conversor do CSV do Portal da Transparência → base
├── lista pep.csv           CSV original do Portal da Transparência
└── _extract/               HTML original descompactado do .zip
```

A base PEP guarda funções e órgãos em **dicionários** e agrupa os vínculos por pessoa: sem
isso o arquivo passaria de 20 MB. Na rede, o servidor entrega comprimido (~1,3 MB em brotli).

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

Para a base PEP, baixe o CSV em
<https://portaldatransparencia.gov.br/download-de-dados/pep> e rode:

```bash
node tools/parse-pep.js "caminho/para/lista pep.csv"
```

O script regrava `data/pep.js`. O CSV vem em Latin-1 e separado por `;` — a conversão já
trata isso.

### Bases atuais

| Sanções CSNU | |
|---|---|
| Fonte | UN Security Council Consolidated List |
| Gerada em | 25 July 2026 |
| Registros | 1011 (736 indivíduos, 275 entidades) |
| Com notificação INTERPOL | 643 |
| Regimes/comitês | 14 |

| PEP | |
|---|---|
| Fonte | Portal da Transparência — Pessoas Expostas Politicamente |
| Pessoas | 106.467 |
| Vínculos | 133.905 |
| Funções distintas | 1.021 |
| Órgãos distintos | 6.579 |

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
- As bases são um retrato da data da geração; não se atualizam sozinhas.
- O CPF na base PEP vem **mascarado na origem** (`***.531.324-**`) — dá para conferir os seis
  dígitos do meio, mas não para identificar alguém só por ele.
- A base PEP cobre cargos e mandatos brasileiros. Não inclui PEP estrangeiro nem organismos
  internacionais.
- A busca por sobrenome só considera o **último** sobrenome. Nomes compostos de família
  (*Mendes de Almeida*) só casam pelo último termo.
