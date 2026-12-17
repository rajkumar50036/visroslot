// Slotora Multi-Tenant SaaS Type Definitions

export type UserRole = 'OWNER' | 'STAFF' | 'ADMIN';

export type AppointmentStatus = 
  | 'PENDING'
  | 'CONFIRMED'
  | 'COMPLETED'
  | 'CANCELLED'
  | 'NO_SHOW';

export type SubscriptionStatus = 
  | 'TRIALING'
  | 'ACTIVE'
  | 'PAST_DUE'
  | 'CANCELLED';

export interface Profile {
  id: string;
  email: string;
  full_name?: string | null;
  avatar_url?: string | null;
  role: UserRole;
  created_at: string;
  updated_at: string;
}

export interface SubscriptionPlan {
  id: string;
  name: string;
  price_monthly: number;
  currency: string;
  max_bookings_per_month: number;
  max_staff_members: number;
  features: string[];
  is_active: boolean;
  created_at: string;
}

export type BusinessVerificationStatus = 'pending' | 'approved' | 'rejected' | 'suspended';
export type PublicProfileStatus = 'pending' | 'approved' | 'rejected' | 'suspended';

export interface Business {
  id: string;
  owner_id: string;
  owner_email?: string;
  name: string;
  slug: string;
  category: string;
  email: string;
  phone: string;
  address?: string | null;
  landmark?: string | null;
  city: string;
  state?: string | null;
  postal_code?: string | null;
  country: string;
  latitude?: number | null;
  longitude?: number | null;
  google_maps_url?: string | null;
  googleMapsUrl?: string | null;
  website?: string | null;
  timezone: string;
  currency: string;
  currency_symbol: string;
  description?: string | null;
  logo_url?: string | null;
  cover_image_url?: string | null;
  store_photos?: string[];
  slot_interval_minutes: number;
  buffer_minutes: number;
  min_advance_hours: number;
  max_advance_days: number;
  max_customers_per_slot?: number;
  maxCustomersPerSlot?: number;
  plan?: string;
  subscription_status?: string;
  subscription_expires_at?: string;
  booking_quota_reached?: boolean;
  lifetime_free?: boolean;
  discovery_enabled?: boolean;
  verification_status?: BusinessVerificationStatus;
  public_profile_status?: PublicProfileStatus;
  verified_at?: string | null;
  searchable_service_categories?: string[];
  average_rating?: number;
  total_reviews?: number;
  rating_breakdown?: Record<string, number>;
  is_demo?: boolean;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface DiscoveryServiceHighlight {
  id: string;
  name: string;
  price: number;
  currency: string;
  duration_minutes: number;
}

export interface DiscoveryConfirmedSlot {
  date: string;
  startTime: string;
  formattedTime: string;
  label: string;
  remainingSpots: number;
}

export interface DiscoveryStoreCardItem {
  id: string;
  name: string;
  slug: string;
  category: string;
  description?: string | null;
  logoUrl?: string | null;
  photoUrl?: string | null;
  verified: boolean;
  verificationStatus: BusinessVerificationStatus;
  publicProfileStatus: PublicProfileStatus;
  address: string;
  city: string;
  state?: string | null;
  postalCode?: string | null;
  latitude: number | null;
  longitude: number | null;
  coordinatesVerified?: boolean;
  distanceKm: number | null;
  distanceUnavailableReason?: string | null;
  isOutsideSelectedLocality?: boolean;
  directionsUrl: string;
  matchedService: DiscoveryServiceHighlight;
  services: DiscoveryServiceHighlight[];
  startingPrice: number;
  currencySymbol: string;
  averageRating: number | null;
  totalReviews: number;
  isOpenNow?: boolean | null;
  hoursLabel?: string | null;
  nextAvailableSlot: DiscoveryConfirmedSlot | null;
}

export type StoreSuggestionStatus =
  | "pending_review"
  | "approved_for_outreach"
  | "rejected"
  | "duplicate";

export interface StoreSuggestionRecord {
  id: string;
  business_name: string;
  category: string;
  address: string;
  area: string;
  map_location?: string | null;
  contact_details?: string | null;
  social_or_website?: string | null;
  status: StoreSuggestionStatus;
  submitted_by_uid?: string | null;
  submitted_by_email?: string | null;
  admin_notes?: string | null;
  created_at: string;
  updated_at?: string;
}

export interface DiscoveryPriceComparisonGroup {
  serviceKey: string;
  serviceLabel: string;
  entries: Array<{
    businessId: string;
    businessName: string;
    slug: string;
    serviceName: string;
    price: number;
    currencySymbol: string;
    distanceKm: number | null;
    verified: boolean;
    averageRating: number | null;
    totalReviews: number;
  }>;
}

export interface Subscription {
  id: string;
  business_id: string;
  plan_id: string;
  status: SubscriptionStatus;
  current_period_start: string;
  current_period_end: string;
  created_at: string;
  updated_at: string;
}

export interface Service {
  id: string;
  business_id: string;
  name: string;
  description?: string | null;
  duration_minutes: number;
  price: number;
  currency: string;
  image_url?: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface StaffCrmPermissions {
  can_view_customers?: boolean;
  can_view_all_notes?: boolean;
  can_add_notes?: boolean;
  can_edit_own_notes?: boolean;
  can_view_restricted_notes?: boolean;
  can_manage_merges?: boolean;
}

export interface Staff {
  id: string;
  business_id: string;
  user_id?: string | null;
  name: string;
  email?: string | null;
  phone?: string | null;
  role_title: string;
  role?: string;
  avatar_url?: string | null;
  permissions?: StaffCrmPermissions;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface StaffService {
  id: string;
  staff_id: string;
  service_id: string;
  created_at: string;
}

export interface BusinessHour {
  id: string;
  business_id: string;
  day_of_week: number; // 0 = Sunday, 1 = Monday...
  is_open: boolean;
  open_time: string; // "09:00:00"
  close_time: string; // "19:00:00"
  created_at: string;
  updated_at: string;
}

export interface BusinessBreak {
  id: string;
  business_id: string;
  day_of_week: number;
  start_time: string;
  end_time: string;
  label: string;
  created_at: string;
}

export interface BusinessHoliday {
  id: string;
  business_id: string;
  holiday_date: string; // YYYY-MM-DD
  reason: string;
  created_at: string;
}

export interface CustomerMergeCandidate {
  candidate_customer_id: string;
  candidate_customer_code?: string;
  candidate_name: string;
  candidate_phone?: string | null;
  candidate_email?: string | null;
  reason: string;
  detected_at: string;
}

export interface Customer {
  id: string;
  customer_code?: string;
  business_id: string;
  full_name: string;
  email: string;
  phone: string;
  normalized_phone?: string;
  photo_url?: string | null;
  notes?: string | null;
  tags?: string[];
  total_bookings: number;
  total_appointments?: number;
  completed_appointments?: number;
  cancelled_appointments?: number;
  no_show_appointments?: number;
  upcoming_appointments?: number;
  first_appointment_date?: string | null;
  last_appointment_date?: string | null;
  last_visit_at?: string | null;
  phone_verified?: boolean;
  verification_status?: 'VERIFIED' | 'UNVERIFIED';
  verification_method?: string | null;
  verified_at?: string | null;
  is_returning_customer?: boolean;
  customer_label?: 'Returning Customer' | 'New Customer';
  pending_merge_candidate?: CustomerMergeCandidate | null;
  merged_into?: string | null;
  created_at: string;
  updated_at: string;
}

export type CustomerNoteVisibility = 'ALL_STAFF' | 'OWNER_ONLY';

export interface CustomerNote {
  id: string;
  customer_id: string;
  business_id: string;
  author_uid: string;
  author_name: string;
  author_role: 'OWNER' | 'STAFF';
  staff_id?: string | null;
  visibility: CustomerNoteVisibility;
  content: string;
  is_deleted?: boolean;
  created_at: string;
  updated_at: string;
}

export interface CustomerNoteAudit {
  id: string;
  note_id: string;
  customer_id: string;
  business_id: string;
  actor_uid: string;
  actor_name: string;
  actor_role: 'OWNER' | 'STAFF';
  action: 'CREATED' | 'EDITED' | 'DELETED';
  previous_content?: string | null;
  new_content?: string | null;
  created_at: string;
}

export interface CustomerVerificationRecord {
  id: string;
  customer_id: string;
  business_id: string;
  phone: string;
  email?: string | null;
  verification_method: 'OTP_EMAIL' | 'OTP_SMS' | 'OWNER_MANUAL';
  verification_status: 'VERIFIED' | 'FAILED' | 'PENDING';
  verified_at: string;
  created_at: string;
}

export interface Appointment {
  id: string;
  business_id: string;
  service_id: string;
  staff_id?: string | null;
  customer_id: string;
  booking_reference: string;
  appointment_date: string; // YYYY-MM-DD
  start_time: string; // HH:MM:SS
  end_time: string; // HH:MM:SS
  status: AppointmentStatus;
  service_price: number;
  customer_notes?: string | null;
  notes?: string | null;
  cancellation_reason?: string | null;
  created_at: string;
  updated_at: string;
  // Firestore flat document snapshots
  customer_name?: string | null;
  customer_email?: string | null;
  customer_phone?: string | null;
  service_name?: string | null;
  staff_name?: string | null;
  management_token?: string | null;
  // Joined fields for display
  service?: Service;
  staff?: Staff | null;
  customer?: Customer;
  is_reviewed?: boolean;
  reviewed_at?: string;
  review_id?: string;
  review_invitation_sent_at?: string;
  // Server-computed manual payment summary (paise)
  payment_status?: AppointmentPaymentStatus;
  paid_amount_paise?: number;
  refund_amount_paise?: number;
  net_paid_amount_paise?: number;
  last_payment_at?: string;
}

export type AppointmentPaymentStatus =
  | "UNRECORDED"
  | "UNPAID"
  | "PARTIAL"
  | "PAID"
  | "PARTIALLY_REFUNDED"
  | "REFUNDED";

export type AppointmentPaymentMethod = "CASH" | "UPI" | "CARD" | "ONLINE" | "OTHER";

export interface AppointmentPaymentEntry {
  id: string;
  business_id: string;
  appointment_id: string;
  type: "PAYMENT" | "REFUND";
  amount_paise: number;
  method: AppointmentPaymentMethod;
  recorded_by_uid: string;
  recorded_by_email?: string | null;
  note?: string | null;
  original_payment_id?: string | null;
  idempotency_key: string;
  created_at: string;
}

export type ReviewStatus = 'PUBLISHED' | 'PENDING' | 'HIDDEN' | 'REPORTED';

export interface OwnerResponse {
  response_text: string;
  responded_at: string;
  updated_at: string;
}

export interface Review {
  id: string;
  business_id: string;
  appointment_id: string;
  customer_id?: string | null;
  customer_name: string;
  customer_email?: string | null;
  customer_phone?: string | null;
  service_id?: string | null;
  service_name?: string | null;
  staff_id?: string | null;
  staff_name?: string | null;
  appointment_date?: string;
  rating: number; // 1 to 5 integer
  feedback?: string | null;
  status: ReviewStatus;
  verified_booking: boolean;
  owner_response?: OwnerResponse | null;
  report_reason?: string | null;
  reported_at?: string | null;
  reported_by?: string | null;
  moderated_at?: string | null;
  moderated_by?: string | null;
  moderation_notes?: string | null;
  created_at: string;
  updated_at: string;
}

export interface ReviewInvitation {
  id: string; // rev_invite_${appointmentId}
  appointment_id: string;
  business_id: string;
  customer_name: string;
  customer_email?: string | null;
  customer_phone?: string | null;
  service_name: string;
  management_token?: string | null;
  review_url: string;
  status: 'SENT' | 'PENDING_CONFIG' | 'FAILED';
  created_at: string;
}

// Phase 7: Owner AI – Business Memory & Automation Types
export interface ConfirmedInstruction {
  id: string;
  instruction: string;
  source: 'onboarding' | 'chat_confirmed' | 'settings';
  created_at: string;
  updated_at: string;
}

export interface BusinessAIMemory {
  id: string; // mem_${business_id}
  business_id: string;
  business_name?: string;
  business_category?: string;
  monthly_revenue_target?: number;
  customer_growth_target?: number;
  challenges?: string[];
  priorities?: string[];
  marketing_style?: 'conservative' | 'growth' | 'premium' | 'promotional';
  promotion_preferences?: string;
  communication_tone?: 'professional' | 'warm' | 'concise' | 'playful';
  target_customers?: string;
  operating_notes?: string;
  confirmed_instructions: ConfirmedInstruction[];
  created_at: string;
  updated_at: string;
}

export type AIActionType =
  | 'CUSTOMER_FOLLOWUP_DRAFT'
  | 'REBOOKING_CAMPAIGN_DRAFT'
  | 'PROMOTION_DRAFT'
  | 'STAFF_SCHEDULE_SUGGESTION'
  | 'DAILY_SUMMARY_PREPARE';

export type AIActionStatus =
  | 'PENDING'
  | 'APPROVED'
  | 'REJECTED'
  | 'EXECUTED'
  | 'FAILED'
  | 'EXPIRED';

export interface AIProposedAction {
  id: string; // act_${id}
  business_id: string;
  type: AIActionType;
  title: string;
  reason: string;
  supporting_data: Record<string, any>;
  expected_outcome: string; // Labeled estimate
  action_payload: Record<string, any>;
  status: AIActionStatus;
  reviewed_by?: string | null;
  reviewed_at?: string | null;
  executed_at?: string | null;
  execution_result?: string | null;
  created_at: string;
  updated_at: string;
}

export interface AIActionLog {
  id: string;
  action_id: string;
  business_id: string;
  action_type: AIActionType;
  status: AIActionStatus;
  user_id: string;
  details: string;
  created_at: string;
}

export interface DailyBusinessReport {
  id: string; // daily_${business_id}_${date}
  business_id: string;
  report_date: string; // YYYY-MM-DD
  summary_text: string;
  appointments_summary: {
    today: number;
    upcoming: number;
    completed: number;
    cancelled: number;
    no_shows: number;
  };
  revenue_collected: number; // Strictly from verified payments
  booked_service_value: number; // Potential pipeline
  customer_followups: Array<{ name: string; reason: string; phone?: string; customer_id?: string }>;
  staff_observations: Array<{ name: string; note: string }>;
  operational_warnings: string[];
  recommended_priorities: string[]; // Exactly 3 priorities
  created_at: string;
}

export interface Notification {
  id: string;
  business_id: string;
  recipient_type: 'CUSTOMER' | 'STAFF' | 'BUSINESS';
  recipient_contact: string;
  channel: 'EMAIL' | 'WHATSAPP' | 'SMS';
  title: string;
  message: string;
  status: 'PENDING' | 'SENT' | 'FAILED';
  created_at: string;
}


// Legacy compatibility types for previous restaurant prototype components
export interface SaaSPlan {
  id: string;
  name: string;
  slug?: string;
  monthly_price: number;
  annual_price?: number;
  max_tables: number;
  max_branches?: number;
  features: string[];
  is_active: boolean;
}

export interface SaaSSubscription {
  id: string;
  restaurant_id: string;
  restaurant_name: string;
  plan_id: string;
  plan_name: string;
  status: string;
  monthly_amount: number;
  current_period_end: string;
}

export interface StaffMember {
  id: string;
  name?: string;
  full_name?: string;
  email?: string;
  avatar_url?: string;
  restaurant_id?: string;
  role: string;
  pin_code?: string;
  assigned_tables?: string[];
  is_active: boolean;
}

export interface Restaurant {
  id: string;
  name: string;
  slug: string;
  logo_url?: string;
  description?: string;
  cuisine_type?: string;
  phone?: string;
  address?: string;
  opening_hours: string;
  rating: number;
  review_count: number;
  currency: string;
  currency_symbol: string;
  tax_rate: number;
  service_charge_rate: number;
  wifi_ssid?: string;
  wifi_password?: string;
  is_active: boolean;
  is_suspended: boolean;
  plan_id?: string;
  created_at: string;
}

export interface Branch {
  id: string;
  restaurant_id: string;
  branch_name: string;
  branch_code: string;
  address?: string;
  phone?: string;
  is_active: boolean;
  created_at: string;
}

export interface RestaurantTable {
  id: string;
  restaurant_id: string;
  branch_id?: string;
  table_number: string;
  capacity: number;
  secure_token: string;
  is_active: boolean;
  total_scans?: number;
  active_orders_count?: number;
  created_at: string;
}

export interface MenuCategory {
  id: string;
  restaurant_id: string;
  name: string;
  slug: string;
  display_order: number;
  is_active: boolean;
  created_at: string;
}

export interface MenuItem {
  id: string;
  restaurant_id: string;
  category_id: string;
  name: string;
  description: string;
  price: number;
  image_url: string;
  is_available: boolean;
  is_popular?: boolean;
  is_veg?: boolean;
  kitchen_station?: string;
  preparation_time_minutes?: number;
  variants?: ItemVariant[];
  addons?: ItemAddon[];
  dietary_tags?: string[];
  created_at?: string;
}

export interface OrderItem {
  id: string;
  order_id?: string;
  menu_item_id?: string;
  item_name: string;
  unit_price: number;
  quantity: number;
  total_price: number;
  selected_variant?: string;
  selected_addons?: string[];
  special_instructions?: string;
  kitchen_notes?: string;
}

export interface Order {
  id: string;
  order_number: string;
  restaurant_id: string;
  branch_id?: string;
  table_id: string;
  table_number: string;
  customer_name: string;
  customer_phone?: string;
  order_status: OrderStatus;
  payment_status: PaymentStatus;
  subtotal_amount?: number;
  subtotal: number;
  tax_amount: number;
  total_amount: number;
  currency?: string;
  currency_symbol?: string;
  items: OrderItem[];
  kitchen_station?: string;
  special_instructions?: string;
  server_name?: string;
  placed_at: string;
  acknowledged_at?: string;
  prep_started_at?: string;
  preparation_elapsed_seconds?: number;
  ready_at?: string;
  served_at?: string;
  completed_at?: string;
  overdue?: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface CashCollection {
  id: string;
  receipt_number: string;
  restaurant_id: string;
  branch_id?: string;
  order_id: string;
  order_number: string;
  table_number: string;
  customer_name?: string;
  amount_collected?: number;
  amount: number;
  payment_method: string;
  collected_by: string;
  collected_at: string;
  notes?: string;
}

export interface InventoryItem {
  id: string;
  restaurant_id: string;
  name: string;
  unit: string;
  current_stock: number;
  minimum_stock: number;
  unit_cost: number;
  updated_at: string;
}

export interface Expense {
  id: string;
  restaurant_id: string;
  branch_id?: string;
  category: string;
  amount: number;
  description: string;
  incurred_at: string;
}


export type OrderStatus = 
  | 'PENDING'
  | 'ACCEPTED'
  | 'PREPARING'
  | 'READY'
  | 'SERVED'
  | 'COMPLETED'
  | 'CANCELLED';

export type PaymentStatus = 
  | 'UNPAID'
  | 'PAID'
  | 'REFUNDED';

export type PaymentMethod = 
  | 'CASH'
  | 'UPI'
  | 'CARD';

export type KitchenStation = 
  | 'Hot Line'
  | 'Grill'
  | 'Cold Kitchen'
  | 'Beverage Bar'
  | 'Dessert';

export interface ItemVariant {
  id: string;
  menu_item_id?: string;
  name: string;
  price_modifier: number;
}


export interface ItemAddon {
  id: string;
  menu_item_id?: string;
  name: string;
  price: number;
}


// AutoPay Verification and Subscription Separation Types (Phase 9)
export type AutoPayRefundStatus =
  | 'NOT_REQUIRED'
  | 'AUTHORIZATION_PENDING'
  | 'MANDATE_CONFIRMED'
  | 'REFUND_PENDING'
  | 'REFUND_PROCESSED'
  | 'AUTHORIZATION_FAILED'
  | 'REFUND_FAILED';

export interface AutoPayVerificationRecord {
  id: string; // autopay_${businessId}
  business_id: string;
  user_id: string;
  authorization_ref: string;
  payment_method: 'emandate' | 'card' | 'upi' | 'netbanking' | 'other';
  verification_deduction_amount: number; // e.g. 2 or 0
  verification_payment_ref?: string | null;
  automatic_refund_ref?: string | null;
  refund_status: AutoPayRefundStatus;
  mandate_status: 'AUTHORIZED' | 'PENDING' | 'FAILED' | 'CANCELLED';
  authorization_date: string;
  refund_date?: string | null;
  notes?: string;
  created_at: string;
  updated_at: string;
}

export interface IntegrationHealthService {
  name: string;
  category: 'DATABASE' | 'AUTH' | 'STORAGE' | 'PAYMENT' | 'AI' | 'NOTIFICATIONS' | 'BACKEND';
  status: 'OPERATIONAL' | 'CONFIGURED' | 'NOT_CONFIGURED' | 'DEGRADED';
  isConfigured: boolean;
  lastVerifiedAt: string;
  latencyMs?: number | null;
  error?: string | null;
  troubleshooting?: string;
}

// Customer AI Smart Booking Assistant Types (Phase 8)
export type CustomerAIOption =
  | 'home'
  | 'book'
  | 'explore'
  | 'my-appointments'
  | 'reschedule'
  | 'cancel'
  | 'chat'
  | 'classic';

export interface CustomerPreferences {
  id: string; // pref_${business_id}_${phone}
  business_id: string;
  customer_phone: string;
  customer_name?: string;
  customer_email?: string;
  preferred_service_id?: string | null;
  preferred_service_name?: string | null;
  preferred_staff_id?: string | null;
  preferred_staff_name?: string | null;
  preferred_time_of_day?: 'MORNING' | 'AFTERNOON' | 'EVENING' | 'ANY';
  consent_given: boolean;
  created_at: string;
  updated_at: string;
}

export interface CustomerAIChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  suggestion_chips?: Array<{
    label: string;
    action: 'SELECT_SERVICE' | 'EXPLORE_SERVICES' | 'VIEW_SLOTS' | 'MY_APPOINTMENTS' | 'RESCHEDULE' | 'CANCEL' | 'CONTACT_BUSINESS';
    payload?: any;
  }>;
  timestamp: string;
}

export interface CustomerAppointmentSummary {
  id: string;
  booking_reference: string;
  management_token: string;
  business_id: string;
  service_id: string;
  service_name: string;
  service_price: number;
  duration_minutes: number;
  staff_id?: string | null;
  staff_name?: string | null;
  appointment_date: string;
  start_time: string;
  end_time: string;
  status: AppointmentStatus;
  customer_name: string;
  customer_phone: string;
  customer_email?: string;
  is_reviewed?: boolean;
  can_reschedule: boolean;
  can_cancel: boolean;
  created_at: string;
}

export interface CustomerBusinessSnapshot {
  businessId: string;
  businessName: string;
  slug: string;
  category: string;
  description?: string | null;
  address?: string | null;
  city?: string;
  phone?: string;
  email?: string;
  website?: string | null;
  logoUrl?: string | null;
  averageRating: number;
  totalReviews: number;
  slotIntervalMinutes: number;
  bufferMinutes: number;
  minAdvanceHours: number;
  maxAdvanceDays: number;
  cancellationPolicy: string;
  reschedulingPolicy: string;
  services: Array<{
    id: string;
    name: string;
    price: number;
    durationMinutes: number;
    description?: string | null;
    imageUrl?: string | null;
    category?: string | null;
  }>;
  staff: Array<{
    id: string;
    name: string;
    role?: string;
    isAvailable: boolean;
  }>;
  openingHoursDescription: string;
}

export interface CustomerServiceRequest {
  id: string;
  restaurant_id: string;
  branch_id?: string;
  table_number: string;
  type: 'CALL_WAITER' | 'BILL_REQUEST' | 'REQUEST_BILL' | 'WAITER' | 'WATER' | 'BILL' | 'CLEAR' | 'CUSTOM';
  status: 'PENDING' | 'ACKNOWLEDGED' | 'RESOLVED';
  created_at: string;
  acknowledged_at?: string;
  resolved_at?: string;
}
