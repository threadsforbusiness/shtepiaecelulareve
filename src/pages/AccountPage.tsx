import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Pencil, Plus, Trash2, Package, Loader2 } from 'lucide-react';
import { useAuth } from '@/lib/hooks';
import { supabase } from '@/lib/supabase';
import { formatPrice } from '@/lib/utils';
import { loadIute, iuteCheckout } from '@/lib/iute';
import type { Order, OrderItem, OrderStatus } from '@/lib/types';

type AccountTab = 'orders' | 'addresses' | 'profile';
type Profile = { full_name: string; phone: string };
type Address = {
  id: string;
  label: string;
  first_name: string;
  last_name: string;
  phone: string;
  address_line: string;
  city: string;
  zone: string;
  notes: string;
  is_default: boolean;
};

const STATUS_LABELS: Record<OrderStatus, string> = {
  new: 'E re',
  confirmed: 'Konfirmuar',
  processing: 'Në proces',
  ready_or_shipped: 'Gati/Dërguar',
  completed: 'Përfunduar',
  cancelled: 'Anuluar',
};

const STATUS_COLORS: Record<OrderStatus, string> = {
  new: 'bg-blue-100 text-blue-700',
  confirmed: 'bg-indigo-100 text-indigo-700',
  processing: 'bg-amber-100 text-amber-700',
  ready_or_shipped: 'bg-purple-100 text-purple-700',
  completed: 'bg-green-100 text-green-700',
  cancelled: 'bg-red-100 text-red-700',
};

const emptyAddress: Omit<Address, 'id'> = {
  label: '', first_name: '', last_name: '', phone: '', address_line: '', city: '', zone: '', notes: '', is_default: false,
};

