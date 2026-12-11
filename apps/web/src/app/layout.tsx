import type { Metadata } from 'next';
import { Geist, Geist_Mono } from 'next/font/google';
import { Cabecalho } from '@/components/cabecalho';
import './globals.css';

const geistSans = Geist({
  variable: '--font-geist-sans',
  subsets: ['latin'],
});

const geistMono = Geist_Mono({
  variable: '--font-geist-mono',
  subsets: ['latin'],
});

export const metadata: Metadata = {
  title: {
    default: 'Faro · licitações que combinam com a sua empresa',
    template: '%s · Faro',
  },
  description:
    'IA que encontra licitações públicas para a sua empresa, lê o edital e diz se vale participar.',
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="pt-BR" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col">
        <Cabecalho />
        {children}
      </body>
    </html>
  );
}
