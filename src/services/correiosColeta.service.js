// Coleta dos Correios (API 575 "Coleta Interativa", base /coletainterativa). Usa o mesmo cliente autenticado da emissão de etiquetas
// (mesmo token de 24h). Estudo e especificação oficial: docs/COLETA-CORREIOS.md (fora do git).
// Pedidos feitos pelo hub ficam também na tabela correios_coletas (quem pediu, o que pediu, quem cancelou).
const db = require('../db');
const { obterCliente, REMETENTE, CorreiosErro, ErroEtiqueta } = require('./correiosEtiqueta.service');

const BASE = '/coletainterativa/v1';
const HORA_LIMITE_MESMO_DIA = 11; // os Correios só aceitam coleta no mesmo dia pedida até 11h
const MAX_DIAS_UTEIS_AGENDADA = 3; // agendada: de D+1 até D+3 dias úteis
const TIPOS = { MESMO_DIA: 'Mesmo dia', AGENDADA: 'Agendada' };

const txt = (v) => String(v == null ? '' : v).trim();
const digitos = (v) => txt(v).replace(/\D/g, '');

// ─── Datas em horário de Brasília (UTC-3 fixo, sem horário de verão desde 2019) ───
const agoraBrasilia = (agora = Date.now()) => new Date(agora - 3 * 3600000);
const isoDia = (d) => d.toISOString().slice(0, 10);
const diaUtil = (d) => d.getUTCDay() !== 0 && d.getUTCDay() !== 6;
/** AAAA-MM-DD → DD-MM-AAAA (formato dos Correios) */
const paraCorreios = (iso) => `${iso.slice(8, 10)}-${iso.slice(5, 7)}-${iso.slice(0, 4)}`;

/** Próximos N dias úteis depois de hoje (AAAA-MM-DD). Feriados não entram: os Correios recusam e a mensagem deles aparece na tela. */
function proximosDiasUteis(n, agora = Date.now()) {
  const d = agoraBrasilia(agora);
  const lista = [];
  while (lista.length < n) {
    d.setUTCDate(d.getUTCDate() + 1);
    if (diaUtil(d)) lista.push(isoDia(d));
  }
  return lista;
}

/** Datas que a tela pode oferecer agora. */
function datasPermitidas(agora = Date.now()) {
  const hoje = agoraBrasilia(agora);
  const mesmoDia = diaUtil(hoje) && hoje.getUTCHours() < HORA_LIMITE_MESMO_DIA ? isoDia(hoje) : null;
  return { hoje: isoDia(hoje), mesmoDia, agendada: proximosDiasUteis(MAX_DIAS_UTEIS_AGENDADA, agora), horaLimiteMesmoDia: HORA_LIMITE_MESMO_DIA };
}

/** "08:00" / "800" / 8 → 800 */
function hora(v, rotulo) {
  const s = txt(v);
  const m = s.match(/^(\d{1,2})(?::?(\d{2}))?$/);
  if (!m) throw new ErroEtiqueta('VALIDACAO', `${rotulo} inválida (use HH:MM)`);
  const h = Number(m[1]), min = Number(m[2] || 0);
  if (h > 23 || min > 59) throw new ErroEtiqueta('VALIDACAO', `${rotulo} inválida`);
  return h * 100 + min;
}

const horaTexto = (n) => (n == null ? '' : `${String(Math.floor(n / 100)).padStart(2, '0')}:${String(n % 100).padStart(2, '0')}`);

/**
 * Valida o formulário e monta o corpo do POST /solicitacoes-coletas. NÃO chama os Correios.
 * O contrato do hub é "a faturar": vai a quantidade prevista de objetos, sem os códigos (regra da API).
 */
