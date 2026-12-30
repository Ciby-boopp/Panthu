import { criarServidor } from '@/lib/supabase/server';
import MensagensAuto from '@/components/admin/MensagensAuto';
export const dynamic = 'force-dynamic';
export const metadata = { title: 'Mensagens automáticas' };
export default async function Page() {
  const sb = await criarServidor();
  const { data: cfg, error } = await sb.from('adm_config').select('chave, valor').in('chave', ['fundadora_id', 'boas_vindas_texto', 'papear_ativo', 'papear_texto', 'pos_evento_ativo', 'pos_evento_horas', 'resumo_ativo', 'resumo_email']);
  const { data: admins } = await sb.rpc('admins_para_fundadora');
  const c = Object.fromEntries((cfg || []).map((x) => [x.chave, x.valor]));
  return (<>
    <h1 style={{ fontSize: 30 }}>Mensagens automáticas</h1>
    <p style={{ color: 'var(--suave)' }}>Mensagens que o Panthu envia sozinho. Aqui você liga, desliga e edita cada uma.</p>
    {error || !cfg?.some((x) => x.chave === 'papear_texto')
      ? <p className="msg erro">Rode o arquivo <b>supabase/etapa2.sql e supabase/etapa3.sql</b> no Supabase (SQL Editor) e recarregue.</p>
      : <MensagensAuto inicial={{ fundadora_id: c.fundadora_id || '', boas_vindas_texto: c.boas_vindas_texto || '', papear_ativo: c.papear_ativo ?? '1', papear_texto: c.papear_texto || '', pos_evento_ativo: c.pos_evento_ativo ?? '1', pos_evento_horas: c.pos_evento_horas || '3', resumo_ativo: c.resumo_ativo ?? '1', resumo_email: c.resumo_email || '' }} admins={admins || []} />}
  </>);
}
