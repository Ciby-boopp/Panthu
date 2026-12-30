'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { criarCliente } from '@/lib/supabase/client';
import Icone from './Icone';

const EMOJI = { vaga: '🎉', evento: '📍', aviso: '💚', cadastro: '🆕' };
const quando = (iso) => {
  const d = new Date(iso), min = Math.round((Date.now() - d) / 60000);
  if (min < 1) return 'agora';
  if (min < 60) return `${min} min`;
  if (min < 1440) return `${Math.round(min / 60)} h`;
  return d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', timeZone: 'America/Sao_Paulo' });
};

// Sino de notificações: mensagens novas + avisos (vaga aberta, novo evento, como foi o evento, novos cadastros para o ADM).
// Tocar em uma notificação abre direto a tela dela.
export default function Sino({ mensagens = 0 }) {
  const router = useRouter();
  const sb = useRef(null);
  const cli = () => (sb.current ||= criarCliente());
  const [aberto, setAberto] = useState(false);
  const [lista, setLista] = useState([]);
  const caixa = useRef(null);

  const carregar = useCallback(async () => {
    const { data, error } = await cli().from('notificacoes').select('id, tipo, titulo, texto, url, lida, criado_em').order('criado_em', { ascending: false }).limit(30);
    if (!error) setLista(data || []);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    let canal; let vivo = true;
    (async () => {
      const { data: { user } } = await cli().auth.getUser();
      if (!user || !vivo) return;
      await carregar();
      canal = cli().channel('sino-notificacoes').on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notificacoes', filter: `usuario_id=eq.${user.id}` }, carregar).subscribe();
    })();
    const t = setInterval(() => { if (!document.hidden) carregar(); }, 60000);
    const v = () => { if (document.visibilityState === 'visible') carregar(); };
    document.addEventListener('visibilitychange', v);
    return () => { vivo = false; clearInterval(t); document.removeEventListener('visibilitychange', v); if (canal) cli().removeChannel(canal); };
  }, [carregar]); // eslint-disable-line react-hooks/exhaustive-deps

  // fecha ao tocar fora
  useEffect(() => {
    if (!aberto) return;
    const f = (e) => { if (caixa.current && !caixa.current.contains(e.target)) setAberto(false); };
    document.addEventListener('pointerdown', f);
    return () => document.removeEventListener('pointerdown', f);
  }, [aberto]);

  const naoLidas = lista.filter((n) => !n.lida).length;
  const total = naoLidas + mensagens;

  async function abrir(n) {
    setAberto(false);
    if (!n.lida) { setLista((l) => l.map((x) => (x.id === n.id ? { ...x, lida: true } : x))); cli().rpc('notif_marcar', { p_id: n.id }); }
    router.push(n.url || '/app');
  }
  async function marcarTodas() { setLista((l) => l.map((x) => ({ ...x, lida: true }))); await cli().rpc('notif_marcar_todas'); }

  return (
    <span ref={caixa} style={{ position: 'relative' }}>
      <button type="button" className="icone-btn sino" aria-label={total > 0 ? `Notificações: ${total} novas` : 'Notificações'} aria-expanded={aberto} onClick={() => { setAberto((a) => !a); if (!aberto) carregar(); }}>
        <Icone nome="sino" />{total > 0 && <span className="selo">{total > 9 ? '9+' : total}</span>}
      </button>
      {aberto && (
        <div className="card sino-painel" role="dialog" aria-label="Notificações" style={{ position: 'fixed', top: 58, right: 8, left: 8, maxWidth: 380, marginLeft: 'auto', maxHeight: '70vh', overflowY: 'auto', zIndex: 60, padding: 12 }}>
          <div className="linha" style={{ justifyContent: 'space-between', marginBottom: 6 }}>
            <b>Notificações</b>
            {naoLidas > 0 && <button type="button" className="link" onClick={marcarTodas}>Marcar todas como lidas</button>}
          </div>
          {mensagens > 0 && (
            <Link href="/app/chat" className="item" onClick={() => setAberto(false)} style={{ textDecoration: 'none', color: 'inherit', background: 'rgba(212,169,58,.12)', borderRadius: 10, padding: '8px 10px' }}>
              <span>💬 <b>{mensagens} {mensagens === 1 ? 'mensagem nova' : 'mensagens novas'}</b><small>Toque para abrir as conversas</small></span>
            </Link>
          )}
          {lista.length === 0 && mensagens === 0 && <p className="vazio" style={{ margin: '10px 0' }}>Nenhuma notificação por enquanto.</p>}
          {lista.map((n) => (
            <button key={n.id} type="button" className="item" onClick={() => abrir(n)} style={{ width: '100%', textAlign: 'left', background: n.lida ? 'transparent' : 'rgba(212,169,58,.12)', border: 0, borderRadius: 10, padding: '8px 10px', color: 'inherit', cursor: 'pointer' }}>
              <span>{EMOJI[n.tipo] || '🔔'} <b>{n.titulo}</b><small>{n.texto}</small></span>
              <small style={{ flex: 'none' }}>{quando(n.criado_em)}</small>
            </button>
          ))}
        </div>
      )}
    </span>
  );
}
