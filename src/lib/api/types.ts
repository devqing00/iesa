/**
 * API Type Definitions
 * Shared types for all API responses and requests
 */

// ============================================
// Common Types
// ============================================

export interface ApiResponse<T> {
  data: T;
  message?: string;
}

export interface ApiError {
  detail: string;
  status: number;
}

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
  hasMore: boolean;
}

// ============================================
// User Types
// ============================================

export type UserRole = 'student' | 'admin' | 'exco';

export interface User {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  matricNumber?: string;
  department: string;
  phone?: string;
  role: UserRole;
  bio?: string;
  profilePictureUrl?: string;
  admissionYear?: number;
  currentLevel?: string;
  gender?: "male" | "female";
  skills?: string[];
  createdAt: string;
  updatedAt: string;
  // Dual Email System
  emailType?: "institutional" | "personal";
  secondaryEmail?: string;
  secondaryEmailType?: "institutional" | "personal";
  secondaryEmailVerified?: boolean;
  notificationEmailPreference?: "primary" | "secondary" | "both";
  notificationChannelPreference?: "email" | "in_app" | "both";
  authProvider?: string;
}

export interface UserPermissions {
  permissions: string[];
  session_id: string;
  session_name: string;
  is_admin: boolean;
}

export interface UserUpdate {
  firstName?: string;
  lastName?: string;
  phone?: string;
  bio?: string;
  skills?: string[];
  gender?: "male" | "female";
}

// ============================================
// Session Types
// ============================================

