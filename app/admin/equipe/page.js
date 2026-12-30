import ConversasEquipe from '@/components/admin/ConversasEquipe';
export const dynamic = 'force-dynamic';
export const metadata = { title: 'Conversas da Equipe Panthu' };
export default async function Page({ searchParams }) {
  const { c } = await searchParams;
  return (<>
    <h1 style={{ fontSize: 30 }}>Conversas da Equipe Panthu</h1>
    <p style={{ color: 'var(--suave)' }}>Quem respondeu as mensagens da equipe aparece aqui. Sua resposta sai como <b>Equipe Panthu</b>.</p>
    <ConversasEquipe key={c || 'lista'} inicial={c || null} />
  </>);
}
