-- =====================================================================
-- Panthu · Etapa 3: mensagens automáticas (19:30, pós-evento) e resumo mensal
-- Rode UMA vez no Supabase: SQL Editor → New query → colar tudo → Run.
-- Pode rodar de novo sem problema. Antes: Database → Extensions → ative "pg_cron" e "pg_net".
-- =====================================================================

-- ===== 1. Configurações (editáveis no painel ADM → Mensagens automáticas) =====
insert into public.adm_config (chave, valor) values
  ('papear_ativo', '1'),
  ('papear_texto', 'Hora de papear! 💬 Como foi o dia hoje?'),
  ('pos_evento_ativo', '1'),
  ('pos_evento_horas', '3'),
  ('resumo_ativo', '1'),
  ('resumo_email', ''),
  ('resumo_ultimo', ''),
  ('resumo_url', ''),
  ('resumo_secret', '')
on conflict (chave) do nothing;

-- ===== 2. "Hora de papear" todo dia às 19:30 (horário de Brasília) na comunidade =====
create or replace function public.enviar_papear()
returns void language plpgsql security definer set search_path = public as $$
declare ativo text; txt text; sl uuid; f uuid;
begin
  select valor into ativo from adm_config where chave = 'papear_ativo';
  if coalesce(ativo, '1') <> '1' then return; end if;
  select valor into txt from adm_config where chave = 'papear_texto';
  txt := btrim(coalesce(txt, ''));
  if txt = '' then return; end if;
  select id into sl from chat_salas where tipo = 'geral' limit 1;
  f := public.fundadora_id();
  if sl is null or f is null then return; end if;
  -- não repete no mesmo dia (caso o agendador rode duas vezes)
  if exists (select 1 from mensagens m where m.sala_id = sl and m.autor_id = f and m.texto = txt
             and (m.criado_em at time zone 'America/Sao_Paulo')::date = (now() at time zone 'America/Sao_Paulo')::date) then return; end if;
  insert into mensagens (sala_id, autor_id, texto) values (sl, f, txt);
end $$;
revoke all on function public.enviar_papear() from public, anon, authenticated;

-- ===== 3. Depois do evento: pergunta se gostou e leva para a avaliação =====
-- Fila de notificações simples (a Edge Function enviar-push lê cada linha nova).
create table if not exists public.avisos_push (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null references public.perfis(id) on delete cascade,
  titulo text not null,
  texto text not null,
  url text not null default '/app',
  tag text,
  criado_em timestamptz not null default now()
);
alter table public.avisos_push enable row level security;
-- (sem política: só o servidor lê e escreve)

do $$
declare t text;
begin
  select format_type(atttypid, atttypmod) into t from pg_attribute where attrelid = 'public.eventos'::regclass and attname = 'id';
  execute format($q$
    create table if not exists public.pos_evento_avisos (
      evento_id %1$s not null references public.eventos(id) on delete cascade,
      usuario_id uuid not null references public.perfis(id) on delete cascade,
      criado_em timestamptz not null default now(),
      primary key (evento_id, usuario_id)
    )$q$, t);
end $$;
alter table public.pos_evento_avisos enable row level security;

create or replace function public.avisar_pos_evento()
returns void language plpgsql security definer set search_path = public as $$
declare ativo text; horas numeric;
begin
  select valor into ativo from adm_config where chave = 'pos_evento_ativo';
  if coalesce(ativo, '1') <> '1' then return; end if;
  select coalesce(nullif(valor, '')::numeric, 3) into horas from adm_config where chave = 'pos_evento_horas';
  horas := coalesce(horas, 3);
  with novos as (
    insert into pos_evento_avisos (evento_id, usuario_id)
    select c.evento_id, c.usuario_id
    from confirmacoes c join eventos e on e.id = c.evento_id
    where c.status in ('confirmado', 'presente')
      and e.inicio + make_interval(secs => (horas * 3600)::int) <= now()
      and e.inicio > now() - interval '7 days'
      and not exists (select 1 from avaliacoes a where a.evento_id = c.evento_id and a.usuario_id = c.usuario_id)
    on conflict do nothing
    returning evento_id, usuario_id
  )
  insert into avisos_push (usuario_id, titulo, texto, url, tag)
  select n.usuario_id, 'Como foi o evento? 💚', 'Você gostou de ' || coalesce(e.nome, 'o evento') || '? Conte como foi, sua opinião ajuda muito.',
         '/app/evento/' || n.evento_id::text || '#avaliar', 'pos-' || n.evento_id::text
  from novos n join eventos e on e.id = n.evento_id;
end $$;
revoke all on function public.avisar_pos_evento() from public, anon, authenticated;

-- Eventos que a pessoa foi, já passaram e ela ainda não avaliou (aparece como cartão no Início).
create or replace function public.eventos_para_avaliar()
returns table (evento_id text, nome text)
language sql stable security definer set search_path = public as $$
  select e.id::text, e.nome
  from confirmacoes c join eventos e on e.id = c.evento_id
  where c.usuario_id = auth.uid() and c.status in ('confirmado', 'presente')
    and e.inicio <= now() - interval '2 hours' and e.inicio > now() - interval '14 days'
    and not exists (select 1 from avaliacoes a where a.evento_id = e.id and a.usuario_id = auth.uid())
  order by e.inicio desc limit 3
$$;
revoke all on function public.eventos_para_avaliar() from public, anon;
grant execute on function public.eventos_para_avaliar() to authenticated;

