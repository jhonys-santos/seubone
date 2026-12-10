-- Logística reversa dos Correios gerada pelo hub (Emissão Correios > Devolução / troca). É uma pré-postagem com logisticaReversa = S:
-- o cliente é o remetente e a SeuBoné a destinatária. Aqui fica QUEM gerou no hub, o motivo, o pedido de ida e a última situação conhecida.
create table if not exists correios_reversas (
  id                 bigserial   primary key,
  id_prepostagem     text        not null unique,     -- id da pré-postagem nos Correios
  codigo_objeto      text        not null default '', -- código de rastreio da volta
  eticket            text        not null default '', -- número da autorização que o cliente apresenta na agência
  servico            text        not null default '', -- PAC REVERSO / SEDEX REVERSO
  codigo_servico     text        not null default '',
  motivo             text        not null default '', -- Troca / Devolução / Refabricação / Outro
  codigo_objeto_ida  text        not null default '', -- rastreio do envio original
  pedido             text        not null default '',
  ticket             text        not null default '', -- ticket do hub ligado à devolução (ex.: T00950)
  cliente_nome       text        not null default '',
  cliente_email      text        not null default '',
  cidade_uf          text        not null default '',
  cep                text        not null default '',
  peso_g             integer,
  medidas            text        not null default '',
  validade           date,                            -- até quando o cliente pode postar
  observacao         text        not null default '',
  gerado_por_slug    text        not null default '',
  gerado_por_nome    text        not null default '',
  gerado_em          timestamptz not null default now(),
  status             text        not null default 'PREPOSTADO', -- última situação lida dos Correios
  status_em          timestamptz,
  cancelado_em       timestamptz,
  cancelado_por      text        not null default ''
);
create index if not exists correios_reversas_gerado_em_idx on correios_reversas (gerado_em desc);
create index if not exists correios_reversas_ida_idx on correios_reversas (codigo_objeto_ida);
alter table correios_reversas enable row level security;
