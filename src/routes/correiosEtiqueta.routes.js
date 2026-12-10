const express = require('express');
const { requireAuth, requirePainel } = require('../middleware/auth');
const env = require('../config/env');
const {
  previa, emitir, consultar, cancelar, baixarEtiqueta, baixarEtiquetas, consultaCompleta, ErroEtiqueta, LAYOUTS, MAX_CAIXAS, STATUS_HISTORICO, REMETENTE,
} = require('../services/correiosEtiqueta.service');
const coleta = require('../services/correiosColeta.service');
const reversa = require('../services/correiosReversa.service');
const emissoes = require('../services/correiosEmissoes.service');
const { montarHistorico } = require('../services/correiosHistorico.service');

const router = express.Router();

router.use(requireAuth, requirePainel('emissao-correios'));

// Reaproveita as mesmas credenciais dos Correios já usadas em Cotações —
// mesmo contrato, mesmo cartão de postagem.
function credCorreios() {
  return {
    correiosUsuario: env.correiosUsuario,
    correiosCodigoAcesso: env.correiosCodigoAcesso,
    correiosCartao: env.correiosCartao,
    correiosContrato: env.correiosContrato,
    correiosDr: env.correiosDr,
  };
}

const STATUS = {
  VALIDACAO: 400,
  NAO_ENCONTRADA: 404,
  CREDENCIAL: 502, // problema de configuração do servidor, não do usuário
  INDISPONIVEL: 503,
};

function respostaDeErro(res, e) {
  if (e instanceof ErroEtiqueta) {
    if (e.tipo !== 'VALIDACAO') console.error('[etiqueta-correios]', e.tipo, e.message, e.detalhe || '');
    const erro = e.tipo === 'CREDENCIAL' ? `${e.message}. Avise o time de tecnologia.` : e.message;
    // Falha no meio de uma emissão com várias caixas: devolve o que já foi criado nos Correios
    // pra tela guardar e, na próxima tentativa, não duplicar.
    return res.status(STATUS[e.tipo]).json({ erro, tipo: e.tipo, ...(e.idsPrePostagem ? { idsPrePostagem: e.idsPrePostagem } : {}) });
  }
  console.error('[etiqueta-correios] erro inesperado', e);
  res.status(500).json({ erro: 'Erro inesperado. Tente novamente.', tipo: 'INDISPONIVEL' });
}

router.get('/', (req, res) => {
  res.render('emissao-correios/index');
});

// Histórico de emissões e consulta (pré-postagens do contrato + o registro de quem emitiu no hub).
router.get('/historico', (req, res) => {
  res.render('emissao-correios/historico');
});

// GET /emissao-correios/api/historico?de=AAAA-MM-DD&ate=AAAA-MM-DD&status=POSTADO,PREPOSTADO — antes de /api/:id.
router.get('/api/historico', async (req, res) => {
  try {
    const status = String(req.query.status || '').split(',').map((v) => v.trim().toUpperCase()).filter((v) => STATUS_HISTORICO.includes(v));
    const r = await montarHistorico({ de: req.query.de || undefined, ate: req.query.ate || undefined, status }, credCorreios());
    res.set('Cache-Control', 'no-store');
    res.json(r);
  } catch (e) {
    respostaDeErro(res, e);
  }
});

// GET /emissao-correios/api/consulta?id=<pré-postagem>&codigo=<código de rastreio> — situação, dados da postagem e rastreio de um objeto.
router.get('/api/consulta', async (req, res) => {
  try {
    const id = String(req.query.id || '').trim();
    const codigo = String(req.query.codigo || '').trim();
    if (!id && !codigo) throw new ErroEtiqueta('VALIDACAO', 'Informe o id da pré-postagem ou o código de rastreio');
    if (id && !/^[A-Za-z0-9_-]{5,64}$/.test(id)) throw new ErroEtiqueta('VALIDACAO', 'id inválido');
    if (codigo && !/^[A-Za-z]{2}\d{9}[A-Za-z]{2}$/.test(codigo.replace(/[^A-Za-z0-9]/g, ''))) throw new ErroEtiqueta('VALIDACAO', 'Código de rastreio inválido');
    res.set('Cache-Control', 'no-store');
    res.json(await consultaCompleta({ id, codigoObjeto: codigo.replace(/[^A-Za-z0-9]/g, '').toUpperCase() }, credCorreios()));
  } catch (e) {
    respostaDeErro(res, e);
  }
});

