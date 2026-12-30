'use client';
import { useEffect, useRef, useState } from 'react';
import { criarCliente } from '@/lib/supabase/client';

const CHAVE = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
function chaveEmBytes(b64) {
  const s = (b64 + '='.repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/');
  return Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
}
const jaVi = () => { try { return sessionStorage.getItem('panthu_push_visto') === '1'; } catch { return false; } };
const marcarVisto = () => { try { sessionStorage.setItem('panthu_push_visto', '1'); } catch {} };

// Toda vez que o app é aberto: se as notificações não estão ligadas, pergunta se a pessoa quer ativar.
// Se já estão permitidas, renova a inscrição em silêncio (inscrições vencem e então os avisos deixam de chegar).
export default function PedirNotificacoes() {
  const sb = useRef(null);
  const [estado, setEstado] = useState(null); // null | pedir | negado | ios
  const [ocupado, setOcupado] = useState(false);
  const cli = () => (sb.current ||= criarCliente());

  async function inscrever() {
    const reg = await navigator.serviceWorker.register('/sw.js');
    await navigator.serviceWorker.ready;
    const sub = (await reg.pushManager.getSubscription()) || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: chaveEmBytes(CHAVE) });
    const j = sub.toJSON();
    const { error } = await cli().rpc('salvar_inscricao_push', { p_endpoint: j.endpoint, p_p256dh: j.keys.p256dh, p_auth: j.keys.auth });
    if (error) throw error;
  }

  useEffect(() => {
    (async () => {
      try {
        if (!CHAVE || jaVi()) return;
        const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
        const instalado = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone;
        if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) { if (ios && !instalado) { setEstado('ios'); } return; }
        if (Notification.permission === 'granted') { marcarVisto(); await inscrever(); return; }
        setEstado(Notification.permission === 'denied' ? 'negado' : 'pedir');
      } catch {}
    })();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function ativar() {
    setOcupado(true);
    try {
      const perm = await Notification.requestPermission();
      if (perm === 'granted') { await inscrever(); marcarVisto(); setEstado(null); }
      else { marcarVisto(); setEstado(perm === 'denied' ? 'negado' : null); }
    } catch { setEstado(null); }
    setOcupado(false);
  }
  const fechar = () => { marcarVisto(); setEstado(null); };
  if (!estado) return null;
  return (
    <div className="card push-aviso" role="dialog" aria-label="Notificações" style={{ margin: '10px 16px', borderColor: 'var(--ouro, #D4A93A)' }}>
      {estado === 'pedir' && <>
        <b>🔔 Quer receber avisos do Panthu?</b>
        <p style={{ margin: '6px 0 10px', color: 'var(--suave)' }}>Mensagens, eventos na sua cidade e vagas que abrirem. Você escolhe o que receber em Perfil.</p>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button className="btn p mini" onClick={ativar} disabled={ocupado}>{ocupado ? 'Ativando…' : 'Ativar notificações'}</button>
          <button className="btn o mini" onClick={fechar}>Agora não</button>
        </div>
      </>}
      {estado === 'negado' && <>
        <b>🔕 As notificações estão bloqueadas neste aparelho</b>
        <p style={{ margin: '6px 0 10px', color: 'var(--suave)' }}>Para receber avisos, libere as notificações do Panthu nas configurações do navegador ou do celular.</p>
        <button className="btn o mini" onClick={fechar}>Entendi</button>
      </>}
      {estado === 'ios' && <>
        <b>🔔 Avisos no iPhone</b>
        <p style={{ margin: '6px 0 10px', color: 'var(--suave)' }}>No Safari, toque em Compartilhar → Adicionar à Tela de Início e abra o Panthu por lá para ativar as notificações.</p>
        <button className="btn o mini" onClick={fechar}>Entendi</button>
      </>}
    </div>
  );
}