function montarSolicitacao(form, env, agora = Date.now()) {
  const erros = [];
  const tipo = txt(form.tipo).toUpperCase();
  if (!TIPOS[tipo]) erros.push('Escolha o tipo de coleta (mesmo dia ou agendada)');
  const permitidas = datasPermitidas(agora);
  const data = txt(form.data);
  if (tipo === 'MESMO_DIA' && !permitidas.mesmoDia) erros.push(`Coleta no mesmo dia só em dia útil e até ${HORA_LIMITE_MESMO_DIA}h. Escolha uma coleta agendada`);
  const dataFinal = tipo === 'MESMO_DIA' ? permitidas.mesmoDia : data;
  if (tipo === 'AGENDADA' && !permitidas.agendada.includes(data)) erros.push('A coleta agendada deve ser para um dos próximos 3 dias úteis');

  let inicio = null, fim = null;
  try { inicio = hora(form.horaInicio || '08:00', 'Hora inicial'); } catch (e) { erros.push(e.message); }
  try { fim = hora(form.horaFim || '18:00', 'Hora final'); } catch (e) { erros.push(e.message); }
  if (inicio != null && fim != null && inicio >= fim) erros.push('A hora final deve ser depois da inicial');

  const qtde = Number(form.quantidade);
  if (!Number.isInteger(qtde) || qtde < 1 || qtde > 99999) erros.push('Informe a quantidade de volumes (1 a 99999)');
  const pesoKg = Math.ceil(Number(String(form.pesoKg ?? '').replace(',', '.')));
  if (!Number.isFinite(pesoKg) || pesoKg < 1) erros.push('Informe o peso total previsto em kg');

  const contatoNome = txt(form.contatoNome).slice(0, 80);
  const telefone = digitos(form.contatoTelefone);
  if (!contatoNome) erros.push('Informe o nome de quem entrega os volumes ao carteiro');
  if (telefone.length < 10 || telefone.length > 12) erros.push('Telefone do contato com DDD (10 ou 11 dígitos)');

  const end = form.endereco || {};
  const endereco = {
    nome: txt(end.nome || 'SeuBoné Expedição').slice(0, 100),
    cep: digitos(end.cep || REMETENTE.endereco.cep),
    logradouro: txt(end.logradouro || REMETENTE.endereco.logradouro).slice(0, 150),
    numero: txt(end.numero || REMETENTE.endereco.numero).slice(0, 10),
    bairro: txt(end.bairro || REMETENTE.endereco.bairro).slice(0, 100),
    complemento: txt(end.complemento).slice(0, 100),
  };
  if (endereco.cep.length !== 8) erros.push('CEP do local de coleta com 8 dígitos');
  if (!endereco.numero) erros.push('Número do endereço de coleta');

  const email = txt(env.correiosColetaEmail);
  if (!email) erros.push('Falta configurar o e-mail de contato da coleta (CORREIOS_COLETA_EMAIL)');
  if (erros.length) throw new ErroEtiqueta('VALIDACAO', erros.join('. '));

  const coleta = {
    tipoCarga: 1, // 1 = Encomenda
    tipoUnitizacao: 2, // 2 = carga avulsa (caixas soltas)
    diaDaSemana: 8, // 8 = mesmo dia ou agendada (programada usa 1 a 5)
    dataAgendamento: paraCorreios(dataFinal),
    horaInicioColeta: inicio,
    horaFinalColeta: fim,
    qtdePrevistaObjetos: qtde,
    peso: pesoKg,
  };
  if (txt(env.correiosColetaServico)) coleta.codigoServico = Number(env.correiosColetaServico);

  const corpo = {
    cliente: { email, cnpj: REMETENTE.cpfCnpj, contrato: txt(env.correiosContrato), cartaoPostagem: txt(env.correiosCartao) },
    enderecoColeta: endereco,
    contatoColeta: { nome: contatoNome, telefone, ...(txt(form.contatoEmail) ? { email: txt(form.contatoEmail).slice(0, 250) } : {}) },
    coletas: [coleta],
  };
  return {
    corpo,
    resumo: {
      tipo, tipoRotulo: TIPOS[tipo], data: dataFinal, horaInicio: horaTexto(inicio), horaFim: horaTexto(fim),
      quantidade: qtde, pesoKg, contatoNome, contatoTelefone: telefone, observacao: txt(form.observacao).slice(0, 300),
      enderecoTexto: `${endereco.logradouro}, ${endereco.numero}${endereco.complemento ? ` ${endereco.complemento}` : ''} · ${endereco.bairro} · CEP ${endereco.cep}`,
      cep: endereco.cep,
    },
  };
}