// ─── Coleta (API 575 Coleta Interativa). Só existe com CORREIOS_COLETA=on ───
const coletaLigada = () => String(env.correiosColeta || '').trim().toLowerCase() === 'on';
function exigirColeta(req, res, next) {
  if (coletaLigada()) return next();
  if (req.path.startsWith('/api/')) return res.status(404).json({ erro: 'Coleta desligada', tipo: 'NAO_ENCONTRADA' });
  return res.status(404).render('erro', { titulo: 'Página não encontrada', mensagem: 'A Coleta dos Correios ainda não está ligada.' });
}
const dataIso = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? String(v) : null);

router.get('/coleta', exigirColeta, (req, res) => {
  res.render('emissao-correios/coleta');
});

// Datas que podem ser pedidas agora, endereço padrão da expedição e o que falta configurar.
router.get('/api/coleta/config', exigirColeta, (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({
    datas: coleta.datasPermitidas(),
    endereco: { nome: 'SeuBoné Expedição', ...REMETENTE.endereco, cep: env.correiosCepOrigemPadrao || REMETENTE.endereco.cep, complemento: '' },
    faltaEmail: !env.correiosColetaEmail,
    podeCancelar: !!env.correiosColetaMotivoCancelamento,
  });
});

// Valida e mostra o resumo. NÃO chama os Correios.
router.post('/api/coleta/previa', exigirColeta, (req, res) => {
  try { res.json(coleta.montarSolicitacao(req.body || {}, env).resumo); } catch (e) { respostaDeErro(res, e); }
});

// Cria a solicitação de coleta nos Correios (pedido REAL).
router.post('/api/coleta', exigirColeta, async (req, res) => {
  try {
    const r = await coleta.solicitar(req.body || {}, env, req.session.user);
    console.info('[correios-coleta] solicitada', r.idSolicitacao, r.idColetas.join(','), r.resumo.tipo, r.resumo.data, '- por', req.session.user.slug);
    res.json(r);
  } catch (e) { respostaDeErro(res, e); }
});

router.get('/api/coleta/lista', exigirColeta, async (req, res) => {
  try {
    const de = dataIso(req.query.de), ate = dataIso(req.query.ate);
    if (!de || !ate) throw new ErroEtiqueta('VALIDACAO', 'Informe o período (AAAA-MM-DD)');
    if (de > ate) throw new ErroEtiqueta('VALIDACAO', 'A data inicial é depois da final');
    res.set('Cache-Control', 'no-store');
    res.json(await coleta.listar({ de, ate }, env));
  } catch (e) { respostaDeErro(res, e); }
});

router.get('/api/coleta/objeto/:codigo', exigirColeta, async (req, res) => {
  try { res.json({ coletas: await coleta.coletaDoObjeto(req.params.codigo, env) }); } catch (e) { respostaDeErro(res, e); }
});

router.get('/api/coleta/abrangencia', exigirColeta, async (req, res) => {
  try { res.json(await coleta.abrangencia(req.query.cep, env)); } catch (e) { respostaDeErro(res, e); }
});

router.get('/api/coleta/:idSolicitacao', exigirColeta, async (req, res) => {
  try {
    res.set('Cache-Control', 'no-store');
    res.json(await coleta.detalhe(req.params.idSolicitacao, env));
  } catch (e) { respostaDeErro(res, e); }
});

