-- =====================================================================
-- Panthu · Conversas ocultas (só no SEU lado): a conversa some da sua lista, dos avisos e das notificações
-- e só aparece quando você digita a sua senha secreta na busca de conversas.
-- A outra pessoa continua vendo a conversa normalmente.
-- Rode UMA vez no Supabase: SQL Editor → New query → colar → Run. Pode rodar de novo sem problema.
-- =====================================================================
create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

create table if not exists public.pin_oculto (
  usuario_id uuid primary key references public.perfis(id) on delete cascade,
  hash text not null,
  falhas int not null default 0,
  bloqueado_ate timestamptz
);
create table if not exists public.conversas_ocultas (
  usuario_id uuid not null references public.perfis(id) on delete cascade,
  sala_id uuid not null,
  criado_em timestamptz not null default now(),
  primary key (usuario_id, sala_id)
);
alter table public.pin_oculto enable row level security;
alter table public.conversas_ocultas enable row level security;
-- (sem políticas: tudo passa pelas funções abaixo; o servidor de notificações lê pela chave de serviço)

create or replace function public.oculta_tem_senha()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from pin_oculto where usuario_id = auth.uid())
$$;

create or replace function public.oculta_definir_senha(p_senha text)
returns boolean language plpgsql security definer set search_path = public, extensions as $$
begin
  if auth.uid() is null or not usuario_liberado() then raise exception 'Não permitido'; end if;
  if char_length(coalesce(p_senha, '')) < 4 then raise exception 'A senha precisa ter pelo menos 4 caracteres'; end if;
  if exists (select 1 from pin_oculto where usuario_id = auth.uid()) then return false; end if;
  insert into pin_oculto (usuario_id, hash) values (auth.uid(), crypt(p_senha, gen_salt('bf')));
  return true;
end $$;

-- Confere a senha (5 erros seguidos bloqueiam por 5 minutos).
create or replace function public.oculta_conferir(p_senha text)
returns boolean language plpgsql security definer set search_path = public, extensions as $$
declare r pin_oculto;
begin
  select * into r from pin_oculto where usuario_id = auth.uid();
  if not found then return false; end if;
  if r.bloqueado_ate is not null and r.bloqueado_ate > now() then return false; end if;
  if r.hash = crypt(coalesce(p_senha, ''), r.hash) then
    update pin_oculto set falhas = 0, bloqueado_ate = null where usuario_id = auth.uid();
    return true;
  end if;
  update pin_oculto set falhas = case when falhas >= 4 then 0 else falhas + 1 end,
    bloqueado_ate = case when falhas >= 4 then now() + interval '5 minutes' else null end
  where usuario_id = auth.uid();
  return false;
end $$;
revoke all on function public.oculta_conferir(text) from public, anon, authenticated;

create or replace function public.oculta_ids()
returns setof uuid language sql stable security definer set search_path = public as $$
  select sala_id from conversas_ocultas where usuario_id = auth.uid()
$$;

create or replace function public.sala_oculta(p_sala uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from conversas_ocultas where usuario_id = auth.uid() and sala_id = p_sala)
$$;

-- Esconde uma conversa privada sua (precisa da senha).
create or replace function public.ocultar_conversa(p_sala uuid, p_senha text)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not usuario_liberado() then raise exception 'Não permitido'; end if;
  if not public.oculta_conferir(p_senha) then return false; end if;
  if not exists (select 1 from chat_salas s join chat_membros m on m.sala_id = s.id and m.usuario_id = auth.uid() where s.id = p_sala and s.tipo = 'privada') then
    raise exception 'Só conversas privadas podem ser ocultadas';
  end if;
  insert into conversas_ocultas (usuario_id, sala_id) values (auth.uid(), p_sala) on conflict do nothing;
  return true;
end $$;

create or replace function public.mostrar_conversa(p_sala uuid, p_senha text)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Não permitido'; end if;
  if not public.oculta_conferir(p_senha) then return false; end if;
  delete from conversas_ocultas where usuario_id = auth.uid() and sala_id = p_sala;
  return true;
end $$;

-- Digitou a senha na busca: devolve as suas conversas ocultas (vazio se a senha estiver errada).
create or replace function public.oculta_abrir(p_senha text)
returns table (sala_id uuid, titulo text)
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return; end if;
  if not public.oculta_conferir(p_senha) then return; end if;
  return query
    select o.sala_id, coalesce((select p.nome from chat_membros m join perfis p on p.id = m.usuario_id where m.sala_id = o.sala_id and m.usuario_id <> auth.uid() limit 1), 'Conversa')
    from conversas_ocultas o where o.usuario_id = auth.uid() order by o.criado_em desc;
end $$;

revoke all on function public.oculta_tem_senha(), public.oculta_definir_senha(text), public.oculta_ids(), public.sala_oculta(uuid),
  public.ocultar_conversa(uuid, text), public.mostrar_conversa(uuid, text), public.oculta_abrir(text) from public, anon;
grant execute on function public.oculta_tem_senha(), public.oculta_definir_senha(text), public.oculta_ids(), public.sala_oculta(uuid),
  public.ocultar_conversa(uuid, text), public.mostrar_conversa(uuid, text), public.oculta_abrir(text) to authenticated;
