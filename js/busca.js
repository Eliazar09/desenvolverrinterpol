/* =========================================================================
   MOTOR DE TRIAGEM — comparacao de nomes contra a Lista Consolidada da ONU
   Sem dependencias. Exposto em window.Triagem
   ========================================================================= */
(function (global) {
  'use strict';

  /* ---------- normalizacao ---------- */

  /** Remove acentos, pontuacao e caixa: "Al-Ḥūthī, Abd" -> "AL HUTHI ABD" */
  function normalizar(texto) {
    return String(texto || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[’'`´]/g, '')
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, ' ')
      .trim();
  }

  function tokens(texto) {
    return normalizar(texto).split(' ').filter(Boolean);
  }

  /** Partículas de nome árabe/ibérico que não devem pesar na comparação. */
  var RUIDO = {
    AL: 1, EL: 1, AD: 1, BIN: 1, IBN: 1, OULD: 1, OUD: 1,
    DE: 1, DA: 1, DO: 1, DOS: 1, DAS: 1, VAN: 1, DER: 1, DI: 1, LA: 1, LE: 1,
    NA: 1, THE: 1, OF: 1, AND: 1, LTD: 1, CO: 1, INC: 1, SA: 1
  };

  /**
   * Chave fonética simplificada — aproxima grafias diferentes da mesma raiz.
   * MOHAMED / MUHAMMAD / MOHAMMED -> MHMD ; ABDULLAH / ABDALLAH -> ABDLH
   */
  function chaveFonetica(token) {
    var t = token
      .replace(/PH/g, 'F')
      .replace(/CK/g, 'K')
      .replace(/KH/g, 'H')
      .replace(/GH/g, 'G')
      .replace(/TH/g, 'T')
      .replace(/SH|CH/g, 'X')
      .replace(/OU|OO|EE/g, 'U')
      .replace(/Y/g, 'I')
      .replace(/W/g, 'U')
      .replace(/C/g, 'K')
      .replace(/Z/g, 'S')
      .replace(/Q/g, 'K');
    var inicial = t.charAt(0);
    var resto = t.slice(1).replace(/[AEIOU]/g, '');
    var chave = (inicial + resto).replace(/(.)\1+/g, '$1');
    return chave || t;
  }

  /** Distância de Levenshtein com corte antecipado. */
  function distancia(a, b, limite) {
    if (a === b) return 0;
    var la = a.length, lb = b.length;
    if (Math.abs(la - lb) > limite) return limite + 1;
    var linha = new Array(lb + 1), i, j, anterior, temp, min;
    for (j = 0; j <= lb; j++) linha[j] = j;
    for (i = 1; i <= la; i++) {
      anterior = linha[0];
      linha[0] = i;
      min = linha[0];
      for (j = 1; j <= lb; j++) {
        temp = linha[j];
        linha[j] = Math.min(
          linha[j] + 1,
          linha[j - 1] + 1,
          anterior + (a.charAt(i - 1) === b.charAt(j - 1) ? 0 : 1)
        );
        anterior = temp;
        if (linha[j] < min) min = linha[j];
      }
      if (min > limite) return limite + 1;
    }
    return linha[lb];
  }

  /**
   * Semelhança entre dois tokens: 0 a 1.
   *
   * A chave fonética só vale a partir de 3 consoantes: nomes curtos produzem
   * chaves genéricas demais (MARIA, MOURÃO e MOREIRA viram "MR"; SOUZA vira
   * "S") e casariam com meio mundo.
   */
  function compararToken(a, b) {
    if (a === b) return 1;
    var menor = Math.min(a.length, b.length);
    if (menor >= 3 && (a.indexOf(b) === 0 || b.indexOf(a) === 0)) return 0.92;

    var limite = menor <= 4 ? 1 : menor <= 7 ? 2 : 3;
    var d = distancia(a, b, limite);
    if (d <= limite) {
      var sim = 1 - d / Math.max(a.length, b.length);
      if (sim >= 0.78) return Math.min(0.9, sim);
    }

    if (menor >= 4) {
      var chave = chaveFonetica(a);
      if (chave.length >= 3 && chave === chaveFonetica(b) &&
          Math.abs(a.length - b.length) <= 3) return 0.85;
    }
    return 0;
  }

  /* ---------- índice ---------- */

  /** Pré-processa um registro: gera as variantes de nome que serão comparadas. */
  function indexar(registro) {
    var variantes = [];
    function add(valor, rotulo) {
      var n = normalizar(valor);
      if (!n) return;
      variantes.push({ rotulo: rotulo, texto: valor, norm: n, tokens: n.split(' ') });
    }
    add(registro.nome, 'nome oficial');
    (registro.apelidosFortes || []).forEach(function (a) { add(a, 'alias confirmado'); });
    (registro.apelidosFracos || []).forEach(function (a) { add(a, 'alias fraco'); });
    if (registro.nomeOriginal) add(registro.nomeOriginal, 'grafia original');

    return {
      dado: registro,
      variantes: variantes,
      refNorm: normalizar(registro.ref),
      docs: normalizar(
        [registro.passaporte, registro.documento].filter(Boolean).join(' ')
      ),
      textoLivre: normalizar(
        [registro.cargo, registro.nacionalidade, registro.localNascimento,
         registro.endereco, registro.outrasInfos].filter(Boolean).join(' ')
      )
    };
  }

  function construirIndice(registros) {
    return registros.map(indexar);
  }

  /* ---------- pontuação ---------- */

  function pontuarVariante(tokensConsulta, normConsulta, variante) {
    if (variante.norm === normConsulta) return 1;

    var alvo = variante.tokens;
    var usados = {};
    var soma = 0;
    var relevantes = 0;
    // se a consulta for só partículas ("AL", "BIN"), elas passam a valer
    var soParticulas = tokensConsulta.every(function (t) { return RUIDO[t]; });

    for (var i = 0; i < tokensConsulta.length; i++) {
      var tk = tokensConsulta[i];
      var melhor = 0, melhorIdx = -1;
      for (var j = 0; j < alvo.length; j++) {
        if (usados[j]) continue;
        var s = compararToken(tk, alvo[j]);
        if (s > melhor) { melhor = s; melhorIdx = j; }
      }
      if (melhorIdx >= 0 && melhor > 0) usados[melhorIdx] = true;
      // partículas não entram na média: nem somam, nem penalizam
      if (soParticulas || !RUIDO[tk]) { soma += melhor; relevantes++; }
    }

    var media = relevantes ? soma / relevantes : 0;
    if (media <= 0) return 0;

    var casados = Object.keys(usados).length;
    var relevantesAlvo = alvo.filter(function (t) { return !RUIDO[t]; }).length || alvo.length;
    var cobertura = Math.min(1, casados / relevantesAlvo);

    // nome completo contido no alvo (ex.: buscar "ABDELMALEK DROUKDEL" em nome maior)
    var contido = variante.norm.indexOf(normConsulta) !== -1 ? 0.06 : 0;

    return Math.min(0.99, media * (0.72 + 0.28 * cobertura) + contido);
  }

  var FAIXAS = [
    { min: 90, nivel: 'alta',  rotulo: 'CORRESPONDÊNCIA FORTE' },
    { min: 72, nivel: 'media', rotulo: 'CORRESPONDÊNCIA PROVÁVEL' },
    { min: 55, nivel: 'baixa', rotulo: 'SEMELHANÇA PARCIAL' }
  ];

  function faixaDe(pontos) {
    for (var i = 0; i < FAIXAS.length; i++) if (pontos >= FAIXAS[i].min) return FAIXAS[i];
    return { min: 0, nivel: 'residual', rotulo: 'SEMELHANÇA REMOTA' };
  }

  /**
   * Executa a triagem.
   * @param {string} consulta      nome digitado
   * @param {Array}  indice        saída de construirIndice()
   * @param {Object} opcoes        { tipo, comite, somenteInterpol, corte, limite }
   * @returns {Array} resultados ordenados por pontuação
   */
  function triar(consulta, indice, opcoes) {
    opcoes = opcoes || {};
    var normConsulta = normalizar(consulta);
    if (normConsulta.length < 2) return [];

    var tks = normConsulta.split(' ');
    var corte = opcoes.corte != null ? opcoes.corte : 45;
    var limite = opcoes.limite || 60;
    var achados = [];

    for (var i = 0; i < indice.length; i++) {
      var item = indice[i];
      var reg = item.dado;

      if (opcoes.tipo && opcoes.tipo !== 'todos' && reg.tipo !== opcoes.tipo) continue;
      if (opcoes.comite && opcoes.comite !== 'todos' && reg.comite !== opcoes.comite) continue;
      if (opcoes.somenteInterpol && !reg.interpolUrl) continue;

      // busca direta por referência ou documento
      if (item.refNorm.replace(/\s+/g, '') === normConsulta.replace(/\s+/g, '')) {
        achados.push({ registro: reg, pontos: 100, via: 'referência ONU', valor: reg.ref,
                       faixa: FAIXAS[0] });
        continue;
      }
      if (normConsulta.length >= 5 && item.docs && item.docs.indexOf(normConsulta) !== -1) {
        achados.push({ registro: reg, pontos: 100, via: 'documento/passaporte',
                       valor: reg.passaporte || reg.documento, faixa: FAIXAS[0] });
        continue;
      }

      var melhor = 0, viaRotulo = '', viaValor = '';
      for (var v = 0; v < item.variantes.length; v++) {
        var variante = item.variantes[v];
        var p = pontuarVariante(tks, normConsulta, variante);
        if (variante.rotulo === 'alias fraco') p *= 0.94;
        if (p > melhor) { melhor = p; viaRotulo = variante.rotulo; viaValor = variante.texto; }
        if (melhor === 1) break;
      }

      var pontos = Math.round(melhor * 100);
      if (pontos >= corte) {
        achados.push({
          registro: reg, pontos: pontos, via: viaRotulo, valor: viaValor,
          faixa: faixaDe(pontos)
        });
      }
    }

    achados.sort(function (a, b) {
      if (b.pontos !== a.pontos) return b.pontos - a.pontos;
      return a.registro.nome.localeCompare(b.registro.nome);
    });

    return achados.slice(0, limite);
  }

  global.Triagem = {
    normalizar: normalizar,
    tokens: tokens,
    chaveFonetica: chaveFonetica,
    construirIndice: construirIndice,
    triar: triar,
    faixaDe: faixaDe,
    // reaproveitados pela triagem PEP (js/pep.js)
    pontuar: pontuarVariante,
    compararToken: compararToken,
    ehParticula: function (token) { return !!RUIDO[token]; }
  };
})(window);
