'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { criarCliente } from '@/lib/supabase/client';
import { dataHora } from '@/lib/adm';

export default function ConversasEquipe({ inicial }) {
  const sb = useRef(null);
  const cli = () => (sb.current ||= criarCliente());
  const [lista, setLista] = useState(null);
  const [sala, setSala] = useState(inicial);
  const [msgs, setMsgs] = useState([]);
  const [texto, setTexto] = useState('');
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);

  const carregar = useCallback(async () => {
    const { data, error } = await cli().rpc('equipe_conversas');
    if (error) return setErro('Não foi possível carregar. Confira se o arquivo supabase/equipe-panthu.sql foi rodado.');
    setLista(data || []);
    if (!sala) return;
    const r = await cli().rpc('equipe_mensagens', { p_sala: sala });
    if (!r.error) setMsgs(r.data || []);
  }, [sala]);

  useEffect(() => {
    carregar();
    const t = setInterval(() => { if (!document.hidden) carregar(); }, 20000);
    return () => clearInterval(t);
  }, [carregar]);

  async function responder(e) {
    e.preventDefault();
    if (!texto.trim()) return;
    setEnviando(true); setErro('');
    const { error } = await cli().rpc('equipe_responder', { p_sala: sala, p_texto: texto });
    setEnviando(false);
    if (error) return setErro('Não foi possível enviar.');
    setTexto(''); carregar();
  }

  return (<>
    {erro && <p className="msg erro" role="status">{erro}</p>}
    {sala ? (
      <section className="card">
        <button type="button" className="btn o mini" onClick={() => { setSala(null); setMsgs([]); }}>← Todas as conversas</button>
        <h3>{lista?.find((x) => x.sala_id === sala)?.nome || 'Conversa'}</h3>
        {msgs.map((m) => (
          <p key={m.id} style={{ whiteSpace: 'pre-line', textAlign: m.da_equipe ? 'right' : 'left' }}>
            {m.texto}<br /><small style={{ color: 'var(--suave)' }}>{m.da_equipe ? 'Equipe Panthu · ' : ''}{dataHora(m.criado_em)}</small>
          </p>
        ))}
        <form onSubmit={responder}>
          <div className="campo"><label htmlFor="resp">Resposta</label><textarea id="resp" rows={3} maxLength={1000} value={texto} onChange={(e) => setTexto(e.target.value)} /></div>
          <button className="btn p" disabled={enviando || !texto.trim()}>{enviando ? 'Enviando…' : 'Enviar'}</button>
        </form>
      </section>
    ) : (
      <section className="card">
        {!lista && !erro && <p>Carregando…</p>}
        {lista?.length === 0 && <p className="vazio">Ninguém respondeu ainda.</p>}
        {lista?.map((x) => (
          <button key={x.sala_id} type="button" className="btn o" style={{ display: 'block', width: '100%', textAlign: 'left', marginBottom: 8 }} onClick={() => setSala(x.sala_id)}>
            <b>{x.aguardando ? '● ' : ''}{x.nome}</b> <small>{dataHora(x.criado_em)}</small><br />
            <span>{x.ultima.length > 80 ? x.ultima.slice(0, 79) + '…' : x.ultima}</span>
          </button>
        ))}
      </section>
    )}
  </>);
}
