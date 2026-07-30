/* =========================================================================
   TRIAGEM PEP — Pessoas Expostas Politicamente (Portal da Transparência)

   São ~106 mil pessoas: comparar a consulta contra todas a cada tecla seria
   lento demais. Aqui um índice invertido (token e chave fonética -> ids)
   reduz o universo a algumas centenas de candidatos antes de pontuar.

   Reaproveita a normalização e a pontuação de js/busca.js.
   Exposto em window.TriagemPep
   ========================================================================= */
(function (global) {
  'use strict';

  var T = global.Triagem;

  /* ---------- índice ---------- */

  function empurrar(mapa, chave, id) {
    var lista = mapa.get(chave);
    if (lista) lista.push(id);
    else mapa.set(chave, [id]);
  }

  /** Último token relevante do nome — o sobrenome de família. */
  function sobrenomeDe(tokens) {
    for (var i = tokens.length - 1; i >= 0; i--) {
      var t = tokens[i];
      // "NETO", "FILHO", "JUNIOR" e "SOBRINHO" são sufixos, não o sobrenome
      if (t.length >= 3 && !T.ehParticula(t) && !SUFIXOS[t]) return t;
    }
    return tokens.length ? tokens[tokens.length - 1] : '';
  }

  var SUFIXOS = { NETO: 1, NETA: 1, FILHO: 1, FILHA: 1, JUNIOR: 1, JR: 1, SOBRINHO: 1, SEGUNDO: 1 };

  function criarIndice(pessoas) {
    return {
      pessoas: pessoas,
      registros: new Array(pessoas.length),
      porToken: new Map(),
      porFonetica: new Map(),
      progresso: 0,
      pronto: false
    };
  }

  /**
   * Indexa um lote de pessoas e devolve o progresso. Chamado em fatias pelo
   * app para o navegador não congelar durante a construção (~106 mil nomes).
   */
  function indexarLote(indice, quantidade) {
    var pessoas = indice.pessoas;
    var fim = Math.min(indice.progresso + quantidade, pessoas.length);

    for (var i = indice.progresso; i < fim; i++) {
      var norm = T.normalizar(pessoas[i][0]);
      var tks = norm.split(' ');
      indice.registros[i] = { norm: norm, tokens: tks, sobrenome: sobrenomeDe(tks) };

      var vistos = null;
      for (var j = 0; j < tks.length; j++) {
        var tk = tks[j];
        if (tk.length < 3 || T.ehParticula(tk)) continue;
        if (vistos === null) vistos = {};
        if (vistos[tk]) continue;
        vistos[tk] = 1;

        empurrar(indice.porToken, tk, i);
        var f = T.chaveFonetica(tk);
        if (f !== tk) empurrar(indice.porFonetica, f, i);
      }
    }

    indice.progresso = fim;
    indice.pronto = fim >= pessoas.length;
    return indice.pronto;
  }

  /** Constrói tudo de uma vez — usado fora do navegador (testes, node). */
  function construirIndice(pessoas) {
    var indice = criarIndice(pessoas);
    indexarLote(indice, pessoas.length);
    return indice;
  }

  /* ---------- situação do vínculo ---------- */

  function hojeNumero() {
    var d = new Date();
    return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
  }

  /**
   * Um PEP continua sendo PEP por 5 anos após deixar o cargo (período de
   * carência). A base já traz a data de fim da carência calculada.
   */
  function situacao(vinculo, hoje) {
    var fim = vinculo[3];
    var carencia = vinculo[4];
    if (!fim || fim >= hoje) return 'exercicio';
    if (carencia && carencia >= hoje) return 'carencia';
    return 'encerrado';
  }

  /** Situação mais forte entre todos os vínculos da pessoa. */
  function situacaoPessoa(vinculos, hoje) {
    var melhor = 'encerrado';
    for (var i = 0; i < vinculos.length; i++) {
      var s = situacao(vinculos[i], hoje);
      if (s === 'exercicio') return 'exercicio';
      if (s === 'carencia') melhor = 'carencia';
    }
    return melhor;
  }

  /** Data mais recente entre os vínculos — usada para ordenar por relevância. */
  function recencia(vinculos) {
    var maior = 0;
    for (var i = 0; i < vinculos.length; i++) {
      var v = vinculos[i];
      var d = Math.max(v[2] || 0, v[3] || 0, v[4] || 0);
      if (v[3] === 0) d = 99999999; // mandato em aberto
      if (d > maior) maior = d;
    }
    return maior;
  }

  var PESO_SITUACAO = { exercicio: 2, carencia: 1, encerrado: 0 };

  /* ---------- triagem ---------- */

  /**
   * @param {string} consulta
   * @param {Object} indice   saída de construirIndice()
   * @param {Object} opcoes   { corte, limiteNomes, limiteSobrenomes }
   * @returns {Object} { nomes, sobrenomes, totalNomes, totalSobrenomes, sobrenomeConsulta }
   */
  function triar(consulta, indice, opcoes) {
    opcoes = opcoes || {};
    var vazio = {
      nomes: [], sobrenomes: [], totalNomes: 0, totalSobrenomes: 0, sobrenomeConsulta: ''
    };
    if (!indice || !indice.pronto) return vazio;

    var norm = T.normalizar(consulta);
    if (norm.length < 3) return vazio;

    var todos = norm.split(' ');
    var tks = todos.filter(function (t) { return t.length >= 3 && !T.ehParticula(t); });
    if (!tks.length) return vazio;

    var corte = opcoes.corte != null ? opcoes.corte : 45;
    var limiteNomes = opcoes.limiteNomes || 25;
    var limiteSobrenomes = opcoes.limiteSobrenomes || 12;
    var alvoSobrenome = sobrenomeDe(todos);

    // 1) candidatos: quem compartilha ao menos um token (ou som) com a consulta
    var candidatos = new Set();
    for (var i = 0; i < tks.length; i++) {
      juntar(candidatos, indice.porToken.get(tks[i]));
      juntar(candidatos, indice.porFonetica.get(T.chaveFonetica(tks[i])));
    }
    if (!candidatos.size) return vazio;

    // 2) pontuação apenas dos candidatos
    var hoje = hojeNumero();
    var nomes = [];
    var sobrenomes = [];

    candidatos.forEach(function (id) {
      var reg = indice.registros[id];
      var pontos = Math.round(T.pontuar(todos, norm, reg) * 100);
      var mesmoSobrenome = !!alvoSobrenome && alvoSobrenome === reg.sobrenome;

      if (pontos < corte && !mesmoSobrenome) return;

      var pessoa = indice.pessoas[id];
      var item = {
        id: id,
        nome: pessoa[0],
        cpf: pessoa[1],
        vinculos: pessoa[2],
        pontos: pontos,
        faixa: T.faixaDe(pontos),
        situacao: situacaoPessoa(pessoa[2], hoje),
        recencia: recencia(pessoa[2]),
        sobrenome: reg.sobrenome
      };

      if (pontos >= 72) nomes.push(item);
      else if (mesmoSobrenome) sobrenomes.push(item);
      else if (pontos >= corte) nomes.push(item);
    });

    ordenar(nomes);
    ordenar(sobrenomes);

    return {
      nomes: nomes.slice(0, limiteNomes),
      sobrenomes: sobrenomes.slice(0, limiteSobrenomes),
      totalNomes: nomes.length,
      totalSobrenomes: sobrenomes.length,
      sobrenomeConsulta: alvoSobrenome
    };
  }

  function juntar(destino, ids) {
    if (!ids) return;
    for (var i = 0; i < ids.length; i++) destino.add(ids[i]);
  }

  /** Pontuação primeiro; empate desempata por quem está no cargo e é mais recente. */
  function ordenar(lista) {
    lista.sort(function (a, b) {
      if (b.pontos !== a.pontos) return b.pontos - a.pontos;
      var sa = PESO_SITUACAO[a.situacao], sb = PESO_SITUACAO[b.situacao];
      if (sb !== sa) return sb - sa;
      if (b.recencia !== a.recencia) return b.recencia - a.recencia;
      return a.nome.localeCompare(b.nome, 'pt-BR');
    });
  }

  /* ---------- formatação ---------- */

  function formatarData(n) {
    if (!n) return '';
    var s = String(n);
    return s.slice(6, 8) + '/' + s.slice(4, 6) + '/' + s.slice(0, 4);
  }

  function formatarCpf(seis) {
    return seis && seis.length === 6
      ? '***.' + seis.slice(0, 3) + '.' + seis.slice(3) + '-**'
      : '';
  }

  var ROTULO_SITUACAO = {
    exercicio: 'No exercício do cargo',
    carencia: 'Em período de carência',
    encerrado: 'Vínculo encerrado'
  };

  global.TriagemPep = {
    criarIndice: criarIndice,
    indexarLote: indexarLote,
    construirIndice: construirIndice,
    triar: triar,
    situacao: situacao,
    formatarData: formatarData,
    formatarCpf: formatarCpf,
    sobrenomeDe: sobrenomeDe,
    ROTULO_SITUACAO: ROTULO_SITUACAO
  };
})(window);
