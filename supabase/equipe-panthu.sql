-- Panthu · Mensagens automáticas passam a vir da "Equipe Panthu" (e não da Fundadora).
-- Rode UMA vez no Supabase: SQL Editor → New query → colar → Run. Pode rodar de novo sem problema.
--
-- COMO FUNCIONA: as mensagens saem da conta cujo NOME é exatamente "Equipe Panthu".
-- Se essa conta ainda não existir, usam o administrador mais antigo (aparece o nome dele).
-- PASSO A PASSO para criar a conta da equipe:
--   1) No app, crie uma conta nova com um e-mail da equipe (ex.: equipe@seudominio.com) e o nome "Equipe Panthu".
--   2) Depois rode no SQL Editor (trocando o e-mail pelo que você usou):
--        update public.perfis set nome = 'Equipe Panthu', papel = 'admin' where email = 'equipe@seudominio.com';
--   Pronto: boas-vindas e "Hora de papear" passam a aparecer como Equipe Panthu.

create or replace function public.fundadora_id()
returns uuid language plpgsql stable security definer set search_path = public as $$
declare r uuid;
begin
  select id into r from perfis where lower(btrim(nome)) = 'equipe panthu' order by criado_em asc limit 1;
  if r is not null then return r; end if;
  select id into r from perfis where papel = 'admin' order by criado_em asc limit 1;
  return r;
end $$;
revoke all on function public.fundadora_id() from public, anon, authenticated;

-- Atualiza o texto padrão antigo (só se você ainda não tinha mudado o texto).
update public.adm_config
set valor = E'Olá, {nome}! Seja muito bem-vinda(o) ao Panthu 💚\nSomos a Equipe Panthu e ficamos felizes em ter você aqui. Sinta-se à vontade para conhecer pessoas, fazer novas amizades, jogar e participar dos encontros.\nSe precisar de qualquer ajuda, é só responder esta mensagem.',
    atualizado_em = now()
where chave = 'boas_vindas_texto' and valor like 'Olá, {nome}! Seja muito bem-vinda(o) ao Panthu%Eu sou a fundadora%';
