-- Panthu · Etapa 3 · ligar o envio automático do resumo mensal (rode DEPOIS do etapa3.sql e de publicar a função resumo-mensal).
-- 1) Troque SEU-PROJETO pelo código do projeto (aparece na URL do Supabase e em Project Settings → General → Reference ID).
-- 2) Troque O-SEGREDO pelo MESMO valor do segredo WEBHOOK_SECRET usado na função enviar-push.
-- 3) Clique em Run.
update public.adm_config set valor = 'https://SEU-PROJETO.supabase.co/functions/v1/resumo-mensal' where chave = 'resumo_url';
update public.adm_config set valor = 'O-SEGREDO' where chave = 'resumo_secret';
