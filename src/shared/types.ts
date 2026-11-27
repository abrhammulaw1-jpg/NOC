export type Language = 'en' | 'am';
export type UserRole = 'shipper' | 'driver' | 'admin';

export interface UserBundle {
  id: string;
  email: string;
  phone: string;
  fullName: string;
  role: UserRole;
  preferredLang: Language;
  isVerified: boolean;
  isActive: boolean;
  createdAt: string;
  shipperProfile: ShipperProfile | null;
  driverProfile: DriverProfile | null;
  vehicles: Vehicle[];
}

export interface ShipperProfile {
  id: string;
  user_id: string;
  company_name: string;
  business_license_no: string;
  tin_number: string;
  city: string;
  region: string;
  address: string;
  verified_status: 'pending' | 'verified' | 'rejected';
  total_shipments: number;
  rating_avg: number;
}

export interface DriverProfile {
  id: string;
  user_id: string;
  license_number: string;
  license_expiry: string;
  national_id: string;
  city: string;
  region: string;
  availability_status: 'available' | 'on_trip' | 'offline';
  verified_status: 'pending' | 'verified' | 'rejected';
  current_lat: number | null;
  current_lng: number | null;
  last_gps_at?: string | null;
  total_trips: number;
  rating_avg: number;
}

export interface Vehicle {
  id: string;
  driver_id: string;
  plate_number: string;
  vehicle_type: 'dry_van' | 'flatbed' | 'refrigerated' | 'tanker' | 'container_chassis' | 'pickup';
  make_model: string;
  year: number;
  capacity_tons: number;
  volume_m3: number;
  insurance_expiry: string;
  inspection_status: 'pending' | 'approved' | 'rejected';
}

export interface CargoRequest {
  id: string;
  shipper_id: string;
  title: string;
  cargo_type: string;
  weight_tons: number;
  volume_m3: number;
  origin_city: string;
  origin_region: string;
  origin_lat: number;
  origin_lng: number;
  destination_city: string;
  destination_region: string;
  destination_lat: number;
  destination_lng: number;
  distance_km: number;
  pickup_date: string;
  delivery_deadline: string;
  budget_etb: number;
  description: string;
  special_requirements: string;
  status: 'open' | 'bidding' | 'assigned' | 'in_transit' | 'delivered' | 'completed' | 'cancelled';
  created_at: string;
  shipper_name?: string;
  shipper_company?: string;
  shipper_verified_status?: string;
  shipper_rating?: number;
  pending_bids_count?: number;
}

export interface DriverBid {
  id: string;
  cargo_id: string;
  driver_id: string;
  vehicle_id: string;
  proposed_price_etb: number;
  estimated_hours: number;
  message: string;
  status: 'pending' | 'accepted' | 'rejected' | 'withdrawn';
  created_at: string;
  driver_name?: string;
  driver_rating?: number;
  driver_total_trips?: number;
  driver_verified_status?: string;
  plate_number?: string;
  vehicle_type?: string;
  make_model?: string;
  capacity_tons?: number;
}

export interface TransportOrder {
  id: string;
  cargo_id: string;
  shipper_id: string;
  driver_id: string;
  vehicle_id: string;
  bid_id: string;
  agreed_price_etb: number;
  tracking_code: string;
  status: 'assigned' | 'pickup_confirmed' | 'in_transit' | 'arrived' | 'delivered' | 'completed' | 'disputed' | 'cancelled';
  pickup_confirmed_at: string | null;
  delivered_at: string | null;
  delivery_otp: string;
  delivery_notes: string;
  proof_receiver_name: string;
  created_at: string;
  cargo_title?: string;
  cargo_type?: string;
  weight_tons?: number;
  origin_city?: string;
  origin_lat?: number;
  origin_lng?: number;
  destination_city?: string;
  destination_lat?: number;
  destination_lng?: number;
  distance_km?: number;
  shipper_name?: string;
  shipper_company?: string;
  driver_name?: string;
  driver_phone?: string;
  driver_current_lat?: number | null;
  driver_current_lng?: number | null;
  driver_last_gps_at?: string | null;
  plate_number?: string;
  vehicle_type?: string;
  make_model?: string;
  payment_status?: string | null;
  payment_provider?: string | null;
  payment_id?: string | null;
}

