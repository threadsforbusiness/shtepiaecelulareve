import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Eye, EyeOff } from 'lucide-react';
import { supabase } from '@/lib/supabase';

export default function ResetPasswordPage() {
  const navigate = useNavigate();
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [ready, setReady] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setReady(Boolean(data.session)));
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY') setReady(Boolean(session));
    });
    return () => data.subscription.unsubscribe();
  }, []);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(''); setMessage('');
    if (!ready) { setError('Lidhja e rivendosjes ka skaduar. Kërkoni një lidhje të re.'); return; }
    if (password.length < 8) { setError('Fjalëkalimi duhet të ketë të paktën 8 karaktere.'); return; }
    if (password !== confirmation) { setError('Fjalëkalimet nuk përputhen.'); return; }
    const { error: updateError } = await supabase.auth.updateUser({ password });
    if (updateError) { setError('Fjalëkalimi nuk u ndryshua. Provoni përsëri.'); return; }
    setMessage('Fjalëkalimi u ndryshua me sukses.');
    setTimeout(() => navigate('/'), 1200);
  };

  return <div className="min-h-[60vh] flex items-center justify-center px-4"><form onSubmit={submit} className="w-full max-w-sm bg-white border border-brand-border rounded-card p-6 space-y-4"><h1 className="text-lg font-semibold text-brand-ink">Vendos fjalëkalim të ri</h1><label className="block"><span className="text-xs font-medium text-brand-ink mb-1.5 block">Fjalëkalimi i ri</span><div className="relative"><input type={showPassword ? 'text' : 'password'} minLength={8} value={password} onChange={(event) => setPassword(event.target.value)} className={`${fieldClass} pr-10`} /><button type="button" onClick={() => setShowPassword((value) => !value)} className="absolute right-3 top-1/2 -translate-y-1/2 text-brand-muted">{showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}</button></div></label><label className="block"><span className="text-xs font-medium text-brand-ink mb-1.5 block">Përsërite fjalëkalimin</span><input type="password" minLength={8} value={confirmation} onChange={(event) => setConfirmation(event.target.value)} className={fieldClass} /></label>{error && <p className="text-sm text-brand-red">{error}</p>}{message && <p className="text-sm text-green-700">{message}</p>}<button disabled={!ready} className="w-full bg-brand-red text-white py-2.5 rounded-lg text-sm font-semibold disabled:opacity-50">Ruaj fjalëkalimin</button></form></div>;
}

const fieldClass = 'w-full px-3 py-2.5 border border-brand-border rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-ring';
