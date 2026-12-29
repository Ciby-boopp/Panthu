-- =====================================================================
-- Panthu · Etapa 2: boas-vindas da Fundadora + lista de espera dos eventos
-- Rode UMA vez no Supabase: SQL Editor → New query → colar tudo → Run.
-- Pode rodar de novo sem problema (não duplica nada).
-- =====================================================================

-- ===== 1. Mensagem de boas-vindas da Fundadora =====
-- Textos e quem é a Fundadora ficam em adm_config (editáveis no painel ADM → Mensagens automáticas).
insert into public.adm_config (chave, valor) values
  ('fundadora_id', ''),
  ('boas_vindas_texto', E'Olá, {nome}! Seja muito bem-vinda(o) ao Panthu 💚\nEu sou a fundadora e fico feliz em ter você aqui. Sinta-se à vontade para conhecer pessoas, fazer novas amizades, jogar e participar dos encontros.\nSe precisar de qualquer ajuda, é só responder esta mensagem.')
on conflict (chave) do nothing;

-- Quem envia: a pessoa escolhida em fundadora_id; se estiver vazio, o administrador mais antigo.
create or replace function public.fundadora_id()
returns uuid language plpgsql stable security definer set search_path = public as $$
declare v text; r uuid;
begin
  select valor into v from adm_config where chave = 'fundadora_id';
  if coalesce(v, '') <> '' then
    begin r := v::uuid; exception when others then r := null; end;
    if r is not null and exists (select 1 from perfis where id = r) then return r; end if;
  end if;
  select id into r from perfis where papel = 'admin' order by criado_em asc limit 1;
  return r;
end $$;
revoke all on function public.fundadora_id() from public, anon, authenticated;

-- Ao criar o perfil de alguém novo, abre uma conversa privada com a Fundadora e manda a mensagem.
create or replace function public.boas_vindas_fundadora()
returns trigger language plpgsql security definer set search_path = public as $$
declare f uuid; sl uuid; txt text; nome1 text;
begin
  begin
    f := public.fundadora_id();
    if f is null or f = new.id then return new; end if;
    select valor into txt from adm_config where chave = 'boas_vindas_texto';
    if coalesce(btrim(txt), '') = '' then return new; end if;
    nome1 := split_part(btrim(coalesce(new.nome, '')), ' ', 1);
    txt := replace(txt, '{nome}', case when nome1 = '' then 'tudo bem' else nome1 end);
    sl := public.criar_sala_privada(f, new.id);
    insert into mensagens (sala_id, autor_id, texto) values (sl, f, txt);
  exception when others then
    null; -- a mensagem nunca pode impedir o cadastro
  end;
  return new;
end $$;
drop trigger if exists trg_boas_vindas_fundadora on public.perfis;
create trigger trg_boas_vindas_fundadora after insert on public.perfis
  for each row execute function public.boas_vindas_fundadora();

-- O painel ADM precisa listar quem pode ser a Fundadora (só administradores).
create or replace function public.admins_para_fundadora()
returns table (id uuid, nome text) language plpgsql stable security definer set search_path = public as $$
begin
  if not public.eh_admin() then raise exception 'Não permitido'; end if;
  return query select p.id, p.nome from perfis p where p.papel = 'admin' order by p.nome;
end $$;
revoke all on function public.admins_para_fundadora() from public, anon;
grant execute on function public.admins_para_fundadora() to authenticated;