router.post('/api/coleta/:idSolicitacao/cancelar', exigirColeta, async (req, res) => {
  try {
    const r = await coleta.cancelar({ idSolicitacao: req.params.idSolicitacao, justificativa: (req.body || {}).justificativa }, env, req.session.user);
    console.info('[correios-coleta] cancelada', r.idSolicitacao, '- por', req.session.user.slug);
    res.json(r);
  } catch (e) { respostaDeErro(res, e); }
});

// ─── Devolução / troca (logística reversa na pré-postagem). Só existe com CORREIOS_REVERSA=on ───
const reversaLigada = () => String(env.correiosReversa || '').trim().toLowerCase() === 'on';
function exigirReversa(req, res, next) {
  if (reversaLigada()) return next();
  if (req.path.startsWith('/api/')) return res.status(404).json({ erro: 'Devolução / troca desligada', tipo: 'NAO_ENCONTRADA' });
  return res.status(404).render('erro', { titulo: 'Página não encontrada', mensagem: 'A Devolução / troca dos Correios ainda não está ligada.' });
}

router.get('/reversa', exigirReversa, (req, res) => {
  res.render('emissao-correios/reversa', { motivos: reversa.MOTIVOS, validadePadrao: reversa.VALIDADE_PADRAO_DIAS, validadeMax: reversa.VALIDADE_MAX_DIAS });
});

// Dados do cliente a partir do código de rastreio do envio original (só consulta).
router.get('/api/reversa/origem', exigirReversa, async (req, res) => {
  try {
    res.set('Cache-Control', 'no-store');
    res.json(await reversa.buscarOrigem(req.query.codigo, env));
  } catch (e) { respostaDeErro(res, e); }
});

// Valida e mostra o resumo. NÃO chama os Correios.
router.post('/api/reversa/previa', exigirReversa, (req, res) => {
  try { res.json(reversa.montar(req.body || {}, env).resumo); } catch (e) { respostaDeErro(res, e); }
});

// Gera a autorização de postagem reversa (objeto REAL no contrato).
router.post('/api/reversa', exigirReversa, async (req, res) => {
  try {
    const r = await reversa.gerar(req.body || {}, env, req.session.user);
    console.info('[correios-reversa] gerada', r.id, r.codigoObjeto || '', r.eticket || '', r.resumo.servico, '- por', req.session.user.slug);
    res.json(r);
  } catch (e) { respostaDeErro(res, e); }
});

router.get('/api/reversa/lista', exigirReversa, async (req, res) => {
  try {
    const de = dataIso(req.query.de), ate = dataIso(req.query.ate);
    if (!de || !ate) throw new ErroEtiqueta('VALIDACAO', 'Informe o período (AAAA-MM-DD)');
    if (de > ate) throw new ErroEtiqueta('VALIDACAO', 'A data inicial é depois da final');
    res.set('Cache-Control', 'no-store');
    res.json(await reversa.listar({ de, ate }, env));
  } catch (e) { respostaDeErro(res, e); }
});

router.post('/api/reversa/:id/cancelar', exigirReversa, async (req, res) => {
  try {
    const r = await reversa.cancelar(req.params.id, env, req.session.user);
    console.info('[correios-reversa] cancelada', r.id, r.status, '- por', req.session.user.slug);
    res.json(r);
  } catch (e) { respostaDeErro(res, e); }
});

router.post('/api/reversa/:id/prorrogar', exigirReversa, async (req, res) => {
  try {
    const r = await reversa.prorrogar(req.params.id, (req.body || {}).dias, env);
    console.info('[correios-reversa] prorrogada', r.id, 'até', r.validade, '- por', req.session.user.slug);
    res.json(r);
  } catch (e) { respostaDeErro(res, e); }
});

// POST /emissao-correios/api/previa — monta e valida o envio a partir do
// formulário. NÃO cria nada nos Correios.
router.post('/api/previa', (req, res) => {
  try {
    res.json(previa(req.body || {}, credCorreios()));
  } catch (e) {
    respostaDeErro(res, e);
  }
});

