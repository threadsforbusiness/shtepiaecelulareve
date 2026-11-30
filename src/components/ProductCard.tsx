import { useNavigate, Link } from 'react-router-dom';
import { ShoppingCart } from 'lucide-react';
import { useState } from 'react';
import type { StoreProduct } from '@/lib/types';
import { computeVariantPrice, formatPrice } from '@/lib/utils';
import { useCart } from '@/lib/cart';

export default function ProductCard({ product }: { product: StoreProduct }) {
  const savings = product.old_price > product.price ? product.old_price - product.price : 0;
  const { addItem } = useCart();
  const navigate = useNavigate();
  const [added, setAdded] = useState(false);

  const handleAddToCart = (event: React.MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    const color = product.colors[0]?.name || '—';
    const storage = product.storage_options[0]?.name || '—';
    const condition = product.conditions[0]?.name || '—';
    const storageAdj = product.storage_options[0]?.adjustment ?? 0;
    const conditionAdj = product.conditions[0]?.adjustment ?? 0;
    const unitPrice = computeVariantPrice(product, storageAdj, conditionAdj);
    addItem(product, { color, storage, condition }, unitPrice);
    setAdded(true);
    setTimeout(() => setAdded(false), 1500);
  };

  return (
    <div
      role="link"
      onClick={() => navigate(`/product/${product.slug}`)}
      className="group flex flex-col bg-white border border-brand-border rounded-card overflow-hidden hover:border-brand-red/40 transition-all hover:shadow-sm cursor-pointer"
    >
      <div className="aspect-square bg-brand-bg overflow-hidden p-3 sm:p-4 flex items-center justify-center">
        <img
          src={product.images[0]}
          alt={product.name}
          loading="lazy"
          className="w-full h-full object-contain group-hover:scale-105 transition-transform duration-300"
        />
      </div>

      <div className="p-3 sm:p-4 flex flex-col gap-2 flex-1">
        {product.colors.length > 0 && (
          <div className="flex items-center gap-1.5">
            {product.colors.slice(0, 5).map((c) => (
              <span
                key={c.name}
                className="w-3 h-3 rounded-full border border-brand-border"
                style={{ backgroundColor: c.hex }}
                title={c.name}
              />
            ))}
          </div>
        )}

        <h3 className="text-sm font-medium text-brand-ink leading-snug line-clamp-2">{product.name}</h3>

        <div className="mt-auto">
          {product.old_price > product.price && product.price > 0 && (
            <p className="text-xs text-brand-muted line-through">{formatPrice(product.old_price)}</p>
          )}
          <p className={`text-lg font-normal ${product.price > 0 ? 'text-brand-ink' : 'text-brand-red'}`}>
            {product.price > 0 ? formatPrice(product.price) : 'Rezervo Tani'}
          </p>
          {savings > 0 && (
            <p className="text-xs text-brand-red font-medium mt-0.5">Ju kurseni {formatPrice(savings)}</p>
          )}
        </div>

        {product.price > 0 && (
          <button
            onClick={handleAddToCart}
            className="flex items-center justify-center gap-1.5 w-full bg-brand-ink text-white px-3 py-2 rounded-lg text-xs font-semibold hover:bg-brand-ink/90 transition-colors"
          >
            <ShoppingCart className="w-3.5 h-3.5" />
            {added ? 'U shtua!' : 'Shto në shportë'}
          </button>
        )}
      </div>
    </div>
  );
}