export interface Session {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  currentSemester: 1 | 2;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface SessionSummary {
  id: string;
  name: string;
  isActive: boolean;
}

// ============================================
// Announcement Types
// ============================================

export type AnnouncementPriority = 'low' | 'normal' | 'high' | 'urgent';

export interface AnnouncementAttachment {
  id?: string;
  name: string;
  url: string;
  type?: string;
  fileType?: string;
  size?: number;
}

export type AnnouncementTargetAudience =
  | 'all'
  | 'ipe'
  | 'external'
  | 'exco_only'
  | 'team_leads_only'
  | 'class_rep_and_assistant'
  | 'specific_students'
  | 'specific_levels'
  | 'custom_emails';

export interface Announcement {
  id: string;
  title: string;
  content: string;
  sessionId: string;
  priority: AnnouncementPriority;
  targetLevels: string[];
  targetAudience?: AnnouncementTargetAudience;
  targetUserIds?: string[];
  customEmails?: string[];
  isPinned: boolean;
  expiresAt?: string;
  scheduledFor?: string | null;
  sendEmail?: boolean;
  authorId: string;
  authorName: string;
  readBy: string[];
  attachments?: AnnouncementAttachment[];
  createdAt: string;
  updatedAt: string;
}

export interface AnnouncementWithStatus extends Announcement {
  isRead: boolean;
}

export interface AnnouncementCreate {
  title: string;
  content: string;
  priority?: AnnouncementPriority;
  targetLevels?: string[];
  targetAudience?: AnnouncementTargetAudience;
  targetUserIds?: string[];
  customEmails?: string[];
  isPinned?: boolean;
  expiresAt?: string;
  scheduledFor?: string | null;
  sendEmail?: boolean;
  attachments?: AnnouncementAttachment[];
}

// ============================================
// Event Types
// ============================================

export type EventCategory = 'Academic' | 'Social' | 'Career' | 'Workshop' | 'Competition' | 'Other';

export interface EventData {
  id: string;
  title: string;
  sessionId: string;
  date: string;
  location: string;
  category: EventCategory;
  description: string;
  maxAttendees?: number;
  registrationDeadline?: string;
  imageUrl?: string;
  requiresPayment: boolean;
  paymentAmount?: number;
  registrations: string[];
  attendees: string[];
  createdAt: string;
  updatedAt: string;
}

export interface EventWithStatus extends EventData {
  isRegistered: boolean;
  hasAttended: boolean;
  isFull: boolean;
}

export interface EventCreate {
  title: string;
  date: string;
  location: string;
  category: EventCategory;
  description: string;
  maxAttendees?: number;
  registrationDeadline?: string;
  imageUrl?: string;
  requiresPayment?: boolean;
  paymentAmount?: number;
}

// ============================================
// Payment Types
// ============================================

export interface Payment {
  id: string;
  title: string;
  amount: number;
  sessionId: string;
  mandatory: boolean;
  deadline?: string;
  description?: string;
  category?: string;
  paidBy: string[];
  createdAt: string;
  updatedAt: string;
}

export interface PaymentWithStatus extends Payment {
  hasPaid: boolean;
  transactionId?: string;
}

export interface Transaction {
  id: string;
  studentId: string;
  paymentId: string;
  sessionId: string;
  amount: number;
  paymentMethod: string;
  reference: string;
  status: 'pending' | 'success' | 'failed';
  verifiedBy?: string;
  verifiedAt?: string;
  receiptUrl?: string;
  receiptNumber?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PaystackInitResponse {
  authorization_url: string;
  reference: string;
  access_code: string;
}

export interface BachsInitResponse {
  transactionId: string;
  sessionId: string;
  reference: string;
  authorizationUrl: string;
  amount: number;
  currency: string;
  status: string;
}

export interface OnlinePaymentInitResponse {
  transactionId?: string;
  reference: string;
  authorizationUrl?: string;
  authorization_url?: string;
  accessCode?: string;
  access_code?: string;
  amount?: number;
  currency?: string;
  status?: string;
}

// ============================================
// Timetable Types
// ============================================

export type ClassType = 'lecture' | 'practical' | 'tutorial';

export interface ClassSession {
  id: string;
  sessionId: string;
  courseCode: string;
  courseTitle: string;
  level: number;
  day: string;
  startTime: string;
  endTime: string;
  venue: string;
  lecturer?: string;
  type: ClassType;
  recurring: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ClassCancellation {
  id: string;
  classSessionId: string;
  date: string;
  reason: string;
  cancelledBy: string;
  cancelledAt: string;
}

export interface WeeklySchedule {
  monday: ClassSession[];
  tuesday: ClassSession[];
  wednesday: ClassSession[];
  thursday: ClassSession[];
  friday: ClassSession[];
  saturday: ClassSession[];
  sunday: ClassSession[];
}

// ============================================
// Resource Types
// ============================================

export type ResourceType = 'slide' | 'pastQuestion' | 'video' | 'textbook' | 'note';

export interface Resource {
  id: string;
  sessionId: string;
  title: string;
  description?: string;
  type: ResourceType;
  courseCode: string;
  level: number;
  fileUrl: string;
  fileType: string;
  fileSize: number;
  uploadedBy: string;
  uploaderName: string;
  tags: string[];
  downloadCount: number;
  viewCount: number;
  isApproved: boolean;
  approvedBy?: string;
  createdAt: string;
  updatedAt: string;
}

// ============================================
// Role Types
// ============================================

export type PositionType =
  | 'president'
  | 'vice_president'
  | 'general_secretary'
  | 'assistant_general_secretary'
  | 'treasurer'
  | 'social_director'
  | 'sports_secretary'
  | 'assistant_sports_secretary'
  | 'pro'
  | 'financial_secretary'
  | 'academic_lead'
  | 'committee_academic_member'
  | 'public_relations_officer'
  | 'director_of_socials'
  | 'director_of_sports'
  | 'director_of_welfare'
  | 'class_rep'
  | 'assistant_class_rep'
  | 'other';

export interface Role {
  id: string;
  userId: string;
  sessionId: string;
  position: PositionType;
  department?: string;
  level?: number;
  customTitle?: string;
  permissions: string[];
  assignedAt: string;
  assignedBy: string;
  isActive: boolean;
}

export interface RoleWithUser extends Role {
  userName: string;
  userEmail: string;
  userMatric?: string;
  userProfilePicture?: string;
}

// ============================================
// Enrollment Types
// ============================================

export interface SessionSummaryInfo {
  id: string;
  name: string;
  isActive: boolean;
  startDate?: string;
  endDate?: string;
  currentSemester?: string;
}

export interface Enrollment {
  id: string;
  studentId: string;
  sessionId: string;
  level: string;
  createdAt: string;
  updatedAt: string;
  session?: SessionSummaryInfo;
}

export interface EnrollmentWithDetails extends Enrollment {
  studentName: string;
  studentMatric: string;
  studentEmail: string;
  sessionName: string;
}

// ============================================
// AI Chat Types
// ============================================

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface ChatResponse {
  response: string;
  suggestions?: string[];
}

// ============================================
// Dashboard Stats Types
// ============================================

export interface DashboardStats {
  totalStudents: number;
  activeEvents: number;
  unreadAnnouncements: number;
  pendingPayments: number;
  upcomingClasses: number;
}