// POST /emissao-correios/api/emitir — cria uma pré-postagem por caixa (objetos
// REAIS no contrato) e devolve códigos + etiquetas em PDF (base64), todas as
// caixas juntas num PDF por layout. Envie `idsPrePostagem` (um por caixa) de uma
// tentativa anterior pra reaproveitar em vez de criar de novo.
router.post('/api/emitir', async (req, res) => {
  try {
    const r = await emitir(req.body || {}, credCorreios());
    // Registro de quem emitiu (alimenta o Histórico). A prévia é só o cálculo local dos dados do envio: não chama os Correios.
    await emissoes.registrarEmissao({ resultado: r, previa: previa(req.body || {}, credCorreios()), usuario: req.session.user });
    console.info('[etiqueta-correios] emitida', r.volumes.map((v) => `${v.id}:${v.codigoObjeto}`).join(','), r.servico, r.pendente ? '(pendente)' : '', '- por', req.session.user.slug);
    res.json(r);
  } catch (e) {
    respostaDeErro(res, e);
  }
});

// GET /emissao-correios/api/pdf?ids=a,b,c&layout=LINEAR_100_150|PADRAO — reimprime
// as etiquetas de várias pré-postagens juntas num PDF só. Antes de /api/:id.
router.get('/api/pdf', async (req, res) => {
  try {
    const layout = req.query.layout || 'LINEAR_100_150';
    if (!(layout in LAYOUTS)) throw new ErroEtiqueta('VALIDACAO', 'layout deve ser LINEAR_100_150 ou PADRAO');
    const ids = String(req.query.ids || '').split(',').map((s) => s.trim()).filter(Boolean);
    if (!ids.length || ids.length > MAX_CAIXAS || !ids.every((id) => /^[A-Za-z0-9_-]{5,64}$/.test(id))) {
      throw new ErroEtiqueta('VALIDACAO', 'ids inválidos');
    }
    const pdf = await baixarEtiquetas(ids, layout, credCorreios());
    const nome = `etiquetas-${layout === 'PADRAO' ? 'a4' : '10x15'}-${ids.length}vol.pdf`;
    res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `inline; filename="${nome}"`, 'Cache-Control': 'no-store' });
    res.send(Buffer.from(pdf));
  } catch (e) {
    respostaDeErro(res, e);
  }
});

// GET /emissao-correios/api/:id — status atual da pré-postagem
router.get('/api/:id', async (req, res) => {
  try {
    const p = await consultar(req.params.id, credCorreios());
    res.json({ id: p.id, codigoObjeto: p.codigoObjeto, servico: p.nomeServico, status: p.status, prazoPostagem: p.prazoPostagem });
  } catch (e) {
    respostaDeErro(res, e);
  }
});

// DELETE /emissao-correios/api/:id — cancela (só antes de postar na agência)
router.delete('/api/:id', async (req, res) => {
  try {
    const r = await cancelar(req.params.id, credCorreios());
    await emissoes.registrarCancelamento({ id: req.params.id, status: r.status, usuario: req.session.user });
    console.info('[etiqueta-correios] cancelada', req.params.id, r.status, '- por', req.session.user.slug);
    res.json(r);
  } catch (e) {
    respostaDeErro(res, e);
  }
});

// GET /emissao-correios/api/:id/pdf?layout=LINEAR_100_150|PADRAO — baixa/reimprime a etiqueta em PDF.
router.get('/api/:id/pdf', async (req, res) => {
  try {
    const layout = req.query.layout || 'LINEAR_100_150';
    if (!(layout in LAYOUTS)) throw new ErroEtiqueta('VALIDACAO', 'layout deve ser LINEAR_100_150 ou PADRAO');
    const pdf = await baixarEtiqueta(req.params.id, layout, credCorreios());
    const nome = `etiqueta-${layout === 'PADRAO' ? 'a4' : '10x15'}-${req.params.id}.pdf`;
    res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `inline; filename="${nome}"`, 'Cache-Control': 'no-store' });
    res.send(Buffer.from(pdf));
  } catch (e) {
    respostaDeErro(res, e);
  }
});

module.exports = router;
