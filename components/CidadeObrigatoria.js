'use client';
import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { criarCliente } from '@/lib/supabase/client';

// Para quem já está no Panthu mas ainda não disse a cidade: é obrigatória, porque é por ela que avisamos dos eventos.
export default function CidadeObrigatoria({ perfil }) {
  const router = useRouter();
  const sb = useRef(null);
  const [cidade, setCidade] = useState('');
  const [msg, setMsg] = useState(null);
  const [c, setC] = useState(false);
  async function salvar(e) {
    e.preventDefault(); setMsg(null);
    if (cidade.trim().length < 2) { setMsg('Informe a cidade onde você mora.'); return; }
    setC(true);
    const { error } = await (sb.current ||= criarCliente()).from('perfis').update({ cidade: cidade.trim() }).eq('id', perfil.id);
    if (error) { setMsg('Não foi possível salvar agora. Tente de novo.'); setC(false); return; }
    router.replace('/app'); router.refresh();
  }
  return (
    <form onSubmit={salvar} className="card">
      <h1 style={{ fontSize: 26 }}>Em que cidade você mora?</h1>
      <p style={{ color: 'var(--suave)' }}>Precisamos da sua cidade para avisar dos eventos perto de você. Você pode mudar depois no seu perfil.</p>
      <div className="campo"><label htmlFor="cid">Cidade</label><input id="cid" required minLength={2} maxLength={80} value={cidade} onChange={(e) => setCidade(e.target.value)} placeholder="Ex.: Campinas" autoComplete="address-level2" /></div>
      {msg && <div className="msg erro" role="status">{msg}</div>}
      <button className="btn ouro" style={{ width: '100%' }} disabled={c}>{c ? 'Salvando…' : 'Continuar'}</button>
    </form>
  );
}