export interface GpsLog {
  id: string;
  order_id: string;
  driver_id: string;
  lat: number;
  lng: number;
  speed_kmh: number;
  heading_deg: number;
  location_label: string;
  accuracy_meters?: number;
  battery_pct?: number | null;
  source?: string;
  is_offline_queued?: number | boolean;
  recorded_at: string;
}

export interface GatewayConfigStatus {
  chapa: {
    configured: boolean;
    mode: 'sandbox' | 'live' | 'unconfigured';
    webhookSecretConfigured: boolean;
    requiredEnvVars: string[];
  };
  telebirr: {
    configured: boolean;
    mode: 'gateway' | 'unconfigured';
    publicKeyConfigured: boolean;
    requiredEnvVars: string[];
  };
  bank_transfer: {
    configured: boolean;
    mode: 'manual_escrow';
  };
}

export interface PaymentRecord {
  id: string;
  order_id: string;
  shipper_id: string;
  driver_id: string;
  amount_etb: number;
  platform_fee_etb: number;
  driver_payout_etb: number;
  provider: 'chapa' | 'telebirr' | 'bank_transfer';
  provider_tx_ref: string;
  bank_account_ref: string;
  checkout_url?: string;
  gateway_mode?: string;
  gateway_raw_status?: string;
  webhook_verified_at?: string | null;
  status: 'pending_verification' | 'escrow_held' | 'release_approved' | 'released' | 'refunded' | 'failed';
  receipt_note: string;
  created_at: string;
  tracking_code?: string;
  order_status?: string;
  cargo_title?: string;
  origin_city?: string;
  destination_city?: string;
  shipper_name?: string;
  driver_name?: string;
}

export interface TransactionRecord {
  id: string;
  payment_id: string;
  order_id: string;
  user_id: string;
  tx_type: 'escrow_deposit' | 'platform_fee' | 'driver_payout' | 'refund';
  amount_etb: number;
  currency: string;
  reference_code: string;
  description: string;
  created_at: string;
}

export interface NotificationItem {
  id: string;
  user_id: string;
  title_en: string;
  title_am: string;
  body_en: string;
  body_am: string;
  category: string;
  related_entity_type: string;
  related_entity_id: string;
  is_read: number | boolean;
  created_at: string;
}

export interface ReviewItem {
  id: string;
  order_id: string;
  reviewer_id: string;
  reviewee_id: string;
  rating: number;
  comment: string;
  created_at: string;
  reviewer_name: string;
  reviewee_name: string;
  tracking_code: string;
}

export interface ActiveDriverLocation {
  driver_id: string;
  driver_name: string;
  driver_phone: string;
  city: string;
  region: string;
  availability_status: 'available' | 'on_trip' | 'offline';
  current_lat: number;
  current_lng: number;
  last_gps_at: string | null;
  active_tracking_code: string | null;
  plate_number: string | null;
}

export interface AdminOverviewData {
  dbEngine?: 'postgres' | 'sqlite';
  gatewayConfig?: GatewayConfigStatus;
  metrics: {
    totalUsers: number;
    shippersCount: number;
    driversCount: number;
    openCargoCount: number;
    activeOrdersCount: number;
    completedOrdersCount: number;
    totalGmvEtb: number;
    escrowHeldEtb: number;
    realizedFeesEtb: number;
  };
  users: Array<{
    id: string;
    email: string;
    phone: string;
    full_name: string;
    role: UserRole;
    is_verified: number | boolean;
    is_active: number | boolean;
    created_at: string;
    company_name?: string;
    shipper_verified_status?: string;
    license_number?: string;
    driver_verified_status?: string;
    availability_status?: string;
    current_lat?: number | null;
    current_lng?: number | null;
    last_gps_at?: string | null;
  }>;
  vehicles: Array<Vehicle & { driver_name: string; driver_email: string }>;
  activeDriverLocations?: ActiveDriverLocation[];
  auditLogs: Array<{
    id: string;
    actor_user_id: string | null;
    actor_role: string;
    actor_name?: string;
    action: string;
    entity_type: string;
    entity_id: string;
    details_json: string;
    ip_address: string;
    created_at: string;
  }>;
  backups: Array<{
    id: string;
    file_name: string;
    size_bytes: number;
    row_counts_json: string;
    status: string;
    created_at: string;
  }>;
  corridorStats: Array<{
    corridor: string;
    loads_count: number;
    volume_etb: number;
  }>;
}
