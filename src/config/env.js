const path = require('path');
require('dotenv').config();

function required(name, fallback) {
  const value = process.env[name];
  if (value === undefined || value === '') return fallback;
  return value;
}

module.exports = {
  port: Number(required('PORT', 3000)),
  sessionSecret: required('SESSION_SECRET', 'dev-secret-troque-isso'),
  isProduction: process.env.NODE_ENV === 'production',

  // Onde ficam usuarios.json e as sessões. Em produção (Render), aponte
  // DATA_DIR para o disco persistente montado (ex: /data) — senão esses
  // arquivos são apagados a cada novo deploy. Localmente usa a pasta data/
  // dentro do próprio projeto, sem precisar configurar nada.
  dataDir: required('DATA_DIR', path.join(__dirname, '..', '..', 'data')),

  // Protege a tela /setup (criar/atualizar usuário pelo navegador, sem Shell).
  // Defina uma string longa e aleatória — sem ela, /setup fica desativada.
  setupToken: required('SETUP_TOKEN', ''),

  appsScriptSharedSecret: required('APPS_SCRIPT_SHARED_SECRET', ''),

  // Banco (Supabase/Postgres). Use a string do POOLER (Project Settings >
  // Database > "Session pooler" ou "Transaction pooler"), não a conexão
  // direta: a direta é IPv6 e o Render não alcança.
  databaseUrl: required('DATABASE_URL', ''),
  // 'db' = painel de Tickets lê/escreve no Postgres; qualquer outro valor
  // (ou vazio) = continua na planilha via Apps Script, como sempre foi.
  ticketsBackend: required('TICKETS_BACKEND', 'sheets'),
  // Mesma ideia para as notificações do sininho: 'db' = Postgres; padrão = planilha.
  notificacoesBackend: required('NOTIFICACOES_BACKEND', 'sheets'),
  // Painel de Erros: 'db' = Postgres; padrão = planilha.
  errosBackend: required('ERROS_BACKEND', 'sheets'),
  // Erro registrado com resolução "Refabricação" abre sozinho um ticket de Refabricação (responsável = quem cadastrou). 'on' liga; padrão desligado.
  errosTicketRefab: required('ERROS_TICKET_REFAB', 'off'),
  // Alerta do Manifesto: 'on' = lê a Escala do Manifesto (/manifesto-escala); sem a variável continua lendo o rodízio semanal da Agenda.
  manifestoEscala: required('MANIFESTO_ESCALA', 'off'),
  // Reembolso: 'on' = todo reembolso precisa ter o erro do pedido registrado no Painel de Erros ou dispensado com motivo (formulário, histórico, aprovação e aviso diário).
  reembolsoExigeErro: required('REEMBOLSO_EXIGE_ERRO', 'off'),
  // Ticket de Refabricação aberto à mão: 'on' = o formulário confere/registra o erro do pedido (sem duplicar) ou pede o motivo de não registrar.
  ticketRefabErro: required('TICKET_REFAB_ERRO', 'off'),
  // Registro de Demandas, Reembolso, Pagamento e Corridas Avulsas: 'db' = Postgres; padrão = planilhas.
  financeiroBackend: required('FINANCEIRO_BACKEND', 'sheets'),
  // Usuários do hub (login/senha/painéis), Quitações, Auditoria e Foco/Agenda da Semana: 'db' = Postgres; padrão = planilhas.
  usuariosBackend: required('USUARIOS_BACKEND', 'sheets'),
  quitacoesBackend: required('QUITACOES_BACKEND', 'sheets'),
  auditoriaBackend: required('AUDITORIA_BACKEND', 'sheets'),
  agendaBackend: required('AGENDA_BACKEND', 'sheets'),
  // Pedidos Urgentes: 'db' = Postgres; padrão = planilha.
  pedidosUrgentesBackend: required('PEDIDOS_URGENTES_BACKEND', 'sheets'),
  // Painel de Produção SBP (Wallac): 'db' = status, estoque, solicitações e premiação no Postgres (cards de compra continuam da aba LTV); padrão = planilha.
  wallacBackend: required('WALLAC_BACKEND', 'sheets'),
  // Painel SAC, Escala de serviço e Trocas de sábado: 'db' = Postgres; padrão = planilha (Apps Script).
  escalaBackend: required('ESCALA_BACKEND', 'sheets'),
  // Octadesk (atendimento): botão "Abrir conversa com o cliente" no ticket de Erro de Envio. A conversa nasce com uma
  // mensagem MODELO de WhatsApp já aprovada (OCTADESK_TEMPLATE). OCTADESK_NUMERO só é preciso se a conta tiver mais de um número.
  octadeskApiUrl: required('OCTADESK_API_URL', ''),
  octadeskApiKey: required('OCTADESK_API_KEY', ''),
  octadeskNumero: required('OCTADESK_NUMERO', ''),
  octadeskTemplate: required('OCTADESK_TEMPLATE', 'abertura_erros_painel'),
  // 'off' = a conversa nasce SEM agente (fica em espera para a distribuição do Octadesk); padrão 'on' = o Octadesk atribui sozinho a um agente.
  octadeskAtribuicaoAutomatica: required('OCTADESK_ATRIBUICAO_AUTOMATICA', 'on'),
  // Espelho dos KPIs (TMA, CSAT, atendimentos e CSVs do Ranking SAC) no banco: 'on' = os painéis leem da cópia (rápido) e, se ela
  // estiver velha ou ausente, voltam sozinhos a consultar a planilha. A planilha continua sendo a fonte; nada é recalculado nem escrito nela.
  espelhoKpi: required('ESPELHO_KPI', 'off'),
  // Backup automático do banco de volta pras planilhas (seg-sex 20h, abas "bkp AAAA-MM-DD ..."). 'on' liga.
  backupPlanilhas: required('BACKUP_PLANILHAS', 'off'),
  // 'pg' = sessões de login no Postgres (sobrevivem a deploys); padrão = arquivos em disco.
  sessionStore: required('SESSION_STORE', 'file'),

  wallacAppsScriptUrl: required('WALLAC_APPS_SCRIPT_URL', ''),
  pedidosUrgentesAppsScriptUrl: required('PEDIDOS_URGENTES_APPS_SCRIPT_URL', ''),
  painelSacAppsScriptUrl: required('PAINEL_SAC_APPS_SCRIPT_URL', ''),
  registroDemandasAppsScriptUrl: required('REGISTRO_DEMANDAS_APPS_SCRIPT_URL', ''),
  quitacoesAppsScriptUrl: required('QUITACOES_APPS_SCRIPT_URL', ''),
  indicadoresEquipeAppsScriptUrl: required('INDICADORES_EQUIPE_APPS_SCRIPT_URL', ''),
  corridasAvulsasAppsScriptUrl: required('CORRIDAS_AVULSAS_APPS_SCRIPT_URL', ''),

  // Planilha própria pra "Solicitar pagamento" (Corridas Avulsas) — separada
  // do Reembolso porque no ClickUp elas caem em listas diferentes (Reembolso
  // vs Pagamento), então o n8n de saída também precisa ser outro.
  corridasPagamentosAppsScriptUrl: required('CORRIDAS_PAGAMENTOS_APPS_SCRIPT_URL', ''),

  // Integração com n8n (Solicitações Financeiro): o hub avisa o n8n quando
  // uma solicitação é criada (URL de saída); quando o financeiro conclui
  // lá, o n8n chama de volta o webhook do hub (segredo de entrada, ver
  // src/routes/registroDemandas.routes.js).
  n8nRegistroDemandasWebhookUrl: required('N8N_REGISTRO_DEMANDAS_WEBHOOK_URL', ''),
  n8nCorridasPagamentosWebhookUrl: required('N8N_CORRIDAS_PAGAMENTOS_WEBHOOK_URL', ''),
  n8nWebhookSecret: required('N8N_WEBHOOK_SECRET', ''),
  // Demandas do finfin (Grupo SB), kanban "Envio de demandas - Gerais" da SeuBone. Token so no .env/Render, nunca no codigo.
  finfinDemandasUrl: required('FINFIN_DEMANDAS_URL', 'https://www.finfinsb.com.br/api/externo/demandas'),
  finfinDemandasToken: required('FINFIN_DEMANDAS_TOKEN', ''),
  // 'teste' (padrao): o formulario novo so abre para gestor e os cards saem com [TESTE] no titulo. 'producao': aberto a todos, sem prefixo.
  finfinDemandasModo: required('FINFIN_DEMANDAS_MODO', 'teste'),
  // Mesma ideia para o formulario de PAGAMENTO (kanban "Pagamentos"): 'teste' (padrao) = so gestor abre o novo e o antigo segue valendo; 'producao' = o novo vira o Pagamento de todos.
  finfinPagamentoModo: required('FINFIN_PAGAMENTO_MODO', 'teste'),
  // Idem para o Reembolso (kanban "Solicitacoes de reembolso - SAC") e a Analise de termo (kanban "Analise de termo", pagina nova).
  finfinReembolsoModo: required('FINFIN_REEMBOLSO_MODO', 'teste'),
  finfinAnaliseTermoModo: required('FINFIN_ANALISE_TERMO_MODO', 'teste'),
  // Webhook de retorno do finfin (card concluido + anexos do financeiro): segredo compartilhado e hosts de onde o hub pode baixar anexos por link.
  finfinWebhookSecret: required('FINFIN_WEBHOOK_SECRET', ''),
  // Consulta automatica ao finfin (a cada poucos minutos) para atualizar a coluna dos cards e avisar quando concluirem; 'off' desliga.
  finfinConsulta: required('FINFIN_DEMANDAS_CONSULTA', 'on'),
  finfinAnexosHosts: required('FINFIN_ANEXOS_HOSTS', 'finfinsb.com.br,supabase.co'),

  rankingSacCsvUrls: {
    atd: required('RANKING_SAC_CSV_ATD', ''),
    rsl: required('RANKING_SAC_CSV_RSL', ''),
    kpi: required('RANKING_SAC_CSV_KPI', ''),
    agenda: required('RANKING_SAC_CSV_AGENDA', ''),
  },

  // Foco da Semana + Agenda da Semana (Home, visão de gestor) — mesma
  // planilha do RANKING_SAC_CSV_AGENDA, mas por Apps Script em vez de CSV
  // publicado (só assim dá pra gestor editar; CSV publicado é só leitura).
  agendaSemanaAppsScriptUrl: required('AGENDA_SEMANA_APPS_SCRIPT_URL', ''),

  auditoriaAppsScriptUrl: required('AUDITORIA_APPS_SCRIPT_URL', ''),

  errosAppsScriptUrl: required('ERROS_APPS_SCRIPT_URL', ''),

  // Painel de Ticket — planilha "Tickets". Ver apps-script/tickets/Code.gs.
  // Reaproveita o mesmo N8N_WEBHOOK_SECRET acima pro webhook de criação
  // automática (n8n → hub), sem precisar de um segredo novo por integração.
  ticketsAppsScriptUrl: required('TICKETS_APPS_SCRIPT_URL', ''),

  // Endpoint interno da Lulu (CRM) que lista pedidos com PPF vencido — o hub
  // consulta periodicamente (ver ticketsImportLulu.service.js) e abre um
  // Ticket "Pedido atrasado" pra cada negócio ainda sem ticket aberto. Sem
  // autenticação própria (rota interna, protegida só por rede) — confirmado
  // em teste direto.
  luluPedidosPpfVencidoUrl: required('LULU_PEDIDOS_PPF_VENCIDO_URL', 'https://intranet.seubone.com/integracoes/sucesso-cliente/pedidos-ppf-vencido'),

  // Endpoint interno da Lulu que lista os cards que estão na coluna "Alerta
  // de Entrega" (problema de transporte: atraso, extravio, retido fiscal
  // etc.) — o hub consulta periodicamente (ver
  // ticketsImportErroEnvio.service.js) e abre um Ticket "Erro de Envio" pra
  // cada card ainda sem ticket aberto. Diferente do PPF vencido, esse exige
  // autenticação via header x-integracao-key (confirmado em teste direto).
  luluAlertaEntregaUrl: required('LULU_ALERTA_ENTREGA_URL', 'https://intranet.seubone.com/integracoes/sucesso-cliente/alerta-entrega'),
  luluIntegracaoKey: required('LULU_INTEGRACAO_KEY', ''),
  // Endpoint do Lulu para a coluna "Código de rastreio" (mesmo formato de card do alerta-entrega). Ainda não existe: quando o Lulu liberar, o Histórico LATAM
  // passa a puxar todas as e-Minutas dessa coluna (ver latamLulu.service.js). Vazio = só a coluna "Alerta de Entrega".
  luluCodigoRastreioUrl: required('LULU_CODIGO_RASTREIO_URL', ''),

  // Cotação de frete Azul Logística ("Integração Fácil") — ver
  // src/services/azulCotacao.service.js. Token de autenticação da Azul;
  // sem ele (ou AZUL_EMAIL+AZUL_SENHA) a cotação não funciona. CEP de
  // origem padrão só preenche o formulário, não é obrigatório.
  azulToken: required('AZUL_TOKEN', ''),
  azulEmail: required('AZUL_EMAIL', ''),
  azulSenha: required('AZUL_SENHA', ''),
  azulCepOrigemPadrao: required('AZUL_CEP_ORIGEM_PADRAO', ''),

  // Cotação de frete Correios (contrato Seubone) — ver
  // src/services/correiosCotacao.service.js. CORREIOS_USUARIO é o
  // idCorreios (não o e-mail), CORREIOS_CODIGO_ACESSO é o código gerado no
  // CWS (não a senha) — trocados, a API recusa o acesso.
  correiosUsuario: required('CORREIOS_USUARIO', ''),
  correiosCodigoAcesso: required('CORREIOS_CODIGO_ACESSO', ''),
  correiosCartao: required('CORREIOS_CARTAO', ''),
  correiosContrato: required('CORREIOS_CONTRATO', ''),
  correiosDr: required('CORREIOS_DR', ''),
  correiosCepOrigemPadrao: required('CORREIOS_CEP_ORIGEM_PADRAO', ''),
  // Coleta dos Correios (API 575 Coleta Interativa, mesma credencial acima). 'on' mostra a aba Coleta em Emissão Correios; padrão desligado.
  // Só funciona depois que os Correios liberarem a API 575 no contrato. E-mail de contato é obrigatório no pedido.
  correiosColeta: required('CORREIOS_COLETA', 'off'),
  correiosColetaEmail: required('CORREIOS_COLETA_EMAIL', ''),
  // Código do serviço de coleta do contrato (opcional: sem ele os Correios usam o padrão). Motivo de cancelamento: código que os Correios aceitam.
  correiosColetaServico: required('CORREIOS_COLETA_SERVICO', ''),
  correiosColetaMotivoCancelamento: required('CORREIOS_COLETA_MOTIVO_CANCELAMENTO', ''),
  // Logística reversa (Emissão Correios > Devolução / troca): pré-postagem com logisticaReversa = S, mesma API já liberada. 'on' mostra a aba; padrão desligado.
  correiosReversa: required('CORREIOS_REVERSA', 'off'),

  // Manifesto (notas fiscais) — API do setor de cobranças, consultada ao
  // vivo a cada busca (sem persistência própria no hub). Autentica via
  // Bearer token, não pelo padrão "segredo" do Apps Script.
  manifestoNotasUrl: required('MANIFESTO_NOTAS_URL', 'https://cobrancas-seubone.vercel.app/api/externo/notas'),
  manifestoNotasToken: required('MANIFESTO_NOTAS_TOKEN', ''),

  // Emissão de e-Minuta LATAM Cargo (broker eSales, SOAP) — ver
  // src/services/latamMinuta.service.js. Usuário/senha fornecidos pela
  // eSales/LATAM (Basic Auth). Ambiente 'prod' ou 'hmg' (homologação/stg).
  // CODIGO_STANDARD não é usado hoje (a regra automática acima de R$3.000
  // usa JUNTOS, que já tem código — decisão do usuário pra não depender do
  // código do STANDARD, que a LATAM ainda não passou); fica aqui só caso
  // STANDARD volte a ser usado no futuro.
  latamCargoUsuario: required('LATAM_CARGO_USUARIO', ''),
  latamCargoSenha: required('LATAM_CARGO_SENHA', ''),
  latamCargoAmbiente: required('LATAM_CARGO_AMBIENTE', 'prod'),
  latamCargoCodigoStandard: required('LATAM_CARGO_CODIGO_STANDARD', ''),
  latamCargoIeSeubone: required('LATAM_CARGO_IE_SEUBONE', '205357687'),
  latamCargoOrigemIata: required('LATAM_CARGO_ORIGEM_IATA', 'NAT'),
};
