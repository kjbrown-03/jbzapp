import { z } from 'zod';

/* ------------------------------------------------------------------ */
/*  Constantes                                                         */
/* ------------------------------------------------------------------ */

export const MESSAGE_TYPES = [
  'text',
  'image',
  'video',
  'audio',
  'document',
  'system',
] as const;
export type MessageType = (typeof MESSAGE_TYPES)[number];

export const CONVERSATION_TYPES = ['direct', 'group'] as const;
export type ConversationType = (typeof CONVERSATION_TYPES)[number];

export const OTP_LENGTH = 6;
export const OTP_TTL_SECONDS = 5 * 60;
export const OTP_MAX_ATTEMPTS = 5;
export const ACCESS_TOKEN_TTL = '15m';
export const REFRESH_TOKEN_TTL_DAYS = 30;
export const MESSAGE_PAGE_SIZE = 40;

/* ------------------------------------------------------------------ */
/*  Schemas de validation (partages client <-> serveur)                */
/* ------------------------------------------------------------------ */

/** Numero saisi librement ; le serveur le normalise en E.164. */
export const phoneInput = z.string().trim().min(6).max(25);

export const requestOtpSchema = z.object({
  phone: phoneInput,
  /** Indice de pays pour normaliser un numero local (ex: "FR", "CI"). */
  region: z.string().length(2).optional(),
});

export const verifyOtpSchema = z.object({
  phone: phoneInput,
  region: z.string().length(2).optional(),
  code: z.string().trim().length(OTP_LENGTH),
  /** Requis uniquement a la toute premiere connexion. */
  name: z.string().trim().min(1).max(40).optional(),
  deviceName: z.string().trim().max(60).optional(),
});

export const refreshSchema = z.object({
  refreshToken: z.string().min(20),
});

export const updateProfileSchema = z.object({
  name: z.string().trim().min(1).max(40).optional(),
  about: z.string().trim().max(140).optional(),
  avatarUrl: z.string().url().nullable().optional(),
});

export const addContactSchema = z.object({
  phone: phoneInput,
  region: z.string().length(2).optional(),
  alias: z.string().trim().min(1).max(40).optional(),
});

export const sendMessageSchema = z.object({
  conversationId: z.string().min(1),
  /** ULID genere par le client : garantit l'idempotence des renvois. */
  clientId: z.string().min(8).max(64),
  type: z.enum(MESSAGE_TYPES).default('text'),
  body: z.string().max(8000).nullable().optional(),
  meta: z.record(z.unknown()).nullable().optional(),
  replyToId: z.string().nullable().optional(),
});

export const markReadSchema = z.object({
  conversationId: z.string().min(1),
  /** Tous les messages recus jusqu'a cette date sont marques lus. */
  upTo: z.string().datetime().optional(),
});

export const typingSchema = z.object({
  conversationId: z.string().min(1),
  state: z.enum(['typing', 'stop']),
});

export const pushSubscribeSchema = z.object({
  endpoint: z.string().url(),
  keys: z.object({
    p256dh: z.string().min(1),
    auth: z.string().min(1),
  }),
});

export type RequestOtpInput = z.infer<typeof requestOtpSchema>;
export type VerifyOtpInput = z.infer<typeof verifyOtpSchema>;
export type AddContactInput = z.infer<typeof addContactSchema>;
export type SendMessageInput = z.infer<typeof sendMessageSchema>;
export type MarkReadInput = z.infer<typeof markReadSchema>;
export type TypingInput = z.infer<typeof typingSchema>;

/* ------------------------------------------------------------------ */
/*  DTO renvoyes par l'API                                             */
/* ------------------------------------------------------------------ */

export interface PublicUser {
  id: string;
  phone: string;
  name: string;
  about: string;
  avatarUrl: string | null;
  isOnline: boolean;
  lastSeenAt: string;
}

export interface ContactDTO {
  id: string;
  alias: string;
  user: PublicUser;
  blocked: boolean;
}

export interface ReceiptDTO {
  userId: string;
  deliveredAt: string | null;
  readAt: string | null;
}

export interface MessageDTO {
  id: string;
  clientId: string;
  conversationId: string;
  senderId: string;
  type: MessageType;
  body: string | null;
  meta: Record<string, unknown> | null;
  replyToId: string | null;
  createdAt: string;
  editedAt: string | null;
  deletedAt: string | null;
  receipts: ReceiptDTO[];
}

export interface ConversationDTO {
  id: string;
  type: ConversationType;
  title: string | null;
  iconUrl: string | null;
  members: PublicUser[];
  lastMessage: MessageDTO | null;
  unreadCount: number;
  muted: boolean;
  pinned: boolean;
  archived: boolean;
  updatedAt: string;
}

export interface AuthSession {
  accessToken: string;
  refreshToken: string;
  user: PublicUser;
}

/* ------------------------------------------------------------------ */
/*  Contrat temps reel (Socket.IO)                                     */
/* ------------------------------------------------------------------ */

export interface ServerToClientEvents {
  'message:new': (message: MessageDTO) => void;
  'message:updated': (message: MessageDTO) => void;
  'receipt:update': (payload: {
    conversationId: string;
    messageIds: string[];
    userId: string;
    deliveredAt: string | null;
    readAt: string | null;
  }) => void;
  'conversation:upsert': (conversation: ConversationDTO) => void;
  typing: (payload: {
    conversationId: string;
    userId: string;
    state: 'typing' | 'stop';
  }) => void;
  presence: (payload: {
    userId: string;
    isOnline: boolean;
    lastSeenAt: string;
  }) => void;
}

export interface ClientToServerEvents {
  'message:send': (
    input: SendMessageInput,
    ack: (res: AckResult<MessageDTO>) => void,
  ) => void;
  'message:read': (
    input: MarkReadInput,
    ack: (res: AckResult<{ ok: true }>) => void,
  ) => void;
  typing: (input: TypingInput) => void;
}

export type AckResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string };

/* ------------------------------------------------------------------ */
/*  Erreurs API normalisees                                            */
/* ------------------------------------------------------------------ */

export interface ApiError {
  error: string;
  message: string;
  details?: unknown;
}

export const ERROR_CODES = {
  INVALID_PHONE: 'INVALID_PHONE',
  OTP_NOT_FOUND: 'OTP_NOT_FOUND',
  OTP_EXPIRED: 'OTP_EXPIRED',
  OTP_INVALID: 'OTP_INVALID',
  OTP_TOO_MANY_ATTEMPTS: 'OTP_TOO_MANY_ATTEMPTS',
  OTP_RATE_LIMITED: 'OTP_RATE_LIMITED',
  OTP_DELIVERY_FAILED: 'OTP_DELIVERY_FAILED',
  UNAUTHORIZED: 'UNAUTHORIZED',
  FORBIDDEN: 'FORBIDDEN',
  NOT_FOUND: 'NOT_FOUND',
  USER_NOT_REGISTERED: 'USER_NOT_REGISTERED',
  NAME_REQUIRED: 'NAME_REQUIRED',
  ALREADY_CONTACT: 'ALREADY_CONTACT',
  BLOCKED: 'BLOCKED',
  VALIDATION: 'VALIDATION',
} as const;
export type ErrorCode = (typeof ERROR_CODES)[keyof typeof ERROR_CODES];
