import { z } from 'zod';

export const platformIdSchema = z.enum(['chatgpt', 'claude', 'gemini', 'deepseek', 'google', 'lovable', 'generic']);
export const itemTypeSchema = z.enum([
  'text', 'markdown', 'code', 'prompt', 'response', 'conversation', 'image', 'screenshot', 'file', 'link', 'note',
]);
export const roleSchema = z.enum(['user', 'assistant', 'system', 'unknown']);

export const collectionSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(120),
  description: z.string().max(500).optional(),
  createdAt: z.number().int().nonnegative(),
  updatedAt: z.number().int().nonnegative(),
});

export const collectionItemSchema = z.object({
  id: z.string().min(1),
  collectionId: z.string().min(1),
  type: itemTypeSchema,
  content: z.string(),
  role: roleSchema.optional(),
  sourcePlatform: z.string().optional(),
  sourceUrl: z.string().url().optional(),
  sourceTitle: z.string().optional(),
  sourceMessageId: z.string().optional(),
  position: z.number().int().nonnegative(),
  createdAt: z.number().int().nonnegative(),
  updatedAt: z.number().int().nonnegative(),
});

export const attachmentMetaSchema = z.object({
  id: z.string().min(1),
  itemId: z.string().min(1),
  filename: z.string().min(1),
  mimeType: z.string().min(1),
  size: z.number().int().nonnegative(),
  createdAt: z.number().int().nonnegative(),
  checksum: z.string().optional(),
  width: z.number().int().nonnegative().optional(),
  height: z.number().int().nonnegative().optional(),
});

export const captureAttachmentSchema = z.object({
  filename: z.string().min(1),
  mimeType: z.string().min(1),
  dataBase64: z.string().min(1),
  size: z.number().int().nonnegative(),
  checksum: z.string().optional(),
  sourceUrl: z.string().optional(),
  originalUrl: z.string().optional(),
  status: z.enum(['captured', 'unavailable']).optional(),
  note: z.string().optional(),
});

export const capturePayloadSchema = z.object({
  type: itemTypeSchema,
  content: z.string().default(''),
  role: roleSchema.optional(),
  sourcePlatform: z.string().optional(),
  sourceUrl: z.string().optional(),
  sourceTitle: z.string().optional(),
  sourceMessageId: z.string().optional(),
  attachments: z.array(captureAttachmentSchema).optional(),
});

export const createCollectionSchema = z.object({
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().max(500).optional(),
});

export const renameCollectionSchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(1).max(120),
});

export const addItemSchema = z.object({
  collectionId: z.string().min(1),
  payload: capturePayloadSchema,
});

export const exportBundleSchema = z.object({
  format: z.literal('copynext.export.v1'),
  exportedAt: z.number().int().nonnegative(),
  collection: collectionSchema,
  items: z.array(collectionItemSchema),
  attachments: z.array(attachmentMetaSchema.extend({
    dataBase64: z.string().min(1),
  })),
});
export type ExportBundle = z.infer<typeof exportBundleSchema>;
