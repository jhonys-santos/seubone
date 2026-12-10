// Catálogo central dos painéis do hub. Usado para montar a home, a sidebar
// e para os middlewares requirePainel() saberem quais chaves existem.
//
// "subpaginas" alimenta o submenu expansível da sidebar pra painéis com
// mais de uma tela. O item de subpágina que tiver "somenteSlug" só aparece
// pra quem tem exatamente aquele slug (ex: Gestão de Estoque é só do
// Wallac) — não usa o sistema geral de permissões por painel, que é
// tudo-ou-nada por usuário. "somenteRole" funciona do mesmo jeito, mas
// filtrando por papel (ex: Indicadores Equipe é só pra gestor).
//
// No nível do PAINEL (não da subpágina), "somenteRole" e "somenteSlugs"
// (lista) se combinam com OU, não com E — um painel com os dois definidos
// aparece pra quem bater em QUALQUER um deles (ex: Corridas Avulsas é só
// do Wallac + qualquer gestor). Sem nenhum dos dois, fica liberado pra
// todo mundo. Em ambos os casos, também é reforçado no middleware da
// rota — a sidebar só evita mostrar pra quem não pode mesmo abrir.
//
// "tituloPorRole" troca o texto exibido na sidebar/aba do navegador pra
// quem tem aquele papel específico, sem mudar o painel em si (ex: gestor
// vê "Indicadores Individuais" em vez de "Meus Indicadores").
const env = require('./env');