export default function AccountPage() {
  const { user, loading } = useAuth();
  const [params, setParams] = useSearchParams();
  const [tab, setTab] = useState<AccountTab>((params.get('tab') as AccountTab) || 'orders');
  const [profile, setProfile] = useState<Profile>({ full_name: '', phone: '' });
  const [addresses, setAddresses] = useState<Address[]>([]);
  const [addressForm, setAddressForm] = useState<Omit<Address, 'id'> | null>(null);
  const [editingAddress, setEditingAddress] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [orders, setOrders] = useState<Order[]>([]);
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [orderItems, setOrderItems] = useState<OrderItem[]>([]);
  const [iuteActionLoading, setIuteActionLoading] = useState(false);

  useEffect(() => {
    const requestedTab = params.get('tab');
    if (requestedTab === 'addresses' || requestedTab === 'profile' || requestedTab === 'orders') setTab(requestedTab);
  }, [params]);

  useEffect(() => {
    if (!user) return;
    Promise.all([
      supabase.from('profiles').select('full_name, phone').eq('id', user.id).maybeSingle(),
      supabase.from('addresses').select('*').order('is_default', { ascending: false }).order('created_at', { ascending: false }),
      supabase.from('orders').select('*').order('created_at', { ascending: false }).limit(50),
    ]).then(([profileResult, addressResult, ordersResult]) => {
      if (profileResult.data) setProfile(profileResult.data as Profile);
      setAddresses((addressResult.data as Address[]) || []);
      setOrders((ordersResult.data as Order[]) || []);
    });
  }, [user]);

  const selectTab = (nextTab: AccountTab) => {
    setTab(nextTab);
    setParams(nextTab === 'orders' ? {} : { tab: nextTab });
    setMessage('');
    setError('');
  };

  const openOrder = async (order: Order) => {
    setSelectedOrder(order);
    const { data } = await supabase.from('order_items').select('*').eq('order_id', order.id).order('created_at', { ascending: true });
    setOrderItems((data as OrderItem[]) || []);
  };

  const reopenIute = async () => {
    if (!selectedOrder) return;
    setIuteActionLoading(true);
    const ok = await loadIute();
    if (!ok) { setIuteActionLoading(false); return; }
    const { data: sessionData } = await supabase.auth.getSession();
    const token = sessionData.session?.access_token;
    if (!token) { setIuteActionLoading(false); return; }
    const { data } = await supabase.functions.invoke('create-order', {
      body: JSON.stringify({ reopen_iute: true, order_number: selectedOrder.order_number }),
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    });
    if (data?.iute_payload) {
      iuteCheckout(data.iute_payload, {
        onSuccess: () => { setIuteActionLoading(false); setSelectedOrder(null); },
        onFailure: () => { setIuteActionLoading(false); },
      });
    } else {
      setIuteActionLoading(false);
    }
  };

  const switchToCash = async () => {
    if (!selectedOrder) return;
    await supabase.from('orders').update({ payment_method: 'cash', updated_at: new Date().toISOString() }).eq('id', selectedOrder.id);
    setOrders((prev) => prev.map((o) => o.id === selectedOrder.id ? { ...o, payment_method: 'cash' } : o));
    setSelectedOrder((prev) => prev ? { ...prev, payment_method: 'cash' } : null);
  };

  if (loading) return <div className="max-w-4xl mx-auto px-4 sm:px-6 py-16 text-sm text-brand-muted">Po ngarkohet...</div>;
  if (!user) return <div className="max-w-4xl mx-auto px-4 sm:px-6 py-16 text-center"><h1 className="text-2xl font-semibold text-brand-ink">Llogaria ime</h1><p className="text-sm text-brand-muted mt-2">Hyni në llogari për të parë të dhënat tuaja.</p><Link to="/" className="inline-block mt-5 bg-brand-red text-white px-5 py-2.5 rounded-lg text-sm font-medium">Kthehu në faqe</Link></div>;

  const saveProfile = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true); setError(''); setMessage('');
    const { error: saveError } = await supabase.from('profiles').update(profile).eq('id', user.id);
    setSaving(false);
    if (saveError) setError('Profili nuk u ruajt. Provoni përsëri.');
    else setMessage('Profili u ruajt.');
  };

  const saveAddress = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!addressForm || !addressForm.first_name || !addressForm.address_line || !addressForm.city || !addressForm.phone) {
      setError('Plotësoni emrin, telefonin, adresën dhe qytetin.');
      return;
    }
    setSaving(true); setError(''); setMessage('');
    if (addressForm.is_default) await supabase.from('addresses').update({ is_default: false }).eq('user_id', user.id);
    const result = editingAddress
      ? await supabase.from('addresses').update(addressForm).eq('id', editingAddress).eq('user_id', user.id)
      : await supabase.from('addresses').insert(addressForm);
    setSaving(false);
    if (result.error) { setError('Adresa nuk u ruajt. Provoni përsëri.'); return; }
    setAddressForm(null); setEditingAddress(null); setMessage('Adresa u ruajt.');
    const { data } = await supabase.from('addresses').select('*').order('is_default', { ascending: false }).order('created_at', { ascending: false });
    setAddresses((data as Address[]) || []);
  };

  const removeAddress = async (id: string) => {
    const { error: removeError } = await supabase.from('addresses').delete().eq('id', id).eq('user_id', user.id);
    if (removeError) setError('Adresa nuk u fshi. Provoni përsëri.');
    else setAddresses((items) => items.filter((item) => item.id !== id));
  };

  const setDefault = async (id: string) => {
    await supabase.from('addresses').update({ is_default: false }).eq('user_id', user.id);
    const { error: updateError } = await supabase.from('addresses').update({ is_default: true }).eq('id', id).eq('user_id', user.id);
    if (updateError) { setError('Adresa kryesore nuk u ndryshua.'); return; }
    setAddresses((items) => items.map((item) => ({ ...item, is_default: item.id === id })));
  };

  return (
    <section className="max-w-4xl mx-auto px-4 sm:px-6 py-10">
      <h1 className="text-2xl sm:text-3xl font-semibold text-brand-ink">Llogaria ime</h1>
      <p className="text-sm text-brand-muted mt-1">{user.email}</p>
      <div className="flex gap-2 overflow-x-auto no-scrollbar border-b border-brand-border mt-8 mb-6">
        {([['orders', 'Porositë e mia'], ['addresses', 'Adresat'], ['profile', 'Profili']] as [AccountTab, string][]).map(([id, label]) => (
          <button key={id} onClick={() => selectTab(id)} className={`px-4 py-2.5 text-sm font-medium whitespace-nowrap border-b-2 ${tab === id ? 'text-brand-red border-brand-red' : 'text-brand-muted border-transparent'}`}>{label}</button>
        ))}
      </div>
      {message && <p className="text-sm text-green-700 bg-green-50 px-3 py-2 rounded-lg mb-4">{message}</p>}
      {error && <p className="text-sm text-brand-red bg-brand-bg px-3 py-2 rounded-lg mb-4">{error}</p>}

      {tab === 'orders' && (
        <div className="space-y-3">
          {orders.length === 0 ? (
            <div className="border border-brand-border rounded-card p-8 text-center">
              <Package className="w-10 h-10 mx-auto text-brand-muted/40" />
              <p className="text-brand-muted text-sm mt-3">Nuk keni porosi ende.</p>
              <Link to="/" className="inline-block mt-4 bg-brand-red text-white px-5 py-2 rounded-lg text-sm font-medium">Vazhdo blerjet</Link>
            </div>
          ) : (
            orders.map((order) => (
              <button key={order.id} onClick={() => openOrder(order)} className="w-full text-left bg-white border border-brand-border rounded-card p-4 hover:border-brand-red/40 transition-colors">
                <div className="flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-brand-ink">{order.order_number}</span>
                      <span className={`text-[10px] px-2 py-0.5 rounded-full font-medium ${STATUS_COLORS[order.status]}`}>{STATUS_LABELS[order.status]}</span>
                    </div>
                    <p className="text-xs text-brand-muted mt-1">{new Date(order.created_at).toLocaleDateString('sq-AL')}</p>
                    <p className="text-xs text-brand-muted">{order.delivery_method === 'delivery' ? 'Dërgesë' : 'Marrje në dyqan'}</p>
                  </div>
                  <span className="text-sm font-semibold text-brand-ink shrink-0">{formatPrice(order.total)}</span>
                </div>
              </button>
            ))
          )}
        </div>
      )}
      {tab === 'addresses' && (
        <div className="space-y-4">
          {!addressForm && <button onClick={() => { setAddressForm(emptyAddress); setEditingAddress(null); setError(''); }} className="inline-flex items-center gap-2 bg-brand-red text-white px-4 py-2.5 rounded-lg text-sm font-medium"><Plus className="w-4 h-4" /> Shto adresë</button>}
          {addressForm && <AddressForm form={addressForm} setForm={setAddressForm} onSubmit={saveAddress} onCancel={() => { setAddressForm(null); setEditingAddress(null); }} saving={saving} />}
          {addresses.length === 0 && !addressForm && <p className="text-sm text-brand-muted py-8">Nuk keni adresa të ruajtura.</p>}
          {addresses.map((address) => <div key={address.id} className="border border-brand-border rounded-card p-4 flex items-start justify-between gap-4"><div><div className="flex items-center gap-2"><p className="font-medium text-brand-ink">{address.label || 'Adresa ime'}</p>{address.is_default && <span className="text-xs text-green-700 bg-green-50 px-2 py-1 rounded-full">Kryesore</span>}</div><p className="text-sm text-brand-muted mt-2">{address.first_name} {address.last_name}<br />{address.address_line}, {address.city}{address.zone ? `, ${address.zone}` : ''}<br />{address.phone}</p></div><div className="flex items-center gap-2"><button onClick={() => { setAddressForm({ ...address }); setEditingAddress(address.id); }} aria-label="Edito"><Pencil className="w-4 h-4 text-brand-muted" /></button><button onClick={() => removeAddress(address.id)} aria-label="Fshi"><Trash2 className="w-4 h-4 text-brand-muted hover:text-brand-red" /></button>{!address.is_default && <button onClick={() => setDefault(address.id)} className="text-xs text-brand-red">Vendos kryesore</button>}</div></div>)}
        </div>
      )}
      {tab === 'profile' && <ProfileForm profile={profile} setProfile={setProfile} onSubmit={saveProfile} saving={saving} />}

      {selectedOrder && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" onClick={() => setSelectedOrder(null)}>
          <div className="bg-white rounded-card max-w-lg w-full max-h-[90vh] overflow-y-auto p-6" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-semibold text-brand-ink">{selectedOrder.order_number}</h3>
              <button onClick={() => setSelectedOrder(null)} className="text-brand-muted hover:text-brand-ink text-xl">✕</button>
            </div>
            <div className="grid grid-cols-2 gap-3 text-sm mb-4">
              <div><p className="text-brand-muted text-xs">Statusi</p><span className={`inline-block text-[10px] px-2 py-0.5 rounded-full font-medium ${STATUS_COLORS[selectedOrder.status]}`}>{STATUS_LABELS[selectedOrder.status]}</span></div>
              <div><p className="text-brand-muted text-xs">Data</p><p className="text-brand-ink">{new Date(selectedOrder.created_at).toLocaleString('sq-AL')}</p></div>
              <div><p className="text-brand-muted text-xs">Dërgesa</p><p className="text-brand-ink">{selectedOrder.delivery_method === 'delivery' ? 'Dërgesë' : 'Marrje'}</p></div>
              <div><p className="text-brand-muted text-xs">Pagesa</p><p className="text-brand-ink">{selectedOrder.payment_method === 'iute' ? 'IutePay' : 'Para në dorëzim'}{selectedOrder.payment_status === 'pending' && selectedOrder.payment_method === 'iute' && ' (në pritje)'}</p></div>
            </div>
            {selectedOrder.payment_method === 'iute' && selectedOrder.payment_status === 'pending' && (
              <div className="flex gap-2 mt-4">
                <button onClick={reopenIute} disabled={iuteActionLoading} className="flex items-center gap-2 bg-brand-ink text-white px-4 py-2 rounded-lg text-sm font-medium disabled:opacity-60">
                  {iuteActionLoading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Hap përsëri iute
                </button>
                <button onClick={switchToCash} className="border border-brand-border text-brand-ink px-4 py-2 rounded-lg text-sm font-medium hover:bg-brand-bg">
                  Ndrysho në Paguaj Cash
                </button>
              </div>
            )}
            <h4 className="text-sm font-semibold text-brand-ink mb-2">Artikujt</h4>
            <div className="space-y-2 mb-4">
              {orderItems.map((item) => (
                <div key={item.id} className="flex gap-3 text-sm border border-brand-border rounded-lg p-2">
                  <img src={item.image_url} alt="" className="w-10 h-10 object-contain bg-brand-bg rounded shrink-0" />
                  <div className="flex-1 min-w-0">
                    <p className="text-brand-ink line-clamp-1">{item.name}</p>
                    <p className="text-brand-muted text-xs">{item.qty} × {formatPrice(item.unit_price)}</p>
                  </div>
                  <span className="text-brand-ink font-medium shrink-0">{formatPrice(item.unit_price * item.qty)}</span>
                </div>
              ))}
            </div>
            <div className="border-t border-brand-border pt-3 space-y-1.5">
              <div className="flex justify-between text-sm text-brand-muted"><span>Nëntotali</span><span className="text-brand-ink">{formatPrice(selectedOrder.subtotal)}</span></div>
              <div className="flex justify-between text-sm text-brand-muted"><span>Dërgesa</span><span className="text-brand-ink">{formatPrice(selectedOrder.shipping_fee)}</span></div>
              <div className="flex justify-between text-base font-semibold text-brand-ink"><span>Totali</span><span>{formatPrice(selectedOrder.total)}</span></div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

function AddressForm({ form, setForm, onSubmit, onCancel, saving }: { form: Omit<Address, 'id'>; setForm: (form: Omit<Address, 'id'>) => void; onSubmit: (event: React.FormEvent) => void; onCancel: () => void; saving: boolean }) {
  const update = (field: keyof Omit<Address, 'id'>, value: string | boolean) => setForm({ ...form, [field]: value });
  return <form onSubmit={onSubmit} className="border border-brand-border rounded-card p-5 grid grid-cols-1 sm:grid-cols-2 gap-4"><AccountField label="Etiketa"><input value={form.label} onChange={(event) => update('label', event.target.value)} className={fieldClass} placeholder="Shtëpi" /></AccountField><AccountField label="Emri"><input value={form.first_name} onChange={(event) => update('first_name', event.target.value)} className={fieldClass} /></AccountField><AccountField label="Mbiemri"><input value={form.last_name} onChange={(event) => update('last_name', event.target.value)} className={fieldClass} /></AccountField><AccountField label="Telefoni"><input value={form.phone} onChange={(event) => update('phone', event.target.value)} className={fieldClass} /></AccountField><AccountField label="Adresa" wide><input value={form.address_line} onChange={(event) => update('address_line', event.target.value)} className={fieldClass} /></AccountField><AccountField label="Qyteti"><input value={form.city} onChange={(event) => update('city', event.target.value)} className={fieldClass} /></AccountField><AccountField label="Zona"><input value={form.zone} onChange={(event) => update('zone', event.target.value)} className={fieldClass} /></AccountField><AccountField label="Shënime" wide><textarea value={form.notes} onChange={(event) => update('notes', event.target.value)} className={fieldClass} rows={2} /></AccountField><label className="sm:col-span-2 flex items-center gap-2 text-sm text-brand-ink"><input type="checkbox" checked={form.is_default} onChange={(event) => update('is_default', event.target.checked)} /> Vendose si adresë kryesore</label><div className="sm:col-span-2 flex justify-end gap-3"><button type="button" onClick={onCancel} className="px-4 py-2 text-sm text-brand-muted">Anulo</button><button disabled={saving} className="px-4 py-2 bg-brand-red text-white rounded-lg text-sm">{saving ? 'Po ruhet...' : 'Ruaj adresën'}</button></div></form>;
}

function ProfileForm({ profile, setProfile, onSubmit, saving }: { profile: Profile; setProfile: (profile: Profile) => void; onSubmit: (event: React.FormEvent) => void; saving: boolean }) {
  const [password, setPassword] = useState('');
  const [passwordMessage, setPasswordMessage] = useState('');
  const updatePassword = async (event: React.FormEvent) => {
    event.preventDefault();
    if (password.length < 8) { setPasswordMessage('Fjalëkalimi duhet të ketë të paktën 8 karaktere.'); return; }
    const { error } = await supabase.auth.updateUser({ password });
    setPasswordMessage(error ? 'Fjalëkalimi nuk u ndryshua.' : 'Fjalëkalimi u ndryshua.');
    if (!error) setPassword('');
  };
  return <div className="space-y-6 max-w-xl"><form onSubmit={onSubmit} className="space-y-4"><AccountField label="Emri"><input value={profile.full_name} onChange={(event) => setProfile({ ...profile, full_name: event.target.value })} className={fieldClass} /></AccountField><AccountField label="Telefoni"><input value={profile.phone} onChange={(event) => setProfile({ ...profile, phone: event.target.value })} className={fieldClass} /></AccountField><button disabled={saving} className="bg-brand-red text-white px-4 py-2 rounded-lg text-sm">{saving ? 'Po ruhet...' : 'Ruaj profilin'}</button></form><form onSubmit={updatePassword} className="border-t border-brand-border pt-6 space-y-4"><h2 className="font-medium text-brand-ink">Ndrysho fjalëkalimin</h2><input type="password" minLength={8} value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Fjalëkalimi i ri" className={fieldClass} />{passwordMessage && <p className="text-sm text-brand-muted">{passwordMessage}</p>}<button className="border border-brand-border text-brand-ink px-4 py-2 rounded-lg text-sm">Ndrysho fjalëkalimin</button></form></div>;
}

const fieldClass = 'w-full px-3 py-2.5 border border-brand-border rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-ring';
function AccountField({ label, children, wide = false }: { label: string; children: React.ReactNode; wide?: boolean }) { return <label className={wide ? 'sm:col-span-2' : ''}><span className="text-xs font-medium text-brand-ink mb-1.5 block">{label}</span>{children}</label>; }
