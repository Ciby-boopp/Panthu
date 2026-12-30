'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { criarCliente } from '@/lib/supabase/client';

// Evento lotado: a pessoa pode pedir para ser avisada se alguém desmarcar.
export default function ListaEspera({ eventoId, naLista }) {
  const router = useRouter();
  const [dentro, setDentro] = useState(naLista);
  const [c, setC] = useState(false);
  const [msg, setMsg] = useState(null);
  async function mudar(entrar) {
    setC(true); setMsg(null);
    const { data, error } = await criarCliente().rpc(entrar ? 'entrar_lista_espera' : 'sair_lista_espera', { p_evento: eventoId });
    setC(false);
    if (error) return setMsg('Não foi possível agora. Tente de novo.');
    if (entrar && data === 'tem_vaga') { setMsg('Abriu uma vaga! Confirme sua presença agora.'); router.refresh(); return; }
    setDentro(entrar);
  }
  return (
    <div className="card" style={{ borderColor: 'var(--ouro, #D4A93A)' }}>
      <b>Evento lotado</b>
      {dentro
        ? <><p style={{ margin: '6px 0 10px' }}>✅ Você está na lista de espera. Se alguém desmarcar, avisamos por notificação.</p>
            <button className="btn o mini" disabled={c} onClick={() => mudar(false)}>Sair da lista de espera</button></>
        : <><p style={{ margin: '6px 0 10px' }}>Tem interesse em ser avisado se alguém desmarcar?</p>
            <button className="btn p mini" disabled={c} onClick={() => mudar(true)}>Sim, quero ser avisado</button></>}
      {msg && <div className="msg erro" role="status" style={{ marginTop: 8 }}>{msg}</div>}
    </div>
  );
}