module.exports = [
  {
    chave: 'painel-sac', titulo: 'Meus Indicadores', tituloPorRole: { gestor: 'Indicadores Individuais' }, descricao: 'Indicadores pessoais, escala e sugestões',
    url: '/painel-sac', icone: 'ti-chart-bar',
  },
  {
    chave: 'indicadores-equipe', titulo: 'Indicadores Equipe', descricao: 'Indicadores diários por consultor — visão de gestor',
    url: '/indicadores-equipe/atendimento', icone: 'ti-users', somenteRole: 'gestor',
    subpaginas: [
      { titulo: 'Time Atendimento', url: '/indicadores-equipe/atendimento', icone: 'ti-headset' },
      { titulo: 'Time Resolução', url: '/indicadores-equipe/resolucao', icone: 'ti-tool' },
    ],
  },
  {
    chave: 'wallac', titulo: 'Produção SBP', descricao: 'Kanban de pedidos em produção no escritório',
    url: '/wallac', icone: 'ti-packages',
    subpaginas: [
      { titulo: 'Kanban', url: '/wallac', icone: 'ti-layout-kanban' },
      { titulo: 'Gestão de Estoque', url: '/wallac/estoque', somenteSlug: 'wallac', icone: 'ti-box' },
      { titulo: 'Histórico', url: '/wallac/historico', icone: 'ti-history' },
      { titulo: 'Solicitar Personalização', url: '/wallac/solicitar', icone: 'ti-brush' },
      { titulo: 'Premiação', url: '/wallac/premiacao', somenteSlug: 'wallac', somenteRole: 'gestor', icone: 'ti-award' },
    ],
  },
  {
    chave: 'pedidos-urgentes', titulo: 'Pedidos Urgentes', descricao: 'Cadastro, painel do estoque e histórico',
    url: '/pedidos-urgentes/painel', icone: 'ti-alert-triangle',
    subpaginas: [
      { titulo: 'Cadastrar', url: '/pedidos-urgentes/cadastro', icone: 'ti-square-plus' },
      { titulo: 'Painel Estoque', url: '/pedidos-urgentes/painel', icone: 'ti-clipboard-list' },
      { titulo: 'Histórico', url: '/pedidos-urgentes/historico', icone: 'ti-history' },
    ],
  },
  {
    chave: 'ranking-sac', titulo: 'Ranking SAC', descricao: 'Painel de corrida entre consultores (tela de TV)',
    url: '/ranking-sac', icone: 'ti-trophy',
  },
  {
    chave: 'quitacoes', titulo: 'Quitações Pendentes', descricao: 'Pedidos despachados sem quitação do cliente',
    url: '/quitacoes/painel', icone: 'ti-clock-dollar',
    subpaginas: [
      { titulo: 'Cadastrar', url: '/quitacoes/cadastrar', icone: 'ti-square-plus' },
      { titulo: 'Painel', url: '/quitacoes/painel', icone: 'ti-clipboard-list' },
      { titulo: 'Histórico', url: '/quitacoes/historico', icone: 'ti-history' },
    ],
  },
  {
    chave: 'registro-demandas', titulo: 'Solicitações Financeiro', descricao: 'Demandas gerais e reembolsos solicitados ao financeiro',
    url: '/registro-demandas', icone: 'ti-report-money',
    subpaginas: [
      { titulo: 'Registro', url: '/registro-demandas', icone: 'ti-file-text' },
      { titulo: 'Reembolso', url: '/registro-demandas/reembolso', icone: 'ti-cash' },
      { titulo: 'Aprovar Reembolsos', url: '/registro-demandas/reembolso/aprovar', icone: 'ti-checklist', somenteRole: 'gestor' },
      { titulo: 'Pagamento', url: '/registro-demandas/pagamento', icone: 'ti-credit-card' },
      { titulo: 'Análise de Termo', url: '/registro-demandas/analise-termo', icone: 'ti-file-certificate' },
      { titulo: 'Histórico', url: '/registro-demandas/historico', icone: 'ti-history' },
      { titulo: 'Histórico de Reembolsos', url: '/registro-demandas/historico-reembolso', icone: 'ti-receipt' },
      { titulo: 'Histórico de Pagamentos', url: '/registro-demandas/historico-pagamento', icone: 'ti-receipt-2' },
    ],
  },
  {
    chave: 'corridas-avulsas', titulo: 'Corridas Avulsas', descricao: 'Registro de corridas avulsas (Uber parceiro) pra solicitar pagamento ao financeiro',
    url: '/corridas-avulsas', icone: 'ti-truck-delivery',
  },
  {
    chave: 'auditoria', titulo: 'Auditoria de Qualidade', descricao: 'Avaliação de atendimentos por critério, com dashboard e ranking por agente',
    url: '/auditoria', icone: 'ti-clipboard-check', somenteRole: 'gestor',
  },
  {
    chave: 'painel-erros', titulo: 'Painel de Erros', descricao: 'Registro e auditoria de erros de pedidos, com indicadores por setor/causa/consultor',
    url: '/erros', icone: 'ti-bug',
  },
  {
    chave: 'tickets', titulo: 'Painel de Ticket', descricao: 'Acompanhamento de tickets (pedido atrasado, refabricação, envio) com tempo médio de resolução',
    url: '/tickets', icone: 'ti-ticket',
  },
  {
    chave: 'manifesto', titulo: 'Manifesto', descricao: 'Consulta notas fiscais de outro sistema e soma peso/valor total do período',
    url: '/manifesto', icone: 'ti-file-invoice', categoria: 'logistica',
  },
  {
    chave: 'cotacoes', titulo: 'Cotações', descricao: 'Cotação de frete por transportadora',
    url: '/cotacoes/azul', icone: 'ti-truck-delivery', categoria: 'logistica',
    subpaginas: [
      { titulo: 'Azul', url: '/cotacoes/azul', icone: 'ti-plane' },
      { titulo: 'Correios', url: '/cotacoes/correios', icone: 'ti-mailbox' },
    ],
  },
  {
    chave: 'emissao-correios', titulo: 'Emissão Correios', descricao: 'Emite pré-postagem e etiqueta (SEDEX/PAC) a partir da NF-e',
    url: '/emissao-correios', icone: 'ti-tag', categoria: 'logistica',
    subpaginas: [
      { titulo: 'Emitir etiqueta', url: '/emissao-correios', icone: 'ti-tag' },
      { titulo: 'Histórico', url: '/emissao-correios/historico', icone: 'ti-history' },
      // Coleta só aparece com CORREIOS_COLETA=on (a variável é lida quando o servidor sobe; o Render reinicia ao mudar variável)
      ...(String(env.correiosColeta || '').trim().toLowerCase() === 'on' ? [{ titulo: 'Coleta', url: '/emissao-correios/coleta', icone: 'ti-truck-loading' }] : []),
      ...(String(env.correiosReversa || '').trim().toLowerCase() === 'on' ? [{ titulo: 'Devolução / troca', url: '/emissao-correios/reversa', icone: 'ti-arrow-back-up' }] : []),
    ],
  },
  {
    chave: 'emissao-latam', titulo: 'Emissão Latam', descricao: 'Emite e-Minuta (AWB) da LATAM Cargo a partir da NF-e',
    url: '/emissao-latam', icone: 'ti-plane-departure', categoria: 'logistica',
    subpaginas: [
      { titulo: 'Emitir e-Minuta', url: '/emissao-latam', icone: 'ti-plane-departure' },
      { titulo: 'Histórico', url: '/emissao-latam/historico', icone: 'ti-history' },
    ],
  },
];
