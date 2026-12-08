// ملف النماذج المشترك الوحيد. أي تغيير في حقل يُناقش مع الفريق أولًا لأنه يكسر عمل الآخرين.
// الحقول الإضافية عن الدليل معلّمة بـ [إضافة] وهي اختيارية ولا تكسر الحقول المعتمدة.

// ===== أنواع مشتركة =====
export type Role = 'Customer' | 'Company' | 'ServiceProvider' | 'Admin';
export type AccountStatus = 'Pending' | 'Approved' | 'Suspended';

export type RequestStatus =
  | 'Pending' | 'AwaitingPayment' | 'Confirmed'
  | 'Delivered' | 'EarlyReturnRequested' | 'Returned'
  | 'Completed' | 'Rejected' | 'Expired' | 'Cancelled';

export type PaymentMethod = 'Card' | 'Wallet' | 'CashOnDelivery';
export type RequestKind = 'order' | 'rental' | 'booking';
export type ServiceType = 'service' | 'venue' | 'catering';

export interface Address {
  id: string;
  label: string;
  city: string;
  street: string;
  details?: string;
}

// ===== 1. users ===== (معرّف المستند = uid)
export interface User {
  id: string;
  firebaseUid: string;
  email: string;
  password: string;         // للدخول بالوجه فقط (مشروع تدريبي، غير آمن للإنتاج)
  fullName: string;
  phone: string;
  avatarUrl?: string;
  role: Role;
  status: AccountStatus;
  faceToken?: string;
  addresses: Address[];
  wishlist: { itemType: 'product' | 'service' | 'package'; itemId: string }[];
  business?: BusinessProfile;
  createdAt: string;
}

export interface BusinessProfile {
  name: string;
  logoUrl?: string;
  coverUrl?: string;
  description: string;
  city: string;
  location: string;
  website?: string;
  coveredAreas: string[];
  gallery: string[];
}

// ===== 2. categories =====
export interface Category {
  id: string;
  nameAr: string;
  nameEn: string;
  appliesTo: 'product' | 'service' | 'venue' | 'catering';
  icon?: string;
  parentId?: string;
  createdAt?: string;
}

// ===== 3. products =====
export interface Product {
  id: string;
  companyId: string;
  categoryId: string;
  name: string;
  description: string;
  images: string[];
  offerType: 'sale' | 'rent' | 'both';
  salePrice?: number;
  dailyPrice?: number;
  weeklyPrice?: number;
  deposit: number;
  deliveryFee: number;
  earlyReturnFeePercent: number;
  totalQuantity: number;
  soldQuantity: number;
  condition: 'New' | 'Excellent' | 'Good' | 'Fair';
  specifications: { key: string; value: string }[];
  rentalTerms?: string;
  availableFrom?: string;
  availableTo?: string;
  keywords: string[];
  ratingAvg: number;
  ratingCount: number;
  createdAt: string;
}

// ===== 4. services (خدمات + قاعات + تموين) =====
export interface ServiceItem {
  id: string;
  providerId: string;
  categoryId: string;
  type: ServiceType;
  name: string;
  description: string;
  images: string[];
  pricingModel: 'perHour' | 'perBooking' | 'perPerson';
  basePrice: number;
  capacity: number;         // عدد الحجوزات المتزامنة (القاعة = 1)
  maxGuests?: number;       // سعة القاعة
  minOrder?: number;        // الحد الأدنى للتموين بالأشخاص
  amenities?: string[];
  menu?: { name: string; pricePerPerson: number; items: string[] }[];
  tiers: { name: string; price: number; features: string[] }[];
  coveredAreas: string[];
  workingDays: number[];    // 0 = الأحد
  openTime: string;
  closeTime: string;
  paymentDeadlineHours: number;
  bookingTerms?: string;
  ratingAvg: number;
  ratingCount: number;
  createdAt: string;
}

// ===== 5. orders =====
export interface Order {
  id: string;
  customerId: string;
  companyId: string;
  eventId?: string;
  items: { productId: string; name: string; quantity: number; unitPrice: number }[];
  addressId: string;
  deliveryFee: number;
  totalCost: number;
  status: RequestStatus;
  paymentDeadline?: string;
  paymentMethod?: PaymentMethod;
  paidAt?: string;
  rejectReason?: string;
  createdAt: string;
}

// ===== 6. rentals =====
export interface ConditionCheck { notes: string; images: string[]; }
export interface Rental {
  id: string;
  customerId: string;
  companyId: string;
  productId: string;
  eventId?: string;
  startDate: string;
  endDate: string;
  quantity: number;
  rentalCost: number;
  deposit: number;
  deliveryFee: number;
  totalCost: number;
  addressId: string;
  status: RequestStatus;
  paymentDeadline?: string;
  paymentMethod?: PaymentMethod;
  paidAt?: string;
  contract?: { terms: string; customerSignature?: string; companySignature?: string; signedAt?: string };
  conditionCheckOut?: ConditionCheck;
  conditionCheckIn?: ConditionCheck;
  requestedReturnDate?: string;
  actualReturnDate?: string;
  earlyReturnFee?: number;
  refundAmount?: number;
  depositRefunded?: number;
  rejectReason?: string;
  productName?: string;     // [إضافة] لعرض الاسم بدون قراءة المنتج
  createdAt: string;
}

