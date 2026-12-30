'use client';
import { useRef, useState } from 'react';
import { criarCliente } from '@/lib/supabase/client';

// Edita o texto e quem envia a mensagem de boas-vindas (guardado em adm_config).
export default function MensagensAuto({ inicial, admins }) {
  const sb = useRef(null);
  const [f, setF] = useState(inicial);
  const [msg, setMsg] = useState(null);
  const [c, setC] = useState(false);
  async function salvar(e) {
    e.preventDefault(); setMsg(null);
    if (f.boas_vindas_texto.trim().length < 5) return setMsg({ t: 'erro', m: 'Escreva a mensagem de boas-vindas.' });
    setC(true);
    const agora = new Date().toISOString();
    const { error } = await (sb.current ||= criarCliente()).from('adm_config').upsert([
      { chave: 'fundadora_id', valor: f.fundadora_id, atualizado_em: agora },
      { chave: 'boas_vindas_texto', valor: f.boas_vindas_texto.trim(), atualizado_em: agora },
    ], { onConflict: 'chave' });
    setC(false);
    setMsg(error ? { t: 'erro', m: 'Não foi possível salvar.' } : { t: 'ok', m: 'Salvo! Vale para os próximos cadastros.' });
  }
  return (
    <form className="card" onSubmit={salvar}>
      <h3>Boas-vindas da Fundadora</h3>
      <p style={{ color: 'var(--suave)' }}>Assim que alguém cria a conta, recebe esta mensagem numa conversa privada com a pessoa escolhida abaixo. Use <b>{'{nome}'}</b> onde quiser o primeiro nome de quem entrou.</p>
      <div className="campo"><label htmlFor="fund">Quem envia</label>
        <select id="fund" value={f.fundadora_id} onChange={(e) => setF({ ...f, fundadora_id: e.target.value })}>
          <option value="">O administrador mais antigo (automático)</option>
          {admins.map((a) => <option key={a.id} value={a.id}>{a.nome}</option>)}
        </select></div>
      <div className="campo"><label htmlFor="txt">Mensagem</label>
        <textarea id="txt" rows={8} maxLength={1500} value={f.boas_vindas_texto} onChange={(e) => setF({ ...f, boas_vindas_texto: e.target.value })} /></div>
      {msg && <div className={`msg ${msg.t}`} role="status">{msg.m}</div>}
      <button className="btn p" disabled={c}>{c ? 'Salvando…' : 'Salvar'}</button>
    </form>
  );
}