/** Erros da API → mensagens para a tela. 403 aqui quase sempre é a API 575 ainda não liberada no contrato. */
function traduzir(e) {
  if (e instanceof ErroEtiqueta) return e;
  if (!(e instanceof CorreiosErro)) return e;
  if (e.tipo === 'SEM_PERMISSAO' || /GTW-01[12]/.test(e.message)) {
    return new ErroEtiqueta('CREDENCIAL', 'A Coleta ainda não está liberada no contrato dos Correios (API 575). O gestor precisa pedir a liberação ao comercial dos Correios', e.message);
  }
  if (e.tipo === 'DADOS_INVALIDOS') return new ErroEtiqueta('VALIDACAO', `Os Correios recusaram: ${e.message}`, e.message);
  if (e.tipo === 'CREDENCIAL') return new ErroEtiqueta('CREDENCIAL', 'A integração com os Correios está sem acesso no momento', e.message);
  return new ErroEtiqueta('INDISPONIVEL', 'Os Correios não responderam. Tente novamente em instantes.', e.message);
}

async function chamar(env, metodo, caminho, corpo) {
  try {
    return await obterCliente(env).chamar(metodo, BASE + caminho, corpo);
  } catch (e) { throw traduzir(e); }
}

/** Cria a solicitação nos Correios e grava quem pediu. Devolve { idSolicitacao, idColetas, registro }. */
async function solicitar(form, env, usuario) {
  const { corpo, resumo } = montarSolicitacao(form, env);
  const resp = await chamar(env, 'POST', '/solicitacoes-coletas', corpo);
  // A especificação diz que o 201 traz uma lista; aceitamos também um objeto só.
  const item = Array.isArray(resp) ? resp[0] : resp;
  const idSolicitacao = item && item.idSolicitacao != null ? Number(item.idSolicitacao) : null;
  const idColetas = (item && Array.isArray(item.idColetas) ? item.idColetas : []).map(String);
  if (!idSolicitacao) throw new ErroEtiqueta('INDISPONIVEL', 'Os Correios não devolveram o número da solicitação. Confira na lista antes de pedir de novo', JSON.stringify(resp).slice(0, 300));
  let registro = null;
  try {
    const r = await db.query(
      `insert into correios_coletas (id_solicitacao, id_coletas, tipo, data_agendamento, hora_inicio, hora_fim, qtde_objetos, peso_kg, cep, endereco,
         contato_nome, contato_telefone, observacao, pedido_por_slug, pedido_por_nome)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) returning id`,
      [idSolicitacao, idColetas.join(','), resumo.tipo, resumo.data, corpo.coletas[0].horaInicioColeta, corpo.coletas[0].horaFinalColeta,
        resumo.quantidade, resumo.pesoKg, resumo.cep, resumo.enderecoTexto, resumo.contatoNome, resumo.contatoTelefone, resumo.observacao,
        txt(usuario.slug), txt(usuario.nome)]);
    registro = r.rows[0].id;
  } catch (e) { console.error('[correios-coleta] coleta pedida nos Correios, mas falhou ao gravar o registro:', e.message); }
  return { idSolicitacao, idColetas, registro, resumo };
}

/** Situação mais recente de uma coleta dos Correios (lista "situacoes" vem em ordem; pegamos a última). */
function situacaoAtual(c) {
  const s = Array.isArray(c && c.situacoes) ? c.situacoes : [];
  const ult = s[s.length - 1];
  return ult ? txt(ult.descricaoSituacao) : '';
}

