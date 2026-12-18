import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Sign In - Taskly',
  description: 'Sign in to your Taskly account.',
  // Public entry point: keep it indexable so link previews show the OG image.
  robots: { index: true, follow: true },
};

export default function LoginLayout({ children }: { children: React.ReactNode }) {
  return children;
}
