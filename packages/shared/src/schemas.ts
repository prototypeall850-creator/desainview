import { z } from 'zod';

export const createPlanSchema = z.object({
  idea: z.string().trim().min(5, 'Ceritakan idemu minimal 5 karakter.'),
  title: z.string().trim().min(2).max(100).optional(),
  designFirst: z.boolean().optional().default(false),
  viewport: z.enum(['desktop', 'mobile']).optional().default('desktop'),
  templateId: z.string().nullable().optional(),
  designSystemId: z.string().nullable().optional(),
  model: z.string().optional().default('auto'),
  webSearch: z.boolean().optional().default(false),
});

export const patchPlanSchema = z.object({
  title: z.string().trim().min(2).max(100).optional(),
  starterTemplateSlug: z.string().nullable().optional(),
  promptCopied: z.boolean().optional(),
  step: z.number().int().min(1).max(4).optional(),
  questionAnswers: z
    .object({
      questions: z.array(
        z.object({
          question: z.string(),
          options: z.array(z.string()),
        })
      ),
      answers: z.record(z.string()),
    })
    .optional(),
});

export const chatRequestSchema = z.object({
  planId: z.string().min(1),
  message: z.string().trim().min(1),
  model: z.string().optional().default('auto'),
  webSearch: z.boolean().optional().default(false),
  answers: z.record(z.string()).optional(),
  starterTemplateSlug: z.string().optional(),
});

export const updatePrdSchema = z.object({
  contentMd: z.string().min(20),
  changeNote: z.string().max(200).optional(),
  createdBy: z.enum(['user', 'agent']).optional().default('user'),
});

export const updateTaskSchema = z.object({
  status: z.enum(['todo', 'in_progress', 'done', 'failed']).optional(),
  priority: z.enum(['high', 'medium', 'low']).optional(),
  pasted: z.boolean().optional(),
  title: z.string().min(2).max(200).optional(),
  logMessage: z.string().max(500).optional(),
});

export const bulkUpdateTasksSchema = z.object({
  taskIds: z.array(z.string()).min(1).max(200),
  status: z.enum(['todo', 'in_progress', 'done', 'failed']),
});

export const designTokenSchema = z.object({
  name: z.string().regex(/^--[a-z0-9-]+$/, 'Nama token harus diawali --'),
  type: z.enum([
    'color',
    'fontFamily',
    'fontSize',
    'fontWeight',
    'lineHeight',
    'spacing',
    'radius',
    'breakpoint',
    'container',
  ]),
  value: z.string().min(1).max(200),
});

/**
 * Matches observed runtime constraint on PATCH /api/plan/:id/design/system:
 * max 20 token deltas per request.
 */
export const patchDesignSystemSchema = z.object({
  tokens: z.array(designTokenSchema).min(1).max(20),
  presetId: z.string().nullable().optional(),
});

export const startDesignRunSchema = z.object({
  pageIds: z.array(z.string().min(1)).min(1).max(12),
  kind: z.enum(['generate', 'revise']).optional().default('generate'),
  instruction: z.string().max(2000).optional(),
});

export const designChatPostSchema = z.object({
  text: z.string().trim().min(1).max(2000),
  pageIds: z.array(z.string()).optional(),
});

export const publishSiteSchema = z.object({
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9][a-z0-9-]{2,31}$/, 'Slug harus 3–32 karakter huruf kecil, angka, atau tanda hubung.'),
  inGallery: z.boolean().optional().default(false),
});

export const askQuickQuestionsToolSchema = z.object({
  questions: z
    .array(
      z.object({
        question: z.string(),
        options: z.array(z.string()).min(2),
      })
    )
    .min(1)
    .max(5),
  template: z
    .object({
      reason: z.string(),
      recommended: z.string(),
      options: z.array(
        z.object({
          slug: z.string(),
          title: z.string(),
          blurb: z.string(),
          includes: z.array(z.string()),
        })
      ),
    })
    .optional(),
});

export const offerPrdToolSchema = z.object({
  reason: z.string(),
});

export const reviseDesignToolSchema = z.object({
  instruction: z.string(),
  pageIds: z.array(z.string()),
  remember: z
    .object({
      decisions: z.array(
        z.object({
          reason: z.string(),
          text: z.string(),
        })
      ),
    })
    .optional(),
});

export const reconcileOpSchema = z.object({
  op: z.enum(['add', 'update', 'remove']),
  targetId: z.string().optional(),
  summary: z.string(),
  payload: z.record(z.unknown()).optional(),
});
