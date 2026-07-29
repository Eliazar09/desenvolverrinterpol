/**
 * Converte o HTML da Lista Consolidada do Conselho de Seguranca da ONU
 * (consolidatedLegacyByNAME) em um dataset JS consumivel pelo app de busca.
 *
 * Uso: node tools/parse-list.js "caminho/para/lista.html"
 */
const fs = require('fs');
const path = require('path');

const SRC = process.argv[2] ||
  path.join(__dirname, '..', '_extract', 'consolidatedLegacyByNAME (3) - Copia.html');
const OUT_DIR = path.join(__dirname, '..', 'app', 'data');

const COMITES = {
  QD: 'ISIL (Da’esh) e Al-Qaida',
  TA: 'Talibã (Afeganistão)',
  KP: 'Coreia do Norte (RPDC)',
  IR: 'Irã',
  IQ: 'Iraque',
  CD: 'Rep. Democrática do Congo',
  LY: 'Líbia',
  SO: 'Somália',
  CF: 'Rep. Centro-Africana',
  SD: 'Sudão',
  YE: 'Iêmen',
  GB: 'Guiné-Bissau',
  HT: 'Haiti',
  SS: 'Sudão do Sul',
  ML: 'Mali',
  LB: 'Líbano',
};

const ENTIDADES_HTML = {
  '&nbsp;': ' ', '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"',
  '&apos;': "'", '&#39;': "'", '&rsquo;': '’', '&lsquo;': '‘',
  '&ldquo;': '“', '&rdquo;': '”', '&ndash;': '–', '&mdash;': '—',
};

