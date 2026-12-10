-- Pedidos Urgentes: edição de pedido ainda não despachado. Guarda quem editou por último e quando (o painel mostra "editado por").
alter table pedidos_urgentes add column if not exists editado_por text not null default '';
alter table pedidos_urgentes add column if not exists editado_em  timestamptz;
