import type { Metadata } from 'next';
import './globals.css';
export const metadata: Metadata = { title: 'Sottolalbero — Un piccolo segreto, un bel Natale', description: 'Organizza il tuo Secret Santa. Invita chi ami, lascia fare al caso e custodisci la sorpresa.' };
export default function Layout({children}:{children:React.ReactNode}) { return <html lang="it"><body>{children}</body></html> }
