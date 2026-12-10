// Devolução / troca (Emissão Correios > Devolução / troca): logística reversa na pré-postagem. Busca o envio original para
// preencher o cliente, revisa, gera a autorização (e-ticket), lista, prorroga e cancela. Fala com /emissao-correios/api/reversa*.
// esc() vem do ui.js.
(function () {
  'use strict';
  const API = '/emissao-correios/api/reversa';
  const $ = (id) => document.getElementById(id);
  const DIA = 86400000;

  let periodo = 30;
  let itens = [];

  const diasAtras = (n) => new Date(Date.now() - 3 * 3600000 - n * DIA).toISOString().slice(0, 10);
  const hoje = () => new Date(Date.now() - 3 * 3600000).toISOString().slice(0, 10);
  const dataBr = (v) => { const s = String(v || ''); return /^\d{4}-\d{2}-\d{2}/.test(s) ? `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}` : s; };
  const dataHora = (iso) => (iso ? new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' }) : '');
  const brl = (n) => Number(n).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  const STATUS = {
    PREPOSTADO: { rotulo: 'Aguardando o cliente postar', tom: 'info' }, PENDENTE: { rotulo: 'Processando', tom: 'aviso' },
    POSTADO: { rotulo: 'Postado pelo cliente', tom: 'ok' }, EXPIRADO: { rotulo: 'Venceu sem postar', tom: 'erro' },
    CANCELADO: { rotulo: 'Cancelada', tom: 'neutro' }, ESTORNADO: { rotulo: 'Estornada', tom: 'neutro' },
  };
  const status = (s) => STATUS[s] || { rotulo: s || '—', tom: 'neutro' };

  function mostrar(id, msg) { const el = $(id); el.textContent = msg || ''; el.style.display = msg ? '' : 'none'; }
  async function json(res) { try { return await res.json(); } catch (e) { return {}; } }

  // ─── Opções (motivo e serviço) ───
  function ligarOpcoes(nome) {
    const grupo = document.querySelectorAll(`input[name="${nome}"]`);
    grupo.forEach((r) => r.addEventListener('change', () => grupo.forEach((x) => x.closest('.ec-opcao').classList.toggle('ec-ativo', x.checked))));
  }
  ligarOpcoes('ecRMotivo');
  ligarOpcoes('ecRServico');
  const marcado = (nome) => { const r = document.querySelector(`input[name="${nome}"]:checked`); return r ? r.value : ''; };

  // ─── Envio original ───
  async function buscarIda() {
    const codigo = $('ecRIda').value.trim();
    if (!codigo) return mostrar('ecRErro', 'Informe o código de rastreio do envio original.');
    mostrar('ecRErro', '');
    const btn = $('ecRBuscar');
    btn.disabled = true; btn.textContent = 'Buscando…';
    try {
      const res = await fetch(`${API}/origem?codigo=${encodeURIComponent(codigo)}`, { cache: 'no-store' });
      const r = await json(res);
      if (!res.ok) { $('ecRIdaInfo').textContent = r.erro || 'Envio não encontrado.'; return; }
      const c = r.cliente;
      if (c) {
        $('ecRNome').value = c.nome; $('ecRDoc').value = c.cpfCnpj; $('ecREmail').value = c.email; $('ecRTel').value = c.telefone;
        const e = c.endereco;
        $('ecRCep').value = e.cep; $('ecRRua').value = e.logradouro; $('ecRNumero').value = e.numero; $('ecRCompl').value = e.complemento;
        $('ecRBairro').value = e.bairro; $('ecRCidade').value = e.cidade; $('ecRUf').value = e.uf;
      }
      if (r.pedido && !$('ecRPedido').value) $('ecRPedido').value = r.pedido;
      const partes = [];
      if (c) partes.push(`Cliente preenchido com os dados do envio ${r.codigoObjetoIda}${r.servicoIda ? ` (${r.servicoIda})` : ''}.`);
      if (c && !c.email) partes.push('O envio não tem e-mail do cliente: informe um, é obrigatório.');
      if (c && !c.cpfCnpj) partes.push('Confira o CPF/CNPJ.');
      if (r.aviso) partes.push(r.aviso);
      $('ecRIdaInfo').textContent = partes.join(' ');
      voltarParaEdicao();
    } catch (e) {
      $('ecRIdaInfo').textContent = 'Sem conexão com o servidor.';
    } finally {
      btn.disabled = false; btn.textContent = 'Buscar';
    }
  }

  function formulario() {
    return {
      codigoObjetoIda: $('ecRIda').value,
      motivo: marcado('ecRMotivo'),
      servico: marcado('ecRServico'),
      validadeDias: Number($('ecRDias').value),
      cliente: {
        nome: $('ecRNome').value, cpfCnpj: $('ecRDoc').value, email: $('ecREmail').value, telefone: $('ecRTel').value,
        endereco: { cep: $('ecRCep').value, logradouro: $('ecRRua').value, numero: $('ecRNumero').value, complemento: $('ecRCompl').value, bairro: $('ecRBairro').value, cidade: $('ecRCidade').value, uf: $('ecRUf').value },
      },
      pesoG: $('ecRPeso').value, alturaCm: $('ecRAlt').value, larguraCm: $('ecRLarg').value, comprimentoCm: $('ecRComp').value,
      conteudo: $('ecRConteudo').value, quantidade: Number($('ecRQtd').value), valorDeclarado: $('ecRValor').value,
      pedido: $('ecRPedido').value, ticket: $('ecRTicket').value, observacao: $('ecRObs').value,
    };
  }

  function voltarParaEdicao() {
    $('ecRRevisao').hidden = true; $('ecRGerar').hidden = true; $('ecRVoltar').hidden = true; $('ecRRevisar').hidden = false;
  }

  async function revisar(ev) {
    ev.preventDefault();
    mostrar('ecRErro', '');
    $('ecRSucesso').hidden = true;
    const btn = $('ecRRevisar');
    btn.disabled = true;
    try {
      const res = await fetch(`${API}/previa`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(formulario()) });
      const r = await json(res);
      if (!res.ok) { mostrar('ecRErro', r.erro || 'Confira os dados.'); return; }
      $('ecRResumo').innerHTML = [
        ['Motivo', `${esc(r.motivo)} · ${esc(r.servico)}`],
        ['Cliente pode postar até', `${esc(dataBr(r.validade))} <small>(${r.validadeDias} dias)</small>`],
        ['Cliente', `${esc(r.cliente.nome)}<br><small>${esc(r.cliente.email)}</small>`],
        ['Pacote', `${r.pesoG} g · ${esc(r.medidas)} cm<br><small>${esc(r.conteudo)} · ${brl(r.valorDeclarado)}</small>`],
        ['Endereço do cliente', esc(r.cliente.endereco), true],
        ...(r.codigoObjetoIda || r.pedido || r.ticket ? [['Referências', [r.codigoObjetoIda && `envio ${esc(r.codigoObjetoIda)}`, r.pedido && `pedido ${esc(r.pedido)}`, r.ticket && `ticket ${esc(r.ticket)}`].filter(Boolean).join(' · '), true]] : []),
      ].map(([t, v, largo]) => `<div${largo ? ' class="ec-largo"' : ''}><dt>${t}</dt><dd>${v}</dd></div>`).join('');
      $('ecRRevisao').hidden = false; $('ecRGerar').hidden = false; $('ecRVoltar').hidden = false; $('ecRRevisar').hidden = true;
      $('ecRGerar').focus();
    } catch (e) {
      mostrar('ecRErro', 'Sem conexão com o servidor. Tente novamente.');
    } finally {
      btn.disabled = false;
    }
  }

  function mensagemCliente(it) {
    const servico = /SEDEX/i.test(it.servico || '') ? 'SEDEX' : 'PAC';
    return `Olá, ${String(it.cliente || '').split(' ')[0]}! Geramos a sua autorização de postagem dos Correios para a ${String(it.motivo || 'devolução').toLowerCase()}, sem custo para você.`
      + `\nCódigo de autorização: ${it.eticket || it.codigoObjeto || '(chega no seu e-mail)'}`
      + (it.codigoObjeto && it.eticket ? `\nRastreio da devolução: ${it.codigoObjeto}` : '')
      + `\nLeve o pacote bem fechado a qualquer agência dos Correios até ${dataBr(it.validade)} e informe o código (${servico}).`
      + '\nVocê também recebeu a autorização no seu e-mail.';
  }

  async function copiar(texto, botao) {
    try {
      await navigator.clipboard.writeText(texto);
      const antes = botao.textContent;
      botao.textContent = 'Copiado';
      setTimeout(() => { botao.textContent = antes; }, 1500);
    } catch (e) {
      window.prompt('Copie a mensagem:', texto);
    }
  }

  async function gerar() {
    const btn = $('ecRGerar');
    btn.disabled = true; btn.textContent = 'Gerando nos Correios…';
    mostrar('ecRErro', '');
    try {
      const res = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(formulario()) });
      const r = await json(res);
      if (!res.ok) { mostrar('ecRErro', r.erro || 'Os Correios não aceitaram.'); return; }
      voltarParaEdicao();
      const it = { cliente: r.resumo.cliente.nome, motivo: r.resumo.motivo, servico: r.resumo.servico, eticket: r.eticket, codigoObjeto: r.codigoObjeto, validade: r.resumo.validade };
      const s = $('ecRSucesso');
      s.innerHTML = `<p><strong>Autorização gerada.</strong> ${r.eticket ? `Código de autorização <span class="ec-mono">${esc(r.eticket)}</span>` : 'O código de autorização chega ao cliente por e-mail'}${r.codigoObjeto ? `, rastreio da volta <span class="ec-mono">${esc(r.codigoObjeto)}</span>` : ''}. O cliente pode postar até ${esc(dataBr(r.resumo.validade))}.</p>
        <button type="button" class="ec-secundario" id="ecRCopiarNovo">Copiar mensagem para o cliente</button>`;
      s.hidden = false;
      $('ecRCopiarNovo').addEventListener('click', (ev) => copiar(mensagemCliente(it), ev.target));
      carregarLista();
    } catch (e) {
      mostrar('ecRErro', 'Sem conexão com o servidor. Confira na lista ao lado antes de gerar de novo.');
    } finally {
      btn.disabled = false; btn.textContent = 'Gerar autorização';
    }
  }

  // ─── Lista ───
  async function carregarLista() {
    mostrar('ecRAviso', '');
    if (!itens.length) $('ecRCorpo').innerHTML = '<tr><td colspan="6" class="ec-vazio">Carregando…</td></tr>';
    try {
      const res = await fetch(`${API}/lista?de=${diasAtras(periodo)}&ate=${hoje()}`, { cache: 'no-store' });
      const r = await json(res);
      if (!res.ok) { itens = []; mostrar('ecRAviso', r.erro || 'Não foi possível carregar.'); }
      else { itens = r.itens || []; if (r.aviso) mostrar('ecRAviso', r.aviso); }
    } catch (e) { itens = []; mostrar('ecRAviso', 'Sem conexão com o servidor.'); }
    render();
  }

  function render() {
    if (!itens.length) { $('ecRCorpo').innerHTML = '<tr><td colspan="6" class="ec-vazio">Nenhuma autorização no período.</td></tr>'; return; }
    $('ecRCorpo').innerHTML = itens.map((it, i) => {
      const st = status(it.status);
      const aberta = it.status === 'PREPOSTADO' || it.status === 'PENDENTE';
      const vencendo = aberta && it.validade && it.validade <= new Date(Date.now() - 3 * 3600000 + 2 * DIA).toISOString().slice(0, 10);
      return `<tr>
        <td class="ec-dest">${esc(it.cliente || '—')}<small>${esc(it.motivo || '')}${it.pedido ? ` · pedido ${esc(it.pedido)}` : ''}${it.ticket ? ` · ${esc(it.ticket)}` : ''}</small></td>
        <td class="ec-codigoCel">${esc(it.eticket || '—')}<small>${esc(it.servico || '')}${it.codigoObjeto ? ` · ${esc(it.codigoObjeto)}` : ''}</small></td>
        <td${vencendo ? ' data-alerta' : ''}>${esc(dataBr(it.validade)) || '—'}${vencendo ? '<small>vence em breve</small>' : ''}</td>
        <td><span class="ec-status" data-tom="${st.tom}">${esc(st.rotulo)}</span>${it.canceladoPor ? `<small>por ${esc(it.canceladoPor)}</small>` : ''}</td>
        <td>${esc(it.geradoPor || '—')}<small>${esc(dataHora(it.geradoEm))}</small></td>
        <td><div class="ec-celAcoes">
          ${aberta ? `<button type="button" class="ec-acao" data-acao="copiar" data-i="${i}">Mensagem</button>` : ''}
          ${aberta ? `<button type="button" class="ec-acao" data-acao="prorrogar" data-i="${i}">Prorrogar</button>` : ''}
          ${aberta ? `<button type="button" class="ec-acao ec-acaoPerigo" data-acao="cancelar" data-i="${i}">Cancelar</button>` : ''}
        </div></td>
      </tr>`;
    }).join('');
  }

  // ─── Modal ───
  function abrirModal(titulo, html) { $('ecRModalTitulo').textContent = titulo; $('ecRModalCorpo').innerHTML = html; $('ecRModal').hidden = false; }
  function fecharModal() { $('ecRModal').hidden = true; }

  function acaoNoModal(it, { titulo, texto, campo, botao, perigo, enviar }) {
    abrirModal(titulo, `
      <form id="ecRFormModal" class="ec-grupo" novalidate>
        <p class="ec-dica ec-dicaSolta">${texto}</p>
        ${campo || ''}
        <p class="ec-erro" id="ecRErroModal" role="alert" style="display:none"></p>
        <div class="ec-acoes">
          <button type="submit" class="${perigo ? 'ec-perigo' : 'ec-botao'}">${botao}</button>
          <button type="button" class="ec-secundario" id="ecRDesistir">Voltar</button>
        </div>
      </form>`);
    $('ecRDesistir').addEventListener('click', fecharModal);
    const primeiro = $('ecRFormModal').querySelector('input') || $('ecRFormModal').querySelector('button');
    primeiro.focus();
    $('ecRFormModal').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const b = ev.target.querySelector('button[type=submit]');
      b.disabled = true;
      try {
        const res = await enviar();
        const r = await json(res);
        if (!res.ok) { mostrar('ecRErroModal', r.erro || 'Os Correios não aceitaram.'); return; }
        fecharModal();
        carregarLista();
      } catch (e) { mostrar('ecRErroModal', 'Sem conexão com o servidor.'); } finally { b.disabled = false; }
    });
  }

  $('ecRCorpo').addEventListener('click', (ev) => {
    const b = ev.target.closest('button[data-acao]');
    if (!b) return;
    const it = itens[Number(b.dataset.i)];
    if (b.dataset.acao === 'copiar') copiar(mensagemCliente(it), b);
    if (b.dataset.acao === 'prorrogar') {
      acaoNoModal(it, {
        titulo: 'Dar mais prazo ao cliente', botao: 'Prorrogar',
        texto: `Hoje o cliente pode postar até ${esc(dataBr(it.validade))}. A nova data conta a partir de hoje.`,
        campo: '<label class="ec-campo"><span>Novo prazo (dias a partir de hoje)</span><input id="ecRNovosDias" type="number" min="1" max="60" value="7"></label>',
        enviar: () => fetch(`${API}/${encodeURIComponent(it.id)}/prorrogar`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ dias: Number($('ecRNovosDias').value) }) }),
      });
    }
    if (b.dataset.acao === 'cancelar') {
      acaoNoModal(it, {
        titulo: 'Cancelar autorização', botao: 'Cancelar autorização', perigo: true,
        texto: `A autorização ${esc(it.eticket || it.id)} de ${esc(it.cliente || '')} deixa de valer e o cliente não consegue mais postar com ela. Não dá para desfazer: se precisar, gere outra.`,
        enviar: () => fetch(`${API}/${encodeURIComponent(it.id)}/cancelar`, { method: 'POST' }),
      });
    }
  });

  document.querySelectorAll('.ec-lista .ec-atalho').forEach((b) => b.addEventListener('click', () => {
    periodo = Number(b.dataset.dias);
    document.querySelectorAll('.ec-lista .ec-atalho').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    carregarLista();
  }));
  $('ecRBuscar').addEventListener('click', buscarIda);
  $('ecRIda').addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); buscarIda(); } });
  $('ecRForm').addEventListener('submit', revisar);
  $('ecRGerar').addEventListener('click', gerar);
  $('ecRVoltar').addEventListener('click', voltarParaEdicao);
  $('ecRForm').addEventListener('input', () => { if (!$('ecRRevisao').hidden) voltarParaEdicao(); });
  $('ecRForm').addEventListener('change', () => { if (!$('ecRRevisao').hidden) voltarParaEdicao(); });
  $('ecRModalFechar').addEventListener('click', fecharModal);
  $('ecRModal').addEventListener('click', (ev) => { if (ev.target === $('ecRModal')) fecharModal(); });
  document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && !$('ecRModal').hidden) fecharModal(); });

  carregarLista();
}());
