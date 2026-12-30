-- =====================================================================
-- Panthu · Central de notificações (o sino): avisos, vaga aberta, novo evento na cidade,
-- "como foi o evento?" e (para administradores) novos cadastros.
-- As mensagens novas do chat aparecem no sino pelo contador que já existe.
-- Rode UMA vez no Supabase: SQL Editor → New query → colar → Run. Pode rodar de novo sem problema.
-- Rode DEPOIS de etapa2.sql e etapa3.sql.
-- =====================================================================
create table if not exists public.notificacoes (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null references public.perfis(id) on delete cascade,
  tipo text not null default 'aviso',
  titulo text not null,
  texto text not null default '',
  url text not null default '/app',
  lida boolean not null default false,
  criado_em timestamptz not null default now()
);
create index if not exists notificacoes_usuario_idx on public.notificacoes (usuario_id, criado_em desc);
alter table public.notificacoes enable row level security;
drop policy if exists nt_ver on public.notificacoes;
create policy nt_ver on public.notificacoes for select to authenticated using (usuario_id = auth.uid());
-- (marcar como lida: só pelas funções abaixo)

create or replace function public.notif_marcar(p_id uuid)
returns void language sql security definer set search_path = public as $$
  update notificacoes set lida = true where id = p_id and usuario_id = auth.uid()
$$;
create or replace function public.notif_marcar_todas()
returns void language sql security definer set search_path = public as $$
  update notificacoes set lida = true where usuario_id = auth.uid() and not lida
$$;
revoke all on function public.notif_marcar(uuid), public.notif_marcar_todas() from public, anon;
grant execute on function public.notif_marcar(uuid), public.notif_marcar_todas() to authenticated;

-- Texto sem acento e em minúsculas (para comparar cidades).
create or replace function public.norm_txt(t text)
returns text language sql immutable as $$
  select lower(btrim(translate(coalesce(t, ''), 'áàâãäéèêëíìîïóòôõöúùûüçñÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇÑ', 'aaaaaeeeeiiiiooooouuuucnaaaaaeeeeiiiiooooouuuucn')))
$$;

-- 1) Abriu uma vaga (vem da lista de espera)
create or replace function public.notif_vaga() returns trigger language plpgsql security definer set search_path = public as $$
begin
  begin
    insert into notificacoes (usuario_id, tipo, titulo, texto, url)
    select new.usuario_id, 'vaga', 'Abriu uma vaga! 🎉', coalesce(e.nome, 'O evento') || ' tem uma vaga. Confirme sua presença antes que acabe.', '/app/evento/' || new.evento_id::text
    from eventos e where e.id = new.evento_id;
  exception when others then null; end;
  return new;
end $$;
drop trigger if exists trg_notif_vaga on public.vagas_avisos;
create trigger trg_notif_vaga after insert on public.vagas_avisos for each row execute function public.notif_vaga();

-- 2) Avisos simples (ex.: "Como foi o evento?")
create or replace function public.notif_aviso_push() returns trigger language plpgsql security definer set search_path = public as $$
begin
  begin
    insert into notificacoes (usuario_id, tipo, titulo, texto, url) values (new.usuario_id, 'aviso', new.titulo, new.texto, new.url);
  exception when others then null; end;
  return new;
end $$;
drop trigger if exists trg_notif_aviso_push on public.avisos_push;
create trigger trg_notif_aviso_push after insert on public.avisos_push for each row execute function public.notif_aviso_push();

-- 3) Novo evento na cidade da pessoa (ou ligado a um interesse dela)
create or replace function public.notif_evento() returns trigger language plpgsql security definer set search_path = public as $$
declare ender text; base text;
begin
  begin
    select norm_txt(s.endereco) into ender from estabelecimentos s where s.id = new.estabelecimento_id;
    base := norm_txt(coalesce(new.nome, '') || ' ' || coalesce(new.categoria, '') || ' ' || coalesce(new.descricao, ''));
    insert into notificacoes (usuario_id, tipo, titulo, texto, url)
    select p.id, 'evento',
      case when char_length(norm_txt(p.cidade)) >= 3 and coalesce(ender, '') like '%' || norm_txt(p.cidade) || '%' then 'Novo evento na sua cidade' else 'Novo encontro para você' end,
      'Confira: ' || coalesce(new.nome, 'novo encontro'), '/app/evento/' || new.id::text
    from perfis p left join push_prefs f on f.usuario_id = p.id
    where p.ativo and not p.bloqueado
      and (
        (char_length(norm_txt(p.cidade)) >= 3 and coalesce(ender, '') like '%' || norm_txt(p.cidade) || '%' and coalesce(f.eventos_regiao, true))
        or (coalesce(f.eventos_interesse, true) and exists (select 1 from unnest(coalesce(p.interesses, '{}'::text[])) i where char_length(i) >= 3 and base like '%' || norm_txt(i) || '%'))
      );
  exception when others then null; end;
  return new;
end $$;
drop trigger if exists trg_notif_evento on public.eventos;
create trigger trg_notif_evento after insert on public.eventos for each row execute function public.notif_evento();

-- 4) Para administradores: alguém novo se cadastrou
create or replace function public.notif_cadastro() returns trigger language plpgsql security definer set search_path = public as $$
begin
  begin
    insert into notificacoes (usuario_id, tipo, titulo, texto, url)
    select a.id, 'cadastro', 'Novo cadastro 🆕', coalesce(nullif(new.nome, ''), 'Alguém') || ' acabou de entrar no Panthu.', '/admin/usuarios/' || new.id::text
    from perfis a where a.papel = 'admin' and a.id <> new.id;
  exception when others then null; end;
  return new;
end $$;
drop trigger if exists trg_notif_cadastro on public.perfis;
create trigger trg_notif_cadastro after insert on public.perfis for each row execute function public.notif_cadastro();

-- Tempo real (o sino atualiza na hora)
do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'notificacoes') then
    alter publication supabase_realtime add table public.notificacoes;
  end if;
exception when others then null; end $$;
