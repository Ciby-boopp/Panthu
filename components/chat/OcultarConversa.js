'use client';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { criarCliente } from '@/lib/supabase/client';

// Esconde (ou mostra de novo) uma conversa privada só no lado de quem pediu. Protegido por uma senha secreta.
export default function OcultarConversa({ salaId }) {
  const router = useRouter();
  const sb = useRef(null);
  const cli = () => (sb.current ||= criarCliente());
  const [pronto, setPronto] = useState(false);
  const [oculta, setOculta] = useState(false);
  const [temSenha, setTemSenha] = useState(true);
  const [aberto, setAberto] = useState(false);
  const [senha, setSenha] = useState('');
  const [conf, setConf] = useState('');
  const [msg, setMsg] = useState('');
  const [c, setC] = useState(false);

  useEffect(() => {
    (async () => {
      const [o, t] = await Promise.all([cli().rpc('sala_oculta', { p_sala: salaId }), cli().rpc('oculta_tem_senha')]);
      if (o.error || t.error) return; // SQL ainda não rodado: o botão não aparece
      setOculta(!!o.data); setTemSenha(!!t.data); setPronto(true);
    })();
  }, [salaId]); // eslint-disable-line react-hooks/exhaustive-deps

  async function confirmar(e) {
    e.preventDefault(); setMsg('');
    if (!temSenha) {
      if (senha.length < 4) return setMsg('Escolha uma senha com pelo menos 4 caracteres.');
      if (senha !== conf) return setMsg('As senhas não são iguais.');
    }
    setC(true);
    if (!temSenha) {
      const { error } = await cli().rpc('oculta_definir_senha', { p_senha: senha });
      if (error) { setC(false); return setMsg('Não foi possível criar a senha.'); }
      setTemSenha(true);
    }
    const { data, error } = await cli().rpc(oculta ? 'mostrar_conversa' : 'ocultar_conversa', { p_sala: salaId, p_senha: senha });
    setC(false);
    if (error) return setMsg('Não foi possível agora.');
    if (!data) return setMsg('Senha incorreta (depois de 5 erros, aguarde 5 minutos).');
    setSenha(''); setConf(''); setAberto(false);
    if (oculta) { setOculta(false); router.refresh(); }
    else { router.push('/app/chat'); router.refresh(); }
  }

  if (!pronto) return null;
  return (
    <span style={{ marginLeft: 'auto', position: 'relative' }}>
      <button type="button" className="btn o mini" onClick={() => { setAberto(!aberto); setMsg(''); }} aria-expanded={aberto}>
        {oculta ? '🔓 Mostrar na lista' : '🔒 Ocultar'}
      </button>
      {aberto && (
        <form onSubmit={confirmar} className="card" style={{ position: 'absolute', right: 0, top: '110%', zIndex: 20, width: 270, display: 'grid', gap: 8 }}>
          <b>{oculta ? 'Mostrar esta conversa de novo' : 'Ocultar esta conversa'}</b>
          <small style={{ color: 'var(--suave)' }}>{oculta
            ? 'Digite sua senha secreta.'
            : temSenha
              ? 'Ela some da sua lista, dos avisos e das notificações. Para ver depois, digite a senha na busca de conversas e aperte Enter. A outra pessoa continua vendo a conversa.'
              : 'Crie uma senha secreta. Ela fica só com você e é a única forma de ver as conversas ocultas: digite na busca de conversas e aperte Enter. A outra pessoa continua vendo a conversa.'}</small>
          <input type="password" autoComplete="off" value={senha} onChange={(e) => setSenha(e.target.value)} placeholder="Senha secreta" aria-label="Senha secreta" />
          {!temSenha && !oculta && <input type="password" autoComplete="off" value={conf} onChange={(e) => setConf(e.target.value)} placeholder="Repita a senha" aria-label="Repita a senha" />}
          {msg && <small role="status" style={{ color: '#ff8a8a' }}>{msg}</small>}
          <button className="btn p mini" disabled={c || senha.length < 1}>{c ? 'Aguarde…' : oculta ? 'Mostrar' : 'Ocultar'}</button>
        </form>
      )}
    </span>
  );
}
