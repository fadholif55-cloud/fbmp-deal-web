import './globals.css';

export const metadata = {
  title: 'Pemburu Barang Murah',
  description: 'Pantau barang murah di Facebook Marketplace',
  robots: { index: false, follow: false }, // jangan muncul di Google
};

export const viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#059669',
};

export default function RootLayout({ children }) {
  return (
    <html lang="id">
      <body className="min-h-screen bg-gray-50 text-gray-900 antialiased">{children}</body>
    </html>
  );
}
