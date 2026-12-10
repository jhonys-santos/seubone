-- Pedidos de coleta dos Correios feitos pelo hub (API 575 Coleta Interativa). Os Correios só sabem que o pedido veio do contrato:
-- aqui fica QUEM pediu no hub, o que foi pedido e quem cancelou. Uma linha por solicitação (cada solicitação do hub tem uma coleta).
create table if not exists correios_coletas (
  id                  bigserial   primary key,
  id_solicitacao      bigint,                            -- número da solicitação nos Correios
  id_coletas          text        not null default '',   -- números das coletas devolvidos pelos Correios (vírgula)
  tipo                text        not null default '',   -- MESMO_DIA / AGENDADA
  data_agendamento    date,
  hora_inicio         integer,                           -- 800 = 08:00
  hora_fim            integer,
  qtde_objetos        integer,
  peso_kg             integer,
  cep                 text        not null default '',
  endereco            text        not null default '',
  contato_nome        text        not null default '',
  contato_telefone    text        not null default '',
  observacao          text        not null default '',
  pedido_por_slug     text        not null default '',
  pedido_por_nome     text        not null default '',
  pedido_em           timestamptz not null default now(),
  status              text        not null default 'SOLICITADA', -- SOLICITADA / CANCELADA (a situação dos Correios é lida ao vivo)
  cancelado_em        timestamptz,
  cancelado_por       text        not null default '',
  justificativa_cancelamento text not null default ''
);
create index if not exists correios_coletas_pedido_em_idx on correios_coletas (pedido_em desc);
create index if not exists correios_coletas_solicitacao_idx on correios_coletas (id_solicitacao);
alter table correios_coletas enable row level security;
