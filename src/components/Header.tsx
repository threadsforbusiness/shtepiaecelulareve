import { Link, useNavigate } from 'react-router-dom';
import { Search, Menu, X, Phone, ShoppingCart, UserCircle, ChevronDown } from 'lucide-react';
import Logo from './Logo';
import AuthModal from './AuthModal';
import { useState } from 'react';
import { PHONE_DISPLAY, PHONE_TEL, supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/hooks';
import { useCart } from '@/lib/cart';

const NAV = [
  { label: 'Celular', href: '/category/Celular' },
  { label: 'Smartwatch', href: '/category/Smartwatch' },
  { label: 'Tablet', href: '/category/Tablet' },
  { label: 'Laptop', href: '/category/Laptop' },
  { label: 'Aksesorë', href: '/category/Aksesorë' },
  { label: 'Kontakt', href: '/contact' },
];

export default function Header() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);
  const [query, setQuery] = useState('');
  const { user } = useAuth();
  const { count } = useCart();
  const navigate = useNavigate();

  const submitSearch = (event: React.FormEvent) => {
    event.preventDefault();
    if (query.trim()) {
      navigate(`/search?q=${encodeURIComponent(query.trim())}`);
      setSearchOpen(false);
      setMobileOpen(false);
    }
  };

  const signOut = async () => {
    await supabase.auth.signOut();
    setAccountOpen(false);
  };

  return (
    <header className="sticky top-0 z-50 bg-white/95 backdrop-blur border-b border-brand-border">
      <div className="max-w-7xl mx-auto px-4 sm:px-6">
        <div className="flex items-center justify-between gap-6 min-h-16 py-3">
          <div className="hidden lg:flex items-center gap-3 shrink-0">
            <a href={`tel:${PHONE_TEL}`} className="flex items-center gap-1.5 text-sm font-medium text-brand-ink hover:text-brand-red transition-colors">
              <Phone className="w-4 h-4" />
              {PHONE_DISPLAY}
            </a>
          </div>

          <Logo className="order-1 lg:order-1 shrink-0" />

          <nav className="hidden lg:flex items-center gap-6 lg:order-2 flex-1">
            {NAV.map((item) => (
              <Link key={item.href} to={item.href} className="text-sm font-medium text-brand-ink hover:text-brand-red transition-colors">
                {item.label}
              </Link>
            ))}
          </nav>

          <div className="flex items-center gap-3 order-3 lg:order-3 shrink-0">
            <button onClick={() => setSearchOpen((value) => !value)} className="flex items-center gap-1.5 text-sm font-medium text-brand-ink hover:text-brand-red transition-colors" aria-label="Kërko">
              <Search className="w-5 h-5" /><span className="hidden sm:inline">Kërko</span>
            </button>
            <Link to="/shporta" className="relative text-brand-ink hover:text-brand-red" aria-label="Shporta">
              <ShoppingCart className="w-5 h-5" />
              {count > 0 && <span className="absolute -right-2 -top-2 min-w-4 h-4 px-1 rounded-full bg-brand-red text-white text-[10px] leading-4 text-center">{count}</span>}
            </Link>
            <div className="relative hidden sm:block">
              <button onClick={() => user ? setAccountOpen((value) => !value) : setAuthOpen(true)} className="flex items-center gap-1.5 text-sm font-medium text-brand-ink hover:text-brand-red transition-colors">
                <UserCircle className="w-5 h-5" />
                <span className="hidden lg:inline">{user ? 'Llogaria ime' : 'Hyr / Regjistrohu'}</span>
                {user && <ChevronDown className="w-3.5 h-3.5" />}
              </button>
              {user && accountOpen && (
                <div className="absolute right-0 top-9 w-44 bg-white border border-brand-border rounded-lg shadow-lg p-1 z-20">
                  <Link to="/llogaria" onClick={() => setAccountOpen(false)} className="block px-3 py-2 text-sm text-brand-ink hover:bg-brand-bg rounded">Porositë e mia</Link>
                  <Link to="/llogaria?tab=addresses" onClick={() => setAccountOpen(false)} className="block px-3 py-2 text-sm text-brand-ink hover:bg-brand-bg rounded">Adresat</Link>
                  <Link to="/llogaria?tab=profile" onClick={() => setAccountOpen(false)} className="block px-3 py-2 text-sm text-brand-ink hover:bg-brand-bg rounded">Profili</Link>
                  <button onClick={signOut} className="w-full text-left px-3 py-2 text-sm text-brand-red hover:bg-brand-bg rounded">Dil</button>
                </div>
              )}
            </div>
            <button onClick={() => setMobileOpen((value) => !value)} className="lg:hidden p-1 text-brand-ink" aria-label="Menu">
              {mobileOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
            </button>
          </div>
        </div>

        {searchOpen && (
          <form onSubmit={submitSearch} className="pb-3 animate-fade-in">
            <input autoFocus type="text" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Kërko produkte..." className="w-full px-4 py-2.5 border border-brand-border rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-ring" />
          </form>
        )}

        {mobileOpen && (
          <nav className="lg:hidden pb-4 flex flex-col gap-1 animate-fade-in">
            <button onClick={() => user ? navigate('/llogaria') : setAuthOpen(true)} className="px-2 py-2.5 text-left text-sm font-medium text-brand-ink flex items-center gap-2 border-b border-brand-border/50">
              <UserCircle className="w-4 h-4" /> {user ? 'Llogaria ime' : 'Hyr / Regjistrohu'}
            </button>
            {NAV.map((item) => (
              <Link key={item.href} to={item.href} onClick={() => setMobileOpen(false)} className="px-2 py-2.5 text-sm font-medium text-brand-ink hover:text-brand-red border-b border-brand-border/50">{item.label}</Link>
            ))}
            <a href={`tel:${PHONE_TEL}`} className="px-2 py-2.5 text-sm font-medium text-brand-ink flex items-center gap-2"><Phone className="w-4 h-4" /> {PHONE_DISPLAY}</a>
          </nav>
        )}
      </div>
      {authOpen && <AuthModal onClose={() => setAuthOpen(false)} />}
    </header>
  );
}
