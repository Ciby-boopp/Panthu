'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { criarCliente } from '@/lib/supabase/client';
import { enviarImagem } from '@/lib/util';
import Avatar from './Avatar';

// Fotos prontas, para quem não quer usar uma foto da galeria (arquivos em /public/avatares).
const PRONTAS = [['pantera', 'Pantera'], ['gato', 'Gato'], ['cachorro', 'Cachorro'], ['urso', 'Urso'], ['raposa', 'Raposa'], ['panda', 'Panda'], ['coruja', 'Coruja'], ['sapo', 'Sapo'], ['coelho', 'Coelho'], ['leao', 'Leão'], ['cafe', 'Café'], ['controle', 'Controle'], ['estrela', 'Estrela']];

export default function PerfilForm({ perfil }) {
  const [msg, setMsg] = useState(null);
  const [c, setC] = useState(false);
  const [previa, setPrevia] = useState(perfil.foto_url || null);
  const [bio, setBio] = useState(perfil.bio || '');
  const [pronta, setPronta] = useState(null); // foto pronta escolhida
  const router = useRouter();

  function escolher(e) {
    const f = e.target.files?.[0];
    if (f) { setPrevia(URL.createObjectURL(f)); setPronta(null); }
  }

  async function salvar(e) {
    e.preventDefault(); setC(true); setMsg(null);
    const f = new FormData(e.target); const sb = criarCliente();
    try {
      const foto = await enviarImagem(sb, 'avatares', f.get('foto'), { pasta: perfil.id, max: 600, forcar: true });
      const dados = { nome: String(f.get('nome')).trim(), telefone: String(f.get('telefone')).trim(), bio: bio.trim() || null };
      if (foto) dados.foto_url = foto; else if (pronta) dados.foto_url = pronta; else if (f.get('remover') === 'on') dados.foto_url = null;
      const { error } = await sb.from('perfis').update(dados).eq('id', perfil.id);
      if (error) throw error;
      if (dados.foto_url === null) setPrevia(null);
      setMsg({ t: 'ok', m: 'Perfil atualizado!' }); router.refresh();
    } catch (err) {
      const amigavel = /^(Use imagem|A imagem deve|Não foi possível enviar)/.test(err?.message || '');
      setMsg({ t: 'erro', m: amigavel ? err.message : 'Não foi possível salvar. Tente de novo.' });
    }
    setC(false);
  }

  return (
    <form onSubmit={salvar} className="card">
      <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
        <Avatar url={previa} nome={perfil.nome} tam={84} />
        <div className="campo" style={{ flex: 1 }}>
          <label htmlFor="foto">Foto de perfil</label>
          <input id="foto" name="foto" type="file" accept="image/png,image/jpeg,image/webp" onChange={escolher} />
        </div>
      </div>
      <fieldset className="campo" style={{ border: 0, padding: 0, margin: '0 0 10px' }}>
        <legend style={{ fontSize: 14, marginBottom: 6 }}>Ou escolha uma foto pronta</legend>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {PRONTAS.map(([id, nome]) => {
            const url = `/avatares/${id}.svg`;
            return (
              <button key={id} type="button" aria-label={nome} aria-pressed={pronta === url} title={nome}
                onClick={() => { setPronta(url); setPrevia(url); }}
                style={{ padding: 2, borderRadius: '50%', background: 'none', cursor: 'pointer', border: `3px solid ${pronta === url ? 'var(--ouro, #D4A93A)' : 'transparent'}` }}>
                <Avatar url={url} tam={52} />
              </button>
            );
          })}
        </div>
        <small style={{ color: 'var(--suave)' }}>Depois de escolher, toque em Salvar. Uma foto da galeria tem prioridade sobre a pronta.</small>
      </fieldset>
      {perfil.foto_url && <label style={{ fontSize: 14 }}><input type="checkbox" name="remover" style={{ width: 'auto', minHeight: 0, marginRight: 8 }} />Remover minha foto</label>}
      <div className="campo"><label htmlFor="nome">Nome completo</label><input id="nome" name="nome" required minLength={3} defaultValue={perfil.nome} /></div>
      <div className="campo"><label htmlFor="bio">Biografia</label>
        <textarea id="bio" value={bio} onChange={(e) => setBio(e.target.value)} maxLength={300} placeholder="Conte um pouco sobre você, seus gostos e o que busca nos encontros" />
        <small style={{ color: 'var(--suave)' }}>{bio.length}/300</small></div>
      <div className="campo"><label htmlFor="tel">Telefone (não aparece para os outros)</label><input id="tel" name="telefone" type="tel" required defaultValue={perfil.telefone || ''} /></div>
      <div className="campo"><label>E-mail</label><input value={perfil.email || ''} readOnly disabled /></div>
      {msg && <div className={`msg ${msg.t}`} role="status">{msg.m}</div>}
      <button className="btn p" disabled={c}>{c ? 'Salvando…' : 'Salvar'}</button>
    </form>
  );
}
