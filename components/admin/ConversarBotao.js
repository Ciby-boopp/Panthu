'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { criarCliente } from '@/lib/supabase/client';

// Administrador abre a conversa privada com qualquer pessoa, sem precisar de aceite.
export default function ConversarBotao({ id, rotulo = '💬 Conversar', classe = 'btn p mini' }) {
  const router = useRouter();
  const [c, setC] = useState(false);
  const [erro, setErro] = useState('');
  async function abrir() {
    setC(true); setErro('');
    const { data, error } = await criarCliente().rpc('admin_conversar', { p_usuario: id });
    if (error || !data) { setErro('Não foi possível abrir (rode supabase/admin-conversar.sql).'); setC(false); return; }
    router.push(`/app/chat/${data}`);
  }
  return <>
    <button type="button" className={classe} disabled={c} onClick={abrir}>{c ? 'Abrindo…' : rotulo}</button>
    {erro && <small role="status" style={{ color: '#ff8a8a', display: 'block' }}>{erro}</small>}
  </>;
}
