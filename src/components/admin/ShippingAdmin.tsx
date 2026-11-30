import { useEffect, useState } from 'react';
import { Plus, Trash2, CheckCircle, XCircle, Copy, RefreshCw } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { formatPrice } from '@/lib/utils';
import { hasIutePublicKey, getIuteEnv } from '@/lib/iute';
import type { StoreSettings, PickupLocation } from '@/lib/types';

type IuteDiagnostics = {
  iute_env: string;
  base_url: string;
  has_admin_key: boolean;
  can_reach_base: boolean;
  admin_key_valid_status: number;
  admin_key_valid: boolean;
  webhook_url: string;
  last_webhook_at: string | null;
  last_sync_at: string | null;
  signature_enabled: boolean;
} | null;

export default function ShippingAdmin() {
  const [settings, setSettings] = useState<StoreSettings | null>(null);
  const [locations, setLocations] = useState<PickupLocation[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [diagnostics, setDiagnostics] = useState<IuteDiagnostics>(null);
  const [diagLoading, setDiagLoading] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    Promise.all([
      supabase.from('store_settings').select('*').eq('id', 1).maybeSingle(),
      supabase.from('pickup_locations').select('*').order('sort_order', { ascending: true }),
    ]).then(([settingsRes, locRes]) => {
      setSettings(settingsRes.data as StoreSettings | null);
      setLocations((locRes.data as PickupLocation[]) || []);
      setLoading(false);
    });
  }, []);

  const saveSettings = async () => {
    if (!settings) return;
    setSaving(true);
    const { error } = await supabase.from('store_settings').update({
      shipping_fee: settings.shipping_fee,
      delivery_time_text: settings.delivery_time_text,
      pickup_enabled: settings.pickup_enabled,
      iute_enabled: settings.iute_enabled,
      iute_min: settings.iute_min,
      iute_max: settings.iute_max,
      iute_admin_only: settings.iute_admin_only,
    }).eq('id', 1);
    setSaving(false);
    setMessage(error ? 'Cilësimet nuk u ruajtën.' : 'Cilësimet u ruajtën.');
    setTimeout(() => setMessage(''), 3000);
  };

  const updateLocation = (id: string, field: keyof PickupLocation, value: unknown) => {
    setLocations((locs) => locs.map((l) => l.id === id ? { ...l, [field]: value as never } : l));
  };

  const saveLocation = async (loc: PickupLocation) => {
    await supabase.from('pickup_locations').update({
      name: loc.name, address: loc.address, phone: loc.phone, hours: loc.hours, maps_url: loc.maps_url, sort_order: loc.sort_order, active: loc.active,
    }).eq('id', loc.id);
  };

  const deleteLocation = async (id: string) => {
    if (!confirm('Fshi këtë pikë marrjeje?')) return;
    await supabase.from('pickup_locations').delete().eq('id', id);
    setLocations((locs) => locs.filter((l) => l.id !== id));
  };

  const addLocation = async () => {
    const { data } = await supabase.from('pickup_locations').insert({
      name: 'Pikë e re', address: '', phone: '', hours: '', maps_url: '', sort_order: locations.length + 1, active: true,
    }).select().single();
    if (data) setLocations((locs) => [...locs, data as PickupLocation]);
  };

  const runDiagnostics = async () => {
    setDiagLoading(true);
    const { data: sessionData } = await supabase.auth.getSession();
    const token = sessionData.session?.access_token;
    if (!token) { setDiagLoading(false); return; }
    const { data, error } = await supabase.functions.invoke('iute-health', {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!error && data) setDiagnostics(data as IuteDiagnostics);
    setDiagLoading(false);
  };

  const copyWebhookUrl = () => {
    if (diagnostics?.webhook_url) {
      navigator.clipboard.writeText(diagnostics.webhook_url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  if (loading) return <p className="text-sm text-brand-muted">Po ngarkohet...</p>;

  return (
    <div className="space-y-6">
      {/* Settings */}
      <div className="bg-white border border-brand-border rounded-card p-5 space-y-4">
        <h3 className="text-sm font-semibold text-brand-ink">Cilësimet e dërgesës dhe pagesës</h3>
        {settings && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label>
              <span className="text-xs font-medium text-brand-ink mb-1.5 block">Tarifa e dërgesës (Lekë)</span>
              <input type="number" value={settings.shipping_fee} onChange={(e) => setSettings({ ...settings, shipping_fee: Number(e.target.value) })} className="w-full px-3 py-2 border border-brand-border rounded-lg text-sm" />
              <p className="text-xs text-brand-muted mt-1">Aktuale: {formatPrice(settings.shipping_fee)}</p>
            </label>
            <label>
              <span className="text-xs font-medium text-brand-ink mb-1.5 block">Teksti i kohës së dërgesës</span>
              <input value={settings.delivery_time_text} onChange={(e) => setSettings({ ...settings, delivery_time_text: e.target.value })} className="w-full px-3 py-2 border border-brand-border rounded-lg text-sm" />
            </label>
            <label className="flex items-center gap-2 text-sm text-brand-ink">
              <input type="checkbox" checked={settings.pickup_enabled} onChange={(e) => setSettings({ ...settings, pickup_enabled: e.target.checked })} />
              Marrja në dyqan aktive
            </label>
          </div>
        )}

        {/* IutePay settings */}
        <div className="border-t border-brand-border pt-4">
          <h4 className="text-sm font-semibold text-brand-ink mb-2">IutePay</h4>
          {settings && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="flex items-center gap-2 text-sm text-brand-ink">
                <input type="checkbox" checked={settings.iute_enabled} onChange={(e) => setSettings({ ...settings, iute_enabled: e.target.checked })} />
                IutePay aktive
              </label>
              <label className="flex items-center gap-2 text-sm text-brand-ink">
                <input type="checkbox" checked={settings.iute_admin_only} onChange={(e) => setSettings({ ...settings, iute_admin_only: e.target.checked })} />
                Vetëm admin (testim)
              </label>
              <label>
                <span className="text-xs font-medium text-brand-ink mb-1.5 block">Minimumi (Lekë)</span>
                <input type="number" value={settings.iute_min} onChange={(e) => setSettings({ ...settings, iute_min: Number(e.target.value) })} className="w-full px-3 py-2 border border-brand-border rounded-lg text-sm" />
              </label>
              <label>
                <span className="text-xs font-medium text-brand-ink mb-1.5 block">Maksimumi (Lekë)</span>
                <input type="number" value={settings.iute_max} onChange={(e) => setSettings({ ...settings, iute_max: Number(e.target.value) })} className="w-full px-3 py-2 border border-brand-border rounded-lg text-sm" />
              </label>
            </div>
          )}
        </div>

        {message && <p className="text-sm text-green-700 bg-green-50 px-3 py-2 rounded-lg">{message}</p>}
        <button onClick={saveSettings} disabled={saving} className="bg-brand-red text-white px-4 py-2 rounded-lg text-sm font-medium disabled:opacity-60">
          {saving ? 'Po ruhet...' : 'Ruaj cilësimet'}
        </button>
      </div>

      {/* IUTE Diagnostics */}
      <div className="bg-white border border-brand-border rounded-card p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-brand-ink">Diagnostikë IUTE</h3>
          <button onClick={runDiagnostics} disabled={diagLoading} className="flex items-center gap-2 border border-brand-border text-brand-ink px-3 py-1.5 rounded-lg text-xs font-medium hover:bg-brand-bg disabled:opacity-60">
            <RefreshCw className={`w-3.5 h-3.5 ${diagLoading ? 'animate-spin' : ''}`} />
            Kontrollo tani
          </button>
        </div>

        {/* Frontend checks */}
        <div className="space-y-2">
          <div className="flex items-center gap-2 text-sm">
            {hasIutePublicKey() ? <CheckCircle className="w-4 h-4 text-green-600" /> : <XCircle className="w-4 h-4 text-brand-red" />}
            <span className="text-brand-ink">
              {hasIutePublicKey() ? 'VITE_IUTE_PUBLIC_KEY është konfiguruar' : 'VITE_IUTE_PUBLIC_KEY mungon: shtoje te variablat e mjedisit'}
            </span>
          </div>
          <div className="flex items-center gap-2 text-sm">
            {getIuteEnv() ? <CheckCircle className="w-4 h-4 text-green-600" /> : <XCircle className="w-4 h-4 text-brand-red" />}
            <span className="text-brand-ink">VITE_IUTE_ENV: {getIuteEnv() || 'mungon'}</span>
          </div>
        </div>

        {diagnostics && (
          <div className="space-y-2 border-t border-brand-border pt-3">
            <div className="flex items-center gap-2 text-sm">
              {diagnostics.has_admin_key ? <CheckCircle className="w-4 h-4 text-green-600" /> : <XCircle className="w-4 h-4 text-brand-red" />}
              <span className="text-brand-ink">
                {diagnostics.has_admin_key ? 'Çelësi admin IUTE është konfiguruar' : 'Çelësi admin mungon: shtoje te Supabase Secrets si IUTE_ADMIN_KEY'}
              </span>
            </div>
            <div className="flex items-center gap-2 text-sm">
              {diagnostics.can_reach_base ? <CheckCircle className="w-4 h-4 text-green-600" /> : <XCircle className="w-4 h-4 text-brand-red" />}
              <span className="text-brand-ink">
                {diagnostics.can_reach_base ? `IUTE base URL arritshëm (${diagnostics.base_url})` : `IUTE base URL nuk arritshëm (${diagnostics.base_url})`}
              </span>
            </div>
            <div className="flex items-center gap-2 text-sm">
              {diagnostics.admin_key_valid ? <CheckCircle className="w-4 h-4 text-green-600" /> : <XCircle className="w-4 h-4 text-brand-red" />}
              <span className="text-brand-ink">
                {diagnostics.admin_key_valid ? 'Çelësi admin është i vlefshëm' : `Çelësi admin nuk u validua (HTTP ${diagnostics.admin_key_valid_status})`}
              </span>
            </div>
            <div className="flex items-center gap-2 text-sm">
              {diagnostics.signature_enabled ? <CheckCircle className="w-4 h-4 text-green-600" /> : <XCircle className="w-4 h-4 text-brand-muted" />}
              <span className="text-brand-ink">Firma IUTE: {diagnostics.signature_enabled ? 'aktive' : 'e çaktivizuar'}</span>
            </div>
            <div className="flex items-center gap-2 text-sm">
              <span className="text-brand-muted">Mjedisi:</span>
              <span className="text-brand-ink font-medium">{diagnostics.iute_env}</span>
            </div>
            {diagnostics.last_webhook_at && (
              <div className="text-xs text-brand-muted">Webhook i fundit: {new Date(diagnostics.last_webhook_at).toLocaleString('sq-AL')}</div>
            )}
            {diagnostics.last_sync_at && (
              <div className="text-xs text-brand-muted">Sinkronizimi i fundit: {new Date(diagnostics.last_sync_at).toLocaleString('sq-AL')}</div>
            )}
            <div className="flex items-center gap-2 mt-3">
              <span className="text-xs text-brand-muted">URL e webhook-ut:</span>
              <code className="text-xs text-brand-ink bg-brand-bg px-2 py-1 rounded">{diagnostics.webhook_url}</code>
              <button onClick={copyWebhookUrl} className="p-1 text-brand-muted hover:text-brand-ink" aria-label="Kopjo">
                {copied ? <CheckCircle className="w-3.5 h-3.5 text-green-600" /> : <Copy className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Pickup locations */}
      <div className="space-y-3">
        <button onClick={addLocation} className="flex items-center gap-1.5 bg-brand-red text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-brand-red/90">
          <Plus className="w-4 h-4" /> Shto pikë marrjeje
        </button>

        {locations.map((loc) => (
          <div key={loc.id} className="bg-white border border-brand-border rounded-card p-4 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
              <div className="sm:col-span-3">
                <label className="text-xs text-brand-muted block mb-1">Emri</label>
                <input className="w-full px-3 py-1.5 border border-brand-border rounded-lg text-sm" value={loc.name} onChange={(e) => updateLocation(loc.id, 'name', e.target.value)} />
              </div>
              <div className="sm:col-span-4">
                <label className="text-xs text-brand-muted block mb-1">Adresa</label>
                <input className="w-full px-3 py-1.5 border border-brand-border rounded-lg text-sm" value={loc.address} onChange={(e) => updateLocation(loc.id, 'address', e.target.value)} />
              </div>
              <div className="sm:col-span-2">
                <label className="text-xs text-brand-muted block mb-1">Telefon</label>
                <input className="w-full px-3 py-1.5 border border-brand-border rounded-lg text-sm" value={loc.phone} onChange={(e) => updateLocation(loc.id, 'phone', e.target.value)} />
              </div>
              <div className="sm:col-span-3">
                <label className="text-xs text-brand-muted block mb-1">Google Maps</label>
                <input className="w-full px-3 py-1.5 border border-brand-border rounded-lg text-sm" value={loc.maps_url} onChange={(e) => updateLocation(loc.id, 'maps_url', e.target.value)} />
              </div>
              <div className="sm:col-span-3">
                <label className="text-xs text-brand-muted block mb-1">Orari</label>
                <input className="w-full px-3 py-1.5 border border-brand-border rounded-lg text-sm" value={loc.hours} onChange={(e) => updateLocation(loc.id, 'hours', e.target.value)} />
              </div>
              <label className="sm:col-span-3 flex items-center gap-2 text-sm text-brand-ink">
                <input type="checkbox" checked={loc.active} onChange={(e) => updateLocation(loc.id, 'active', e.target.checked)} />
                Aktive
              </label>
            </div>
            <div className="flex justify-end gap-2">
              <button onClick={() => saveLocation(loc)} className="px-3 py-1.5 bg-brand-red text-white rounded-lg text-xs font-medium">Ruaj</button>
              <button onClick={() => deleteLocation(loc.id)} className="p-1.5 text-brand-muted hover:text-brand-red"><Trash2 className="w-4 h-4" /></button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
