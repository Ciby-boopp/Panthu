'use client';
// Truco em equipes (4 ou 6 jogadores): contra o computador ou numa sala online com amigos.
// Vagas que ninguém ocupar são jogadas pelo computador. O anfitrião (assento 0) guarda e valida o estado.
import { useCallback, useEffect, useRef, useState } from 'react';
import Carta from './Carta';
import GritoTruco from './GritoTruco';
import { definirVoz, destravarAudio, somPatoGravado, vozLigada } from '@/lib/efeitosTruco';
import { lerGrito } from '@/lib/gritoGravado';
import { intensidade } from '@/lib/musicaJogos';
import { criarCliente } from '@/lib/supabase/client';
import { ligarPresenca } from '@/lib/presencaJogo';
import { idCarta } from '@/lib/cartas';
import { NOME_AUMENTO, PROX, manilhaDe } from '@/lib/truco';
import { aguardandoOnze, aplicarEq, novoJogoEq, podeRedistribuir, proximaAcaoComputador, time, visaoEq } from '@/lib/trucoEq';

const ALFA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const novoCodigoEq = () => 'M' + Array.from({ length: 4 }, () => ALFA[Math.floor(Math.random() * ALFA.length)]).join(''); // 5 letras, começa com M
export const ehCodigoEq = (c) => c.length === 5 && c[0] === 'M';

function useFim(s, seat, aoTerminar, n) {
  const enviado = useRef(false);
  useEffect(() => {
    if (s && s.fase !== 'fimJogo') enviado.current = false;
    if (!s || s.fase !== 'fimJogo' || enviado.current) return;
    enviado.current = true;
    const venceu = s.vencedorMao === time(seat);
    aoTerminar?.({ pontos: venceu ? 12 : s.placar[time(seat)], vitoria: venceu, detalhes: { placar: s.placar, jogadores: n } });
  }, [s, seat, aoTerminar, n]);
  return enviado;
}

// O computador joga por todo assento que não é de uma pessoa (só roda no aparelho que guarda o estado).
function useComputador(s, humanos, aplicar) {
  const h = humanos.join(',');
  useEffect(() => {
    if (!s || s.fase !== 'jogando') return;
    const t = setTimeout(() => { const a = proximaAcaoComputador(s, h ? h.split(',').map(Number) : []); if (a) aplicar(a); }, 1000);
    return () => clearTimeout(t);
  }, [s, h]); // eslint-disable-line react-hooks/exhaustive-deps
}

export default function TrucoEquipes({ n, modo, aoTerminar, cod }) {
  return modo === 'solo' ? <Solo n={n} aoTerminar={aoTerminar} /> : <Sala n={n} aoTerminar={aoTerminar} cod={cod} />;
}

function Solo({ n, aoTerminar }) {
  const [iniciou, setIniciou] = useState(false);
  if (!iniciou) {
    return (
      <div className="j-mesa" style={{ textAlign: 'center' }}>
        <h3>Truco de {n} jogadores contra o computador</h3>
        <p>Você joga com {n === 4 ? '1 parceiro do computador contra 2 adversários' : '2 parceiros do computador contra 3 adversários'}. Para jogar com amigos de verdade, use o modo “2 jogadores (online)” e crie uma sala.</p>
        <div className="j-acoes"><button className="btn p" onClick={() => setIniciou(true)}>Começar</button></div>
      </div>
    );
  }
  return <SoloJogo n={n} aoTerminar={aoTerminar} />;
}

function SoloJogo({ n, aoTerminar }) {
  const [s, setS] = useState(() => novoJogoEq(n));
  const enviado = useFim(s, 0, aoTerminar, n);
  const aplicar = useCallback((a) => setS((p) => aplicarEq(p, a)), []);
  useComputador(s, [0], aplicar);
  const nomes = Array.from({ length: n }, (_, i) => (i === 0 ? 'Você' : `Comp. ${i}`));
  return <Mesa s={s} seat={0} nomes={nomes} agir={(a) => aplicar({ ...a, seat: 0 })} onNovo={() => { enviado.current = false; setS(novoJogoEq(n)); }} />;
}

