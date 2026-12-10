import { notFound, redirect } from 'next/navigation';
import { getViewer } from '@/lib/data';
import { Page, PageHeader } from '@/components/Experience';
import AssistantChat from './AssistantChat';

export const metadata = { title: 'Teacher Assistant' };

export default async function AssistantPage() {
  if (process.env.ASSISTANT_ENABLED !== '1') notFound();
  const viewer = await getViewer();
  if (!viewer) redirect('/login?next=/assistant');
  if (!viewer.isEducator) redirect('/home');
  return (
    <Page>
      <PageHeader
        eyebrow="Pilot"
        title="Teacher Assistant"
        subtitle="Make roster and attendance sheets, or ask about procedures and course materials. Use first names only."
      />
      <AssistantChat />
    </Page>
  );
}
