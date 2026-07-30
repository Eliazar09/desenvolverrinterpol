/**
 * Converte a lista de Pessoas Expostas Politicamente (Portal da Transparência)
 * no formato compacto consumido pelo app.
 *
 * O CSV vem em Latin-1, separado por ";", com uma linha por vínculo — a mesma
 * pessoa aparece várias vezes. Aqui as pessoas são agrupadas por CPF+nome e as
 * funções e órgãos viram dicionários, para o arquivo caber no navegador.
 *
 * Uso: node tools/parse-pep.js "caminho/para/lista pep.csv"
 */
const fs = require('fs');
const path = require('path');

const SRC = process.argv[2] || path.join(__dirname, '..', 'lista pep.csv');
const OUT_DIR = path.join(__dirname, '..', 'data');

/** "21/12/2019" -> 20191221 ; "Não informada" -> 0 */
function data(txt) {
  const m = String(txt || '').match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  return m ? Number(m[3] + m[2] + m[1]) : 0;
}

function limparNome(nome) {
  return String(nome || '')
    .replace(/^\([^)]*\)\s*/, '')   // remove marcadores como "(CUMULATIVAMENTE)"
    .replace(/\s+/g, ' ')
    .trim();
}

/** Só os 6 dígitos visíveis do CPF mascarado: "***.531.324-**" -> "531324" */
function cpf(txt) {
  const m = String(txt || '').match(/(\d{3})\.(\d{3})/);
  return m ? m[1] + m[2] : '';
}

function converter(texto) {
  const linhas = texto.split(/\r?\n/);
  const funcoes = [];
  const orgaos = [];
  const idxFuncao = new Map();
  const idxOrgao = new Map();
  const pessoas = new Map();
  let vinculos = 0;
  let ignoradas = 0;

  const dicionario = (valor, lista, indice) => {
    const v = String(valor || '').trim();
    if (!v) return -1;
    if (indice.has(v)) return indice.get(v);
    indice.set(v, lista.length);
    lista.push(v);
    return lista.length - 1;
  };

  for (let i = 1; i < linhas.length; i++) {
    const linha = linhas[i];
    if (!linha) continue;
    const c = linha.split(';');
    if (c.length !== 9) { ignoradas++; continue; }

    const nome = limparNome(c[1]);
    if (!nome) { ignoradas++; continue; }

    const doc = cpf(c[0]);
    const chave = doc + '|' + nome;

    if (!pessoas.has(chave)) pessoas.set(chave, { nome, doc, vinculos: [] });

    pessoas.get(chave).vinculos.push([
      dicionario(c[3], funcoes, idxFuncao),   // descrição da função
      dicionario(c[5], orgaos, idxOrgao),     // órgão
      data(c[6]),                              // início do exercício
      data(c[7]),                              // fim do exercício
      data(c[8])                               // fim da carência
    ]);
    vinculos++;
  }

  return { pessoas: [...pessoas.values()], funcoes, orgaos, vinculos, ignoradas };
}

const texto = new TextDecoder('latin1').decode(fs.readFileSync(SRC));
const { pessoas, funcoes, orgaos, vinculos, ignoradas } = converter(texto);

// ordena por nome para a saída ficar estável entre execuções
pessoas.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));

const compactas = pessoas.map((p) => [p.nome, p.doc, p.vinculos]);

const meta = {
  fonte: 'Portal da Transparência — Pessoas Expostas Politicamente (PEP)',
  arquivo: path.basename(SRC),
  pessoas: pessoas.length,
  vinculos,
  funcoes: funcoes.length,
  orgaos: orgaos.length,
  linhasIgnoradas: ignoradas
};

fs.mkdirSync(OUT_DIR, { recursive: true });
fs.writeFileSync(
  path.join(OUT_DIR, 'pep.js'),
  `/* Gerado por tools/parse-pep.js a partir de: ${meta.arquivo} */\n` +
  `window.PEP_META = ${JSON.stringify(meta)};\n` +
  `window.PEP_FUNCOES = ${JSON.stringify(funcoes)};\n` +
  `window.PEP_ORGAOS = ${JSON.stringify(orgaos)};\n` +
  `window.PEP_PESSOAS = ${JSON.stringify(compactas)};\n`,
  'utf8'
);

const tamanho = fs.statSync(path.join(OUT_DIR, 'pep.js')).size;
console.log(JSON.stringify(meta, null, 2));
console.log('\ndata/pep.js: ' + (tamanho / 1048576).toFixed(2) + ' MB');
console.log('amostra:', JSON.stringify(compactas.slice(0, 2)));