function decode(s) {
  return s
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n))
    .replace(/&[a-zA-Z#0-9]+;/g, (e) => (e in ENTIDADES_HTML ? ENTIDADES_HTML[e] : e));
}

function texto(html) {
  return decode(String(html).replace(/<[^>]*>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

/** Quebra listas do tipo "<strong> a)</strong>X<strong> b)</strong>Y" em array. */
function lista(html) {
  const SEP = String.fromCharCode(1);
  const bruto = String(html).replace(/<strong>\s*[a-z]\)\s*<\/strong>/gi, SEP);
  const partes = bruto
    .split(SEP)
    .map(texto)
    .flatMap((p) => p.split(/\s*;\s*/))
    .map((p) => p.replace(/^[)\s,]+/, '').trim()) // limpa residuos de marcador do HTML original
    .filter(Boolean);
  const limpo = partes.filter((p) => p && p.toLowerCase() !== 'na');
  return limpo.length ? limpo : [];
}

const CAMPOS = [
  'Name \\(original script\\)', 'Name', 'Title', 'Designation', 'DOB', 'POB',
  'Good quality a\\.k\\.a\\.', 'Low quality a\\.k\\.a\\.', 'A\\.k\\.a\\.', 'F\\.k\\.a\\.',
  'Nationality', 'Passport no', 'National identification no', 'Address',
  'Listed on', 'Other information',
];
const RE_CAMPO = new RegExp(`<strong>\\s*(${CAMPOS.join('|')})\\s*:\\s*<\\/strong>`, 'gi');

function fatiarCampos(html) {
  const marcas = [];
  let m;
  RE_CAMPO.lastIndex = 0;
  while ((m = RE_CAMPO.exec(html)) !== null) {
    marcas.push({ nome: texto(m[1]).replace(/:$/, ''), ini: m.index, fim: m.index + m[0].length });
  }
  const campos = {};
  marcas.forEach((marca, i) => {
    const ate = i + 1 < marcas.length ? marcas[i + 1].ini : html.length;
    campos[marca.nome] = html.slice(marca.fim, ate);
  });
  return campos;
}

/** "1: ABD 2: AL-KHALIQ 3: AL-HOUTHI 4: na" -> "ABD AL-KHALIQ AL-HOUTHI" */
function nomeIndividuo(valor) {
  const cru = texto(valor);
  const partes = cru
    .split(/\s*\d\s*:\s*/)
    .map((p) => p.trim())
    .filter((p) => p && p.toLowerCase() !== 'na');
  return (partes.length ? partes.join(' ') : cru).replace(/\s+/g, ' ').trim();
}

function limpar(valor) {
  const t = texto(valor);
  return !t || t.toLowerCase() === 'na' ? '' : t;
}

function datas(valor) {
  const t = limpar(valor);
  if (!t) return { listadoEm: '', alteradoEm: [] };
  const alt = t.match(/amended on\s*(.+?)\s*\)?$/i);
  const listadoEm = t.split(/\(/)[0].trim();
  const alteradoEm = alt
    ? alt[1].replace(/\)$/, '').split(/,\s*/).map((d) => d.trim()).filter(Boolean)
    : [];
  return { listadoEm, alteradoEm };
}

function anoDe(txt) {
  const anos = String(txt).match(/\b(19|20)\d{2}\b/g);
  return anos ? anos.map(Number) : [];
}

function parse(html) {
  // separa a secao de individuos da de entidades pelo ancora do documento
  const corteEntidades = html.indexOf('name="alqaedaent"');
  const linhas = [];
  const RE_LINHA = /<tr class="rowtext">\s*<td>([\s\S]*?)<\/td>\s*<\/tr>/g;
  let m;
  while ((m = RE_LINHA.exec(html)) !== null) {
    linhas.push({ html: m[1], pos: m.index });
  }

  return linhas.map(({ html: linha, pos }, idx) => {
    const tipo = corteEntidades !== -1 && pos > corteEntidades ? 'entidade' : 'individuo';
    const refMatch = linha.match(/<strong>\s*([A-Z]{2}[ie]\.\d+)\s*(?:&nbsp;)?\s*<\/strong>/);
    const ref = refMatch ? refMatch[1] : `SEM-REF-${idx}`;
    const campos = fatiarCampos(linha);

    const nome = tipo === 'individuo'
      ? nomeIndividuo(campos['Name'] || '')
      : limpar(campos['Name'] || '');

    const apelidosFortes = lista(campos['Good quality a.k.a.'] || campos['A.k.a.'] || '');
    const apelidosFracos = lista(campos['Low quality a.k.a.'] || campos['F.k.a.'] || '');
    // remove o boilerplate do link da INTERPOL do texto livre (vira campo proprio)
    const outrasInfos = limpar(campos['Other information'] || '')
      .replace(/INTERPOL-UN Security Council Special Notice web link:\s*\S*/gi, '')
      .replace(/No INTERPOL link available/gi, '')
      .replace(/\s*click here\s*/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    const linkMatch = linha.match(/href="(https:\/\/www\.interpol\.int\/[^"]+)"/);
    const semLink = /No INTERPOL link available/i.test(linha);

    const { listadoEm, alteradoEm } = datas(campos['Listed on'] || '');
    const nascimento = limpar(campos['DOB'] || '');

    return {
      ref,
      tipo,
      comite: COMITES[ref.slice(0, 2)] || ref.slice(0, 2),
      nome,
      nomeOriginal: limpar(campos['Name (original script)'] || ''),
      titulo: limpar(campos['Title'] || ''),
      cargo: limpar(campos['Designation'] || ''),
      nascimento,
      anosNascimento: anoDe(nascimento),
      localNascimento: lista(campos['POB'] || '').join(' | '),
      apelidosFortes,
      apelidosFracos,
      nacionalidade: lista(campos['Nationality'] || '').join(' | '),
      passaporte: lista(campos['Passport no'] || '').join(' | '),
      documento: lista(campos['National identification no'] || '').join(' | '),
      endereco: lista(campos['Address'] || '').join(' | '),
      listadoEm,
      alteradoEm,
      outrasInfos,
      interpolUrl: semLink ? '' : (linkMatch ? linkMatch[1] : ''),
    };
  });
}

function geradoEm(html) {
  const m = html.match(/<strong>Generated on:\s*<\/strong>\s*([^<]+)/i);
  return m ? m[1].trim() : '';
}

const html = fs.readFileSync(SRC, 'utf8');
const registros = parse(html);
const meta = {
  fonte: 'United Nations Security Council Consolidated List',
  arquivo: path.basename(SRC),
  geradoEm: geradoEm(html),
  total: registros.length,
  individuos: registros.filter((r) => r.tipo === 'individuo').length,
  entidades: registros.filter((r) => r.tipo === 'entidade').length,
  comLinkInterpol: registros.filter((r) => r.interpolUrl).length,
};

fs.mkdirSync(OUT_DIR, { recursive: true });
fs.writeFileSync(
  path.join(OUT_DIR, 'lista.js'),
  `/* Gerado por tools/parse-list.js a partir de: ${meta.arquivo} */\n` +
  `window.LISTA_META = ${JSON.stringify(meta)};\n` +
  `window.LISTA_ONU = ${JSON.stringify(registros)};\n`,
  'utf8'
);
fs.writeFileSync(path.join(OUT_DIR, 'lista.json'), JSON.stringify({ meta, registros }, null, 1), 'utf8');

console.log(JSON.stringify(meta, null, 2));
console.log('\nAmostra:');
console.log(JSON.stringify(registros.slice(0, 2), null, 1));
console.log(JSON.stringify(registros[registros.length - 1], null, 1));
