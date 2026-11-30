import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Truck, MapPin, Banknote, Lock, Loader2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/hooks';
import { useCart } from '@/lib/cart';
import { formatPrice } from '@/lib/utils';
import { loadIute, iuteCheckout, hasIutePublicKey } from '@/lib/iute';
import type { StoreSettings, PickupLocation, Address } from '@/lib/types';

export default function CheckoutPage() {
  const { user, isAdmin, loading: authLoading } = useAuth();
  const { items, subtotal, clear } = useCart();
  const navigate = useNavigate();

  const [settings, setSettings] = useState<StoreSettings | null>(null);
  const [pickupLocations, setPickupLocations] = useState<PickupLocation[]>([]);
  const [addresses, setAddresses] = useState<Address[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [iuteReady, setIuteReady] = useState(false);
  const [iuteLoading, setIuteLoading] = useState(false);
  const [popupOpen, setPopupOpen] = useState(false);
  const [infoMessage, setInfoMessage] = useState('');

  const [deliveryMethod, setDeliveryMethod] = useState<'delivery' | 'pickup'>('delivery');
  const [paymentMethod, setPaymentMethod] = useState<'cash' | 'iute'>('cash');
  const [pickupLocationId, setPickupLocationId] = useState('');
  const [selectedAddressId, setSelectedAddressId] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [addressLine, setAddressLine] = useState('');
  const [city, setCity] = useState('');
  const [zone, setZone] = useState('');
  const [note, setNote] = useState('');

  useEffect(() => {
    Promise.all([
      supabase.from('store_settings').select('*').eq('id', 1).maybeSingle(),
      supabase.from('pickup_locations').select('*').eq('active', true).order('sort_order', { ascending: true }),
    ]).then(([settingsRes, locationsRes]) => {
      setSettings(settingsRes.data as StoreSettings | null);
      setPickupLocations((locationsRes.data as PickupLocation[]) || []);
      setLoading(false);
    });
  }, []);

  useEffect(() => {
    if (!user) return;
    supabase.from('profiles').select('full_name, phone').eq('id', user.id).maybeSingle().then(({ data }) => {
      if (data) {
        setCustomerName(data.full_name || '');
        setPhone(data.phone || '');
        setEmail(user.email || '');
      }
    });
    supabase.from('addresses').select('*').order('is_default', { ascending: false }).order('created_at', { ascending: false }).then(({ data }) => {
      setAddresses((data as Address[]) || []);
    });
  }, [user]);

  const shippingFee = useMemo(() => {
    if (deliveryMethod === 'pickup') return 0;
    return settings?.shipping_fee ?? 300;
  }, [deliveryMethod, settings]);

  const total = subtotal + shippingFee;

  // Determine if IutePay should be available
  const iuteAvailable = useMemo(() => {
    if (!settings?.iute_enabled) return false;
    if (total < (settings.iute_min || 20000) || total > (settings.iute_max || 600000)) return false;
    if (settings.iute_admin_only && !isAdmin) return false;
    if (!hasIutePublicKey()) return false;
    if (!iuteReady) return false;
    return true;
  }, [settings, total, isAdmin, iuteReady]);

  // Preload IUTE script when iute_enabled and user is admin (or admin_only is off)
  useEffect(() => {
    if (!settings?.iute_enabled) return;
    if (settings.iute_admin_only && !isAdmin) return;
    if (!hasIutePublicKey()) return;

    setIuteLoading(true);
    loadIute().then((ok) => {
      setIuteReady(ok);
      setIuteLoading(false);
    });
  }, [settings, isAdmin]);

  useEffect(() => {
    if (selectedAddressId) {
      const addr = addresses.find((a) => a.id === selectedAddressId);
      if (addr) {
        setCustomerName(`${addr.first_name} ${addr.last_name}`.trim() || customerName);
        setPhone(addr.phone || phone);
        setAddressLine(addr.address_line || '');
        setCity(addr.city || '');
        setZone(addr.zone || '');
      }
    }
  }, [selectedAddressId]);

  const validate = (): string | null => {
    if (!customerName.trim()) return 'Plotësoni emrin.';
    if (!phone.trim()) return 'Plotësoni numrin e telefonit.';
    if (!email.trim()) return 'Plotësoni emailin.';
    if (deliveryMethod === 'delivery') {
      if (!addressLine.trim()) return 'Plotësoni adresën.';
      if (!city.trim()) return 'Plotësoni qytetin.';
    }
    if (deliveryMethod === 'pickup' && !pickupLocationId) return 'Zgjidhni pikën e marrjes.';
    return null;
  };

  const createOrder = useCallback(async (method: 'cash' | 'iute'): Promise<{ id: string; order_number: string; total: number; iute_payload?: Record<string, unknown> } | null> => {
    const { data: sessionData } = await supabase.auth.getSession();
    const token = sessionData.session?.access_token;
    if (!token) { setError('Sesioni ka skaduar. Hyni përsëri.'); return null; }

    const payload = {
      items: items.map((item) => ({ product_id: item.product.id, options: item.options, qty: item.qty })),
      delivery_method: deliveryMethod,
      pickup_location_id: deliveryMethod === 'pickup' ? pickupLocationId : null,
      payment_method: method,
      customer_name: customerName.trim(),
      phone: phone.trim(),
      contact_email: email.trim(),
      shipping_address: deliveryMethod === 'delivery' ? { address_line: addressLine.trim(), city: city.trim(), zone: zone.trim(), notes: note.trim() } : {},
      note: note.trim(),
    };

    const { data, error: fnError } = await supabase.functions.invoke('create-order', {
      body: JSON.stringify(payload),
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    });

    if (fnError) throw fnError;
    if (!data || data.error) { setError(data?.error || 'Porosia nuk u krijua. Provoni përsëri.'); return null; }
    return data;
  }, [items, deliveryMethod, pickupLocationId, customerName, phone, email, addressLine, city, zone, note]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    setInfoMessage('');
    const validationError = validate();
    if (validationError) { setError(validationError); return; }

    setSubmitting(true);
    try {
      if (paymentMethod === 'iute') {
        // Create order first (status new, payment_status pending, iute_status PENDING)
        const orderData = await createOrder('iute');
        if (!orderData || !orderData.iute_payload) {
          setSubmitting(false);
          return;
        }

        // Clear cart — order is created
        clear();

        // Open IUTE popup with server-built payload
        setPopupOpen(true);
        iuteCheckout(orderData.iute_payload, {
          onSuccess: () => {
            setPopupOpen(false);
            setSubmitting(false);
            setInfoMessage('');
            navigate(`/porosia/${orderData.order_number}`, {
              state: { iuteMessage: 'Aplikimi juaj po përpunohet nga IuteCredit. Do të njoftoheni sapo të konfirmohet.' },
            });
          },
          onFailure: (result) => {
            setPopupOpen(false);
            setSubmitting(false);
            const errMsg = result?.error || 'Pagesa me IutePay dështoi. Porosia mbetet në pritje; mund ta provosh përsëri nga Porositë e mia.';
            setError(errMsg);
          },
        });

        // Detect popup closed (check container after a delay)
        setTimeout(() => {
          const container = document.querySelector('.iute-checkout-container');
          if (!container) {
            console.info('popup closed');
            setPopupOpen(false);
            setSubmitting(false);
            if (!error) {
              setInfoMessage('Pagesa nuk u përfundua. Porosia mbetet në pritje; mund ta provosh përsëri nga Porositë e mia.');
            }
          }
        }, 3000);
      } else {
        // Cash order
        const orderData = await createOrder('cash');
        if (!orderData) { setSubmitting(false); return; }
        clear();
        navigate(`/porosia/${orderData.order_number}`);
      }
    } catch {
      setError('Porosia nuk u krijua. Provoni përsëri.');
    }
    setSubmitting(false);
  };

  if (authLoading || loading) {
    return <div className="max-w-3xl mx-auto px-4 sm:px-6 py-20 text-sm text-brand-muted">Po ngarkohet...</div>;
  }

  if (!user) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-20 text-center">
        <h1 className="text-2xl font-semibold text-brand-ink">Porosia</h1>
        <p className="text-sm text-brand-muted mt-2">Hyni në llogari për të vazhduar me porosinë.</p>
        <Link to="/llogaria" className="inline-block mt-6 bg-brand-red text-white px-6 py-2.5 rounded-lg text-sm font-medium">Hyr në llogari</Link>
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-20 text-center">
        <h1 className="text-2xl font-semibold text-brand-ink">Porosia</h1>
        <p className="text-sm text-brand-muted mt-2">Shporta është bosh.</p>
        <Link to="/" className="inline-block mt-6 bg-brand-red text-white px-6 py-2.5 rounded-lg text-sm font-medium">Vazhdo blerjet</Link>
      </div>
    );
  }

  const iuteMin = settings?.iute_min || 20000;
  const iuteMax = settings?.iute_max || 600000;
  const showIuteOption = settings?.iute_enabled && (!settings.iute_admin_only || isAdmin) && hasIutePublicKey();

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-10">
      {popupOpen && (
        <div className="fixed inset-0 z-[2147483646] bg-white/80 flex items-center justify-center">
          <div className="text-center">
            <Loader2 className="w-8 h-8 animate-spin mx-auto text-brand-red" />
            <p className="text-sm font-medium text-brand-ink mt-3">Po hapet iute...</p>
          </div>
        </div>
      )}

      <h1 className="text-2xl sm:text-3xl font-semibold text-brand-ink mb-8">Porosia</h1>

      <form onSubmit={submit} className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        <div className="lg:col-span-2 space-y-6">
          {/* Delivery method */}
          <section className="border border-brand-border rounded-card p-5 bg-white">
            <h2 className="text-sm font-semibold text-brand-ink mb-4">Mënyra e dërgesës</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setDeliveryMethod('delivery')}
                className={`flex items-start gap-3 p-4 rounded-lg border text-left transition-all ${deliveryMethod === 'delivery' ? 'border-brand-ring ring-2 ring-brand-ring/20 bg-brand-ring/5' : 'border-brand-border hover:border-brand-red/40'}`}
              >
                <Truck className="w-5 h-5 text-brand-ink shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm font-medium text-brand-ink">Dërgesë në adresë</p>
                  <p className="text-xs text-brand-muted mt-0.5">{settings?.delivery_time_text || '24 deri 48 orë'} · {formatPrice(shippingFee)}</p>
                </div>
              </button>
              {settings?.pickup_enabled && (
                <button
                  type="button"
                  onClick={() => setDeliveryMethod('pickup')}
                  className={`flex items-start gap-3 p-4 rounded-lg border text-left transition-all ${deliveryMethod === 'pickup' ? 'border-brand-ring ring-2 ring-brand-ring/20 bg-brand-ring/5' : 'border-brand-border hover:border-brand-red/40'}`}
                >
                  <MapPin className="w-5 h-5 text-brand-ink shrink-0 mt-0.5" />
                  <div>
                    <p className="text-sm font-medium text-brand-ink">Marrje në dyqan</p>
                    <p className="text-xs text-brand-muted mt-0.5">Falas</p>
                  </div>
                </button>
              )}
            </div>

            {deliveryMethod === 'pickup' && (
              <div className="mt-4">
                <label className="text-xs text-brand-muted block mb-1.5">Zgjidhni pikën e marrjes</label>
                <select value={pickupLocationId} onChange={(e) => setPickupLocationId(e.target.value)} className="w-full px-3 py-2.5 border border-brand-border rounded-lg text-sm">
                  <option value="">— Zgjidhni —</option>
                  {pickupLocations.map((loc) => (
                    <option key={loc.id} value={loc.id}>{loc.name} — {loc.address}</option>
                  ))}
                </select>
              </div>
            )}
          </section>

          {/* Contact + address */}
          <section className="border border-brand-border rounded-card p-5 bg-white space-y-4">
            <h2 className="text-sm font-semibold text-brand-ink">Të dhënat e kontaktit</h2>
            {addresses.length > 0 && deliveryMethod === 'delivery' && (
              <div>
                <label className="text-xs text-brand-muted block mb-1.5">Përdor adresën e ruajtur</label>
                <select value={selectedAddressId} onChange={(e) => setSelectedAddressId(e.target.value)} className="w-full px-3 py-2.5 border border-brand-border rounded-lg text-sm">
                  <option value="">— Fut adresë manualisht —</option>
                  {addresses.map((a) => (
                    <option key={a.id} value={a.id}>{a.label || a.address_line} — {a.city}</option>
                  ))}
                </select>
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Field label="Emri i plotë"><input value={customerName} onChange={(e) => setCustomerName(e.target.value)} className={inputClass} /></Field>
              <Field label="Telefoni"><input value={phone} onChange={(e) => setPhone(e.target.value)} className={inputClass} /></Field>
              <Field label="Email" wide><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className={inputClass} /></Field>
              {deliveryMethod === 'delivery' && (
                <>
                  <Field label="Adresa" wide><input value={addressLine} onChange={(e) => setAddressLine(e.target.value)} className={inputClass} /></Field>
                  <Field label="Qyteti"><input value={city} onChange={(e) => setCity(e.target.value)} className={inputClass} /></Field>
                  <Field label="Zona"><input value={zone} onChange={(e) => setZone(e.target.value)} className={inputClass} /></Field>
                </>
              )}
              <Field label="Shënim (opsionale)" wide><textarea value={note} onChange={(e) => setNote(e.target.value)} className={inputClass} rows={2} /></Field>
            </div>
          </section>

          {/* Payment */}
          <section className="border border-brand-border rounded-card p-5 bg-white">
            <h2 className="text-sm font-semibold text-brand-ink mb-4">Mënyra e pagesës</h2>
            <button
              type="button"
              onClick={() => setPaymentMethod('cash')}
              className={`w-full flex items-start gap-3 p-4 rounded-lg border text-left transition-all ${paymentMethod === 'cash' ? 'border-brand-ring ring-2 ring-brand-ring/20 bg-brand-ring/5' : 'border-brand-border hover:border-brand-red/40'}`}
            >
              <Banknote className="w-5 h-5 text-brand-ink shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-medium text-brand-ink">Para në dorëzim (Cash)</p>
                <p className="text-xs text-brand-muted mt-0.5">Paguani kur të merrni produktin.</p>
              </div>
            </button>

            {showIuteOption && iuteAvailable && (
              <button
                type="button"
                onClick={() => setPaymentMethod('iute')}
                className={`w-full flex items-start gap-3 p-4 rounded-lg border text-left transition-all mt-3 ${paymentMethod === 'iute' ? 'border-brand-ring ring-2 ring-brand-ring/20 bg-brand-ring/5' : 'border-brand-border hover:border-brand-red/40'}`}
              >
                <img src="/iute.png" alt="Iute" className="w-12 h-6 object-contain shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm font-medium text-brand-ink">Paguaj me iute (me këste)</p>
                  <p className="text-xs text-brand-muted mt-0.5">Pagesa me këste përmes IuteCredit.</p>
                </div>
              </button>
            )}

            {showIuteOption && !iuteAvailable && !iuteLoading && (
              <div className="flex items-start gap-3 p-4 rounded-lg border border-brand-border mt-3 opacity-60">
                <Lock className="w-5 h-5 text-brand-muted shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm font-medium text-brand-muted">Paguaj me iute (me këste)</p>
                  <p className="text-xs text-brand-muted mt-0.5">
                    {total < iuteMin || total > iuteMax
                      ? `IutePay është i disponueshëm për porosi nga ${formatPrice(iuteMin)} deri në ${formatPrice(iuteMax)} L`
                      : 'IutePay nuk është i disponueshëm tani. Zgjidh Paguaj Cash ose na shkruaj në WhatsApp.'}
                  </p>
                </div>
              </div>
            )}

            {!showIuteOption && settings?.iute_enabled && settings.iute_admin_only && !isAdmin && (
              <div className="flex items-start gap-3 p-4 rounded-lg border border-brand-border mt-3 opacity-60">
                <Lock className="w-5 h-5 text-brand-muted shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm font-medium text-brand-muted">IutePay (Së shpejti)</p>
                  <p className="text-xs text-brand-muted mt-0.5">Pagesa me këste do të jetë e disponueshme së shpejti.</p>
                </div>
              </div>
            )}
          </section>
        </div>

        {/* Summary */}
        <div className="lg:col-span-1">
          <div className="border border-brand-border rounded-card p-5 bg-white sticky top-24">
            <h2 className="text-sm font-semibold text-brand-ink mb-4">Përmbledhja e porosisë</h2>
            <div className="space-y-2 mb-4 max-h-48 overflow-y-auto">
              {items.map((item) => (
                <div key={item.key} className="flex gap-2 text-xs">
                  <img src={item.product.images[0]} alt="" className="w-10 h-10 object-contain bg-brand-bg rounded shrink-0" />
                  <div className="flex-1 min-w-0">
                    <p className="text-brand-ink line-clamp-1">{item.product.name}</p>
                    <p className="text-brand-muted">{item.qty} × {formatPrice(item.unitPrice)}</p>
                  </div>
                  <span className="text-brand-ink font-medium shrink-0">{formatPrice(item.unitPrice * item.qty)}</span>
                </div>
              ))}
            </div>
            <div className="border-t border-brand-border pt-3 space-y-1.5">
              <div className="flex justify-between text-sm text-brand-muted"><span>Nëntotali</span><span className="text-brand-ink">{formatPrice(subtotal)}</span></div>
              <div className="flex justify-between text-sm text-brand-muted"><span>Dërgesa</span><span className="text-brand-ink">{shippingFee === 0 ? 'Falas' : formatPrice(shippingFee)}</span></div>
              <div className="flex justify-between text-base font-semibold text-brand-ink pt-2 border-t border-brand-border"><span>Totali</span><span>{formatPrice(total)}</span></div>
            </div>
            {infoMessage && <p className="text-sm text-amber-700 bg-amber-50 px-3 py-2 rounded-lg mt-4">{infoMessage}</p>}
            {error && <p className="text-sm text-brand-red bg-brand-bg px-3 py-2 rounded-lg mt-4">{error}</p>}
            <button type="submit" disabled={submitting} className="w-full bg-brand-red text-white px-6 py-3 rounded-lg text-sm font-semibold hover:bg-brand-red/90 transition-colors mt-4 disabled:opacity-60 flex items-center justify-center gap-2">
              {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
              {submitting ? 'Po procesohet...' : paymentMethod === 'iute' ? `Vazhdo me iute — ${formatPrice(total)}` : 'Plotëso porosinë'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}

const inputClass = 'w-full px-3 py-2.5 border border-brand-border rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-ring';
function Field({ label, children, wide = false }: { label: string; children: React.ReactNode; wide?: boolean }) {
  return <label className={wide ? 'sm:col-span-2' : ''}><span className="text-xs font-medium text-brand-ink mb-1.5 block">{label}</span>{children}</label>;
}
