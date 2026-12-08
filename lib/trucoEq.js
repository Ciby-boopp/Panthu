// Truco Paulista em equipes: 4 jogadores (2 duplas) ou 6 jogadores (2 trios).
// Assentos 0..N-1 em volta da mesa; o time é sempre assento % 2 (você e seus parceiros se alternam com os adversários).
// Funções puras, como em lib/truco.js: o estado é serializável (o anfitrião guarda e transmite).
import { baralho, embaralhar } from './cartas';
import { PROX, forca } from './truco';

const clone = (x) => JSON.parse(JSON.stringify(x));
export const time = (seat) => seat % 2;
export const proximoAssento = (s, seat) => (seat + 1) % s.N;

function novaMao(N, placar, mao, n, redist) {
  const b = embaralhar(baralho(['A', '2', '3', '4', '5', '6', '7', 'Q', 'J', 'K']));
  let valor = 1, semTruco = false, msg = '', onze = null;
  if (placar[0] === 11 && placar[1] === 11) { semTruco = true; msg = 'Mão de ferro: quem ganhar leva a partida.'; }
  else if (placar[0] === 11 || placar[1] === 11) {
    valor = 3; semTruco = true;
    onze = { time: placar[0] === 11 ? 0 : 1, decidido: false };
    msg = 'Mão de onze: o time que está com 11 vê as cartas dos parceiros e decide se joga (vale 3) ou corre (o outro time ganha 1).';
  }
  return {
    N, placar: [...placar], mao, n, vira: b[N * 3],
    maos: Array.from({ length: N }, (_, i) => b.slice(i * 3, i * 3 + 3)),
    mesa: [Array(N).fill(null)], res: [], lid: [mao], vez: mao, valor, semTruco, pedido: null, ultimo: null,
    onze, fase: 'jogando', vencedorMao: null, ptsMao: 0, motivo: '', msg, redist: redist || Array(N).fill(false),
  };
}
export const novoJogoEq = (N) => novaMao(N, [0, 0], 0, 1);

function vencedorMao(n) {
  const r = n.res, c = [0, 0];
  r.forEach((x) => { if (x !== 'e') c[x]++; });
  if (r.length >= 2) {
    if (c[0] === 2) return 0;
    if (c[1] === 2) return 1;
  }
  if (r.length === 2) {
    if (r[0] === 'e' && r[1] !== 'e') return r[1];
    if (r[0] !== 'e' && r[1] === 'e') return r[0];
    return null;
  }
  if (r.length === 3) {
    if (r[2] !== 'e') return r[2];
    if (r[0] !== 'e') return r[0];
    return time(n.mao);
  }
  return null;
}

function terminarMao(n, venc, pts, motivo) {
  n.placar[venc] = Math.min(12, n.placar[venc] + pts);
  n.pedido = null; n.onze = null;
  n.vencedorMao = venc; n.ptsMao = pts; n.motivo = motivo;
  n.fase = n.placar[venc] >= 12 ? 'fimJogo' : 'fimMao';
  return n;
}

// Melhor carta já jogada na vaza atual: { seat, f } ou null; 'e' em .empate se os dois times empatam na mais forte.
export function melhorDaVaza(s) {
  const vz = s.mesa[s.mesa.length - 1];
  let top = -1; const seats = [];
  vz.forEach((c, i) => { if (!c) return; const f = forca(c, s.vira); if (f > top) { top = f; seats.length = 0; seats.push(i); } else if (f === top) seats.push(i); });
  if (top < 0) return null;
  const times = new Set(seats.map(time));
  return { f: top, seat: seats[0], empate: times.size > 1, time: time(seats[0]) };
}

function fecharVaza(n) {
  const m = melhorDaVaza(n);
  const r = m.empate ? 'e' : m.time;
  n.res.push(r);
  const v = vencedorMao(n);
  if (v !== null) return terminarMao(n, v, n.valor, 'normal');
  n.mesa.push(Array(n.N).fill(null));
  n.vez = r === 'e' ? n.lid[n.lid.length - 1] : m.seat;
  n.lid.push(n.vez);
  return n;
}