-- ===== 4. Resumo do mês (números que vão por e-mail para o administrador) =====
create or replace function public.resumo_mensal_dados(p_ini date, p_fim date)
returns jsonb language plpgsql security definer set search_path = public as $$
declare a timestamptz := p_ini::timestamp at time zone 'America/Sao_Paulo';
        b timestamptz := p_fim::timestamp at time zone 'America/Sao_Paulo';
        r jsonb;
begin
  select jsonb_build_object(
    'periodo', jsonb_build_object('ini', p_ini, 'fim', p_fim),
    'total_usuarios', (select count(*) from perfis),
    'novos_total', (select count(*) from perfis where criado_em >= a and criado_em < b),
    'novos', coalesce((select jsonb_agg(x) from (select nome, cidade, criado_em from perfis where criado_em >= a and criado_em < b order by criado_em limit 60) x), '[]'::jsonb),
    'novos_por_cidade', coalesce((select jsonb_agg(x) from (select coalesce(nullif(btrim(cidade), ''), 'não informada') cidade, count(*) qtd from perfis where criado_em >= a and criado_em < b group by 1 order by 2 desc limit 10) x), '[]'::jsonb),
    'partidas_total', (select count(*) from jogos_partidas where criado_em >= a and criado_em < b),
    'jogos', coalesce((select jsonb_agg(x) from (select jogo, count(*) partidas, count(distinct usuario_id) jogadores from jogos_partidas where criado_em >= a and criado_em < b group by jogo order by 2 desc) x), '[]'::jsonb),
    'grupos', coalesce((select jsonb_agg(x) from (
        select g.nome, count(m.id) mensagens,
               (select count(*) from grupos_membros gm where gm.grupo_id = g.id and gm.entrou_em >= a and gm.entrou_em < b) novos_membros
        from grupos_tema g left join grupos_msgs m on m.grupo_id = g.id and m.criado_em >= a and m.criado_em < b
        group by g.id, g.nome order by 2 desc, 3 desc limit 8) x), '[]'::jsonb),
    'mensagens_comunidade', (select count(*) from mensagens m join chat_salas s on s.id = m.sala_id where s.tipo = 'geral' and m.criado_em >= a and m.criado_em < b),
    'mensagens_total', (select count(*) from mensagens where criado_em >= a and criado_em < b),
    'eventos_realizados', (select count(*) from eventos where inicio >= a and inicio < b),
    'confirmacoes', (select count(*) from confirmacoes c join eventos e on e.id = c.evento_id where e.inicio >= a and e.inicio < b and c.status in ('confirmado', 'presente')),
    'avaliacao_media', (select round(avg(v.nota_geral)::numeric, 1) from avaliacoes v join eventos e on e.id = v.evento_id where e.inicio >= a and e.inicio < b),
    'mais_ativos', coalesce((select jsonb_agg(x) from (
        select p.nome, p.cidade, s.msgs, s.partidas, s.eventos, (s.msgs + s.partidas * 2 + s.eventos * 3) pontos
        from (
          select u.id,
            (select count(*) from mensagens m where m.autor_id = u.id and m.criado_em >= a and m.criado_em < b)
            + (select count(*) from grupos_msgs g where g.autor_id = u.id and g.criado_em >= a and g.criado_em < b) msgs,
            (select count(*) from jogos_partidas j where j.usuario_id = u.id and j.criado_em >= a and j.criado_em < b) partidas,
            (select count(*) from confirmacoes c join eventos e on e.id = c.evento_id where c.usuario_id = u.id and e.inicio >= a and e.inicio < b and c.status in ('confirmado', 'presente')) eventos
          from perfis u
        ) s join perfis p on p.id = s.id
        where (s.msgs + s.partidas + s.eventos) > 0
        order by pontos desc limit 10) x), '[]'::jsonb)
  ) into r;
  return r;
end $$;
revoke all on function public.resumo_mensal_dados(date, date) from public, anon, authenticated;
grant execute on function public.resumo_mensal_dados(date, date) to service_role;

-- ===== 5. Agendamentos (pg_cron). Horários em UTC: Brasília = UTC-3 =====
do $$
begin
  perform cron.schedule('panthu_papear', '30 22 * * *', 'select public.enviar_papear()');            -- 19:30 todo dia
  perform cron.schedule('panthu_pos_evento', '*/15 * * * *', 'select public.avisar_pos_evento()');  -- a cada 15 min
  perform cron.schedule('panthu_resumo_mensal', '0 11 1 * *', 'select public.disparar_resumo_mensal()'); -- dia 1, 08:00
exception when others then
  raise notice 'pg_cron não está ativo. Ative em Database → Extensions → pg_cron e rode este arquivo de novo. (%)', sqlerrm;
end $$;

-- Chama a Edge Function "resumo-mensal" (endereço e senha ficam em adm_config; veja o passo a passo).
create or replace function public.disparar_resumo_mensal()
returns void language plpgsql security definer set search_path = public as $$
declare u text; s text;
begin
  select valor into u from adm_config where chave = 'resumo_url';
  select valor into s from adm_config where chave = 'resumo_secret';
  if coalesce(u, '') = '' or coalesce(s, '') = '' then return; end if;
  perform net.http_post(url := u, headers := jsonb_build_object('Content-Type', 'application/json', 'x-webhook-secret', s), body := '{}'::jsonb);
end $$;
revoke all on function public.disparar_resumo_mensal() from public, anon, authenticated;