/**
 * Lista do período (AAAA-MM-DD): registros do hub + o que os Correios devolverem para o cartão. Se os Correios falharem
 * (ex.: API ainda não liberada), devolve só os registros do hub com um aviso, para a tela nunca ficar vazia sem motivo.
 */
async function listar({ de, ate }, env) {
  const locais = (await db.query(
    `select id, id_solicitacao, id_coletas, tipo, data_agendamento::text as data, hora_inicio, hora_fim, qtde_objetos, peso_kg, endereco, contato_nome,
            contato_telefone, observacao, pedido_por_nome, pedido_em, status, cancelado_em, cancelado_por, justificativa_cancelamento
       from correios_coletas
      where (pedido_em at time zone 'America/Sao_Paulo')::date between $1::date and $2::date
         or data_agendamento between $1::date and $2::date
      order by pedido_em desc`, [de, ate])).rows;

  let doCorreios = [];
  let aviso = '';
  try {
    const q = `?dataInicio=${paraCorreios(de)}&dataFim=${paraCorreios(ate)}&numeroCartaoPostagem=${encodeURIComponent(txt(env.correiosCartao))}`;
    const r = await chamar(env, 'GET', `/solicitacoes-coletas${q}`);
    doCorreios = Array.isArray(r) ? r : [];
  } catch (e) {
    aviso = e instanceof ErroEtiqueta ? e.message : 'Não foi possível consultar os Correios agora.';
    console.error('[correios-coleta] lista dos Correios indisponível:', e.message, e.detalhe || '');
  }

  const porSolicitacao = new Map(locais.filter((l) => l.id_solicitacao != null).map((l) => [String(l.id_solicitacao), l]));
  const itens = [];
  for (const s of doCorreios) {
    const local = porSolicitacao.get(String(s.idSolicitacao));
    porSolicitacao.delete(String(s.idSolicitacao));
    const coletas = Array.isArray(s.coletas) ? s.coletas : [];
    const c = coletas[0] || {};
    itens.push({
      idSolicitacao: s.idSolicitacao, idColetas: coletas.map((x) => x.idColeta).filter((x) => x != null),
      tipo: txt(c.tipoColeta || s.tipoColeta), data: txt(c.dataAgendamentoColeta), horaInicio: txt(c.hrIniciocoleta), horaFim: txt(c.hrFimColeta),
      quantidade: s.qtdeObjetosSolicitados ?? c.qtdeObjetosSolicitados ?? null, situacao: situacaoAtual(c), dataHoraColeta: txt(c.dataHoraColeta),
      contato: txt(c.contato), endereco: [s.logradouro, s.numero, s.bairro, s.cidade && `${s.cidade}/${s.uf}`].filter(Boolean).join(', '),
      motivoCancelamento: txt(c.motivoCancelamento),
      pedidoPor: local ? local.pedido_por_nome : 'Fora do hub', pedidoEm: local ? local.pedido_em : null,
      canceladoPor: local ? local.cancelado_por : '', observacao: local ? local.observacao : '', doHub: !!local,
    });
  }
  // Pedidos do hub que os Correios não devolveram (API fora, ou fora do filtro deles)
  for (const l of [...porSolicitacao.values(), ...locais.filter((x) => x.id_solicitacao == null)]) {
    itens.push({
      idSolicitacao: l.id_solicitacao, idColetas: txt(l.id_coletas).split(',').filter(Boolean), tipo: TIPOS[l.tipo] || l.tipo,
      data: l.data, horaInicio: horaTexto(l.hora_inicio), horaFim: horaTexto(l.hora_fim), quantidade: l.qtde_objetos, situacao: l.status === 'CANCELADA' ? 'Cancelada' : '',
      dataHoraColeta: '', contato: l.contato_nome, endereco: l.endereco, motivoCancelamento: l.justificativa_cancelamento,
      pedidoPor: l.pedido_por_nome, pedidoEm: l.pedido_em, canceladoPor: l.cancelado_por, observacao: l.observacao, doHub: true, somenteHub: true,
    });
  }
  return { itens, aviso };
}

