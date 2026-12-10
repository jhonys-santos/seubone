// Logística reversa dos Correios (Emissão Correios > Devolução / troca). É uma pré-postagem comum da API 36 com
// logisticaReversa = "S": o CLIENTE é o remetente e a SeuBoné a destinatária. Os Correios mandam ao cliente, por e-mail,
// a autorização (e-ticket) para postar numa agência até a data de validade. Estudo: docs/LOGISTICA-REVERSA-CORREIOS.md.
// ATENÇÃO: gerar() cria um objeto REAL no contrato (cobrado só se o cliente postar). Dá para cancelar antes da postagem.
const db = require('../db');
const { obterCliente, normalizarPrePostagem, REMETENTE, CorreiosErro, ErroEtiqueta } = require('./correiosEtiqueta.service');

// Serviços reversos do cartão (lista conferida na API Meu Contrato em 10/12/2026)
const SERVICOS_REVERSOS = { PAC: '03301', SEDEX: '03247' };
const NOMES = { '03301': 'PAC REVERSO', '03247': 'SEDEX REVERSO' };
const MOTIVOS = ['Troca', 'Devolução', 'Refabricação', 'Outro'];
const VALIDADE_PADRAO_DIAS = 15;
const VALIDADE_MAX_DIAS = 60;
const FINAIS = ['POSTADO', 'CANCELADO', 'EXPIRADO', 'ESTORNADO'];

const txt = (v) => String(v == null ? '' : v).trim();
const digitos = (v) => txt(v).replace(/\D/g, '');
const numero = (v) => Number(txt(v).replace(/\./g, '').replace(',', '.'));
const isoDia = (ms) => new Date(ms - 3 * 3600000).toISOString().slice(0, 10);
const ddmmaaaa = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
const codigoRastreio = (v) => txt(v).replace(/[^A-Za-z0-9]/g, '').toUpperCase();
const ehCodigo = (c) => /^[A-Z]{2}\d{9}[A-Z]{2}$/.test(c);

function traduzir(e) {
  if (e instanceof ErroEtiqueta) return e;
  if (!(e instanceof CorreiosErro)) return e;
  switch (e.tipo) {
    case 'DADOS_INVALIDOS': return new ErroEtiqueta('VALIDACAO', `Os Correios recusaram: ${e.message.replace(/^Pré-postagem inválida: /, '')}`, e.message);
    case 'CREDENCIAL':
    case 'SEM_PERMISSAO': return new ErroEtiqueta('CREDENCIAL', 'A integração com os Correios está sem acesso no momento', e.message);
    default: return new ErroEtiqueta('INDISPONIVEL', 'Os Correios não responderam. Tente novamente em instantes.', e.message);
  }
}

/**
 * Dados do envio original (para preencher o cliente): pela pré-postagem do código de rastreio de ida.
 * Os Correios só guardam 120 dias; antes disso o formulário é preenchido à mão.
 */
async function buscarOrigem(codigo, env) {
  const c = codigoRastreio(codigo);
  if (!ehCodigo(c)) throw new ErroEtiqueta('VALIDACAO', 'Código de rastreio inválido (ex.: AB123456789BR)');
  let pre = null;
  try { pre = await obterCliente(env).consultar(c); } catch (e) { throw traduzir(e); }
  const local = (await db.query('select pedido, chave_nfe, emitido_por_nome, emitido_em from correios_emissoes where codigo_objeto = $1 limit 1', [c])).rows[0] || null;
  if (!pre) {
    if (!local) throw new ErroEtiqueta('NAO_ENCONTRADA', 'Envio não encontrado nos Correios (eles só guardam 120 dias). Preencha os dados do cliente à mão');
    return { codigoObjetoIda: c, cliente: null, pedido: local.pedido || '', aviso: 'Os Correios não têm mais os dados deste envio. Preencha o endereço do cliente à mão.' };
  }
  const d = pre.bruto.destinatario || {};
  const e = d.endereco || {};
  const tel = d.celular ? `${d.dddCelular || ''}${d.celular}` : (d.telefone ? `${d.dddTelefone || ''}${d.telefone}` : '');
  const reversa = String(pre.bruto.logisticaReversa || '').toUpperCase() === 'S';
  return {
    codigoObjetoIda: c,
    pedido: pre.pedido || (local && local.pedido) || '',
    servicoIda: pre.nomeServico,
    statusIda: pre.status,
    aviso: reversa ? 'Este código já é de uma devolução. Informe o código do envio original ao cliente.' : '',
    cliente: {
      nome: txt(d.nome), cpfCnpj: digitos(d.cpfCnpj), email: txt(d.email), telefone: digitos(tel),
      endereco: { cep: digitos(e.cep), logradouro: txt(e.logradouro), numero: txt(e.numero), complemento: txt(e.complemento), bairro: txt(e.bairro), cidade: txt(e.cidade), uf: txt(e.uf).toUpperCase() },
    },
  };
}

