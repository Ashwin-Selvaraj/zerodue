import Link from 'next/link';
import { ui } from '@/components/ui';

export default function NotFound() {
  return (
    <main className={ui.page}>
      <h1 className={ui.title}>Page not found</h1>
      <p className={ui.muted}>That page does not exist, or the link is out of date.</p>
      <Link href="/" className={ui.primary + ' flex items-center justify-center'}>
        Go to Home
      </Link>
    </main>
  );
}
