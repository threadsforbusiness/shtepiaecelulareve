import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { LogOut, Home } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { authErrorMessage, checkIsAdmin, getAdminSession } from '@/lib/auth';
import { useAuth } from '@/lib/hooks';
import Logo from './Logo';

export default function AdminGate({ children }: { children: ReactNode }) {
  const { session, isAdmin, loading } = useAuth();
  const [user, setUser] = useState('');
  const [pass, setPass] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!loading) setReady(true);
  }, [loading]);

  if (!ready) return <div className="min-h-screen bg-brand-bg" />;

  if (session && isAdmin) {
    return (
      <div className="min-h-screen bg-white">
        <div className="border-b border-brand-border bg-brand-bg">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between">
            <Link to="/" className="flex items-center gap-2">
              <Logo className="shrink-0" />
              <span className="text-sm font-bold text-brand-ink hidden sm:inline">Admin</span>
            </Link>
            <div className="flex items-center gap-4">
              <Link to="/" className="text-xs text-brand-muted hover:text-brand-red flex items-center gap-1">
                <Home className="w-3.5 h-3.5" /> Faqja
              </Link>
              <button
                onClick={() => { void supabase.auth.signOut(); }}
                className="text-xs text-brand-muted hover:text-brand-red flex items-center gap-1"
              >
                <LogOut className="w-3.5 h-3.5" /> Dilni
              </button>
            </div>
          </div>
        </div>
        {children}
      </div>
    );
  }

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSubmitting(true);
    setError('');
    await supabase.auth.signOut();
    try {
      const adminSession = await getAdminSession(user, pass);
      const { error: sessionError } = await supabase.auth.setSession({
        access_token: adminSession.access_token,
        refresh_token: adminSession.refresh_token,
      });
      if (sessionError || !(await checkIsAdmin())) {
        setError('Nuk keni akses në panel');
      }
    } catch (cause) {
      setError(authErrorMessage(cause));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-brand-bg px-4">
      <div className="w-full max-w-sm">
        <div className="bg-white border border-brand-border rounded-card p-8">
          <div className="flex flex-col items-center mb-6">
            <Logo className="mb-3" />
            <h1 className="text-lg font-bold text-brand-ink">Admin Panel</h1>
            <p className="text-xs text-brand-muted mt-1">Shtëpia e Celulareve</p>
          </div>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="text-xs font-medium text-brand-ink mb-1.5 block">Përdoruesi</label>
              <input type="text" value={user} onChange={(event) => setUser(event.target.value)} className="w-full px-3 py-2.5 border border-brand-border rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-ring" />
            </div>
            <div>
              <label className="text-xs font-medium text-brand-ink mb-1.5 block">Fjalëkalimi</label>
              <input type="password" value={pass} onChange={(event) => setPass(event.target.value)} className="w-full px-3 py-2.5 border border-brand-border rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-ring" />
            </div>
            {error && <p className="text-xs text-brand-red">{error}</p>}
            <button type="submit" disabled={submitting} className="w-full bg-brand-red text-white py-2.5 rounded-lg text-sm font-semibold hover:bg-brand-red/90 transition-colors disabled:opacity-50">
              {submitting ? 'Po kontrollohet...' : 'Hyni'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
