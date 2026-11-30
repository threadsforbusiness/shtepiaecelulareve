import { useEffect, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { formatPrice } from '@/lib/utils';
import type { StoreSettings, PickupLocation } from '@/lib/types';

export default function ShippingAdmin() {
  const [settings, setSettings] = useState<StoreSettings | null>(null);
  const [locations, setLocations] = useState<PickupLocation[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');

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
      name: loc.name,
      address: loc.address,
      phone: loc.phone,
      hours: loc.hours,
      maps_url: loc.maps_url,
      sort_order: loc.sort_order,
      active: loc.active,
    }).eq('id', loc.id);
  };

  const deleteLocation = async (id: string) => {
    if (!confirm('Fshi këtë pikë marrjeje?')) return;
    await supabase.from('pickup_locations').delete().eq('id', id);
    setLocations((locs) => locs.filter((l) => l.id !== id));
  };

  const addLocation = async () => {
    const { data } = await supabase.from('pickup_locations').insert({
      name: 'Pikë e re',
      address: '',
      phone: '',
      hours: '',
      maps_url: '',
      sort_order: locations.length + 1,
      active: true,
    }).select().single();
    if (data) setLocations((locs) => [...locs, data as PickupLocation]);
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
              <input
                type="number"
                value={settings.shipping_fee}
                onChange={(e) => setSettings({ ...settings, shipping_fee: Number(e.target.value) })}
                className="w-full px-3 py-2 border border-brand-border rounded-lg text-sm"
              />
              <p className="text-xs text-brand-muted mt-1">Aktuale: {formatPrice(settings.shipping_fee)}</p>
            </label>
            <label>
              <span className="text-xs font-medium text-brand-ink mb-1.5 block">Teksti i kohës së dërgesës</span>
              <input
                value={settings.delivery_time_text}
                onChange={(e) => setSettings({ ...settings, delivery_time_text: e.target.value })}
                className="w-full px-3 py-2 border border-brand-border rounded-lg text-sm"
              />
            </label>
            <label className="flex items-center gap-2 text-sm text-brand-ink">
              <input
                type="checkbox"
                checked={settings.pickup_enabled}
                onChange={(e) => setSettings({ ...settings, pickup_enabled: e.target.checked })}
              />
              Marrja në dyqan aktive
            </label>
          </div>
        )}

        {/* IutePay settings (disabled) */}
        <div className="border-t border-brand-border pt-4">
          <h4 className="text-sm font-semibold text-brand-ink mb-2">IutePay <span className="text-xs text-brand-muted font-normal">(e çaktivizuar për momentin)</span></h4>
          {settings && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 opacity-60">
              <label className="flex items-center gap-2 text-sm text-brand-ink">
                <input type="checkbox" checked={false} disabled />
                IutePay aktive (së shpejti)
              </label>
              <label>
                <span className="text-xs font-medium text-brand-ink mb-1.5 block">Minimumi (Lekë)</span>
                <input type="number" value={settings.iute_min} disabled className="w-full px-3 py-2 border border-brand-border rounded-lg text-sm bg-brand-bg" />
              </label>
              <label>
                <span className="text-xs font-medium text-brand-ink mb-1.5 block">Maksimumi (Lekë)</span>
                <input type="number" value={settings.iute_max} disabled className="w-full px-3 py-2 border border-brand-border rounded-lg text-sm bg-brand-bg" />
              </label>
            </div>
          )}
        </div>

        {message && <p className="text-sm text-green-700 bg-green-50 px-3 py-2 rounded-lg">{message}</p>}
        <button onClick={saveSettings} disabled={saving} className="bg-brand-red text-white px-4 py-2 rounded-lg text-sm font-medium disabled:opacity-60">
          {saving ? 'Po ruhet...' : 'Ruaj cilësimet'}
        </button>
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
