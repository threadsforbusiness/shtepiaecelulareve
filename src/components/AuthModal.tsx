import { useState } from 'react';
import { Eye, EyeOff, X } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '@/lib/supabase';

export default function AuthModal({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const [tab, setTab] = useState<'login' | 'register'>('login');
  const [forgot, setForgot] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const clearFeedback = () => { setMessage(''); setError(''); };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    clearFeedback();
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setError('Vendosni një email të vlefshëm.');
      return;
    }
    if (password.length < 8) {
      setError('Fjalëkalimi duhet të ketë të paktën 8 karaktere.');
      return;
    }
    if (tab === 'register' && !name.trim()) {
      setError('Vendosni emrin tuaj.');
      return;
    }

    setSaving(true);
    const result = tab === 'login'
      ? await supabase.auth.signInWithPassword({ email: trimmedEmail, password })
      : await supabase.auth.signUp({
        email: trimmedEmail,
        password,
        options: { data: { full_name: name.trim(), phone: phone.trim() } },
      });
    setSaving(false);

    if (result.error) {
      setError(tab === 'login' ? 'Emaili ose fjalëkalimi është i gabuar.' : 'Regjistrimi nuk u krye. Kontrolloni të dhënat dhe provoni përsëri.');
      return;
    }
    if (tab === 'register' && !result.data.session) {
      setMessage('Regjistrimi u krye. Kontrolloni emailin për të aktivizuar llogarinë.');
      return;
    }
    onClose();
  };

  const resetPassword = async (event: React.FormEvent) => {
    event.preventDefault();
    clearFeedback();
    if (!email.trim() || !email.includes('@')) {
      setError('Vendosni një email të vlefshëm.');
      return;
    }
    setSaving(true);
    const { error: resetError } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    setSaving(false);
    if (resetError) {
      setError('Nuk u dërgua emaili. Provoni përsëri.');
      return;
    }
    setMessage('Nëse ky email është i regjistruar, do të merrni një lidhje për ndryshimin e fjalëkalimit.');
  };

  return (
    <div className="fixed inset-0 z-[60] bg-black/60 flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-white rounded-card w-full max-w-md border border-brand-border p-6" onClick={(event) => event.stopPropagation()}>
        <div className="flex items-center justify-between mb-5">
          <h2 className="text-lg font-semibold text-brand-ink">{forgot ? 'Rivendos fjalëkalimin' : tab === 'login' ? 'Hyr në llogari' : 'Krijo llogari'}</h2>
          <button onClick={onClose} aria-label="Mbyll"><X className="w-5 h-5 text-brand-muted" /></button>
        </div>

        {!forgot && (
          <div className="grid grid-cols-2 gap-1 p-1 bg-brand-bg rounded-lg mb-5">
            <button onClick={() => { setTab('login'); clearFeedback(); }} className={`py-2 rounded-md text-sm font-medium ${tab === 'login' ? 'bg-white text-brand-ink shadow-sm' : 'text-brand-muted'}`}>Hyr</button>
            <button onClick={() => { setTab('register'); clearFeedback(); }} className={`py-2 rounded-md text-sm font-medium ${tab === 'register' ? 'bg-white text-brand-ink shadow-sm' : 'text-brand-muted'}`}>Regjistrohu</button>
          </div>
        )}

        <form onSubmit={forgot ? resetPassword : submit} className="space-y-4">
          {tab === 'register' && !forgot && (
            <>
              <Field label="Emri"><input value={name} onChange={(event) => setName(event.target.value)} className={inputClass} /></Field>
              <Field label="Telefoni"><input value={phone} onChange={(event) => setPhone(event.target.value)} className={inputClass} /></Field>
            </>
          )}
          <Field label="Email"><input type="email" value={email} onChange={(event) => setEmail(event.target.value)} className={inputClass} /></Field>
          {!forgot && (
            <Field label="Fjalëkalimi">
              <div className="relative">
                <input type={showPassword ? 'text' : 'password'} value={password} onChange={(event) => setPassword(event.target.value)} className={`${inputClass} pr-10`} />
                <button type="button" onClick={() => setShowPassword((value) => !value)} className="absolute right-3 top-1/2 -translate-y-1/2 text-brand-muted" aria-label="Shfaq fjalëkalimin">
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </Field>
          )}
          {error && <p className="text-sm text-brand-red">{error}</p>}
          {message && <p className="text-sm text-green-700">{message}</p>}
          <button type="submit" disabled={saving} className="w-full bg-brand-red text-white py-2.5 rounded-lg text-sm font-semibold hover:bg-brand-red/90 disabled:opacity-50">
            {saving ? 'Po përpunohet...' : forgot ? 'Dërgo lidhjen' : tab === 'login' ? 'Hyr' : 'Regjistrohu'}
          </button>
        </form>

        {!forgot && tab === 'login' && (
          <button onClick={() => { setForgot(true); clearFeedback(); }} className="w-full mt-4 text-sm text-brand-red hover:underline">Harrova fjalëkalimin</button>
        )}
        {forgot && <button onClick={() => { setForgot(false); clearFeedback(); }} className="w-full mt-4 text-sm text-brand-muted hover:text-brand-ink">Kthehu te hyrja</button>}
        {tab === 'register' && !forgot && <button onClick={() => { onClose(); navigate('/llogaria'); }} className="hidden" />}
      </div>
    </div>
  );
}

const inputClass = 'w-full px-3 py-2.5 border border-brand-border rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-ring';

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="block"><span className="text-xs font-medium text-brand-ink mb-1.5 block">{label}</span>{children}</label>;
}