-- ===== 2. Lista de espera dos eventos lotados =====
-- (O tipo do id do evento é descoberto automaticamente, como nos outros arquivos.)
do $$
declare t text;
begin
  select format_type(atttypid, atttypmod) into t from pg_attribute where attrelid = 'public.eventos'::regclass and attname = 'id';
  execute format($q$
    create table if not exists public.lista_espera (
      evento_id %1$s not null references public.eventos(id) on delete cascade,
      usuario_id uuid not null references public.perfis(id) on delete cascade,
      criado_em timestamptz not null default now(),
      primary key (evento_id, usuario_id)
    )$q$, t);
  -- Fila de avisos "abriu uma vaga": a Edge Function enviar-push lê cada linha nova e manda a notificação.
  execute format($q$
    create table if not exists public.vagas_avisos (
      id uuid primary key default gen_random_uuid(),
      evento_id %1$s not null references public.eventos(id) on delete cascade,
      usuario_id uuid not null references public.perfis(id) on delete cascade,
      criado_em timestamptz not null default now()
    )$q$, t);
  execute format($q$
    create or replace function public.evento_lotado(p_evento %1$s)
    returns boolean language sql stable security definer set search_path = public as $fn$
      select coalesce(e.capacidade is not null and (select count(*) from confirmacoes c where c.evento_id = e.id and c.status in ('confirmado', 'presente')) >= e.capacidade, false)
      from eventos e where e.id = p_evento
    $fn$
    $q$, t);
  execute format($q$
    create or replace function public.estou_na_lista(p_evento %1$s)
    returns boolean language sql stable security definer set search_path = public as $fn$
      select exists (select 1 from lista_espera l where l.evento_id = p_evento and l.usuario_id = auth.uid())
    $fn$
    $q$, t);
  execute format($q$
    create or replace function public.entrar_lista_espera(p_evento %1$s)
    returns text language plpgsql security definer set search_path = public as $fn$
    begin
      if auth.uid() is null or not usuario_liberado() then raise exception 'Não permitido'; end if;
      if exists (select 1 from confirmacoes c where c.evento_id = p_evento and c.usuario_id = auth.uid() and c.status in ('confirmado', 'presente')) then return 'ja_confirmado'; end if;
      if not public.evento_lotado(p_evento) then return 'tem_vaga'; end if;
      insert into lista_espera (evento_id, usuario_id) values (p_evento, auth.uid()) on conflict do nothing;
      return 'ok';
    end $fn$
    $q$, t);
  execute format($q$
    create or replace function public.sair_lista_espera(p_evento %1$s)
    returns void language sql security definer set search_path = public as $fn$
      delete from lista_espera where evento_id = p_evento and usuario_id = auth.uid()
    $fn$
    $q$, t);
  execute format('revoke all on function public.evento_lotado(%1$s), public.estou_na_lista(%1$s), public.entrar_lista_espera(%1$s), public.sair_lista_espera(%1$s) from public, anon', t);
  execute format('grant execute on function public.evento_lotado(%1$s), public.estou_na_lista(%1$s), public.entrar_lista_espera(%1$s), public.sair_lista_espera(%1$s) to authenticated', t);
end $$;
alter table public.lista_espera enable row level security;
alter table public.vagas_avisos enable row level security;
drop policy if exists le_propria on public.lista_espera;
create policy le_propria on public.lista_espera for select to authenticated using (usuario_id = auth.uid() or public.eh_admin());
-- (sem política em vagas_avisos: só o servidor lê e escreve)

-- Quando alguém desmarca e abre vaga, quem estava na lista é avisado (e sai da lista).
create or replace function public.avisar_vaga()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  begin
    if tg_op = 'UPDATE' and not (old.status in ('confirmado', 'presente') and new.status not in ('confirmado', 'presente')) then return new; end if;
    if tg_op = 'DELETE' and old.status not in ('confirmado', 'presente') then return old; end if;
    if not public.evento_lotado(old.evento_id) then
      with ids as (
        delete from lista_espera l where l.evento_id = old.evento_id and l.usuario_id <> old.usuario_id returning l.usuario_id
      )
      insert into vagas_avisos (evento_id, usuario_id) select old.evento_id, usuario_id from ids;
    end if;
  exception when others then
    null; -- o aviso nunca pode impedir a pessoa de desmarcar
  end;
  return coalesce(new, old);
end $$;
drop trigger if exists trg_avisar_vaga on public.confirmacoes;
create trigger trg_avisar_vaga after update or delete on public.confirmacoes
  for each row execute function public.avisar_vaga();

-- Quem confirma presença sai da lista de espera.
create or replace function public.limpar_espera()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status in ('confirmado', 'presente') then delete from lista_espera where evento_id = new.evento_id and usuario_id = new.usuario_id; end if;
  return new;
end $$;
drop trigger if exists trg_limpar_espera on public.confirmacoes;
create trigger trg_limpar_espera after insert or update on public.confirmacoes
  for each row execute function public.limpar_espera();
