import { useEffect, useState } from 'react';
import { Link, useParams, useLocation } from 'react-router-dom';
import { CheckCircle, Clock, Package, Truck, MapPin } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/hooks';
import { formatPrice } from '@/lib/utils';
import type { Order, OrderItem } from '@/lib/types';

export default function ConfirmationPage() {
  const { orderNumber } = useParams<{ orderNumber: string }>();
  const location = useLocation();
  const iuteMessage = (location.state as { iuteMessage?: string } | null)?.iuteMessage;
  const { user, loading: authLoading } = useAuth();
  const [order, setOrder] = useState<Order | null>(null);
  const [orderItems, setOrderItems] = useState<OrderItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    if (!user || !orderNumber) return;
    supabase
      .from('orders')
      .select('*')
      .eq('order_number', orderNumber)
      .maybeSingle()
      .then(({ data }) => {
        if (!data) { setNotFound(true); setLoading(false); return; }
        setOrder(data as Order);
        supabase
          .from('order_items')
          .select('*')
          .eq('order_id', (data as Order).id)
          .order('created_at', { ascending: true })
          .then(({ data: items }) => {
            setOrderItems((items as OrderItem[]) || []);
            setLoading(false);
          });
      });
  }, [user, orderNumber]);

  if (authLoading || loading) {
    return <div className="max-w-3xl mx-auto px-4 sm:px-6 py-20 text-sm text-brand-muted">Po ngarkohet...</div>;
  }

  if (notFound || !order) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-20 text-center">
        <h1 className="text-2xl font-semibold text-brand-ink">Porosia nuk u gjet</h1>
        <Link to="/" className="inline-block mt-6 bg-brand-red text-white px-6 py-2.5 rounded-lg text-sm font-medium">Kthehu në faqe</Link>
      </div>
    );
  }

  const isIutePending = order.payment_method === 'iute' && order.payment_status === 'pending';

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-10">
      <div className="text-center mb-8">
        {isIutePending ? (
          <Clock className="w-14 h-14 mx-auto text-amber-500" />
        ) : (
          <CheckCircle className="w-14 h-14 mx-auto text-green-600" />
        )}
        <h1 className="text-2xl sm:text-3xl font-semibold text-brand-ink mt-4">
          {isIutePending ? 'Porosia u krijua' : 'Porosia u plotësua!'}
        </h1>
        <p className="text-sm text-brand-muted mt-2">Numri i porosisë: <span className="font-semibold text-brand-ink">{order.order_number}</span></p>
        {iuteMessage && (
          <p className="text-sm text-amber-700 bg-amber-50 px-4 py-3 rounded-lg mt-4 max-w-md mx-auto">{iuteMessage}</p>
        )}
      </div>

      <div className="border border-brand-border rounded-card p-5 bg-white mb-6">
        <h2 className="text-sm font-semibold text-brand-ink mb-4">Detajet e dërgesës</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
          <div className="flex items-start gap-2">
            {order.delivery_method === 'delivery' ? <Truck className="w-4 h-4 text-brand-muted mt-0.5" /> : <MapPin className="w-4 h-4 text-brand-muted mt-0.5" />}
            <div>
              <p className="text-brand-muted">Mënyra</p>
              <p className="text-brand-ink font-medium">{order.delivery_method === 'delivery' ? 'Dërgesë në adresë' : 'Marrje në dyqan'}</p>
            </div>
          </div>
          <div className="flex items-start gap-2">
            <Package className="w-4 h-4 text-brand-muted mt-0.5" />
            <div>
              <p className="text-brand-muted">Pagesa</p>
              <p className="text-brand-ink font-medium">
                {order.payment_method === 'iute' ? 'IutePay' : 'Para në dorëzim (Cash)'}
                {isIutePending && <span className="text-amber-600 ml-1">(në pritje)</span>}
              </p>
            </div>
          </div>
        </div>
        {order.delivery_method === 'delivery' && order.shipping_address && (
          <div className="mt-4 text-sm">
            <p className="text-brand-muted">Adresa</p>
            <p className="text-brand-ink">{order.shipping_address.address_line}, {order.shipping_address.city}{order.shipping_address.zone ? `, ${order.shipping_address.zone}` : ''}</p>
          </div>
        )}
        <div className="mt-4 text-sm">
          <p className="text-brand-muted">Kontakt</p>
          <p className="text-brand-ink">{order.customer_name} · {order.phone} · {order.contact_email}</p>
        </div>
      </div>

      <div className="border border-brand-border rounded-card p-5 bg-white mb-6">
        <h2 className="text-sm font-semibold text-brand-ink mb-4">Artikujt</h2>
        <div className="space-y-3">
          {orderItems.map((item) => (
            <div key={item.id} className="flex gap-3 text-sm">
              <img src={item.image_url} alt={item.name} className="w-12 h-12 object-contain bg-brand-bg rounded shrink-0" />
              <div className="flex-1 min-w-0">
                <p className="text-brand-ink font-medium line-clamp-1">{item.name}</p>
                <p className="text-brand-muted text-xs">
                  {item.options.color !== '—' && `${item.options.color} · `}
                  {item.options.storage !== '—' && `${item.options.storage} · `}
                  {item.options.condition !== '—' && item.options.condition}
                </p>
                <p className="text-brand-muted text-xs">{item.qty} × {formatPrice(item.unit_price)}</p>
              </div>
              <span className="text-brand-ink font-medium shrink-0">{formatPrice(item.unit_price * item.qty)}</span>
            </div>
          ))}
        </div>
        <div className="border-t border-brand-border mt-4 pt-3 space-y-1.5">
          <div className="flex justify-between text-sm text-brand-muted"><span>Nëntotali</span><span className="text-brand-ink">{formatPrice(order.subtotal)}</span></div>
          <div className="flex justify-between text-sm text-brand-muted"><span>Dërgesa</span><span className="text-brand-ink">{order.shipping_fee === 0 ? 'Falas' : formatPrice(order.shipping_fee)}</span></div>
          <div className="flex justify-between text-base font-semibold text-brand-ink pt-2 border-t border-brand-border"><span>Totali</span><span>{formatPrice(order.total)}</span></div>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row gap-3 justify-center">
        <Link to="/llogaria" className="text-center bg-brand-red text-white px-6 py-2.5 rounded-lg text-sm font-medium hover:bg-brand-red/90">Porositë e mia</Link>
        <Link to="/" className="text-center border border-brand-border text-brand-ink px-6 py-2.5 rounded-lg text-sm font-medium hover:bg-brand-bg">Vazhdo blerjet</Link>
      </div>
    </div>
  );
}
