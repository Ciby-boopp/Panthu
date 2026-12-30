-- Panthu · Administrador conversa direto com qualquer pessoa (sem a pessoa precisar aceitar).
-- Rode UMA vez no Supabase: SQL Editor → New query → colar → Run. Pode rodar de novo sem problema.
create or replace function public.admin_conversar(p_usuario uuid)
returns uuid language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not public.eh_admin() then raise exception 'Não permitido'; end if;
  if p_usuario is null or p_usuario = auth.uid() then raise exception 'Pessoa inválida'; end if;
  if not exists (select 1 from perfis where id = p_usuario) then raise exception 'Pessoa não encontrada'; end if;
  return public.criar_sala_privada(auth.uid(), p_usuario);
end $$;
revoke all on function public.admin_conversar(uuid) from public, anon;
grant execute on function public.admin_conversar(uuid) to authenticated;
