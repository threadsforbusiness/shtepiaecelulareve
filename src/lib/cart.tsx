import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { supabase } from './supabase';
import { computeVariantPrice } from './utils';
import { useAuth } from './hooks';
import type { StoreProduct } from './types';

export type CartOptions = { color: string; storage: string; condition: string };
export type CartItem = { key: string; product: StoreProduct; options: CartOptions; unitPrice: number; qty: number };

type CartContextValue = {
  items: CartItem[];
  count: number;
  subtotal: number;
  addItem: (product: StoreProduct, options: CartOptions, unitPrice: number) => void;
  updateQty: (key: string, qty: number) => void;
  removeItem: (key: string) => void;
  clear: () => void;
};

const STORAGE_KEY = 'shtepia_cart';
const CartContext = createContext<CartContextValue | null>(null);

function itemKey(productId: string, options: CartOptions) {
  return `${productId}:${options.color}:${options.storage}:${options.condition}`;
}

function recomputeUnitPrice(product: StoreProduct, options: CartOptions): number {
  const storageAdj = product.storage_options.find((s) => s.name === options.storage)?.adjustment ?? 0;
  const conditionAdj = product.conditions.find((c) => c.name === options.condition)?.adjustment ?? 0;
  return computeVariantPrice(product, storageAdj, conditionAdj);
}

function readStoredItems(): CartItem[] {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    return stored ? (JSON.parse(stored) as CartItem[]) : [];
  } catch {
    return [];
  }
}

function mergeItems(server: CartItem[], local: CartItem[]): CartItem[] {
  const map = new Map<string, CartItem>();
  for (const item of server) map.set(item.key, { ...item });
  for (const item of local) {
    const existing = map.get(item.key);
    if (existing) existing.qty = Math.min(99, existing.qty + item.qty);
    else map.set(item.key, { ...item });
  }
  return Array.from(map.values());
}

export function CartProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [items, setItems] = useState<CartItem[]>(readStoredItems);
  const mergedRef = useRef<string | null>(null);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  }, [items]);

  useEffect(() => {
    if (!user || mergedRef.current === user.id) return;
    mergedRef.current = user.id;
    const merge = async () => {
      const { data } = await supabase
        .from('cart_items')
        .select('id, product_id, options, qty, store_products(*)')
        .eq('user_id', user.id);
      const serverItems: CartItem[] = (data || []).flatMap((row) => {
        const product = Array.isArray(row.store_products) ? row.store_products[0] : row.store_products;
        if (!product) return [];
        const options = row.options as CartOptions;
        return [{ key: itemKey(product.id, options), product: product as StoreProduct, options, unitPrice: recomputeUnitPrice(product as StoreProduct, options), qty: row.qty }];
      });
      const localItems = readStoredItems();
      const merged = mergeItems(serverItems, localItems);
      for (const item of localItems) {
        const mergedItem = merged.find((m) => m.key === item.key);
        if (mergedItem) await supabase.rpc('upsert_cart_item', { p_product_id: item.product.id, p_options: item.options, p_qty: mergedItem.qty });
      }
      setItems(merged);
    };
    void merge();
  }, [user]);

  const syncServerItem = useCallback((product: StoreProduct, options: CartOptions, qty: number) => {
    if (!user) return;
    void supabase.rpc('upsert_cart_item', { p_product_id: product.id, p_options: options, p_qty: qty });
  }, [user]);

  const value = useMemo<CartContextValue>(() => ({
    items,
    count: items.reduce((sum, item) => sum + item.qty, 0),
    subtotal: items.reduce((sum, item) => sum + item.unitPrice * item.qty, 0),
    addItem: (product, options, unitPrice) => {
      const key = itemKey(product.id, options);
      setItems((current) => {
        const found = current.find((item) => item.key === key);
        const nextQty = found ? Math.min(99, found.qty + 1) : 1;
        const next = found
          ? current.map((item) => item.key === key ? { ...item, qty: nextQty } : item)
          : [...current, { key, product, options, unitPrice, qty: 1 }];
        syncServerItem(product, options, nextQty);
        return next;
      });
    },
    updateQty: (key, qty) => {
      if (qty < 1) return;
      setItems((current) => {
        const item = current.find((entry) => entry.key === key);
        if (item) syncServerItem(item.product, item.options, Math.min(99, qty));
        return current.map((entry) => entry.key === key ? { ...entry, qty: Math.min(99, qty) } : entry);
      });
    },
    removeItem: (key) => {
      setItems((current) => {
        const item = current.find((entry) => entry.key === key);
        if (user && item) {
          void supabase.from('cart_items')
            .select('id').eq('user_id', user.id).eq('product_id', item.product.id)
            .eq('options', item.options).maybeSingle()
            .then(({ data }) => { if (data) void supabase.rpc('remove_cart_item', { p_id: data.id }); });
        }
        return current.filter((entry) => entry.key !== key);
      });
    },
    clear: () => {
      setItems([]);
      if (user) void supabase.rpc('clear_cart_items');
    },
  }), [items, user, syncServerItem]);

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  const context = useContext(CartContext);
  if (!context) throw new Error('useCart must be used inside CartProvider');
  return context;
}
