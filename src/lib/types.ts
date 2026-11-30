export interface StoreSettings {
  id: number;
  store_name: string;
  phone: string;
  email: string;
  hero_image: string;
  hero_title: string;
  hero_subtitle: string;
  primary_cta: string;
  primary_link: string;
  secondary_cta: string;
  secondary_link: string;
  updated_at: string;
  shipping_fee: number;
  delivery_time_text: string;
  pickup_enabled: boolean;
  iute_enabled: boolean;
  iute_min: number;
  iute_max: number;
  iute_admin_only: boolean;
  last_webhook_at: string | null;
  last_sync_at: string | null;
}

export interface StoreCategory {
  id: string;
  name: string;
  description: string;
  image: string;
  href: string;
  featured: boolean;
  sort_order: number;
  created_at: string;
}

export interface ColorVariant {
  name: string;
  hex: string;
  images?: string[];
}

export interface StorageVariant {
  name: string;
  adjustment: number;
}

export interface ConditionVariant {
  name: string;
  adjustment: number;
}

export interface StoreProduct {
  id: string;
  slug: string;
  name: string;
  brand: string;
  category: string;
  description: string;
  specs: string;
  old_price: number;
  price: number;
  images: string[];
  colors: ColorVariant[];
  storage_options: StorageVariant[];
  conditions: ConditionVariant[];
  featured: boolean;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface SocialLink {
  platform: string;
  url: string;
}

export interface StoreLocation {
  id: string;
  name: string;
  address: string;
  phone: string;
  maps_url: string;
  social_links: SocialLink[];
  sort_order: number;
  created_at: string;
}

export const CATEGORIES = ['Celular', 'Smartwatch', 'Tablet', 'Laptop', 'Aksesorë'] as const;
export type CategoryName = (typeof CATEGORIES)[number];

export const BRANDS = ['Apple', 'Samsung', 'Xiaomi', 'Google', 'Huawei', 'OnePlus', 'Sony', 'Anker', 'JBL', 'Honda', 'Ouxi'] as const;
export type BrandName = (typeof BRANDS)[number];

export const STORAGE_PRESETS = ['64 GB', '128 GB', '128 GB eSIM', '256 GB', '256 GB eSIM', '512 GB', '512 GB eSIM', '1 TB', '1 TB eSIM', '2 TB eSIM', '4GB/64GB', '4GB/128GB', '6GB/128GB', '6GB/256GB', '8GB/128GB', '8GB/256GB', '12GB/256GB', '12GB/512GB', '12GB/1TB', '16GB/1TB'] as const;

export interface PickupLocation {
  id: string;
  name: string;
  address: string;
  phone: string;
  hours: string;
  maps_url: string;
  sort_order: number;
  active: boolean;
  created_at: string;
}

export interface Address {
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
}

export type OrderStatus = 'new' | 'confirmed' | 'processing' | 'ready_or_shipped' | 'completed' | 'cancelled';
export type PaymentStatus = 'pending' | 'paid' | 'failed' | 'cancelled';
export type DeliveryMethod = 'delivery' | 'pickup';
export type PaymentMethod = 'cash' | 'iute';

export interface OrderItem {
  id: string;
  order_id: string;
  product_id: string;
  sku: string;
  name: string;
  options: { color: string; storage: string; condition: string };
  unit_price: number;
  qty: number;
  image_url: string;
  product_url: string;
  created_at: string;
}

export interface OrderEvent {
  id: string;
  order_id: string;
  type: string;
  from_status: OrderStatus | null;
  to_status: OrderStatus | null;
  note: string;
  created_at: string;
}

export interface Order {
  id: string;
  order_number: string;
  user_id: string;
  status: OrderStatus;
  delivery_method: DeliveryMethod;
  pickup_location_id: string | null;
  payment_method: PaymentMethod;
  payment_status: PaymentStatus;
  subtotal: number;
  shipping_fee: number;
  total: number;
  currency: string;
  contact_email: string;
  customer_name: string;
  phone: string;
  shipping_address: {
    address_line?: string;
    city?: string;
    zone?: string;
    notes?: string;
  };
  note: string;
  delivery_estimate: string;
  iute_status: string | null;
  iute_loan_amount: number | null;
  iute_session_id: string | null;
  iute_last_checked_at: string | null;
  created_at: string;
  updated_at: string;
}
