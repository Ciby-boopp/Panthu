'use client';
import { useRef, useState } from 'react';
import { criarCliente } from '@/lib/supabase/client';

// Mensagens automáticas do Panthu: boas-vindas, "hora de papear", pergunta pós-evento e resumo mensal por e-mail (tudo em adm_config).
export default function MensagensAuto({ inicial, admins }) {
  const sb = useRef(null);
  const cli = () => (sb.current ||= criarCliente());
  const [f, setF] = useState(inicial);
  const [msg, setMsg] = useState({});
  const [c, setC] = useState('');
  const aviso = (k, t, m) => setMsg((x) => ({ ...x, [k]: { t, m } }));
  const set = (campo, v) => setF((x) => ({ ...x, [campo]: v }));

  async function salvar(k, chaves, validar) {
    const erro = validar?.(); if (erro) return aviso(k, 'erro', erro);
    setC(k); aviso(k, '', '');
    const agora = new Date().toISOString();
    const { error } = await cli().from('adm_config').upsert(chaves.map((ch) => ({ chave: ch, valor: String(f[ch] ?? '').trim(), atualizado_em: agora })), { onConflict: 'chave' });
    setC('');
    aviso(k, error ? 'erro' : 'ok', error ? 'Não foi possível salvar.' : 'Salvo!');
  }
  async function testarResumo() {
    setC('teste'); aviso('resumo', '', '');
    const { data, error } = await cli().functions.invoke('resumo-mensal', { body: { manual: true } });
    setC('');
    if (error || data?.erro) return aviso('resumo', 'erro', data?.erro || 'Não foi possível enviar. Confira se a função resumo-mensal foi publicada e os segredos da Brevo foram criados.');
    aviso('resumo', 'ok', `Enviado para ${data.enviado_para} (resumo de ${data.mes}). Veja também o spam.`);
  }
  const Msg = ({ k }) => (msg[k]?.m ? <div className={`msg ${msg[k].t}`} role="status">{msg[k].m}</div> : null);
  const Liga = ({ campo, rotulo }) => <label style={{ display: 'block', margin: '8px 0' }}><input type="checkbox" checked={f[campo] === '1'} onChange={(e) => set(campo, e.target.checked ? '1' : '0')} /> {rotulo}</label>;

  return (<>
    <section className="card">
      <h3>1. Boas-vindas da Fundadora</h3>
      <p style={{ color: 'var(--suave)' }}>Assim que alguém cria a conta, recebe esta mensagem numa conversa privada com a pessoa escolhida. Use <b>{'{nome}'}</b> para o primeiro nome de quem entrou.</p>
      <div className="campo"><label htmlFor="fund">Quem envia</label>
        <select id="fund" value={f.fundadora_id} onChange={(e) => set('fundadora_id', e.target.value)}>
          <option value="">O administrador mais antigo (automático)</option>
          {admins.map((a) => <option key={a.id} value={a.id}>{a.nome}</option>)}
        </select></div>
      <div className="campo"><label htmlFor="txt">Mensagem</label><textarea id="txt" rows={7} maxLength={1500} value={f.boas_vindas_texto} onChange={(e) => set('boas_vindas_texto', e.target.value)} /></div>
      <Msg k="bv" />
      <button className="btn p" disabled={c === 'bv'} onClick={() => salvar('bv', ['fundadora_id', 'boas_vindas_texto'], () => (f.boas_vindas_texto.trim().length < 5 ? 'Escreva a mensagem de boas-vindas.' : null))}>{c === 'bv' ? 'Salvando…' : 'Salvar'}</button>
    </section>

    <section className="card">
      <h3>2. “Hora de papear” na comunidade</h3>
      <p style={{ color: 'var(--suave)' }}>Todos os dias às <b>19:30</b> (horário de Brasília) o Panthu publica esta mensagem na comunidade, no nome da Fundadora, para animar a conversa.</p>
      <Liga campo="papear_ativo" rotulo="Enviar todos os dias" />
      <div className="campo"><label htmlFor="pap">Mensagem</label><input id="pap" maxLength={300} value={f.papear_texto} onChange={(e) => set('papear_texto', e.target.value)} /></div>
      <Msg k="pap" />
      <button className="btn p" disabled={c === 'pap'} onClick={() => salvar('pap', ['papear_ativo', 'papear_texto'], () => (f.papear_texto.trim().length < 3 ? 'Escreva a mensagem.' : null))}>{c === 'pap' ? 'Salvando…' : 'Salvar'}</button>
    </section>

    <section className="card">
      <h3>3. Depois do evento: “Gostou?”</h3>
      <p style={{ color: 'var(--suave)' }}>Quem confirmou presença recebe uma notificação perguntando se gostou, que abre a tela de avaliar o evento (nota e comentário). Também aparece um cartão no Início.</p>
      <Liga campo="pos_evento_ativo" rotulo="Enviar depois dos eventos" />
      <div className="campo"><label htmlFor="hr">Enviar quantas horas depois do início do evento?</label><input id="hr" type="number" min="1" max="48" value={f.pos_evento_horas} onChange={(e) => set('pos_evento_horas', e.target.value)} /></div>
      <Msg k="pos" />
      <button className="btn p" disabled={c === 'pos'} onClick={() => salvar('pos', ['pos_evento_ativo', 'pos_evento_horas'], () => (!(Number(f.pos_evento_horas) >= 1) ? 'Informe as horas (1 ou mais).' : null))}>{c === 'pos' ? 'Salvando…' : 'Salvar'}</button>
    </section>

    <section className="card">
      <h3>4. Resumo do mês por e-mail</h3>
      <p style={{ color: 'var(--suave)' }}>Todo dia <b>01</b>, às 08:00, enviamos o resumo do mês anterior: quem entrou, jogos mais jogados, grupos mais movimentados, eventos e quem mais interagiu. Continua enviando todo mês até você desligar.</p>
      <Liga campo="resumo_ativo" rotulo="Enviar todo mês" />
      <div className="campo"><label htmlFor="em">E-mail que recebe o resumo</label><input id="em" type="email" value={f.resumo_email} onChange={(e) => set('resumo_email', e.target.value)} placeholder="voce@exemplo.com" autoComplete="off" /></div>
      <Msg k="resumo" />
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button className="btn p" disabled={c === 'resumo'} onClick={() => salvar('resumo', ['resumo_ativo', 'resumo_email'], () => (f.resumo_email.trim() && !/^\S+@\S+\.\S+$/.test(f.resumo_email.trim()) ? 'Esse e-mail não parece certo.' : null))}>{c === 'resumo' ? 'Salvando…' : 'Salvar e-mail'}</button>
        <button className="btn o" disabled={c === 'teste' || !f.resumo_email.trim()} onClick={testarResumo}>{c === 'teste' ? 'Enviando…' : 'Enviar o resumo agora (teste)'}</button>
      </div>
      <small style={{ color: 'var(--suave)' }}>Salve o e-mail antes de testar. O teste envia o resumo do mês passado.</small>
    </section>
  </>);
}