export const podeRedistribuir = (s, seat) => s.fase === 'jogando' && s.n === 1 && !s.pedido && !(s.onze && !s.onze.decidido)
  && s.res.length === 0 && s.mesa[0].every((c) => !c) && !(s.redist && s.redist[seat]);
export const aguardandoOnze = (s) => !!(s.onze && !s.onze.decidido);

// Ações: {t:'jogar',seat,i} {t:'truco',seat} {t:'aceitar',seat} {t:'correr',seat} {t:'aumentar',seat}
//        {t:'onze',seat,jogar:bool} {t:'redistribuir',seat} {t:'proxima'} {t:'novo'}
export function aplicarEq(s, a) {
  if (a.t === 'proxima') return s.fase === 'fimMao' ? novaMao(s.N, s.placar, proximoAssento(s, s.mao), s.n + 1) : s;
  if (a.t === 'novo') return s.fase === 'fimJogo' ? novoJogoEq(s.N) : s;
  if (s.fase !== 'jogando') return s;
  const n = clone(s);
  if (a.t === 'redistribuir') {
    if (!podeRedistribuir(s, a.seat)) return s;
    const r = novaMao(s.N, s.placar, s.mao, s.n, [...s.redist]);
    r.redist[a.seat] = true;
    r.msg = 'Cartas novas! (correu antes de começar, sem perder pontos)';
    return r;
  }
  if (a.t === 'onze') {
    if (!aguardandoOnze(s) || time(a.seat) !== s.onze.time) return s;
    if (a.jogar) { n.onze.decidido = true; n.msg = 'O time do onze decidiu jogar: vale 3.'; return n; }
    return terminarMao(n, 1 - s.onze.time, 1, 'correu');
  }
  if (aguardandoOnze(s)) return s;
  if (a.t === 'jogar') {
    if (n.pedido || n.vez !== a.seat) return s;
    const carta = n.maos[a.seat][a.i];
    if (!carta) return s;
    n.maos[a.seat].splice(a.i, 1);
    const vz = n.mesa[n.mesa.length - 1];
    vz[a.seat] = carta;
    n.msg = '';
    if (vz.every((c) => c)) return fecharVaza(n);
    n.vez = proximoAssento(n, a.seat);
    return n;
  }
  if (a.t === 'truco') {
    if (n.pedido || n.vez !== a.seat || n.semTruco || n.valor >= 12 || n.ultimo === time(a.seat)) return s;
    n.pedido = { de: a.seat, para: PROX[n.valor] };
    n.msg = '';
    return n;
  }
  if (a.t === 'correr' && !n.pedido) return n.vez === a.seat ? terminarMao(n, 1 - time(a.seat), n.valor, 'correu') : s;
  if (!n.pedido || time(a.seat) === time(n.pedido.de)) return s; // quem responde é o time adversário
  const p = n.pedido;
  if (a.t === 'aceitar') { n.valor = p.para; n.ultimo = time(p.de); n.pedido = null; return n; }
  if (a.t === 'correr') return terminarMao(n, time(p.de), n.valor, 'correu');
  if (a.t === 'aumentar') {
    if (p.para >= 12) return s;
    n.valor = p.para; n.ultimo = time(a.seat);
    n.pedido = { de: a.seat, para: PROX[p.para] };
    return n;
  }
  return s;
}

// O que o jogador "seat" enxerga: só as próprias cartas. Na mão de onze, o time do onze vê também as dos parceiros.
export function visaoEq(s, seat) {
  const v = clone(s);
  const abre = aguardandoOnze(s) && time(seat) === s.onze.time;
  v.maos = v.maos.map((m, i) => (i === seat || (abre && time(i) === s.onze.time) ? m : m.map(() => null)));
  return v;
}

