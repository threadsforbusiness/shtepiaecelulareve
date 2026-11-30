import { useEffect, useState, useCallback } from 'react';
import { supabase } from '@/lib/supabase';
import { formatPrice } from '@/lib/utils';
import type { Order, OrderItem, OrderEvent, OrderStatus } from '@/lib/types';

const STATUS_LABELS: Record<OrderStatus, string> = {
  new: 'E re', confirmed: 'Konfirmuar', processing: 'Në proces', ready_or_shipped: 'Gati/Dërguar', completed: 'Përfunduar', cancelled: 'Anuluar',
};

const STATUS_COLORS: Record<OrderStatus, string> = {
  new: 'bg-blue-100 text-blue-700', confirmed: 'bg-indigo-100 text-indigo-700', processing: 'bg-amber-100 text-amber-700',
  ready_or_shipped: 'bg-purple-100 text-purple-700', completed: 'bg-green-100 text-green-700', cancelled: 'bg-red-100 text-red-700',
};

const STATUS_OPTIONS: OrderStatus[] = ['new', 'confirmed', 'processing', 'ready_or_shipped', 'completed', 'cancelled'];

const PAYMENT_FILTERS = ['all', 'pending_iute', 'cash', 'iute'] as const;
type PaymentFilter = typeof PAYMENT_FILTERS[number];

const PAYMENT_FILTER_LABELS: Record<PaymentFilter, string> = {
  all: 'Të gjitha', pending_iute: 'Pagesa në pritje nga iute', cash: 'Cash', iute: 'IutePay',
};