// ===== 7. bookings =====
export interface Booking {
  id: string;
  customerId: string;
  providerId: string;
  serviceId: string;
  serviceType: ServiceType;
  eventId?: string;
  date: string;
  startTime: string;
  endTime: string;
  guests: number;
  tierName?: string;        // اسم الباقة الداخلية أو اسم قائمة الطعام المختارة (قرار تنفيذي مؤقت)
  location?: string;
  notes?: string;
  totalCost: number;
  status: RequestStatus;
  paymentDeadline?: string;
  paymentMethod?: PaymentMethod;
  paidAt?: string;
  rejectReason?: string;
  serviceName?: string;     // [إضافة]
  createdAt: string;
}

// ===== 8. events =====
export type EventType = 'Wedding' | 'Conference' | 'Exhibition' | 'Birthday' | 'Graduation' | 'Other';
export interface EventRequirement {
  id: string; title: string; categoryId: string; quantity: number;
  status: 'Needed' | 'Linked' | 'Done';
  linkedType?: 'order' | 'rental' | 'booking'; linkedId?: string;
}
export interface EventTask { id: string; title: string; assigneeEmail?: string; dueDate?: string; done: boolean; }
export interface EventTeamMember { email: string; role: 'Editor' | 'Viewer'; }
export interface EventScheduleItem { start: string; end: string; title: string; speaker?: string; }
export interface EventPlan {
  id: string;
  customerId: string;
  name: string;
  type: EventType;
  date: string;
  startTime?: string;
  endTime?: string;
  location: string;
  attendees: number;
  budget: number;
  description?: string;
  venueImageUrl?: string;
  requirements: EventRequirement[];
  tasks: EventTask[];
  team: EventTeamMember[];
  schedule: EventScheduleItem[];
  budgetPlan?: { label: string; percent: number }[];   // [إضافة] حفظ توزيع مخطط الميزانية الذكي
  createdAt: string;
}

// ===== 9. reviews =====
export interface Review {
  id: string;
  customerId: string;
  customerName?: string;    // [إضافة]
  targetType: 'product' | 'service' | 'package' | 'business';
  targetId: string;
  sourceType: 'order' | 'rental' | 'booking';
  sourceId: string;
  rating: number;
  comment: string;
  createdAt: string;
}

// ===== 10. comments =====
export interface Comment {
  id: string;
  userId: string;
  userName: string;
  targetType: 'product' | 'service';
  targetId: string;
  parentId?: string;
  text: string;
  likes: string[];
  createdAt: string;
}

// ===== 11. notifications =====
// [إضافة] أنواع إضافية لتغطية «كل تغيير حالة يرسل إشعارًا»، وحقلان اختياريان params و refKey
export type NotificationType =
  | 'RequestReceived' | 'RequestApproved' | 'RequestRejected' | 'PaymentDue' | 'PaymentReceived'
  | 'Expired' | 'DeliveryDue' | 'ReturnDue' | 'NewQuote' | 'AccountApproved' | 'EventReminder'
  | 'Delivered' | 'EarlyReturnRequested' | 'Returned' | 'Completed' | 'Cancelled'
  | 'AccountPending' | 'AccountSuspended' | 'QuoteAccepted';
export interface AppNotification {
  id: string;
  userId: string;
  type: NotificationType;
  title: string;           // مفتاح ترجمة (أو نص جاهز)
  body: string;            // مفتاح ترجمة (أو نص جاهز)
  link: string;
  read: boolean;
  params?: Record<string, string>;   // [إضافة] متغيرات للترجمة
  refKey?: string;                   // [إضافة] لمنع تكرار التذكيرات
  createdAt: string;
}

// ===== 12. packages =====
export interface PackageItem { itemType: 'product' | 'service'; itemId: string; name: string; quantity: number; }
export interface Package {
  id: string;
  ownerId: string;
  ownerRole: 'Company' | 'ServiceProvider';
  name: string;
  description: string;
  images: string[];
  eventType: string;
  attendees: number;
  items: PackageItem[];
  price: number;
  active: boolean;
  createdAt: string;
}

// ===== 13. rfqs =====
export interface RfqQuote {
  id: string; businessId: string; businessName: string; price: number; details: string;
  validUntil: string; status: 'Submitted' | 'Accepted' | 'Rejected'; createdAt: string;
}
export interface Rfq {
  id: string;
  customerId: string;
  eventId?: string;
  title: string;
  description: string;
  eventDate: string;
  budget?: number;
  deadline: string;
  status: 'Open' | 'Closed' | 'Awarded';
  quotes: RfqQuote[];
  createdAt: string;
}

// ===== أنواع مساعدة (ليست مجموعات) =====
export type AnyRequest = Order | Rental | Booking;
export interface CartLine {
  id: string;
  productId: string;
  companyId: string;
  name: string;
  image?: string;
  mode: 'buy' | 'rent';
  quantity: number;
  unitPrice: number;        // سعر الشراء، أو السعر اليومي للتأجير (للعرض)
  deliveryFee: number;
  rentalCost?: number;      // للتأجير: محسوب عند الإضافة للسلة
  deposit?: number;
  startDate?: string;
  endDate?: string;
}