function Sala({ n, aoTerminar, cod }) {
  const anfitriao = !!cod?.novo;
  const sala = cod.codigo;
  const [lugares, setLugares] = useState([]); // [{cid, nome}] — o índice é o assento
  const [seat, setSeat] = useState(anfitriao ? 0 : null);
  const [s, setS] = useState(null);
  const [aviso, setAviso] = useState('');
  const [rizada, setRizada] = useState(0);
  const sRef = useRef(null), lugRef = useRef([]), canal = useRef(null), sb = useRef(null), pres = useRef(null), audioOp = useRef(null);
  const cid = useRef(Math.random().toString(36).slice(2, 10));
  const nomeRef = useRef('Jogador');
  const ultimo = useRef(0);
  const enviado = useFim(s, seat ?? 0, aoTerminar, n);

  const publicarLug = () => { setLugares([...lugRef.current]); canal.current?.send({ type: 'broadcast', event: 'lobby', payload: { lugares: lugRef.current, n } }); };
  const publicarEstado = () => {
    setS(sRef.current);
    lugRef.current.forEach((l, i) => { if (i > 0) canal.current?.send({ type: 'broadcast', event: 'estado', payload: { cid: l.cid, estado: visaoEq(sRef.current, i) } }); });
  };
  const aplicarHost = useCallback((a) => { if (!sRef.current) return; sRef.current = aplicarEq(sRef.current, a); publicarEstado(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    sb.current = criarCliente();
    const ch = sb.current.channel(`trucoq-${sala}`, { config: { broadcast: { self: false } } });
    canal.current = ch;
    pres.current = ligarPresenca(sb.current, ch);
    (async () => {
      try {
        const { data: { user } } = await sb.current.auth.getUser();
        const { data: p } = await sb.current.from('perfis').select('nome').eq('id', user.id).maybeSingle();
        nomeRef.current = (p?.nome || '').split(' ')[0] || 'Jogador';
      } catch {}
      if (anfitriao) { lugRef.current = [{ cid: cid.current, nome: nomeRef.current }]; setLugares([...lugRef.current]); }
    })();
    ch.on('broadcast', { event: 'grito' }, ({ payload }) => {
      const a = payload?.audio;
      if (typeof a !== 'string' || !a.startsWith('data:audio/') || a.length > 200000) return;
      audioOp.current = { url: a, t: Date.now() };
    });
    ch.on('broadcast', { event: 'pato' }, () => { if (vozLigada()) somPatoGravado(); });
    ch.on('broadcast', { event: 'riso' }, () => setRizada(Date.now()));
    if (anfitriao) {
      ch.on('broadcast', { event: 'entrar' }, ({ payload }) => {
        const id = payload?.cid; if (typeof id !== 'string') return;
        if (!lugRef.current.some((l) => l.cid === id)) {
          if (sRef.current || lugRef.current.length >= n) { ch.send({ type: 'broadcast', event: 'cheia', payload: { cid: id } }); return; } // sala cheia ou partida já começou
          lugRef.current.push({ cid: id, nome: String(payload.nome || 'Jogador').slice(0, 20) });
        }
        publicarLug();
        if (sRef.current) publicarEstado();
      });
      ch.on('broadcast', { event: 'acao' }, ({ payload }) => {
        const i = lugRef.current.findIndex((l) => l.cid === payload?.cid);
        if (i < 1 || !payload.a) return;
        aplicarHost({ ...payload.a, seat: i });
      });
    } else {
      ch.on('broadcast', { event: 'lobby' }, ({ payload }) => {
        lugRef.current = payload.lugares || [];
        setLugares([...lugRef.current]);
        const i = lugRef.current.findIndex((l) => l.cid === cid.current);
        if (i >= 0) setSeat(i);
      });
      ch.on('broadcast', { event: 'estado' }, ({ payload }) => { if (payload?.cid === cid.current) setS(payload.estado); });
      ch.on('broadcast', { event: 'cheia' }, ({ payload }) => { if (payload?.cid === cid.current) setAviso('Essa sala já está cheia ou a partida já começou.'); });
    }
    ch.subscribe((st) => {
      if (st !== 'SUBSCRIBED') return;
      pres.current?.aoInscrever();
    });
    return () => { if (pres.current) pres.current.sair(); else sb.current?.removeChannel(ch); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Quem entra repete o pedido até aparecer na lista (caso o anfitrião ainda não estivesse pronto).
  useEffect(() => {
    if (anfitriao || seat !== null) return;
    const t = setInterval(() => canal.current?.send({ type: 'broadcast', event: 'entrar', payload: { cid: cid.current, nome: nomeRef.current } }), 1500);
    return () => clearInterval(t);
  }, [anfitriao, seat]);

  // Computador joga pelos assentos vazios (e, se o anfitrião mandar, por quem saiu).
  const [cedidos, setCedidos] = useState([]);
  const humanosAtivos = lugares.map((_, i) => i).filter((i) => !cedidos.includes(i));
  useComputador(anfitriao ? s : null, humanosAtivos, aplicarHost);

  const comecar = () => { sRef.current = novoJogoEq(n); publicarEstado(); };
  const agir = (a) => {
    if (anfitriao) aplicarHost({ ...a, seat: 0 });
    else canal.current?.send({ type: 'broadcast', event: 'acao', payload: { cid: cid.current, a } });
  };
  const limite = () => { const t = Date.now(); if (t - ultimo.current < 1500) return false; ultimo.current = t; return true; };
  const enviarGrito = () => { const url = lerGrito(); if (url && url.length < 150000) canal.current?.send({ type: 'broadcast', event: 'grito', payload: { audio: url } }); };
  const enviarPato = () => { if (limite()) canal.current?.send({ type: 'broadcast', event: 'pato', payload: {} }); };
  const enviarRiso = () => { if (limite()) canal.current?.send({ type: 'broadcast', event: 'riso', payload: {} }); };

  if (!s || seat === null) {
    return (
      <div className="j-mesa" style={{ textAlign: 'center' }}>
        <h3>Truco de {n} jogadores</h3>
        <p>Código da sala</p>
        <p className="j-codigo" aria-live="polite">{sala}</p>
        <p style={{ color: 'var(--suave)' }}>{anfitriao ? 'Passe o código para seus amigos entrarem (Jogar → Truco → Online → entrar com código).' : 'Entrando na sala… aguarde o anfitrião começar.'}</p>
        {aviso && <p className="msg erro" role="status">{aviso}</p>}
        <ul className="j-lista-lugares" style={{ listStyle: 'none', padding: 0 }}>
          {Array.from({ length: n }, (_, i) => (
            <li key={i}>
              <b>Lugar {i + 1}</b> · {i % 2 === 0 ? 'Time A' : 'Time B'}: {lugares[i] ? `${lugares[i].nome}${lugares[i].cid === cid.current ? ' (você)' : ''}` : <em style={{ color: 'var(--suave)' }}>vago (computador joga)</em>}
            </li>
          ))}
        </ul>
        {anfitriao && <div className="j-acoes"><button className="btn p" onClick={comecar}>Começar o jogo</button></div>}
        {anfitriao && <p className="j-dica">Vagas sem ninguém são jogadas pelo computador. Os amigos precisam estar na sala antes de você começar.</p>}
      </div>
    );
  }
  const nomes = Array.from({ length: n }, (_, i) => (lugares[i] && !cedidos.includes(i) ? lugares[i].nome : `Comp. ${i}`));
  const extras = anfitriao ? (
    <details className="j-zoeira">
      <summary>⚙️ Anfitrião</summary>
      {lugares.slice(1).map((l, k) => (
        <label key={l.cid}><input type="checkbox" checked={cedidos.includes(k + 1)} onChange={(e) => setCedidos((c) => (e.target.checked ? [...c, k + 1] : c.filter((x) => x !== k + 1)))} /> Computador joga por {l.nome} (se saiu ou travou)</label>
      ))}
      {lugares.length < 2 && <p className="j-dica">Ninguém além de você entrou.</p>}
    </details>
  ) : null;
  return <Mesa s={s} seat={seat} nomes={nomes} agir={agir} onNovo={() => { enviado.current = false; agir({ t: 'novo' }); }} audioOp={audioOp} enviarGrito={enviarGrito} enviarPato={enviarPato} enviarRiso={enviarRiso} rizada={rizada} extras={extras} />;
}

function Mesa({ s, seat, nomes, agir, onNovo, audioOp, enviarGrito, enviarPato, enviarRiso, rizada, extras }) {
  const meu = time(seat);
  const [grito, setGrito] = useState(null);
  const ant = useRef(null);
  const [mudo, setMudo] = useState(false);
  const [riso, setRiso] = useState(0);
  useEffect(() => { if (!rizada) return; setRiso(rizada); const t = setTimeout(() => setRiso(0), 3000); return () => clearTimeout(t); }, [rizada]);
  const rir = () => { if (enviarRiso) enviarRiso(); setRiso(Date.now()); setTimeout(() => setRiso(0), 3000); };
  useEffect(() => { setMudo(!vozLigada()); }, []);
  useEffect(() => {
    const d = () => destravarAudio();
    window.addEventListener('pointerdown', d, { once: true });
    return () => window.removeEventListener('pointerdown', d);
  }, []);
  useEffect(() => { intensidade(s.pedido ? 1 : 0); return () => intensidade(0); }, [!!s.pedido]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const a = ant.current; ant.current = s;
    if (s.pedido && (!a || !a.pedido || a.pedido.para !== s.pedido.para || a.n !== s.n)) {
      setGrito({ id: `${s.n}-${s.pedido.de}-${s.pedido.para}-${Date.now()}`, texto: NOME_AUMENTO[s.pedido.para].toUpperCase(), quem: s.pedido.de === seat ? 'Você gritou!' : `${nomes[s.pedido.de]} gritou!`, tipo: 'truco', primeiro: s.pedido.para === 3, meu: s.pedido.de === seat });
    } else if (a && a.pedido && !s.pedido && s.fase === 'jogando' && s.valor > a.valor) {
      setGrito({ id: `q-${Date.now()}`, texto: 'QUERO!', quem: time(a.pedido.de) === meu ? 'O outro time aceitou' : 'Seu time aceitou', tipo: 'quero', meu: time(a.pedido.de) !== meu });
    } else if (a && a.fase === 'jogando' && s.fase !== 'jogando' && s.motivo === 'correu') {
      setGrito({ id: `c-${Date.now()}`, texto: 'CORREU!', quem: s.vencedorMao === meu ? 'O outro time correu' : 'Seu time correu', tipo: 'correu', meu: s.vencedorMao !== meu });
    }
  }, [s]); // eslint-disable-line react-hooks/exhaustive-deps

  const jogando = s.fase === 'jogando';
  const onze = jogando && aguardandoOnze(s);
  const meuOnze = onze && s.onze.time === meu;
  const minhaVez = jogando && !onze && !s.pedido && s.vez === seat;
  const pedidoParaMim = jogando && s.pedido && time(s.pedido.de) !== meu;
  const podeTruco = minhaVez && !s.semTruco && s.valor < 12 && s.ultimo !== meu;
  const letra = (t) => (t === 0 ? 'A' : 'B');
  let status;
  if (s.fase === 'fimJogo') status = s.vencedorMao === meu ? '🏆 Seu time venceu a partida!' : 'O outro time venceu a partida.';
  else if (s.fase === 'fimMao') {
    const ganhei = s.vencedorMao === meu;
    status = `${ganhei ? 'Seu time ganhou' : 'O outro time ganhou'} a mão (+${s.ptsMao})${s.motivo === 'correu' ? ` — ${ganhei ? 'o outro' : 'seu'} time correu` : ''}.`;
  } else if (onze) status = meuOnze ? 'Mão de onze! Veja as cartas dos seus parceiros e decida.' : `Mão de onze: o outro time está decidindo…`;
  else if (s.pedido) status = pedidoParaMim ? `${nomes[s.pedido.de]} pede ${NOME_AUMENTO[s.pedido.para]} (vale ${s.pedido.para})` : `Seu time pediu ${NOME_AUMENTO[s.pedido.para]} Aguardando resposta…`;
  else status = s.vez === seat ? 'Sua vez' : `Vez de ${nomes[s.vez]}…`;

  const rotuloVaza = (k) => (s.res[k] === undefined ? '' : s.res[k] === 'e' ? 'Empate' : s.res[k] === meu ? 'Nossa' : 'Deles');
  const ordem = Array.from({ length: s.N }, (_, k) => (seat + 1 + k) % s.N).filter((i) => i !== seat); // quem está na mesa, a partir do seu lado esquerdo
  return (
    <div className="j-mesa">
      <GritoTruco grito={grito} audioOp={audioOp} />
      {riso > 0 && <div className="riso-tela" key={riso} aria-hidden="true">{[8, 22, 36, 50, 64, 78, 90, 15, 70].map((x, i) => <span key={i} style={{ left: `${x}%`, animationDelay: `${(i % 5) * 0.18}s`, fontSize: `${44 + (i % 3) * 14}px` }}>😂</span>)}</div>}
      <div className="j-placar">
        <div><small>Time {letra(1 - meu)} (adversários)</small><b>{s.placar[1 - meu]}</b></div>
        <div className="j-valor">Mão {s.n} · vale <b>{s.valor}</b></div>
        <div><small>Time {letra(meu)} (o seu)</small><b>{s.placar[meu]}</b></div>
      </div>
      <div className="j-jogadores" style={{ display: 'flex', flexWrap: 'wrap', gap: 10, justifyContent: 'center' }}>
        {ordem.map((i) => (
          <div key={i} className={`j-jog${s.vez === i && jogando && !s.pedido && !onze ? ' vez' : ''}`} style={{ textAlign: 'center', padding: '6px 8px', borderRadius: 10, border: `1px solid ${time(i) === meu ? 'var(--ouro, #d4af37)' : 'rgba(255,255,255,.25)'}`, background: s.vez === i && jogando ? 'rgba(212,175,55,.15)' : 'transparent' }}>
            <small>{nomes[i]} {time(i) === meu ? '🤝 parceiro' : '⚔️ adversário'}</small>
            <div className="j-mao" aria-label={`Cartas de ${nomes[i]}`} style={{ justifyContent: 'center' }}>
              {s.maos[i].map((c, k) => (c ? <Carta key={k} c={c} largura="40px" /> : <Carta key={k} baixo largura="40px" />))}
            </div>
          </div>
        ))}
      </div>
      <div className="j-centro">
        <div className="j-reacoes">
          <button type="button" className="pato-btn" aria-label="Fazer quá" title="Quá!" onClick={() => { destravarAudio(); if (vozLigada()) { somPatoGravado(); enviarPato?.(); } }}><span aria-hidden="true">🦆</span></button>
          <button type="button" className="pato-btn riso-btn" aria-label="Mandar risada" title="Rir 😂" onClick={rir}><span aria-hidden="true">😂</span></button>
        </div>
        <div className="j-vira"><small>Vira</small><Carta c={s.vira} largura="56px" /><small>Manilha: {manilhaDe(s.vira)}</small></div>
        <div className="j-vazas">
          {s.mesa.map((vz, k) => (
            <div key={k} className="j-vaza" style={{ flexWrap: 'wrap', justifyContent: 'center' }}>
              {vz.map((c, i) => (c ? <span key={i} style={{ textAlign: 'center' }}><Carta c={c} largura="42px" /><small style={{ display: 'block', fontSize: 10 }}>{i === seat ? 'Você' : nomes[i]}</small></span> : null))}
              <small>{rotuloVaza(k) || `${k + 1}ª`}</small>
            </div>
          ))}
        </div>
      </div>
      {s.msg && jogando && <p className="j-dica">{s.msg}</p>}
      <p className="j-status" role="status">{status}</p>
      <div className="j-acoes">
        {meuOnze && <>
          <button className="btn p" onClick={() => agir({ t: 'onze', jogar: true })}>Jogar (vale 3)</button>
          <button className="btn perigo" onClick={() => agir({ t: 'onze', jogar: false })}>Correr (eles ganham 1)</button>
        </>}
        {pedidoParaMim && <>
          <button className="btn p" onClick={() => agir({ t: 'aceitar' })}>Quero!</button>
          <button className="btn perigo" onClick={() => agir({ t: 'correr' })}>Correr</button>
          {s.pedido.para < 12 && <button className="btn ouro grita" onClick={() => agir({ t: 'aumentar' })}>🗣️ GRITAR {NOME_AUMENTO[PROX[s.pedido.para]].toUpperCase()}</button>}
        </>}
        {podeTruco && <button className="btn ouro grita" onClick={() => { if (PROX[s.valor] === 3) enviarGrito?.(); agir({ t: 'truco' }); }}>🗣️ GRITAR {NOME_AUMENTO[PROX[s.valor]].toUpperCase()}</button>}
        {s.fase === 'fimMao' && <button className="btn p" onClick={() => agir({ t: 'proxima' })}>Próxima mão</button>}
        {s.fase === 'fimJogo' && onNovo && <button className="btn p" onClick={onNovo}>🔄 Jogar novamente</button>}
        {minhaVez && <button className="btn perigo" onClick={() => agir({ t: podeRedistribuir(s, seat) ? 'redistribuir' : 'correr' })}>Correr</button>}
      </div>
      <div className="j-mao" aria-label="Suas cartas">
        {s.maos[seat].map((c, i) => <Carta key={idCarta(c)} c={c} largura="76px" onClick={() => agir({ t: 'jogar', i })} desabilitada={!minhaVez} />)}
      </div>
      {extras}
      <details className="j-zoeira">
        <summary>🔊 Som</summary>
        <label><input type="checkbox" checked={!mudo} onChange={(e) => { setMudo(!e.target.checked); definirVoz(e.target.checked); }} /> Grito em voz alta (som)</label>
      </details>
      <p className="j-dica">Truco em times: você joga com os parceiros (assentos alternados). Vale o que o time fizer: 2 vazas ganham a mão. Quem responde ao truco é o time adversário (qualquer jogador dele). Na mão de onze, o time que está com 11 pontos vê as cartas dos parceiros e decide se joga (vale 3) ou corre (o outro time ganha 1).</p>
    </div>
  );
}
