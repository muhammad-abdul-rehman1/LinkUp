import { z } from 'zod';
import { sanitizeText } from '../utils/sanitize.js';

export const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid id');

/** Tag-free, trimmed text. Length limits are checked *after* sanitising. */
const cleanText = (min: number, max: number, label: string) =>
  z
    .string({ error: `${label} is required` })
    .max(max * 2, `${label} is too long`)
    .transform(sanitizeText)
    .pipe(
      z
        .string()
        .min(min, min === 1 ? `${label} is required` : `${label} must be at least ${min} characters`)
        .max(max, `${label} must be at most ${max} characters`),
    );

const email = z
  .string({ error: 'Email is required' })
  .trim()
  .toLowerCase()
  .max(254, 'Email is too long')
  .pipe(z.email('Enter a valid email address'));

// ── Auth ────────────────────────────────────────────────
export const registerSchema = z.object({
  name: cleanText(2, 50, 'Name'),
  email,
  password: z
    .string({ error: 'Password is required' })
    .min(8, 'Password must be at least 8 characters')
    .max(128, 'Password must be at most 128 characters'),
});

export const loginSchema = z.object({
  email,
  password: z.string({ error: 'Password is required' }).min(1, 'Password is required').max(128),
});

export const verifyEmailSchema = z.object({
  email,
  code: z.string({ error: 'Enter the 6-digit code' }).trim().regex(/^\d{6}$/, 'Enter the 6-digit code'),
});

export const resendVerificationSchema = z.object({ email });

export const googleLoginSchema = z.object({
  credential: z.string({ error: 'Missing Google credential' }).min(20).max(4096),
});

// ── Params ──────────────────────────────────────────────
export const idParamSchema = z.object({ id: objectId });
export const memberParamSchema = z.object({ id: objectId, userId: objectId });

// ── Users ───────────────────────────────────────────────
export const searchUsersSchema = z.object({
  q: z.string({ error: 'Search query is required' }).trim().min(1, 'Search query is required').max(50),
});

export const updateProfileSchema = z.object({
  name: cleanText(2, 50, 'Name').optional(),
});

// ── Conversations ───────────────────────────────────────
export const createDirectSchema = z.object({ userId: objectId });

export const createGroupSchema = z.object({
  name: cleanText(1, 60, 'Group name'),
  memberIds: z
    .array(objectId, { error: 'memberIds must be a list of user ids' })
    .min(1, 'Add at least one member')
    .max(99, 'A group can have at most 100 members'),
});

export const updateGroupSchema = z.object({
  name: cleanText(1, 60, 'Group name').optional(),
});

export const addMembersSchema = z.object({
  userIds: z.array(objectId, { error: 'userIds must be a list of user ids' }).min(1, 'Pick at least one user').max(50),
});

// ── Messages ────────────────────────────────────────────
export const listMessagesSchema = z.object({
  before: objectId.optional(),
  limit: z.coerce.number().int().min(1).max(50).default(30),
});

// Also used for multipart bodies, where every field arrives as a string.
export const sendMessageSchema = z.object({
  content: z.string().max(4000, 'Message is too long (max 4000 characters)').default('').transform(sanitizeText),
  replyTo: z
    .union([objectId, z.literal('')])
    .optional()
    .transform((value) => value || undefined),
  clientId: z.string().max(64).optional(),
});

export const editMessageSchema = z.object({
  content: cleanText(1, 4000, 'Message'),
});

// ── Socket payloads ─────────────────────────────────────
export const conversationPayload = z.object({ conversationId: objectId });
export const deliveredPayload = z.object({ conversationId: objectId, messageId: objectId });
