// Edge Function "resumo-mensal": monta o resumo do mês anterior e envia por e-mail ao administrador (via Brevo).
// Chamada automaticamente no dia 01 pelo agendador (header x-webhook-secret) ou pelo botão "Enviar resumo agora" do painel ADM (login de administrador).
// Segredos (Edge Functions → Secrets): WEBHOOK_SECRET (o mesmo do enviar-push), BREVO_API_KEY, BREVO_SENDER (e-mail remetente já validado na Brevo).
import { createClient } from 'npm:@supabase/supabase-js@2';

const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-webhook-secret' };
const resp = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const NOMES_JOGO: Record<string, string> = { xadrez: 'Xadrez', truco: 'Truco', memoria: 'Memória', paciencia: 'Paciência', cacapalavras: 'Caça-palavras', blackjack: 'Blackjack' };
const dois = (n: number) => String(n).padStart(2, '0');

function linhas(itens: string[]) { return itens.length ? `<ul style="margin:6px 0 0;padding-left:20px">${itens.map((i) => `<li>${i}</li>`).join('')}</ul>` : '<p style="margin:6px 0 0;color:#777">Nada neste mês.</p>'; }
const bloco = (t: string, corpo: string) => `<h3 style="margin:22px 0 4px;color:#14352b">${t}</h3>${corpo}`;

function montar(d: any, mes: string) {
  const n = (x: unknown) => Number(x || 0).toLocaleString('pt-BR');
  const novos = (d.novos || []).map((p: any) => `${esc(p.nome || 'Sem nome')}${p.cidade ? ` <span style="color:#777">· ${esc(p.cidade)}</span>` : ''}`);
  const cidades = (d.novos_por_cidade || []).map((c: any) => `${esc(c.cidade)}: <b>${n(c.qtd)}</b>`);
  const jogos = (d.jogos || []).map((j: any) => `${esc(NOMES_JOGO[j.jogo] || j.jogo)}: <b>${n(j.partidas)}</b> partidas (${n(j.jogadores)} jogadores)`);
  const grupos = (d.grupos || []).filter((g: any) => g.mensagens > 0 || g.novos_membros > 0).map((g: any) => `${esc(g.nome)}: <b>${n(g.mensagens)}</b> mensagens, ${n(g.novos_membros)} entradas`);
  const ativos = (d.mais_ativos || []).map((p: any, i: number) => `${i + 1}. <b>${esc(p.nome)}</b>${p.cidade ? ` <span style="color:#777">(${esc(p.cidade)})</span>` : ''} — ${n(p.msgs)} mensagens, ${n(p.partidas)} partidas, ${n(p.eventos)} eventos`);
  return `<div style="font-family:Arial,sans-serif;max-width:620px;margin:auto;color:#222;line-height:1.5">
    <div style="background:#14352b;color:#fff;padding:18px 22px;border-radius:12px"><h2 style="margin:0">Resumo do Panthu · ${esc(mes)}</h2><small style="color:#e6c767">Gerado automaticamente</small></div>
    <p style="font-size:16px">Total de pessoas no Panthu hoje: <b>${n(d.total_usuarios)}</b>.</p>
    ${bloco(`Quem entrou (${n(d.novos_total)} pessoas)`, linhas(novos) + (d.novos_total > (d.novos || []).length ? `<p style="color:#777">…e mais ${n(d.novos_total - (d.novos || []).length)}.</p>` : ''))}
    ${bloco('Novos por cidade', linhas(cidades))}
    ${bloco(`Jogos (${n(d.partidas_total)} partidas)`, linhas(jogos))}
    ${bloco('Grupos mais movimentados', linhas(grupos))}
    ${bloco('Conversas', `<p style="margin:6px 0 0">Mensagens no mês: <b>${n(d.mensagens_total)}</b> (na comunidade: ${n(d.mensagens_comunidade)}).</p>`)}
    ${bloco('Eventos', `<p style="margin:6px 0 0">Eventos realizados: <b>${n(d.eventos_realizados)}</b> · Presenças confirmadas: <b>${n(d.confirmacoes)}</b> · Nota média: <b>${d.avaliacao_media ?? '—'}</b></p>`)}
    ${bloco('Quem mais interagiu', linhas(ativos))}
    <p style="margin-top:26px;color:#777;font-size:12px">Para trocar o e-mail ou parar de receber: Painel ADM → Mensagens automáticas.</p></div>`;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  // Quem chama: o agendador (segredo) ou um administrador logado (botão de teste).
  let manual = false;
  if (req.headers.get('x-webhook-secret') && req.headers.get('x-webhook-secret') === Deno.env.get('WEBHOOK_SECRET')) manual = false;
  else {
    const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
    const { data: { user } } = await sb.auth.getUser(token);
    if (!user) return resp({ erro: 'negado' }, 401);
    const { data: p } = await sb.from('perfis').select('papel').eq('id', user.id).maybeSingle();
    if (p?.papel !== 'admin') return resp({ erro: 'negado' }, 403);
    manual = true;
  }

  const { data: cfg } = await sb.from('adm_config').select('chave, valor').in('chave', ['resumo_ativo', 'resumo_email', 'resumo_ultimo']);
  const c = Object.fromEntries((cfg || []).map((x: any) => [x.chave, x.valor]));
  const email = String(c.resumo_email || '').trim();
  if (!email) return resp({ erro: 'Nenhum e-mail cadastrado para receber o resumo.' }, 400);
  if (!manual && c.resumo_ativo !== '1') return resp({ ok: true, pulou: 'desligado' });

  // Mês anterior, no horário de Brasília.
  const br = new Date(Date.now() - 3 * 3600 * 1000);
  let ano = br.getUTCFullYear(), mes0 = br.getUTCMonth() - 1;
  if (mes0 < 0) { mes0 = 11; ano -= 1; }
  const ym = `${ano}-${dois(mes0 + 1)}`;
  if (!manual && c.resumo_ultimo === ym) return resp({ ok: true, pulou: 'já enviado' });
  const ini = `${ym}-01`;
  const proxAno = mes0 === 11 ? ano + 1 : ano, proxMes = mes0 === 11 ? 1 : mes0 + 2;
  const fim = `${proxAno}-${dois(proxMes)}-01`;

  const { data: dados, error } = await sb.rpc('resumo_mensal_dados', { p_ini: ini, p_fim: fim });
  if (error || !dados) return resp({ erro: 'Não consegui montar os números. Rode o arquivo etapa3.sql no Supabase.', detalhe: error?.message }, 500);

  const nomeMes = `${MESES[mes0]} de ${ano}`;
  const r = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'api-key': Deno.env.get('BREVO_API_KEY') || '', 'Content-Type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({
      sender: { name: 'Panthu', email: Deno.env.get('BREVO_SENDER') },
      to: [{ email }],
      subject: `Resumo do Panthu — ${nomeMes}`,
      htmlContent: montar(dados, nomeMes),
    }),
  });
  if (!r.ok) return resp({ erro: 'A Brevo recusou o envio. Confira BREVO_API_KEY e BREVO_SENDER.', detalhe: (await r.text()).slice(0, 300) }, 502);
  if (!manual) await sb.from('adm_config').update({ valor: ym, atualizado_em: new Date().toISOString() }).eq('chave', 'resumo_ultimo');
  return resp({ ok: true, enviado_para: email, mes: ym });
});
