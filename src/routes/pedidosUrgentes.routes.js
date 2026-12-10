const express = require('express');
const { requireAuth, requirePainel } = require('../middleware/auth');
const pedidos = require('../services/pedidosUrgentesStore');
const { podeAcessarPainel } = require('../services/usuarios.service');

const router = express.Router();

// ── Painel do Estoque e Histórico: SEM login ────────────────────────────────
// A equipe do estoque abre o link direto, sem entrar no hub (mesma ideia de Wallac > Solicitar Personalização).
// Por decisão da operação, só o pessoal do estoque tem o endereço. Quem despacha escolhe o nome numa lista
// (ou digita em "Outros"), porque não há usuário logado. Cadastrar pedido continua exigindo login.
// O botão Editar só aparece para quem está logado com acesso ao painel (o estoque, sem login, não edita).
const podeEditar = (req) => Boolean(req.session && req.session.user && podeAcessarPainel(req.session.user, 'pedidos-urgentes') && pedidos.edicaoDisponivel());
router.get('/painel', (req, res) => res.render('pedidos-urgentes/painel', { podeEditar: podeEditar(req) }));
router.get('/historico', (req, res) => res.render('pedidos-urgentes/historico'));

router.get('/api/list', async (req, res) => {
  try {
    const { status, desde, ate } = req.query;
    const json = await pedidos.listar(status, desde, ate);
    res.json(json);
  } catch (err) {
    res.status(502).json({ ok: false, erro: 'Falha ao buscar pedidos: ' + err.message });
  }
});

router.post('/api/despachar', async (req, res) => {
  try {
    const { id, nomeDespacho } = req.body || {};
    // Sem login, o nome vem da lista/campo "Outros" da tela. Quem estiver logado no hub e não informar nome usa o da sessão.
    const digitado = typeof nomeDespacho === 'string' ? nomeDespacho.trim().slice(0, 80) : '';
    const despachadoPor = digitado || (req.session && req.session.user ? req.session.user.nome : '');
    if (!despachadoPor) return res.status(400).json({ ok: false, erro: 'Informe quem está despachando o pedido.' });
    if (typeof id !== 'string' || !id.trim()) return res.status(400).json({ ok: false, erro: 'Pedido não informado.' });
    const json = await pedidos.despachar({ id, despachadoPor });
    res.json(json);
  } catch (err) {
    res.status(502).json({ ok: false, erro: 'Falha ao despachar pedido: ' + err.message });
  }
});

// ── Cadastro de pedido: só logado, com acesso ao painel ─────────────────────
router.use(requireAuth, requirePainel('pedidos-urgentes'));

router.get('/cadastro', (req, res) => res.render('pedidos-urgentes/cadastro', { edicao: null }));

// Edição de pedido ainda não despachado: mesmo formulário do cadastro, já preenchido.
router.get('/editar/:id', async (req, res) => {
  const erro = (mensagem) => res.status(404).render('erro', { titulo: 'Não dá para editar', mensagem, usuario: req.session.user });
  try {
    if (!pedidos.edicaoDisponivel()) return erro('A edição de pedidos ainda não está disponível.');
    const p = await pedidos.obter(req.params.id);
    if (!p) return erro('Pedido não encontrado.');
    if (p.Status !== 'Pendente') return erro(`O pedido ${p.OS} já foi despachado e não pode mais ser editado.`);
    res.render('pedidos-urgentes/cadastro', { edicao: p });
  } catch (err) {
    res.status(502).render('erro', { titulo: 'Erro', mensagem: 'Falha ao buscar o pedido: ' + err.message, usuario: req.session.user });
  }
});

router.post('/api/editar', async (req, res) => {
  try {
    const { id } = req.body || {};
    if (typeof id !== 'string' || !id.trim()) return res.status(400).json({ ok: false, erro: 'Pedido não informado.' });
    const json = await pedidos.editar({ ...req.body, editadoPor: req.session.user.nome });
    if (json.ok) console.info('[pedidos-urgentes] editado', id, '- por', req.session.user.slug);
    res.status(json.ok ? 200 : 409).json(json);
  } catch (err) {
    res.status(502).json({ ok: false, erro: 'Falha ao editar pedido: ' + err.message });
  }
});

router.post('/api/create', async (req, res) => {
  try {
    const nome = req.session.user.nome; // nunca confiar em nome vindo do cliente
    const payload = { ...req.body, inseridoPor: nome };
    const json = await pedidos.criar(payload);
    res.json(json);
  } catch (err) {
    res.status(502).json({ ok: false, erro: 'Falha ao cadastrar pedido: ' + err.message });
  }
});

module.exports = router;