/** Valida o formulário e monta o corpo do POST de pré-postagem reversa. NÃO chama os Correios. */
function montar(form, env, agora = Date.now()) {
  const erros = [];
  const f = form || {};
  const servicoNome = txt(f.servico).toUpperCase() || 'PAC';
  const codigoServico = SERVICOS_REVERSOS[servicoNome];
  if (!codigoServico) erros.push('Escolha PAC ou SEDEX reverso');
  const motivo = MOTIVOS.includes(txt(f.motivo)) ? txt(f.motivo) : '';
  if (!motivo) erros.push('Escolha o motivo (troca, devolução, refabricação ou outro)');

  const cli = f.cliente || {};
  const email = txt(cli.email);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) erros.push('E-mail do cliente é obrigatório: é por ele que os Correios mandam a autorização de postagem');
  const doc = digitos(cli.cpfCnpj);
  if (doc.length !== 11 && doc.length !== 14) erros.push('CPF ou CNPJ do cliente (11 ou 14 dígitos)');

  const dias = Number(f.validadeDias || VALIDADE_PADRAO_DIAS);
  if (!Number.isInteger(dias) || dias < 1 || dias > VALIDADE_MAX_DIAS) erros.push(`Validade da autorização entre 1 e ${VALIDADE_MAX_DIAS} dias`);
  const validade = isoDia(agora + dias * 86400000);

  const pesoG = Math.round(numero(f.pesoG));
  const alt = numero(f.alturaCm), larg = numero(f.larguraCm), comp = numero(f.comprimentoCm);
  const qtd = Number(f.quantidade || 1);
  const valor = numero(f.valorDeclarado);
  const descricao = txt(f.conteudo || 'Bonés personalizados').slice(0, 60);
  if (!(valor > 0)) erros.push('Valor do conteúdo (R$) para a declaração de conteúdo');

  const ida = codigoRastreio(f.codigoObjetoIda);
  if (ida && !ehCodigo(ida)) erros.push('Código de rastreio do envio original inválido');
  const pedido = txt(f.pedido).slice(0, 25);
  const ticket = txt(f.ticket).toUpperCase().slice(0, 12);
  const observacao = txt(f.observacao).slice(0, 50);

  if (erros.length) throw new ErroEtiqueta('VALIDACAO', erros.join('. '));

  const envio = {
    remetente: { nome: txt(cli.nome), cpfCnpj: doc, email, telefone: digitos(cli.telefone), endereco: cli.endereco || {} },
    destinatario: { nome: REMETENTE.nome.slice(0, 50), cpfCnpj: REMETENTE.cpfCnpj, endereco: REMETENTE.endereco },
    servico: codigoServico,
    pesoG, alturaCm: alt, larguraCm: larg, comprimentoCm: comp, formato: 2,
    itens: [{ descricao, quantidade: Number.isInteger(qtd) && qtd > 0 ? qtd : 0, valorUnitario: qtd > 0 ? Math.round((valor / qtd) * 100) / 100 : 0 }],
    ...(pedido ? { pedido } : {}),
    ...(observacao ? { observacao } : {}),
  };
  let corpo;
  try { corpo = obterCliente(env).montarRequisicao(envio); } catch (e) {
    if (e instanceof CorreiosErro) {
      throw new ErroEtiqueta('VALIDACAO', 'Corrija antes de gerar: ' + e.message.replace(/^Pré-postagem inválida: /, '').replace(/remetente/g, 'cliente').replace(/destinatário/g, 'SeuBoné'));
    }
    throw traduzir(e);
  }
  corpo.logisticaReversa = 'S';
  corpo.dataValidadeLogReversa = ddmmaaaa(validade);
  corpo.solicitarColeta = 'N'; // cliente leva à agência (coleta em casa depende da API de Coleta, ainda não liberada)
  if (ida) corpo.codigoObjetoIda = ida;

  const end = corpo.remetente.endereco;
  return {
    corpo,
    resumo: {
      servico: NOMES[codigoServico], codigoServico, motivo, validade, validadeDias: dias,
      cliente: { nome: corpo.remetente.nome, email, cidadeUf: `${end.cidade}/${end.uf}`, cep: end.cep, endereco: `${end.logradouro}, ${end.numero}${end.complemento ? ` ${end.complemento}` : ''} · ${end.bairro} · ${end.cidade}/${end.uf}` },
      pesoG, medidas: `${Math.ceil(alt)}×${Math.ceil(larg)}×${Math.ceil(comp)}`, conteudo: `${corpo.itensDeclaracaoConteudo[0].quantidade} × ${descricao}`, valorDeclarado: valor,
      codigoObjetoIda: ida, pedido, ticket, observacao,
    },
  };
}

