import './globals.css';
import Topo from '../components/Topo.jsx';

export const metadata = {
  title: 'PRODUTO — Área do gerente (só visualização)',
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }) {
  return (
    <html lang="pt">
      <body>
        <Topo />
        <main>{children}</main>
      </body>
    </html>
  );
}