export default function OrdersAdmin() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [orderItems, setOrderItems] = useState<OrderItem[]>([]);
  const [orderEvents, setOrderEvents] = useState<OrderEvent[]>([]);
  const [statusFilter, setStatusFilter] = useState<OrderStatus | 'all'>('all');
  const [paymentFilter, setPaymentFilter] = useState<PaymentFilter>('all');
  const [detailLoading, setDetailLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);

  const loadOrders = useCallback(() => {
    setLoading(true);
    let query = supabase.from('orders').select('*').order('created_at', { ascending: false }).limit(100);
    if (statusFilter !== 'all') query = query.eq('status', statusFilter);
    if (paymentFilter === 'cash') query = query.eq('payment_method', 'cash');
    else if (paymentFilter === 'iute') query = query.eq('payment_method', 'iute');
    else if (paymentFilter === 'pending_iute') query = query.eq('payment_method', 'iute').eq('payment_status', 'pending');
    query.then(({ data }) => {
      setOrders((data as Order[]) || []);
      setLoading(false);
    });
  }, [statusFilter, paymentFilter]);

  useEffect(() => { loadOrders(); }, [loadOrders]);

  const openOrder = async (order: Order) => {
    setSelectedOrder(order);
    setDetailLoading(true);
    const [itemsRes, eventsRes] = await Promise.all([
      supabase.from('order_items').select('*').eq('order_id', order.id).order('created_at', { ascending: true }),
      supabase.from('order_events').select('*').eq('order_id', order.id).order('created_at', { ascending: true }),
    ]);
    setOrderItems((itemsRes.data as OrderItem[]) || []);
    setOrderEvents((eventsRes.data as OrderEvent[]) || []);
    setDetailLoading(false);
  };

  const updateStatus = async (orderId: string, newStatus: OrderStatus) => {
    const order = orders.find((o) => o.id === orderId);
    const oldStatus = order?.status;
    const { error } = await supabase.from('orders').update({ status: newStatus, updated_at: new Date().toISOString() }).eq('id', orderId);
    if (error) return;
    await supabase.from('order_events').insert({
      order_id: orderId, type: 'status_change', from_status: oldStatus || null, to_status: newStatus,
      note: `Statusi ndryshuar në "${STATUS_LABELS[newStatus]}".`,
    });
    setOrders((prev) => prev.map((o) => o.id === orderId ? { ...o, status: newStatus } : o));
    if (selectedOrder?.id === orderId) setSelectedOrder((prev) => prev ? { ...prev, status: newStatus } : null);
    if (selectedOrder?.id === orderId) {
      const { data: newEvents } = await supabase.from('order_events').select('*').eq('order_id', orderId).order('created_at', { ascending: true });
      setOrderEvents((newEvents as OrderEvent[]) || []);
    }
  };

  const syncIute = async () => {
    if (!selectedOrder) return;
    setSyncing(true);
    const { data: sessionData } = await supabase.auth.getSession();
    const token = sessionData.session?.access_token;
    if (!token) { setSyncing(false); return; }
    const { data, error } = await supabase.functions.invoke('iute-sync', {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!error && data?.iute_status) {
      setSelectedOrder((prev) => prev ? {
        ...prev,
        iute_status: data.iute_status,
        iute_loan_amount: data.iute_loan_amount ?? prev.iute_loan_amount,
        payment_status: data.iute_status === 'PAID' ? 'paid' : data.iute_status === 'CANCELLED' ? 'cancelled' : prev.payment_status,
        status: data.iute_status === 'PAID' ? 'confirmed' : data.iute_status === 'CANCELLED' ? 'cancelled' : prev.status,
        iute_last_checked_at: new Date().toISOString(),
      } : null);
      setOrders((prev) => prev.map((o) => o.id === selectedOrder.id ? {
        ...o, iute_status: data.iute_status,
        payment_status: data.iute_status === 'PAID' ? 'paid' : data.iute_status === 'CANCELLED' ? 'cancelled' : o.payment_status,
        status: data.iute_status === 'PAID' ? 'confirmed' : data.iute_status === 'CANCELLED' ? 'cancelled' : o.status,
      } : o));
      const { data: newEvents } = await supabase.from('order_events').select('*').eq('order_id', selectedOrder.id).order('created_at', { ascending: true });
      setOrderEvents((newEvents as OrderEvent[]) || []);
    }
    setSyncing(false);
  };

  const newCount = orders.filter((o) => o.status === 'new').length;

  if (loading) return <p className="text-sm text-brand-muted">Po ngarkohet...</p>;

  return (
    <div className="space-y-4">
      {newCount > 0 && <p className="text-sm text-brand-red font-medium">{newCount} porosi të reja</p>}

      {/* Status filters */}
      <div className="flex gap-2 overflow-x-auto no-scrollbar">
        <button onClick={() => setStatusFilter('all')} className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap ${statusFilter === 'all' ? 'bg-brand-ink text-white' : 'bg-brand-bg text-brand-ink border border-brand-border'}`}>Të gjitha</button>
        {STATUS_OPTIONS.map((status) => (
          <button key={status} onClick={() => setStatusFilter(status)} className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap ${statusFilter === status ? 'bg-brand-ink text-white' : 'bg-brand-bg text-brand-ink border border-brand-border'}`}>{STATUS_LABELS[status]}</button>
        ))}
      </div>

      {/* Payment filters */}
      <div className="flex gap-2 overflow-x-auto no-scrollbar">
        {PAYMENT_FILTERS.map((pf) => (
          <button key={pf} onClick={() => setPaymentFilter(pf)} className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap ${paymentFilter === pf ? 'bg-brand-red text-white' : 'bg-brand-bg text-brand-ink border border-brand-border'}`}>{PAYMENT_FILTER_LABELS[pf]}</button>
        ))}
      </div>

      {orders.length === 0 ? (
        <p className="text-sm text-brand-muted py-8 text-center">Nuk ka porosi.</p>
      ) : (
        <div className="space-y-2">
          {orders.map((order) => (
            <button key={order.id} onClick={() => openOrder(order)} className="w-full text-left bg-white border border-brand-border rounded-card p-4 hover:border-brand-red/40 transition-colors">
              <div className="flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-semibold text-brand-ink">{order.order_number}</span>
                    <span className={`text-[10px] px-2 py-0.5 rounded-full font-medium ${STATUS_COLORS[order.status]}`}>{STATUS_LABELS[order.status]}</span>
                    {order.payment_method === 'iute' && (
                      <span className={`text-[10px] px-2 py-0.5 rounded-full font-medium ${order.payment_status === 'pending' ? 'bg-amber-100 text-amber-700' : order.payment_status === 'paid' ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}>
                        iute{order.iute_status ? ` · ${order.iute_status}` : ''}
                      </span>
                    )}
                    {order.payment_method === 'cash' && (
                      <span className="text-[10px] px-2 py-0.5 rounded-full font-medium bg-gray-100 text-gray-700">Cash</span>
                    )}
                  </div>
                  <p className="text-xs text-brand-muted mt-1">{order.customer_name} · {order.phone}</p>
                  <p className="text-xs text-brand-muted">{new Date(order.created_at).toLocaleString('sq-AL')}</p>
                </div>
                <div className="text-right shrink-0">
                  <p className="text-sm font-semibold text-brand-ink">{formatPrice(order.total)}</p>
                  <p className="text-xs text-brand-muted">{order.delivery_method === 'delivery' ? 'Dërgesë' : 'Marrje'}</p>
                </div>
              </div>
            </button>
          ))}
        </div>
      )}

      {selectedOrder && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" onClick={() => setSelectedOrder(null)}>
          <div className="bg-white rounded-card max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-lg font-semibold text-brand-ink">{selectedOrder.order_number}</h3>
                <p className="text-xs text-brand-muted">{new Date(selectedOrder.created_at).toLocaleString('sq-AL')}</p>
              </div>
              <button onClick={() => setSelectedOrder(null)} className="text-brand-muted hover:text-brand-ink text-xl">✕</button>
            </div>

            {/* Unpaid iute warning */}
            {selectedOrder.payment_method === 'iute' && selectedOrder.payment_status !== 'paid' && (
              <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 mb-4">
                <p className="text-sm text-amber-800 font-medium">Mos e dorëzo pa konfirmimin PAID</p>
              </div>
            )}

            <div className="grid grid-cols-2 gap-4 text-sm mb-4">
              <div><p className="text-brand-muted text-xs">Klienti</p><p className="text-brand-ink font-medium">{selectedOrder.customer_name}</p></div>
              <div><p className="text-brand-muted text-xs">Telefoni</p><p className="text-brand-ink font-medium">{selectedOrder.phone}</p></div>
              <div><p className="text-brand-muted text-xs">Email</p><p className="text-brand-ink font-medium">{selectedOrder.contact_email}</p></div>
              <div><p className="text-brand-muted text-xs">Dërgesa</p><p className="text-brand-ink font-medium">{selectedOrder.delivery_method === 'delivery' ? 'Dërgesë në adresë' : 'Marrje në dyqan'}</p></div>
              <div><p className="text-brand-muted text-xs">Pagesa</p><p className="text-brand-ink font-medium">{selectedOrder.payment_method === 'iute' ? 'IutePay' : 'Cash'} {selectedOrder.payment_status !== 'paid' && selectedOrder.payment_method === 'iute' && '(në pritje)'}</p></div>
              {selectedOrder.delivery_method === 'delivery' && selectedOrder.shipping_address && (
                <div className="col-span-2"><p className="text-brand-muted text-xs">Adresa</p><p className="text-brand-ink">{selectedOrder.shipping_address.address_line}, {selectedOrder.shipping_address.city}{selectedOrder.shipping_address.zone ? `, ${selectedOrder.shipping_address.zone}` : ''}</p></div>
              )}
              {selectedOrder.note && <div className="col-span-2"><p className="text-brand-muted text-xs">Shënim</p><p className="text-brand-ink">{selectedOrder.note}</p></div>}
            </div>

            {/* Iute sync info + button */}
            {selectedOrder.payment_method === 'iute' && (
              <div className="border border-brand-border rounded-lg p-3 mb-4 space-y-2">
                <div className="flex items-center justify-between">
                  <div className="text-xs space-y-1">
                    <p className="text-brand-muted">Statusi IUTE: <span className="text-brand-ink font-medium">{selectedOrder.iute_status || '—'}</span></p>
                    {selectedOrder.iute_loan_amount != null && <p className="text-brand-muted">Shuma e kredisë: <span className="text-brand-ink">{formatPrice(selectedOrder.iute_loan_amount)}</span></p>}
                    {selectedOrder.iute_last_checked_at && <p className="text-brand-muted">Kontrolluar: <span className="text-brand-ink">{new Date(selectedOrder.iute_last_checked_at).toLocaleString('sq-AL')}</span></p>}
                  </div>
                  <button onClick={syncIute} disabled={syncing} className="flex items-center gap-2 border border-brand-border text-brand-ink px-3 py-1.5 rounded-lg text-xs font-medium hover:bg-brand-bg disabled:opacity-60 shrink-0">
                    {syncing ? 'Po rifreskohet...' : 'Rifresko statusin nga IUTE'}
                  </button>
                </div>
              </div>
            )}

            <div className="mb-4">
              <label className="text-xs text-brand-muted block mb-1.5">Ndrysho statusin</label>
              <select value={selectedOrder.status} onChange={(e) => updateStatus(selectedOrder.id, e.target.value as OrderStatus)} className="w-full px-3 py-2 border border-brand-border rounded-lg text-sm">
                {STATUS_OPTIONS.map((s) => <option key={s} value={s}>{STATUS_LABELS[s]}</option>)}
              </select>
            </div>

            {detailLoading ? (
              <p className="text-sm text-brand-muted">Po ngarkohet...</p>
            ) : (
              <>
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

                <div className="border-t border-brand-border pt-3 space-y-1.5 mb-4">
                  <div className="flex justify-between text-sm text-brand-muted"><span>Nëntotali</span><span className="text-brand-ink">{formatPrice(selectedOrder.subtotal)}</span></div>
                  <div className="flex justify-between text-sm text-brand-muted"><span>Dërgesa</span><span className="text-brand-ink">{formatPrice(selectedOrder.shipping_fee)}</span></div>
                  <div className="flex justify-between text-base font-semibold text-brand-ink"><span>Totali</span><span>{formatPrice(selectedOrder.total)}</span></div>
                </div>

                {orderEvents.length > 0 && (
                  <>
                    <h4 className="text-sm font-semibold text-brand-ink mb-2">Historiku</h4>
                    <div className="space-y-2">
                      {orderEvents.map((event) => (
                        <div key={event.id} className="text-xs border-l-2 border-brand-border pl-3">
                          <p className="text-brand-ink">{event.note}</p>
                          <p className="text-brand-muted">{new Date(event.created_at).toLocaleString('sq-AL')}</p>
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