/** Cria a pré-postagem reversa nos Correios e grava quem gerou. */
async function gerar(form, env, usuario) {
  const { corpo, resumo } = montar(form, env);
  let pre;
  try {
    pre = normalizarPrePostagem(await obterCliente(env).chamar('POST', '/prepostagem/v1/prepostagens', corpo));
  } catch (e) { throw traduzir(e); }
  // O e-ticket às vezes só aparece na consulta logo depois da criação
  let eticket = txt(pre.bruto.eticket);
  if (!eticket || !pre.codigoObjeto) {
    try {
      const depois = await obterCliente(env).consultar(pre.id);
      if (depois) { eticket = eticket || txt(depois.bruto.eticket); pre = { ...pre, codigoObjeto: pre.codigoObjeto || depois.codigoObjeto, status: depois.status }; }
    } catch (e) { /* a reversa já existe: segue com o que veio */ }
  }
  try {
    await db.query(
      `insert into correios_reversas (id_prepostagem, codigo_objeto, eticket, servico, codigo_servico, motivo, codigo_objeto_ida, pedido, ticket, cliente_nome,
         cliente_email, cidade_uf, cep, peso_g, medidas, validade, observacao, gerado_por_slug, gerado_por_nome, status, status_em)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20, now()) on conflict (id_prepostagem) do nothing`,
      [pre.id, txt(pre.codigoObjeto), eticket, resumo.servico, resumo.codigoServico, resumo.motivo, resumo.codigoObjetoIda, resumo.pedido, resumo.ticket,
        resumo.cliente.nome, resumo.cliente.email, resumo.cliente.cidadeUf, resumo.cliente.cep, resumo.pesoG, resumo.medidas, resumo.validade, resumo.observacao,
        txt(usuario.slug), txt(usuario.nome), txt(pre.status) || 'PREPOSTADO']);
  } catch (e) { console.error('[correios-reversa] reversa criada nos Correios, mas falhou ao gravar o registro:', e.message); }
  return { id: pre.id, codigoObjeto: pre.codigoObjeto, eticket, status: pre.status, resumo };
}

const linhaParaItem = (l) => ({
  id: l.id_prepostagem, codigoObjeto: l.codigo_objeto, eticket: l.eticket, servico: l.servico, motivo: l.motivo, codigoObjetoIda: l.codigo_objeto_ida,
  pedido: l.pedido, ticket: l.ticket, cliente: l.cliente_nome, clienteEmail: l.cliente_email, cidadeUf: l.cidade_uf, validade: l.validade,
  observacao: l.observacao, geradoPor: l.gerado_por_nome, geradoEm: l.gerado_em, status: l.status, statusEm: l.status_em,
  canceladoPor: l.cancelado_por, canceladoEm: l.cancelado_em,
});

