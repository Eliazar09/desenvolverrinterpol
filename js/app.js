/* =========================================================================
   TRIAGEM DE SANÇÕES — camada de interface
   Depende de: data/lista.js (window.LISTA_ONU / window.LISTA_META) e js/busca.js
   ========================================================================= */
(function () {
  'use strict';

  var CHAVE_SALVAS = 'triagem:consultas';
  var MAX_SALVAS = 10;
  var URL_ONU = 'https://www.un.org/securitycouncil/content/un-sc-consolidated-list';

  var registros = window.LISTA_ONU || [];
  var meta = window.LISTA_META || {};
  var indice = window.Triagem.construirIndice(registros);

  var estado = {
    consulta: '',
    tipo: 'todos',
    comite: 'todos',
    corte: 45,
    somenteInterpol: false,
    resultados: []
  };

  /* ---------- atalhos de DOM ---------- */
  var $ = function (id) { return document.getElementById(id); };
  var campo = $('campoBusca');
  var lampada = $('lampada');
  var status = $('statusBusca');
  var lista = $('listaResultados');
  var cabeca = $('cabecaResultados');
  var estadoInicial = $('estadoInicial');
  var recibo = $('recibo');
  var dossie = $('dossie');
  var cortina = $('cortina');

  /* ---------- utilidades ---------- */

  function escapar(txt) {
    return String(txt == null ? '' : txt)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  /** Normaliza preservando o alinhamento de índices com o texto original. */
  function normalizarAlinhado(texto) {
    var saida = '';
    for (var i = 0; i < texto.length; i++) {
      var c = texto[i].normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
      c = c.length ? c[0] : ' ';
      saida += /[A-Z0-9]/.test(c) ? c : ' ';
    }
    return saida;
  }

  /** Envolve em <mark> os trechos que casam com os termos consultados. */
  function destacar(texto, termos) {
    texto = String(texto || '');
    if (!termos.length) return escapar(texto);

    var alvo = normalizarAlinhado(texto);
    var faixas = [];

    termos.forEach(function (termo) {
      if (termo.length < 2) return;
      var de = 0, achado;
      while ((achado = alvo.indexOf(termo, de)) !== -1) {
        var inicioDePalavra = achado === 0 || alvo[achado - 1] === ' ';
        if (inicioDePalavra) faixas.push([achado, achado + termo.length]);
        de = achado + 1;
      }
    });

    if (!faixas.length) return escapar(texto);

    faixas.sort(function (a, b) { return a[0] - b[0]; });
    var unidas = [faixas[0]];
    for (var i = 1; i < faixas.length; i++) {
      var ultima = unidas[unidas.length - 1];
      if (faixas[i][0] <= ultima[1]) ultima[1] = Math.max(ultima[1], faixas[i][1]);
      else unidas.push(faixas[i]);
    }

    var html = '', cursor = 0;
    unidas.forEach(function (f) {
      html += escapar(texto.slice(cursor, f[0]));
      html += '<mark>' + escapar(texto.slice(f[0], f[1])) + '</mark>';
      cursor = f[1];
    });
    return html + escapar(texto.slice(cursor));
  }

  function termosDaConsulta() {
    return window.Triagem.tokens(estado.consulta).filter(function (t) { return t.length >= 2; });
  }

  function agora() {
    var d = new Date();
    return {
      data: d.toLocaleDateString('pt-BR'),
      hora: d.toLocaleTimeString('pt-BR'),
      carimbo: d.getTime()
    };
  }

  /* ---------- recibo da consulta ---------- */

  function atualizarRecibo() {
    var termo = estado.consulta.trim();
    if (termo.length < 2) { recibo.hidden = true; return; }

    var t = agora();
    var achados = estado.resultados;
    var v = veredito(achados);

    recibo.hidden = false;
    recibo.className = 'recibo recibo--' + v.classe;
    $('reciboData').textContent = t.data;
    $('reciboHora').textContent = t.hora;
    $('reciboNome').textContent = termo;
    $('reciboBase').textContent = meta.geradoEm || '—';
    $('reciboSelo').textContent = v.selo;

    if (v.classe === 'limpo') {
      $('reciboDetalhe').textContent = achados.length
        ? achados.length + ' registro(s) com semelhança apenas remota (abaixo de 55 pontos), ' +
          'sem correspondência relevante para o nome consultado.'
        : 'Nenhum registro com pontuação igual ou superior a ' + estado.corte +
          ' foi localizado para o nome consultado, nas condições de filtro aplicadas.';
    } else {
      var topo = achados[0];
      $('reciboDetalhe').innerHTML =
        achados.length + ' registro(s) semelhante(s) na lista. Maior pontuação: <b>' +
        topo.pontos + '</b> (' + escapar(topo.faixa.rotulo.toLowerCase()) + ') — ' +
        escapar(topo.registro.nome) + ' · ' + escapar(topo.registro.ref) +
        '. Verificação documental obrigatória antes de qualquer decisão.';
    }
  }

  /**
   * Traduz a melhor pontuação em veredito. Semelhança remota (< 55) não é
   * "consta": marcar como alerta produziria falso positivo em nome comum.
   */
  function veredito(achados) {
    var topo = achados.length ? achados[0].pontos : 0;
    if (topo >= 72) return { classe: 'achado',  selo: 'Consta possível correspondência' };
    if (topo >= 55) return { classe: 'atencao', selo: 'Verificar semelhança' };
    return { classe: 'limpo', selo: 'Nada consta' };
  }

  /* ---------- consultas salvas ---------- */

  function lerSalvas() {
    try {
      var v = JSON.parse(localStorage.getItem(CHAVE_SALVAS));
      return Object.prototype.toString.call(v) === '[object Array]' ? v : [];
    } catch (e) { return []; }
  }

  function salvarConsulta() {
    var termo = estado.consulta.trim();
    if (termo.length < 2) return;

    var t = agora();
    var achados = estado.resultados;
    var registro = {
      termo: termo,
      data: t.data,
      hora: t.hora,
      carimbo: t.carimbo,
      total: achados.length,
      pontos: achados.length ? achados[0].pontos : 0,
      nome: achados.length ? achados[0].registro.nome : '',
      ref: achados.length ? achados[0].registro.ref : ''
    };

    var atuais = lerSalvas().filter(function (c) {
      return String(c.termo).toLowerCase() !== termo.toLowerCase();
    });
    atuais.unshift(registro);

    try { localStorage.setItem(CHAVE_SALVAS, JSON.stringify(atuais.slice(0, MAX_SALVAS))); }
    catch (e) { /* modo privado: o histórico é opcional */ }
    pintarSalvas();
  }

  function pintarSalvas() {
    var itens = lerSalvas();
    var caixa = $('salvas');
    caixa.hidden = itens.length === 0;
    if (!itens.length) return;

    $('salvasLista').innerHTML = itens.map(function (c, i) {
      var v = veredito(c.total ? [{ pontos: c.pontos }] : []);
      return '<li>' +
        '<button class="salvas__item" type="button" data-exemplo="' + escapar(c.termo) + '">' +
          '<span class="salvas__n">' + String(i + 1).padStart(2, '0') + '</span>' +
          '<span class="salvas__nome">' + escapar(c.termo) + '</span>' +
          '<span class="salvas__quando">' + escapar(c.data) + ' · ' + escapar(c.hora) + '</span>' +
          '<span class="salvas__saida salvas__saida--' + v.classe + '">' +
            (v.classe === 'limpo' ? 'Nada consta' : c.total + ' achado(s) · ' + c.pontos + ' pts') +
          '</span>' +
        '</button>' +
      '</li>';
    }).join('');
  }

  /* ---------- renderização dos resultados ---------- */

  function resumo(registro) {
    var partes = [];
    if (registro.tipo === 'individuo') {
      if (registro.nascimento) partes.push('<em>nasc.</em> ' + escapar(registro.nascimento));
      if (registro.nacionalidade) partes.push('<em>nac.</em> ' + escapar(registro.nacionalidade));
      if (registro.localNascimento) partes.push('<em>local</em> ' + escapar(registro.localNascimento));
    } else {
      if (registro.endereco) partes.push('<em>sede</em> ' + escapar(registro.endereco));
    }
    if (!partes.length && registro.cargo) partes.push('<em>função</em> ' + escapar(registro.cargo));
    return partes.slice(0, 3).join('');
  }

  function cartao(achado, posicao) {
    var r = achado.registro;
    var termos = termosDaConsulta();
    var viaOutra = achado.via !== 'nome oficial' && achado.via !== 'referência ONU';

    return '' +
      '<button class="achado nivel-' + achado.faixa.nivel + '" type="button" ' +
        'data-ref="' + escapar(r.ref) + '" style="animation-delay:' + Math.min(posicao * 26, 320) + 'ms">' +
        '<span class="achado__nota">' +
          '<b>' + achado.pontos + '</b>' +
          '<span>PONTOS</span>' +
          '<span class="achado__barra"><i style="width:' + achado.pontos + '%"></i></span>' +
        '</span>' +
        '<span class="achado__texto">' +
          '<span class="achado__nome">' + destacar(r.nome, termos) + '</span>' +
          '<span class="achado__linha">' +
            (viaOutra
              ? '<span><em>via ' + escapar(achado.via) + '</em> ' + destacar(achado.valor, termos) + '</span>'
              : '') +
            resumo(r) +
          '</span>' +
        '</span>' +
        '<span class="achado__lado">' +
          '<span class="etiqueta etiqueta--nivel">' + achado.faixa.rotulo + '</span>' +
          '<span class="etiqueta etiqueta--ref">' + escapar(r.ref) + ' · ' + escapar(r.comite) + '</span>' +
          (r.interpolUrl ? '<span class="etiqueta etiqueta--onu">Notificação INTERPOL</span>' : '') +
        '</span>' +
      '</button>';
  }

  function renderizar() {
    var achados = estado.resultados;
    var temConsulta = estado.consulta.trim().length >= 2;

    estadoInicial.hidden = temConsulta;
    cabeca.hidden = achados.length === 0;
    lista.innerHTML = achados.map(cartao).join('');

    if (achados.length) {
      var fortes = achados.filter(function (a) { return a.pontos >= 90; }).length;
      $('tituloResultados').textContent = 'Registros semelhantes na lista';
      $('contagemResultados').textContent =
        achados.length + ' registro' + (achados.length > 1 ? 's' : '') +
        (fortes ? ' · ' + fortes + ' de alta pontuação' : '');
    }

    atualizarRecibo();

    if (!temConsulta) {
      lampada.dataset.estado = 'ocioso';
      status.innerHTML = 'Aguardando consulta — pressione <kbd>/</kbd> para focar o campo.';
    } else if (achados.length === 0) {
      lampada.dataset.estado = 'limpo';
      status.innerHTML = 'NADA CONSTA · pressione <kbd>Enter</kbd> para salvar esta consulta.';
    } else {
      lampada.dataset.estado = achados[0].pontos >= 72 ? 'alerta' : 'buscando';
      status.innerHTML = achados.length + ' registro(s) · melhor pontuação ' + achados[0].pontos +
                         ' · pressione <kbd>Enter</kbd> para salvar esta consulta.';
    }
  }

  /* ---------- busca ---------- */

  var timer = null;

  function agendarBusca() {
    clearTimeout(timer);
    if (estado.consulta.trim().length >= 2) lampada.dataset.estado = 'buscando';
    timer = setTimeout(executarBusca, 130);
  }

  function executarBusca() {
    estado.resultados = window.Triagem.triar(estado.consulta, indice, {
      tipo: estado.tipo,
      comite: estado.comite,
      somenteInterpol: estado.somenteInterpol,
      corte: estado.corte
    });
    renderizar();
  }

  /* ---------- dossiê ---------- */

  function linhaFicha(rotulo, valor) {
    if (!valor) return '';
    return '<dt>' + rotulo + '</dt><dd>' + escapar(valor) + '</dd>';
  }

  function textoDaFicha(r, achado) {
    var t = agora();
    var l = [];
    l.push('RESULTADO DA CONSULTA À LISTA DO CONSELHO DE SEGURANÇA DAS NAÇÕES UNIDAS — CSNU');
    l.push('Data: ' + t.data + '   Hora: ' + t.hora);
    l.push('Nome consultado: ' + estado.consulta.trim());
    l.push('Resultado: ' + achado.pontos + ' pontos (' + achado.faixa.rotulo + ') — casou por ' +
           achado.via + ': "' + achado.valor + '"');
    l.push('');
    l.push('REGISTRO NA LISTA');
    l.push('Referência: ' + r.ref + '  |  Regime: ' + r.comite);
    l.push('Tipo: ' + (r.tipo === 'individuo' ? 'Indivíduo' : 'Entidade/grupo'));
    l.push('Nome: ' + r.nome);
    if (r.nomeOriginal) l.push('Grafia original: ' + r.nomeOriginal);
    if (r.apelidosFortes.length) l.push('Aliases confirmados: ' + r.apelidosFortes.join('; '));
    if (r.apelidosFracos.length) l.push('Aliases de baixa confiança: ' + r.apelidosFracos.join('; '));
    if (r.cargo) l.push('Função/designação: ' + r.cargo);
    if (r.nascimento) l.push('Nascimento: ' + r.nascimento);
    if (r.localNascimento) l.push('Local de nascimento: ' + r.localNascimento);
    if (r.nacionalidade) l.push('Nacionalidade: ' + r.nacionalidade);
    if (r.passaporte) l.push('Passaporte: ' + r.passaporte);
    if (r.documento) l.push('Documento nacional: ' + r.documento);
    if (r.endereco) l.push('Endereço: ' + r.endereco);
    l.push('Listado em: ' + (r.listadoEm || 'n/d') +
           (r.alteradoEm.length ? '  (alterações: ' + r.alteradoEm.join(', ') + ')' : ''));
    if (r.outrasInfos) l.push('Outras informações: ' + r.outrasInfos);
    l.push('Notificação Especial INTERPOL-ONU: ' + (r.interpolUrl || 'não disponível'));
    l.push('');
    l.push('Semelhança de nome não confirma identidade — exige verificação documental.');
    return l.join('\n');
  }

  function abrirDossie(ref) {
    var achado = null;
    for (var i = 0; i < estado.resultados.length; i++) {
      if (estado.resultados[i].registro.ref === ref) { achado = estado.resultados[i]; break; }
    }
    if (!achado) return;

    var r = achado.registro;
    var termos = termosDaConsulta();

    var aliases = ''
      + r.apelidosFortes.map(function (a) {
          return '<span class="alias">' + destacar(a, termos) + '</span>';
        }).join('')
      + r.apelidosFracos.map(function (a) {
          return '<span class="alias alias--fraco">' + destacar(a, termos) + '</span>';
        }).join('');

    var html = '' +
      '<div class="dossie__topo nivel-' + achado.faixa.nivel + '">' +
        '<div>' +
          '<h2 id="dossieNome">' + escapar(r.nome) + '</h2>' +
          '<p class="dossie__sub">' + escapar(r.ref) + ' · ' + escapar(r.comite) + ' · ' +
            (r.tipo === 'individuo' ? 'Indivíduo' : 'Entidade / grupo') + '</p>' +
        '</div>' +
        '<button class="dossie__fechar" type="button" data-fechar aria-label="Fechar dossiê">&times;</button>' +
      '</div>' +

      '<div class="dossie__corpo nivel-' + achado.faixa.nivel + '">' +
        '<div class="dossie__faixa">' +
          '<b>' + achado.pontos + '</b>' +
          '<span>' + achado.faixa.rotulo +
            '<small>Casou por <b>' + escapar(achado.via) + '</b>: “' + escapar(achado.valor) + '”</small>' +
          '</span>' +
        '</div>' +

        '<h3>Identificação</h3>' +
        '<dl class="ficha">' +
          linhaFicha('Nome oficial', r.nome) +
          linhaFicha('Grafia original', r.nomeOriginal) +
          linhaFicha('Título', r.titulo) +
          linhaFicha('Função', r.cargo) +
          linhaFicha(r.tipo === 'individuo' ? 'Nascimento' : 'Constituição', r.nascimento) +
          linhaFicha('Local de nasc.', r.localNascimento) +
          linhaFicha('Nacionalidade', r.nacionalidade) +
          linhaFicha('Passaporte', r.passaporte) +
          linhaFicha('Documento', r.documento) +
          linhaFicha('Endereço', r.endereco) +
          linhaFicha('Listado em', r.listadoEm) +
          linhaFicha('Alterações', r.alteradoEm.join(' · ')) +
        '</dl>' +

        (aliases
          ? '<h3>Grafias e apelidos registrados</h3><div class="aliases">' + aliases + '</div>'
          : '') +

        (r.outrasInfos ? '<h3>Outras informações</h3><p class="nota">' + escapar(r.outrasInfos) + '</p>' : '') +

        '<h3>Verificação</h3>' +
        '<div class="acoes">' +
          (r.interpolUrl
            ? '<a class="botao botao--onu" href="' + escapar(r.interpolUrl) + '" target="_blank" rel="noopener">Notificação INTERPOL ↗</a>'
            : '<span class="botao" aria-disabled="true" style="opacity:.45">Sem notificação INTERPOL</span>') +
          '<a class="botao" href="' + URL_ONU + '" target="_blank" rel="noopener">Fonte oficial ONU ↗</a>' +
          '<button class="botao" type="button" data-copiar>Copiar ficha</button>' +
          '<button class="botao botao--mudo" type="button" data-imprimir>Imprimir</button>' +
        '</div>' +
      '</div>';

    $('dossieConteudo').innerHTML = html;
    dossie.hidden = false;
    cortina.hidden = false;
    document.body.style.overflow = 'hidden';
    document.body.classList.add('com-dossie');
    dossie.querySelector('[data-fechar]').focus();

    dossie.querySelector('[data-imprimir]').addEventListener('click', function () { window.print(); });
    dossie.querySelector('[data-copiar]').addEventListener('click', function () {
      copiar(textoDaFicha(r, achado), this);
    });
  }

  function fecharDossie() {
    if (dossie.hidden) return;
    dossie.hidden = true;
    cortina.hidden = true;
    document.body.style.overflow = '';
    document.body.classList.remove('com-dossie');
    var alvo = lista.querySelector('.achado');
    if (alvo) alvo.focus();
  }

  function copiar(texto, botao) {
    function feedback(ok) {
      var original = botao.textContent;
      botao.textContent = ok ? 'Copiado ✓' : 'Falhou';
      setTimeout(function () { botao.textContent = original; }, 1600);
    }
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(texto).then(function () { feedback(true); },
                                                function () { feedback(false); });
      return;
    }
    // fallback para file:// (contexto não seguro)
    var area = document.createElement('textarea');
    area.value = texto;
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    var ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    document.body.removeChild(area);
    feedback(ok);
  }

  /* ---------- navegação por teclado na lista ---------- */

  function moverFoco(passo) {
    var itens = Array.prototype.slice.call(lista.querySelectorAll('.achado'));
    if (!itens.length) return;
    var atual = itens.indexOf(document.activeElement);
    var proximo = atual === -1 ? 0 : Math.min(itens.length - 1, Math.max(0, atual + passo));
    itens[proximo].focus();
    itens[proximo].scrollIntoView({ block: 'nearest' });
  }

  /* ---------- ligações ---------- */

  function aplicarConsulta(texto) {
    campo.value = texto;
    estado.consulta = texto;
    $('btnLimpar').hidden = !texto;
    clearTimeout(timer);
    executarBusca();
  }

  function ligarEventos() {
    campo.addEventListener('input', function () {
      estado.consulta = campo.value;
      $('btnLimpar').hidden = !campo.value;
      agendarBusca();
    });

    campo.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown') { e.preventDefault(); moverFoco(1); }
      if (e.key === 'Enter') {
        e.preventDefault();
        clearTimeout(timer);
        executarBusca();
        salvarConsulta();
      }
    });

    $('btnLimpar').addEventListener('click', limparConsulta);
    $('btnImprimirRecibo').addEventListener('click', function () { window.print(); });

    $('btnApagarSalvas').addEventListener('click', function () {
      try { localStorage.removeItem(CHAVE_SALVAS); } catch (e) { /* ignora */ }
      pintarSalvas();
    });

    document.addEventListener('keydown', function (e) {
      if (e.key === '/' && document.activeElement !== campo) {
        e.preventDefault();
        campo.focus();
        campo.select();
      } else if (e.key === 'Escape') {
        if (!dossie.hidden) fecharDossie();
        else limparConsulta();
      } else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') &&
                 document.activeElement && document.activeElement.classList.contains('achado')) {
        e.preventDefault();
        moverFoco(e.key === 'ArrowDown' ? 1 : -1);
      }
    });

    // delegação: cartões, exemplos e consultas salvas
    document.addEventListener('click', function (e) {
      if (!e.target.closest) return;

      var cartaoAlvo = e.target.closest('.achado');
      if (cartaoAlvo) { abrirDossie(cartaoAlvo.dataset.ref); return; }

      var exemplo = e.target.closest('[data-exemplo]');
      if (exemplo) {
        aplicarConsulta(exemplo.dataset.exemplo);
        campo.focus();
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }

      if (e.target.closest('[data-fechar]')) fecharDossie();
    });

    cortina.addEventListener('click', fecharDossie);

    document.querySelectorAll('[data-tipo]').forEach(function (botao) {
      botao.addEventListener('click', function () {
        document.querySelectorAll('[data-tipo]').forEach(function (b) { b.classList.remove('is-ativo'); });
        botao.classList.add('is-ativo');
        estado.tipo = botao.dataset.tipo;
        executarBusca();
      });
    });

    $('filtroComite').addEventListener('change', function (e) {
      estado.comite = e.target.value;
      executarBusca();
    });

    $('filtroCorte').addEventListener('input', function (e) {
      estado.corte = Number(e.target.value);
      $('valorCorte').textContent = estado.corte;
      agendarBusca();
    });

    $('filtroInterpol').addEventListener('change', function (e) {
      estado.somenteInterpol = e.target.checked;
      executarBusca();
    });
  }

  function limparConsulta() {
    campo.value = '';
    estado.consulta = '';
    estado.resultados = [];
    $('btnLimpar').hidden = true;
    renderizar();
    campo.focus();
  }

  /* ---------- arranque ---------- */

  function iniciar() {
    if (!registros.length) {
      status.textContent = 'ERRO: base não carregada. Rode "node tools/parse-list.js" para gerar app/data/lista.js.';
      lampada.dataset.estado = 'alerta';
      return;
    }

    $('metaTotal').textContent = meta.total || registros.length;
    $('metaIndiv').textContent = meta.individuos || '—';
    $('metaEnt').textContent = meta.entidades || '—';
    $('metaData').textContent = meta.geradoEm || '—';

    var comites = {};
    registros.forEach(function (r) { comites[r.comite] = (comites[r.comite] || 0) + 1; });
    var seletor = $('filtroComite');
    Object.keys(comites).sort().forEach(function (nome) {
      var opcao = document.createElement('option');
      opcao.value = nome;
      opcao.textContent = nome + ' (' + comites[nome] + ')';
      seletor.appendChild(opcao);
    });

    pintarSalvas();
    ligarEventos();
    renderizar();
    campo.focus();
  }

  document.addEventListener('DOMContentLoaded', iniciar);
})();
