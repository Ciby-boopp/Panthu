-- Panthu · "Equipe Panthu" como perfil do próprio sistema (ninguém precisa criar conta).
-- Rode no Supabase: SQL Editor → New query → colar tudo → Run. Pode rodar de novo sem problema.
-- Rode DEPOIS de etapa2.sql, etapa3.sql e notificacoes.sql (se rodar etapa2.sql de novo, rode este em seguida).
--
-- O perfil não tem senha e o acesso fica bloqueado: não dá para entrar com ele.
-- Só as NOVAS mensagens saem dele. As já enviadas continuam como estão.
-- As respostas das pessoas chegam para os administradores em ADM → Conversas da Equipe Panthu.

create or replace function public.equipe_panthu_id()
returns uuid language sql immutable as $$ select '00000000-0000-4000-a000-000000007a11'::uuid $$;

-- Administradores não recebem aviso de "novo cadastro" por causa do perfil do sistema.
create or replace function public.notif_cadastro() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.id = public.equipe_panthu_id() then return new; end if;
  begin
    insert into notificacoes (usuario_id, tipo, titulo, texto, url)
    select a.id, 'cadastro', 'Novo cadastro 🆕', coalesce(nullif(new.nome, ''), 'Alguém') || ' acabou de entrar no Panthu.', '/admin/usuarios/' || new.id::text
    from perfis a where a.papel = 'admin' and a.id <> new.id;
  exception when others then null; end;
  return new;
end $$;

insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, banned_until,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
values ('00000000-0000-0000-0000-000000000000', public.equipe_panthu_id(), 'authenticated', 'authenticated',
  'equipe@sistema.panthu.invalid', '', now(), 'infinity',
  '{"provider":"email","providers":["email"]}', '{"nome":"Equipe Panthu"}', now(), now(), '', '', '', '')
on conflict (id) do nothing;

-- O perfil pode já ter sido criado pelo gatilho de cadastro; aqui ele é completado.
insert into public.perfis (id, nome, email)
values (public.equipe_panthu_id(), 'Equipe Panthu', 'equipe@sistema.panthu.invalid')
on conflict (id) do nothing;
update public.perfis set nome = 'Equipe Panthu', foto_url = '/icone-192.png', onboarding_em = coalesce(onboarding_em, now())
where id = public.equipe_panthu_id();

-- Boas-vindas e "Hora de papear" saem sempre da Equipe Panthu, nunca de um administrador.
create or replace function public.fundadora_id()
returns uuid language sql stable security definer set search_path = public as $$
  select id from perfis where id = public.equipe_panthu_id()
$$;
revoke all on function public.fundadora_id() from public, anon, authenticated;

-- Quando alguém responde a Equipe Panthu, os administradores são avisados (sino e push).
create or replace function public.equipe_resposta_aviso()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.autor_id = public.equipe_panthu_id() then return new; end if;
  begin
    if exists (select 1 from chat_salas s join chat_membros m on m.sala_id = s.id
               where s.id = new.sala_id and s.tipo = 'privada' and m.usuario_id = public.equipe_panthu_id()) then
      insert into avisos_push (usuario_id, titulo, texto, url, tag)
      select a.id, coalesce(nullif(p.nome, ''), 'Alguém') || ' · Equipe Panthu', left(new.texto, 90),
             '/admin/equipe?c=' || new.sala_id::text, 'equipe-' || new.sala_id::text
      from perfis a, perfis p where a.papel = 'admin' and p.id = new.autor_id;
    end if;
  exception when others then null; -- o aviso nunca pode impedir o envio da mensagem
  end;
  return new;
end $$;
drop trigger if exists trg_equipe_resposta on public.mensagens;
create trigger trg_equipe_resposta after insert on public.mensagens
  for each row execute function public.equipe_resposta_aviso();

-- Conversas em que alguém respondeu a Equipe Panthu (só administradores).
create or replace function public.equipe_conversas()
returns table (sala_id uuid, nome text, ultima text, criado_em timestamptz, aguardando boolean)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
begin
  if not public.eh_admin() then raise exception 'Não permitido'; end if;
  return query
    select s.id, p.nome::text, u.texto::text, u.criado_em::timestamptz, u.autor_id <> public.equipe_panthu_id()
    from chat_salas s
    join chat_membros e on e.sala_id = s.id and e.usuario_id = public.equipe_panthu_id()
    join chat_membros o on o.sala_id = s.id and o.usuario_id <> public.equipe_panthu_id()
    join perfis p on p.id = o.usuario_id
    join lateral (select m.texto, m.criado_em, m.autor_id from mensagens m where m.sala_id = s.id order by m.criado_em desc limit 1) u on true
    where s.tipo = 'privada'
      and exists (select 1 from mensagens r where r.sala_id = s.id and r.autor_id = o.usuario_id)
    order by u.criado_em desc
    limit 200;
end $$;

create or replace function public.equipe_mensagens(p_sala uuid)
returns table (id text, da_equipe boolean, texto text, criado_em timestamptz)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
begin
  if not public.eh_admin() then raise exception 'Não permitido'; end if;
  if not exists (select 1 from chat_membros c where c.sala_id = p_sala and c.usuario_id = public.equipe_panthu_id()) then return; end if;
  return query
    select x.id::text, x.autor_id = public.equipe_panthu_id(), x.texto::text, x.criado_em::timestamptz
    from (select * from mensagens m where m.sala_id = p_sala order by m.criado_em desc limit 100) x
    order by x.criado_em;
end $$;

create or replace function public.equipe_responder(p_sala uuid, p_texto text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.eh_admin() then raise exception 'Não permitido'; end if;
  if char_length(btrim(coalesce(p_texto, ''))) not between 1 and 1000 then raise exception 'Mensagem inválida'; end if;
  if not exists (select 1 from chat_salas s join chat_membros c on c.sala_id = s.id
                 where s.id = p_sala and s.tipo = 'privada' and c.usuario_id = public.equipe_panthu_id()) then
    raise exception 'Conversa inválida';
  end if;
  insert into mensagens (sala_id, autor_id, texto) values (p_sala, public.equipe_panthu_id(), btrim(p_texto));
end $$;

revoke all on function public.equipe_conversas(), public.equipe_mensagens(uuid), public.equipe_responder(uuid, text) from public, anon;
grant execute on function public.equipe_conversas(), public.equipe_mensagens(uuid), public.equipe_responder(uuid, text) to authenticated;
