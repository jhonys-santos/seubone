// Coleta dos Correios (Emissão Correios > Coleta). Pede coleta (revisar antes, depois confirmar), lista as coletas do período,
// mostra o detalhe (objetos coletados) e cancela. Fala com /emissao-correios/api/coleta*. esc() vem do ui.js.
(function () {
  'use strict';
  const API = '/emissao-correios/api/coleta';
  const $ = (id) => document.getElementById(id);
  const DIA = 86400000;
  const LEMBRAR = 'ecColetaContato';

  let config = null;
  let dataEscolhida = null; // { tipo: 'MESMO_DIA'|'AGENDADA', data: 'AAAA-MM-DD' }
  let dias = 7;
  let itens = [];

  const hojeBr = () => new Date(Date.now() - 3 * 3600000).toISOString().slice(0, 10);
  const diasAtras = (n) => new Date(Date.now() - 3 * 3600000 - n * DIA).toISOString().slice(0, 10);
  const diasFrente = (n) => new Date(Date.now() - 3 * 3600000 + n * DIA).toISOString().slice(0, 10);
  const SEMANA = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
  const rotuloDia = (iso) => {
    const d = new Date(iso + 'T12:00:00Z');
    return `${SEMANA[d.getUTCDay()]} ${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
  };
  const dataBr = (v) => {
    const s = String(v || '');
    if (/^\d{4}-\d{2}-\d{2}/.test(s)) return `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}`;
    return s.replace(/-/g, '/');
  };
  const dataHora = (iso) => (iso ? new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '');
  const telefoneBonito = (t) => {
    const d = String(t || '').replace(/\D/g, '');
    if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
    if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
    return t || '';
  };

  function lerLocal(chave) { try { return JSON.parse(localStorage.getItem(chave) || 'null'); } catch (e) { return null; } }
  function gravarLocal(chave, v) { try { localStorage.setItem(chave, JSON.stringify(v)); } catch (e) { /* sem armazenamento local: só não lembra */ } }

  function mostrar(id, msg) { const el = $(id); el.textContent = msg || ''; el.style.display = msg ? '' : 'none'; }

  async function json(res) {
    try { return await res.json(); } catch (e) { return {}; }
  }

  // ─── Configuração: datas possíveis e endereço padrão ───
  async function carregarConfig() {
    try {
      const res = await fetch(`${API}/config`, { cache: 'no-store' });
      config = await json(res);
      if (!res.ok) throw new Error(config.erro || 'Falha ao carregar');
    } catch (e) {
      mostrar('ecCConfig', 'Não foi possível carregar a configuração da coleta. Recarregue a página.');
      return;
    }
    const faltas = [];
    if (config.faltaEmail) faltas.push('o e-mail de contato (CORREIOS_COLETA_EMAIL), sem ele o pedido não sai');
    if (!config.podeCancelar) faltas.push('o motivo de cancelamento (CORREIOS_COLETA_MOTIVO_CANCELAMENTO), sem ele não dá para cancelar por aqui');
    if (faltas.length) mostrar('ecCConfig', `Falta configurar no servidor: ${faltas.join('; ')}. Avise o time de tecnologia.`);
    montarDatas();
    const e = config.endereco || {};
    $('ecCCep').value = e.cep || '';
    $('ecCRua').value = e.logradouro || '';
    $('ecCNumero').value = e.numero || '';
    $('ecCBairro').value = e.bairro || '';
    $('ecCComplemento').value = e.complemento || '';
    resumirEndereco();
  }

  function montarDatas() {
    const d = config.datas;
    const opcoes = [];
    if (d.mesmoDia) opcoes.push({ tipo: 'MESMO_DIA', data: d.mesmoDia, rotulo: 'Hoje', sub: rotuloDia(d.mesmoDia) });
    d.agendada.forEach((iso, i) => opcoes.push({ tipo: 'AGENDADA', data: iso, rotulo: i === 0 ? 'Próximo dia útil' : rotuloDia(iso), sub: i === 0 ? rotuloDia(iso) : 'agendada' }));
    $('ecCDatas').innerHTML = opcoes.map((o, i) => `
      <label class="ec-opcao${i === 0 ? ' ec-ativo' : ''}">
        <input type="radio" name="ecCData" value="${i}"${i === 0 ? ' checked' : ''}>
        <span>${esc(o.rotulo)} <small>${esc(o.sub)}</small></span>
      </label>`).join('');
    const escolher = (i) => {
      dataEscolhida = opcoes[i];
      $('ecCDatas').querySelectorAll('.ec-opcao').forEach((el, k) => el.classList.toggle('ec-ativo', k === i));
      $('ecCDicaData').textContent = dataEscolhida.tipo === 'MESMO_DIA'
        ? `Coleta ainda hoje: os Correios só aceitam pedido para o mesmo dia até ${d.horaLimiteMesmoDia}h.`
        : 'Coleta agendada: pode ser pedida para até 3 dias úteis à frente.';
    };
    $('ecCDatas').addEventListener('change', (ev) => { if (ev.target.name === 'ecCData') escolher(Number(ev.target.value)); voltarParaEdicao(); });
    escolher(0);
  }

  function resumirEndereco() {
    const cep = $('ecCCep').value.replace(/\D/g, '');
    $('ecCEndResumo').textContent = `${$('ecCRua').value}, ${$('ecCNumero').value}${$('ecCComplemento').value ? ' ' + $('ecCComplemento').value : ''} · ${cep.slice(0, 5)}-${cep.slice(5)}`;
  }

  function formulario() {
    return {
      tipo: dataEscolhida && dataEscolhida.tipo,
      data: dataEscolhida && dataEscolhida.data,
      horaInicio: $('ecCHoraIni').value,
      horaFim: $('ecCHoraFim').value,
      quantidade: Number($('ecCQtde').value),
      pesoKg: $('ecCPeso').value,
      contatoNome: $('ecCContato').value.trim(),
      contatoTelefone: $('ecCTelefone').value,
      observacao: $('ecCObs').value.trim(),
      endereco: {
        cep: $('ecCCep').value, logradouro: $('ecCRua').value, numero: $('ecCNumero').value, bairro: $('ecCBairro').value, complemento: $('ecCComplemento').value,
      },
    };
  }

  function voltarParaEdicao() {
    $('ecCRevisao').hidden = true;
    $('ecCConfirmar').hidden = true;
    $('ecCVoltar').hidden = true;
    $('ecCRevisar').hidden = false;
  }

  async function revisar(ev) {
    ev.preventDefault();
    mostrar('ecCErro', '');
    $('ecCSucesso').hidden = true;
    const btn = $('ecCRevisar');
    btn.disabled = true;
    try {
      const res = await fetch(`${API}/previa`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(formulario()) });
      const r = await json(res);
      if (!res.ok) { mostrar('ecCErro', r.erro || 'Confira os dados.'); return; }
      $('ecCResumo').innerHTML = [
        ['Coleta', `${esc(r.tipoRotulo)} · ${esc(rotuloDia(r.data))}`],
        ['Horário', `${esc(r.horaInicio)} às ${esc(r.horaFim)}`],
        ['Volumes', `${r.quantidade} · ${r.pesoKg} kg`],
        ['Contato', `${esc(r.contatoNome)} · ${esc(telefoneBonito(r.contatoTelefone))}`],
        ['Local', esc(r.enderecoTexto), true],
      ].map(([t, v, largo]) => `<div${largo ? ' class="ec-largo"' : ''}><dt>${t}</dt><dd>${v}</dd></div>`).join('');
      $('ecCRevisao').hidden = false;
      $('ecCConfirmar').hidden = false;
      $('ecCVoltar').hidden = false;
      $('ecCRevisar').hidden = true;
      $('ecCConfirmar').focus();
    } catch (e) {
      mostrar('ecCErro', 'Sem conexão com o servidor. Tente novamente.');
    } finally {
      btn.disabled = false;
    }
  }

  async function confirmar() {
    const btn = $('ecCConfirmar');
    btn.disabled = true; btn.textContent = 'Pedindo aos Correios…';
    mostrar('ecCErro', '');
    try {
      const dados = formulario();
      const res = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(dados) });
      const r = await json(res);
      if (!res.ok) { mostrar('ecCErro', r.erro || 'Os Correios não aceitaram o pedido.'); return; }
      gravarLocal(LEMBRAR, { nome: dados.contatoNome, telefone: dados.contatoTelefone });
      voltarParaEdicao();
      $('ecCQtde').value = ''; $('ecCPeso').value = ''; $('ecCObs').value = '';
      const s = $('ecCSucesso');
      s.innerHTML = `<strong>Coleta pedida.</strong> Solicitação nº <span class="ec-mono">${esc(String(r.idSolicitacao))}</span>${r.idColetas && r.idColetas.length ? `, coleta nº <span class="ec-mono">${esc(r.idColetas.join(', '))}</span>` : ''}. ${esc(r.resumo.tipoRotulo)}, ${esc(rotuloDia(r.resumo.data))}, das ${esc(r.resumo.horaInicio)} às ${esc(r.resumo.horaFim)}.`;
      s.hidden = false;
      carregarLista();
    } catch (e) {
      mostrar('ecCErro', 'Sem conexão com o servidor. Confira na lista ao lado antes de pedir de novo.');
    } finally {
      btn.disabled = false; btn.textContent = 'Confirmar coleta';
    }
  }

  // ─── Lista ───
  async function carregarLista() {
    mostrar('ecCAvisoLista', '');
    if (!itens.length) $('ecCCorpo').innerHTML = '<tr><td colspan="6" class="ec-vazio">Carregando…</td></tr>';
    try {
      const res = await fetch(`${API}/lista?de=${diasAtras(dias)}&ate=${diasFrente(7)}`, { cache: 'no-store' });
      const r = await json(res);
      if (!res.ok) { itens = []; mostrar('ecCAvisoLista', r.erro || 'Não foi possível carregar as coletas.'); }
      else { itens = r.itens || []; if (r.aviso) mostrar('ecCAvisoLista', r.aviso); }
    } catch (e) {
      itens = [];
      mostrar('ecCAvisoLista', 'Sem conexão com o servidor.');
    }
    renderLista();
  }

  function tomSituacao(s) {
    const t = String(s || '').toLowerCase();
    if (/cancel/.test(t)) return 'neutro';
    if (/realiz|coletad|conclu/.test(t)) return 'ok';
    if (/n[aã]o|frustr|insucesso|ausente/.test(t)) return 'erro';
    return 'info';
  }

  function renderLista() {
    if (!itens.length) {
      $('ecCCorpo').innerHTML = '<tr><td colspan="6" class="ec-vazio">Nenhuma coleta no período.</td></tr>';
      return;
    }
    $('ecCCorpo').innerHTML = itens.map((c, i) => {
      const situacao = c.situacao || (c.somenteHub ? 'Pedida (aguardando Correios)' : 'Solicitada');
      const cancelada = /cancel/i.test(situacao);
      return `<tr>
        <td class="ec-codigoCel">${c.idSolicitacao != null ? esc(String(c.idSolicitacao)) : 'sem número'}${c.tipo ? `<small>${esc(c.tipo)}</small>` : ''}</td>
        <td>${esc(dataBr(c.data)) || '—'}${c.horaInicio ? `<small>${esc(c.horaInicio)} às ${esc(c.horaFim)}</small>` : ''}</td>
        <td class="ec-num">${c.quantidade != null ? esc(String(c.quantidade)) : '—'}</td>
        <td><span class="ec-status" data-tom="${tomSituacao(situacao)}">${esc(situacao)}</span>${c.dataHoraColeta ? `<small>coletada ${esc(dataBr(c.dataHoraColeta))}</small>` : ''}${c.canceladoPor ? `<small>por ${esc(c.canceladoPor)}</small>` : ''}</td>
        <td>${esc(c.pedidoPor || '—')}${c.pedidoEm ? `<small>${esc(dataHora(c.pedidoEm))}</small>` : ''}${c.observacao ? `<small>${esc(c.observacao)}</small>` : ''}</td>
        <td><div class="ec-celAcoes">
          ${c.idSolicitacao != null ? `<button type="button" class="ec-acao" data-acao="ver" data-i="${i}">Detalhe</button>` : ''}
          ${c.idSolicitacao != null && !cancelada ? `<button type="button" class="ec-acao ec-acaoPerigo" data-acao="cancelar" data-i="${i}">Cancelar</button>` : ''}
        </div></td>
      </tr>`;
    }).join('');
  }

  // ─── Modal: detalhe e cancelamento ───
  function abrirModal(titulo, html) {
    $('ecCModalTitulo').textContent = titulo;
    $('ecCModalCorpo').innerHTML = html;
    $('ecCModal').hidden = false;
    $('ecCModalFechar').focus();
  }
  function fecharModal() { $('ecCModal').hidden = true; }

  async function verDetalhe(c) {
    abrirModal(`Solicitação ${c.idSolicitacao}`, '<p class="ec-dica ec-dicaSolta">Consultando os Correios…</p>');
    try {
      const res = await fetch(`${API}/${encodeURIComponent(c.idSolicitacao)}`, { cache: 'no-store' });
      const r = await json(res);
      if (!res.ok) { $('ecCModalCorpo').innerHTML = `<p class="ec-erro">${esc(r.erro || 'Não foi possível consultar.')}</p>`; return; }
      const s = r.solicitacao || {};
      const coletas = Array.isArray(s.coletas) ? s.coletas : [];
      const campos = [
        ['Tipo', s.tipoColeta], ['Volumes pedidos', s.qtdeObjetosSolicitados], ['Local', [s.logradouro, s.numero, s.bairro, s.cidade && `${s.cidade}/${s.uf}`].filter(Boolean).join(', ')],
        ['Pedido por', r.local ? `${r.local.pedido_por_nome} · ${dataHora(r.local.pedido_em)}` : 'Fora do hub'],
      ].filter(([, v]) => v != null && v !== '');
      let html = `<dl>${campos.map(([t, v]) => `<div><dt>${t}</dt><dd>${esc(String(v))}</dd></div>`).join('')}</dl>`;
      coletas.forEach((col) => {
        const det = (r.detalhes || []).find((d) => String(d.idColeta) === String(col.idColeta)) || {};
        const objetos = Array.isArray(det.objetos) ? det.objetos : (Array.isArray(col.codigosObjetos) ? col.codigosObjetos : []);
        const situacoes = Array.isArray(col.situacoes) ? col.situacoes : [];
        html += `<h3>Coleta ${esc(String(col.idColeta))} · ${esc(dataBr(col.dataAgendamentoColeta) || '')} ${col.hrIniciocoleta ? `${esc(col.hrIniciocoleta)} às ${esc(col.hrFimColeta)}` : ''}</h3>`;
        html += situacoes.length
          ? `<ul class="ec-linhaTempo">${situacoes.slice().reverse().map((x) => `<li>${esc(x.descricaoSituacao || '')}</li>`).join('')}</ul>`
          : '<p class="ec-dica ec-dicaSolta">Sem movimentação ainda.</p>';
        if (det.dataHoraColeta) html += `<p class="ec-dica ec-dicaSolta">Coletada em ${esc(dataBr(det.dataHoraColeta))}${det.qtdeObjetosAvulsos ? ` · ${esc(String(det.qtdeObjetosAvulsos))} volume(s) avulso(s)` : ''}</p>`;
        if (objetos.length) html += `<p class="ec-mono">${objetos.map((o) => esc(typeof o === 'string' ? o : (o.codigoObjeto || o.codigo || JSON.stringify(o)))).join(' · ')}</p>`;
        if (col.motivoCancelamento) html += `<p class="ec-notaConsulta">Cancelada: ${esc(col.motivoCancelamento)}${col.justificativaCancelamento ? ` (${esc(col.justificativaCancelamento)})` : ''}</p>`;
        if (det.erro) html += `<p class="ec-notaConsulta">${esc(det.erro)}</p>`;
      });
      $('ecCModalCorpo').innerHTML = html;
    } catch (e) {
      $('ecCModalCorpo').innerHTML = '<p class="ec-erro">Sem conexão com o servidor.</p>';
    }
  }

  function pedirCancelamento(c) {
    abrirModal(`Cancelar solicitação ${c.idSolicitacao}`, `
      <form id="ecCFormCancelar" class="ec-grupo" novalidate>
        <p class="ec-dica ec-dicaSolta">A coleta de ${esc(dataBr(c.data) || '')} será cancelada nos Correios. Não dá para desfazer: se precisar, peça uma nova.</p>
        <label class="ec-campo"><span>Motivo</span><input id="ecCJust" type="text" maxlength="200" placeholder="Ex.: volumes saíram por outra transportadora" required></label>
        <p class="ec-erro" id="ecCErroCancelar" role="alert" style="display:none"></p>
        <div class="ec-acoes">
          <button type="submit" class="ec-perigo">Cancelar coleta</button>
          <button type="button" class="ec-secundario" id="ecCDesistir">Voltar</button>
        </div>
      </form>`);
    $('ecCJust').focus();
    $('ecCDesistir').addEventListener('click', fecharModal);
    $('ecCFormCancelar').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const just = $('ecCJust').value.trim();
      if (!just) return mostrar('ecCErroCancelar', 'Diga por que a coleta está sendo cancelada.');
      const btn = ev.target.querySelector('button[type=submit]');
      btn.disabled = true; btn.textContent = 'Cancelando…';
      try {
        const res = await fetch(`${API}/${encodeURIComponent(c.idSolicitacao)}/cancelar`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ justificativa: just }) });
        const r = await json(res);
        if (!res.ok) { mostrar('ecCErroCancelar', r.erro || 'Os Correios não aceitaram o cancelamento.'); return; }
        fecharModal();
        carregarLista();
      } catch (e) {
        mostrar('ecCErroCancelar', 'Sem conexão com o servidor.');
      } finally {
        btn.disabled = false; btn.textContent = 'Cancelar coleta';
      }
    });
  }

  // ─── Eventos ───
  $('ecCForm').addEventListener('submit', revisar);
  $('ecCConfirmar').addEventListener('click', confirmar);
  $('ecCVoltar').addEventListener('click', voltarParaEdicao);
  $('ecCForm').addEventListener('input', (ev) => {
    if (ev.target.closest('.ec-detalhes')) resumirEndereco();
    if (!$('ecCRevisao').hidden) voltarParaEdicao();
  });
  $('ecCCorpo').addEventListener('click', (ev) => {
    const b = ev.target.closest('button[data-acao]');
    if (!b) return;
    const c = itens[Number(b.dataset.i)];
    if (b.dataset.acao === 'ver') verDetalhe(c);
    if (b.dataset.acao === 'cancelar') pedirCancelamento(c);
  });
  document.querySelectorAll('.ec-lista .ec-atalho').forEach((b) => b.addEventListener('click', () => {
    dias = Number(b.dataset.dias);
    document.querySelectorAll('.ec-lista .ec-atalho').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    carregarLista();
  }));
  $('ecCModalFechar').addEventListener('click', fecharModal);
  $('ecCModal').addEventListener('click', (ev) => { if (ev.target === $('ecCModal')) fecharModal(); });
  document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && !$('ecCModal').hidden) fecharModal(); });

  const lembrado = lerLocal(LEMBRAR);
  if (lembrado) { $('ecCContato').value = lembrado.nome || ''; $('ecCTelefone').value = lembrado.telefone || ''; }

  carregarConfig();
  carregarLista();
}());