/* ---------- computador ---------- */
const pts = (c, vira) => { const f = forca(c, vira); return f >= 100 ? 10 + (f - 100) : f; };

function forcaMao(s, seat) {
  const cs = s.maos[seat].map((c) => pts(c, s.vira)).sort((a, b) => b - a);
  if (!cs.length) return 0;
  const top = cs.slice(0, 2);
  let f = top.reduce((x, y) => x + y, 0) / (top.length * 14);
  const t = time(seat);
  f += s.res.filter((x) => x === t).length * 0.18 - s.res.filter((x) => x === 1 - t).length * 0.18;
  return Math.max(0, Math.min(1, f));
}
const forcaTime = (s, t) => {
  const f = s.maos.map((_, i) => i).filter((i) => time(i) === t && s.maos[i].length).map((i) => forcaMao(s, i));
  return f.length ? f.reduce((x, y) => x + y, 0) / f.length : 0;
};

function escolherCarta(s, seat) {
  const mao = s.maos[seat];
  const asc = mao.map((_, i) => i).sort((x, y) => forca(mao[x], s.vira) - forca(mao[y], s.vira));
  const m = melhorDaVaza(s);
  if (m) {
    if (!m.empate && m.time === time(seat)) return asc[0]; // o parceiro já está ganhando: joga a mais fraca
    const vence = asc.find((i) => forca(mao[i], s.vira) > m.f);
    return vence !== undefined ? vence : asc[0];
  }
  if (s.res.length === 0) return asc[Math.floor(asc.length / 2)];
  return asc[asc.length - 1];
}

// Decisão de UM assento controlado pelo computador (ou null se não há nada a fazer agora).
// `humanos`: lista de assentos de pessoas; o computador só responde por um time que não tem pessoa nenhuma.
export function decidirEq(s, seat, humanos = [0]) {
  if (s.fase !== 'jogando') return null;
  const meuTime = time(seat);
  const timeTemGente = humanos.some((h) => time(h) === meuTime);
  if (aguardandoOnze(s)) {
    if (s.onze.time !== meuTime || timeTemGente) return null;
    const f = forcaTime(s, meuTime) + (Math.random() - 0.5) * 0.16;
    return { t: 'onze', seat, jogar: f > 0.42 };
  }
  if (s.pedido) {
    if (time(s.pedido.de) === meuTime || timeTemGente) return null;
    // só o primeiro assento do computador daquele time responde
    const primeiro = s.maos.map((_, i) => i).find((i) => time(i) === meuTime && !humanos.includes(i));
    if (primeiro !== seat) return null;
    const alvo = s.pedido.para;
    const limiar = { 3: 0.42, 6: 0.55, 9: 0.68, 12: 0.78 }[alvo];
    const f = (forcaMao(s, seat) + forcaTime(s, meuTime)) / 2 + (Math.random() - 0.5) * 0.16;
    if (alvo < 12 && f > limiar + 0.2) return { t: 'aumentar', seat };
    return { t: f > limiar ? 'aceitar' : 'correr', seat };
  }
  if (s.vez !== seat) return null;
  if (!s.semTruco && s.valor < 12 && s.ultimo !== meuTime) {
    const f = forcaMao(s, seat);
    const chance = f > 0.7 ? 0.45 : f > 0.55 ? 0.15 : f < 0.25 ? 0.05 : 0.02;
    if (Math.random() < chance) return { t: 'truco', seat };
  }
  return { t: 'jogar', seat, i: escolherCarta(s, seat) };
}

// Procura a próxima jogada de qualquer assento do computador.
export function proximaAcaoComputador(s, humanos = [0]) {
  for (let i = 0; i < s.N; i++) {
    if (humanos.includes(i)) continue;
    const a = decidirEq(s, i, humanos);
    if (a) return a;
  }
  return null;
}
