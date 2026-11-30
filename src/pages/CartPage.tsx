import { Link } from 'react-router-dom';
import { Trash2, Minus, Plus, ShoppingCart } from 'lucide-react';
import { useCart } from '@/lib/cart';
import { formatPrice } from '@/lib/utils';

export default function CartPage() {
  const { items, subtotal, updateQty, removeItem } = useCart();

  if (items.length === 0) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-20 text-center">
        <ShoppingCart className="w-12 h-12 mx-auto text-brand-muted/40" />
        <h1 className="text-2xl font-semibold text-brand-ink mt-4">Shporta juaj</h1>
        <p className="text-sm text-brand-muted mt-2">Shporta është bosh për momentin.</p>
        <Link to="/" className="inline-block mt-6 bg-brand-red text-white px-6 py-2.5 rounded-lg text-sm font-medium hover:bg-brand-red/90">
          Vazhdo blerjet
        </Link>
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-10">
      <h1 className="text-2xl sm:text-3xl font-semibold text-brand-ink mb-8">Shporta juaj</h1>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        <div className="lg:col-span-2 space-y-4">
          {items.map((item) => (
            <div key={item.key} className="flex gap-4 border border-brand-border rounded-card p-4 bg-white">
              <Link to={`/product/${item.product.slug}`} className="shrink-0">
                <img
                  src={item.product.images[0]}
                  alt={item.product.name}
                  className="w-20 h-20 sm:w-24 sm:h-24 object-contain bg-brand-bg rounded-lg"
                />
              </Link>
              <div className="flex-1 min-w-0">
                <Link to={`/product/${item.product.slug}`} className="text-sm font-medium text-brand-ink hover:text-brand-red line-clamp-2">
                  {item.product.name}
                </Link>
                <p className="text-xs text-brand-muted mt-1">
                  {item.options.color !== '—' && `Ngjyra: ${item.options.color} · `}
                  {item.options.storage !== '—' && `Memoria: ${item.options.storage} · `}
                  {item.options.condition !== '—' && `Cilësia: ${item.options.condition}`}
                </p>
                <p className="text-sm font-medium text-brand-ink mt-1">{formatPrice(item.unitPrice)}</p>
                <div className="flex items-center gap-3 mt-3">
                  <div className="flex items-center border border-brand-border rounded-lg">
                    <button onClick={() => updateQty(item.key, item.qty - 1)} className="px-2 py-1.5 text-brand-muted hover:text-brand-ink" aria-label="Pakëso">
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <span className="px-3 text-sm font-medium text-brand-ink min-w-8 text-center">{item.qty}</span>
                    <button onClick={() => updateQty(item.key, item.qty + 1)} className="px-2 py-1.5 text-brand-muted hover:text-brand-ink" aria-label="Shto">
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <button onClick={() => removeItem(item.key)} className="flex items-center gap-1 text-xs text-brand-muted hover:text-brand-red">
                    <Trash2 className="w-3.5 h-3.5" /> Hiq
                  </button>
                </div>
              </div>
              <div className="text-right shrink-0">
                <p className="text-sm font-semibold text-brand-ink">{formatPrice(item.unitPrice * item.qty)}</p>
              </div>
            </div>
          ))}
        </div>

        <div className="lg:col-span-1">
          <div className="border border-brand-border rounded-card p-5 bg-white sticky top-24">
            <h2 className="text-sm font-semibold text-brand-ink mb-4">Përmbledhje</h2>
            <div className="flex justify-between text-sm text-brand-muted mb-2">
              <span>Nëntotali</span>
              <span className="text-brand-ink font-medium">{formatPrice(subtotal)}</span>
            </div>
            <p className="text-xs text-brand-muted mb-4">Çmimi i dërgesës llogaritet në hapin e porosisë.</p>
            <Link
              to="/porosia"
              className="block text-center bg-brand-red text-white px-6 py-3 rounded-lg text-sm font-semibold hover:bg-brand-red/90 transition-colors"
            >
              Vazhdo me porosinë
            </Link>
            <Link to="/" className="block text-center text-sm text-brand-muted hover:text-brand-ink mt-3">
              Vazhdo blerjet
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
