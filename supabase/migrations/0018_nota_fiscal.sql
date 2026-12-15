-- BDTECH Gestão — nota fiscal nos pagamentos recebidos
-- Rode DEPOIS das migrations anteriores (0001 a 0017). SEGURO: só adiciona
-- colunas; nada é apagado. Pode rodar mais de uma vez.
--
-- Em cada pagamento registrado em Recebimentos dá para marcar que a BDTECH
-- emitiu nota fiscal. O imposto da nota (6% hoje) fica separado do valor: a
-- alíquota é gravada no próprio pagamento, então mudar a alíquota no futuro
-- não altera o que já foi lançado.

alter table receivable_payments
  add column if not exists com_nota boolean not null default false,
  add column if not exists imposto_percentual numeric(5,2);

alter table receivable_payments drop constraint if exists receivable_payments_imposto_check;
alter table receivable_payments add constraint receivable_payments_imposto_check check (
  (com_nota and imposto_percentual is not null and imposto_percentual >= 0 and imposto_percentual < 100)
  or (not com_nota and imposto_percentual is null)
);

-- Linha do tempo do cliente: marcar ou tirar a nota de um pagamento fica registrado.
create or replace function log_receivable_nota() returns trigger as $$
declare
  r receivables;
begin
  if new.com_nota is distinct from old.com_nota and new.desfeito_em is null then
    select * into r from receivables where id = new.receivable_id;
    perform log_receivable_event(r, 'receivable_changed',
      case when new.com_nota
        then 'Nota fiscal marcada no pagamento de ' || fmt_brl(new.valor) || ' (imposto de '
          || fmt_brl(round(new.valor * new.imposto_percentual / 100, 2)) || ')'
        else 'Nota fiscal retirada do pagamento de ' || fmt_brl(new.valor) end);
  end if;
  return new;
end;
$$ language plpgsql;

drop trigger if exists trg_receivable_nota_log on receivable_payments;
create trigger trg_receivable_nota_log after update on receivable_payments
  for each row execute function log_receivable_nota();