/** Uma solicitação com suas coletas e, para cada coleta, o detalhe (objetos coletados). */
async function detalhe(idSolicitacao, env) {
  const id = digitos(idSolicitacao);
  if (!id) throw new ErroEtiqueta('VALIDACAO', 'Número da solicitação inválido');
  const r = await chamar(env, 'GET', `/solicitacoes-coletas/coleta?idSolicitacao=${id}`);
  const sol = Array.isArray(r) ? r[0] : r;
  if (!sol) throw new ErroEtiqueta('NAO_ENCONTRADA', 'Solicitação não encontrada nos Correios');
  const coletas = Array.isArray(sol.coletas) ? sol.coletas : [];
  const detalhes = [];
  for (const c of coletas) {
    if (c.idColeta == null) continue;
    try { detalhes.push(await chamar(env, 'GET', `/solicitacoes-coletas/detalhe-coleta/${encodeURIComponent(c.idColeta)}`)); } catch (e) { detalhes.push({ idColeta: c.idColeta, erro: e.message }); }
  }
  const local = (await db.query('select pedido_por_nome, pedido_em, observacao, cancelado_por, cancelado_em from correios_coletas where id_solicitacao = $1 order by id desc limit 1', [id])).rows[0] || null;
  return { solicitacao: sol, detalhes, local };
}

/** Cancela a solicitação inteira nos Correios e marca no registro do hub quem cancelou. */
async function cancelar({ idSolicitacao, justificativa }, env, usuario) {
  const id = Number(digitos(idSolicitacao));
  if (!id) throw new ErroEtiqueta('VALIDACAO', 'Número da solicitação inválido');
  const motivo = Number(txt(env.correiosColetaMotivoCancelamento));
  if (!motivo) throw new ErroEtiqueta('CREDENCIAL', 'Falta configurar o motivo de cancelamento da coleta (CORREIOS_COLETA_MOTIVO_CANCELAMENTO)');
  const just = txt(justificativa).slice(0, 200);
  if (!just) throw new ErroEtiqueta('VALIDACAO', 'Diga por que a coleta está sendo cancelada');
  await chamar(env, 'POST', '/cancelamentos', { idSolicitacao: id, codigoMotivoCancelamento: motivo, justificativa: just });
  try {
    await db.query(
      `update correios_coletas set status = 'CANCELADA', cancelado_em = coalesce(cancelado_em, now()), cancelado_por = $2, justificativa_cancelamento = $3
        where id_solicitacao = $1`, [id, txt(usuario.nome || usuario.slug), just]);
  } catch (e) { console.error('[correios-coleta] cancelada nos Correios, mas falhou ao gravar o registro:', e.message); }
  return { ok: true, idSolicitacao: id };
}

/** Em qual coleta um objeto (código de rastreio) entrou e se já foi coletado. */
async function coletaDoObjeto(codigo, env) {
  const c = txt(codigo).replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  if (!/^[A-Z]{2}\d{9}[A-Z]{2}$/.test(c)) throw new ErroEtiqueta('VALIDACAO', 'Código de rastreio inválido');
  const r = await chamar(env, 'GET', `/coletas/coleta-objeto?codigoObjeto=${c}`);
  return Array.isArray(r) ? r : [];
}

/** Se há coleta no CEP (consulta pelo distritamento dos Correios). */
async function abrangencia(cep, env) {
  const c = digitos(cep);
  if (c.length !== 8) throw new ErroEtiqueta('VALIDACAO', 'CEP com 8 dígitos');
  return chamar(env, 'GET', `/abrangencias/sdd?cep=${c}`);
}

module.exports = {
  TIPOS, HORA_LIMITE_MESMO_DIA, datasPermitidas, montarSolicitacao, solicitar, listar, detalhe, cancelar, coletaDoObjeto, abrangencia, proximosDiasUteis, traduzir,
};