/** Atualiza a situação nos Correios das reversas ainda abertas (no máximo `limite`, 4 por vez). Nunca derruba a lista. */
async function atualizarSituacoes(linhas, env, limite = 30) {
  const abertas = linhas.filter((l) => !FINAIS.includes(l.status)).slice(0, limite);
  let falhou = false;
  for (let i = 0; i < abertas.length; i += 4) {
    await Promise.all(abertas.slice(i, i + 4).map(async (l) => {
      try {
        const p = await obterCliente(env).consultar(l.id_prepostagem);
        if (!p) return;
        const eticket = l.eticket || txt(p.bruto.eticket);
        const codigo = l.codigo_objeto || txt(p.codigoObjeto);
        if (p.status !== l.status || eticket !== l.eticket || codigo !== l.codigo_objeto) {
          await db.query('update correios_reversas set status = $2, status_em = now(), eticket = $3, codigo_objeto = $4 where id_prepostagem = $1', [l.id_prepostagem, p.status, eticket, codigo]);
          Object.assign(l, { status: p.status, eticket, codigo_objeto: codigo, status_em: new Date().toISOString() });
        }
      } catch (e) { falhou = true; }
    }));
  }
  return falhou ? 'Não foi possível conferir a situação de todas as devoluções nos Correios agora. Mostrando a última conhecida.' : '';
}

/** Devoluções geradas pelo hub no período (AAAA-MM-DD), com a situação conferida nos Correios. */
async function listar({ de, ate }, env) {
  const linhas = (await db.query(
    `select * from correios_reversas where (gerado_em at time zone 'America/Sao_Paulo')::date between $1::date and $2::date order by gerado_em desc`, [de, ate])).rows;
  const aviso = await atualizarSituacoes(linhas, env);
  return { itens: linhas.map(linhaParaItem), aviso };
}

async function linhaPorId(id) {
  const l = (await db.query('select * from correios_reversas where id_prepostagem = $1', [txt(id)])).rows[0];
  if (!l) throw new ErroEtiqueta('NAO_ENCONTRADA', 'Devolução não encontrada no hub');
  return l;
}

/** Cancela antes da postagem (o cliente não consegue mais usar a autorização). */
async function cancelar(id, env, usuario) {
  const l = await linhaPorId(id);
  const pp = obterCliente(env);
  let status;
  try {
    await pp.cancelar(l.id_prepostagem);
    const depois = await pp.consultar(l.id_prepostagem);
    status = depois ? depois.status : 'CANCELADO';
  } catch (e) { throw traduzir(e); }
  await db.query(
    `update correios_reversas set status = $2, status_em = now(),
       cancelado_em = case when $2 in ('CANCELADO','ESTORNADO') then coalesce(cancelado_em, now()) else cancelado_em end,
       cancelado_por = case when $2 in ('CANCELADO','ESTORNADO') then $3 else cancelado_por end where id_prepostagem = $1`,
    [l.id_prepostagem, status, txt(usuario.nome || usuario.slug)]);
  return { id: l.id_prepostagem, status };
}

/** Dá mais prazo ao cliente para postar (nova validade em dias a partir de hoje). */
async function prorrogar(id, dias, env, agora = Date.now()) {
  const n = Number(dias);
  if (!Number.isInteger(n) || n < 1 || n > VALIDADE_MAX_DIAS) throw new ErroEtiqueta('VALIDACAO', `Novo prazo entre 1 e ${VALIDADE_MAX_DIAS} dias`);
  const l = await linhaPorId(id);
  if (FINAIS.includes(l.status)) throw new ErroEtiqueta('VALIDACAO', `Esta devolução está ${l.status.toLowerCase()}: não dá para prorrogar`);
  const validade = isoDia(agora + n * 86400000);
  try {
    await obterCliente(env).chamar('PATCH', `/prepostagem/v1/prepostagens/${encodeURIComponent(l.id_prepostagem)}/logisticareversa`, { dataValidadeLogReversa: ddmmaaaa(validade) });
  } catch (e) { throw traduzir(e); }
  await db.query('update correios_reversas set validade = $2 where id_prepostagem = $1', [l.id_prepostagem, validade]);
  return { id: l.id_prepostagem, validade };
}

module.exports = { SERVICOS_REVERSOS, MOTIVOS, VALIDADE_PADRAO_DIAS, VALIDADE_MAX_DIAS, buscarOrigem, montar, gerar, listar, cancelar, prorrogar, traduzir };
