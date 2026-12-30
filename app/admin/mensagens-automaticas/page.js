import { criarServidor } from '@/lib/supabase/server';
import MensagensAuto from '@/components/admin/MensagensAuto';
export const dynamic = 'force-dynamic';
export const metadata = { title: 'Mensagens automáticas' };
export default async function Page() {
  const sb = await criarServidor();
  const { data: cfg, error } = await sb.from('adm_config').select('chave, valor').in('chave', ['fundadora_id', 'boas_vindas_texto']);
  const { data: admins } = await sb.rpc('admins_para_fundadora');
  const c = Object.fromEntries((cfg || []).map((x) => [x.chave, x.valor]));
  return (<>
    <h1 style={{ fontSize: 30 }}>Mensagens automáticas</h1>
    <p style={{ color: 'var(--suave)' }}>Mensagens que o Panthu envia sozinho. Por enquanto: a boas-vindas da Fundadora para quem acabou de se cadastrar.</p>
    {error || !cfg?.some((x) => x.chave === 'boas_vindas_texto')
      ? <p className="msg erro">Rode o arquivo <b>supabase/etapa2.sql</b> no Supabase (SQL Editor) e recarregue.</p>
      : <MensagensAuto inicial={{ fundadora_id: c.fundadora_id || '', boas_vindas_texto: c.boas_vindas_texto || '' }} admins={admins || []} />}
  </>);
}
