/**
 * Pure validation and payload building for the public website submission APIs.
 * The browser sends siteInstanceId only. The backend resolves the shop.
 */

export type CustomerInputsMode = 'customization' | 'requirements' | 'reviews';

export type CustomerInputFieldType =
  | 'text'
  | 'textarea'
  | 'number'
  | 'select'
  | 'radio'
  | 'checkbox';

export interface CustomerInputFieldOption {
  label: string;
  value: string;
}

export interface CustomerInputField {
  key: string;
  type: CustomerInputFieldType;
  label: string;
  placeholder?: string;
  required?: boolean;
  options?: CustomerInputFieldOption[];
  /** Lower numbers render first. Fields without an order keep their array position. */
  order?: number;
  /** Additional limits for a template-specific field. Server limits still apply. */
  validation?: {
    minLength?: number;
    maxLength?: number;
    min?: number;
    max?: number;
    pattern?: string;
    message?: string;
  };
}

export type CustomerInputValidationMessages = Partial<Record<
  'customerName' | 'customerEmail' | 'customerPhone' | 'title' | 'details' |
  'items' | 'rating' | 'comment', string
>>;

export type CustomerInputFieldValue = string | number | boolean | string[];

export interface CustomerInputDraft {
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  title?: string;
  details?: string;
  comment?: string;
  rating?: number | null;
  items?: string[];
  fields?: CustomerInputField[];
  fieldValues?: Record<string, CustomerInputFieldValue>;
  honeypot?: string;
  /** Server-issued id for an artwork file already uploaded for this website. */
  artworkId?: string;
}

export interface CustomerInputSubmissionContext {
  preview: boolean;
  /** Optional for callers using their own in-flight guard; retained for compatibility. */
  inFlight?: boolean;
  siteInstanceId?: string | null;
  baseUrl?: string | null;
  mode: CustomerInputsMode;
  draft: CustomerInputDraft;
  validationMessages?: CustomerInputValidationMessages;
}

export type CustomerInputSubmissionPlan =
  | {
      ok: false;
      blocked: 'preview' | 'in-flight' | 'missing-site' | 'missing-api';
      message: string;
    }
  | {
      ok: false;
      blocked: 'validation';
      errors: Record<string, string>;
    }
  | {
      ok: true;
      url: string;
      body: Record<string, unknown>;
    };

export const CUSTOMER_INPUTS_FORM_ATTRIBUTE = 'data-fivora-contact-disabled';

export const SUBMISSION_PATHS: Record<CustomerInputsMode, string> = {
  customization: '/site-submissions/customization',
  requirements: '/site-submissions/requirements',
  reviews: '/site-submissions/reviews',
};

export const CUSTOMER_INPUTS_CSS = `
.deneb-customer-inputs {
  width: 100%;
  max-width: 40rem;
  box-sizing: border-box;
}
.deneb-customer-inputs-fields {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}
.deneb-customer-inputs-choice-row {
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem 1rem;
}
.deneb-customer-inputs-submit {
  width: auto;
}
@media (max-width: 640px) {
  .deneb-customer-inputs {
    padding-right: 0;
    padding-left: 0;
  }
  .deneb-customer-inputs-submit {
    width: 100%;
  }
}
`.trim();

const FIELD_KEY = /^[a-zA-Z0-9_-]{1,40}$/;
const PHONE_PATTERN = /^\+?[0-9][0-9\s().-]{6,24}$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const RESERVED_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

const REQUEST_BODY_KEYS = [
  'customerName',
  'customerEmail',
  'customerPhone',
  'siteInstanceId',
  'title',
  'details',
  'items',
  'businessDetails',
  'artworkId',
  'honeypot',
] as const;

const REVIEW_BODY_KEYS = [
  'customerName',
  'customerEmail',
  'customerPhone',
  'siteInstanceId',
  'rating',
  'comment',
  'honeypot',
] as const;

export function readSiteInstanceId(siteData: unknown): string | null {
  if (!siteData || typeof siteData !== 'object') return null;
  const siteInstance = (siteData as { siteInstance?: { id?: unknown } }).siteInstance;
  const id = siteInstance?.id;
  if (typeof id !== 'string') return null;
  const trimmed = id.trim();
  return trimmed ? trimmed : null;
}

export function readApiBaseUrl(siteData: unknown): string | null {
  if (!siteData || typeof siteData !== 'object') return null;
  const baseUrl = (siteData as { api?: { baseUrl?: unknown } }).api?.baseUrl;
  if (typeof baseUrl !== 'string') return null;
  const trimmed = baseUrl.trim();
  return trimmed ? trimmed : null;
}

export function sortCustomerInputFields(fields: CustomerInputField[] = []): CustomerInputField[] {
  return fields
    .map((field, index) => ({ field, index }))
    .sort((left, right) => {
      const leftOrder = left.field.order ?? left.index;
      const rightOrder = right.field.order ?? right.index;
      return leftOrder - rightOrder || left.index - right.index;
    })
    .map((entry) => entry.field);
}

export function submissionUrl(baseUrl: string, mode: CustomerInputsMode): string {
  return `${baseUrl.trim().replace(/\/$/, '')}${SUBMISSION_PATHS[mode]}`;
}

export function beginSubmit(lock: { current: boolean }): boolean {
  if (lock.current) return false;
  lock.current = true;
  return true;
}

export function planCustomerInputSubmission(
  context: CustomerInputSubmissionContext,
): CustomerInputSubmissionPlan {
  if (context.preview) {
    return {
      ok: false,
      blocked: 'preview',
      message: 'Submissions are turned off in the editor preview.',
    };
  }
  if (context.inFlight) {
    return {
      ok: false,
      blocked: 'in-flight',
      message: 'This form is already being sent.',
    };
  }

  const siteInstanceId = context.siteInstanceId?.trim() ?? '';
  if (!siteInstanceId || siteInstanceId.length > 64) {
    return {
      ok: false,
      blocked: 'missing-site',
      message: 'This form is not connected to a published website.',
    };
  }

  const baseUrl = context.baseUrl?.trim() ?? '';
  if (!baseUrl) {
    return {
      ok: false,
      blocked: 'missing-api',
      message: 'The website submission address is not available.',
    };
  }

  const errors: Record<string, string> = {};
  const customerName = collapseSpaces(context.draft.customerName);
  const customerEmail = context.draft.customerEmail.trim().toLowerCase();
  const customerPhone = context.draft.customerPhone.trim();

  if (customerName.length < 2 || customerName.length > 120) {
    errors.customerName = 'Enter your full name.';
  }
  if (!customerEmail || customerEmail.length > 254 || !EMAIL_PATTERN.test(customerEmail)) {
    errors.customerEmail = 'Enter a valid email address.';
  }
  if (!isValidPhone(customerPhone)) {
    errors.customerPhone = 'Enter a valid phone number.';
  }

  const honeypot = context.draft.honeypot?.trim() ?? '';
  const body: Record<string, unknown> = {
    customerName,
    customerEmail,
    customerPhone,
    siteInstanceId,
  };
  if (honeypot) body.honeypot = honeypot.slice(0, 120);
  const artworkId = context.draft.artworkId?.trim() ?? '';
  if (artworkId && !/^[A-Za-z0-9]{8,64}$/.test(artworkId)) {
    errors.artwork = 'The artwork upload is not valid. Choose the image again.';
  } else if (artworkId && context.mode !== 'reviews') {
    body.artworkId = artworkId;
  }

  if (context.mode === 'reviews') {
    const rating = context.draft.rating;
    const comment = (context.draft.comment ?? '').trim();
    if (typeof rating !== 'number' || !Number.isInteger(rating) || rating < 1 || rating > 5) {
      errors.rating = 'Choose a rating from 1 to 5.';
    } else {
      body.rating = rating;
    }
    if (comment.length < 2 || comment.length > 2000) {
      errors.comment = 'Enter a review of at least 2 characters.';
    } else {
      body.comment = comment;
    }
  } else {
    const title = (context.draft.title ?? '').trim();
    const details = (context.draft.details ?? '').trim();
    const items = (context.draft.items ?? []).map((item) => item.trim()).filter(Boolean);

    if (title.length < 2 || title.length > 120) {
      errors.title = 'Enter a title of at least 2 characters.';
    } else {
      body.title = title;
    }
    if (details.length < 5 || details.length > 5000) {
      errors.details = 'Enter details of at least 5 characters.';
    } else {
      body.details = details;
    }
    if (items.some((item) => item.length > 200) || items.length > 30) {
      errors.items = 'Each item must be 200 characters or fewer, with 30 items at most.';
    } else if (context.mode === 'requirements' && items.length === 0) {
      errors.items = 'Add at least one requirement.';
    } else if (items.length > 0) {
      body.items = items;
    }

    const businessDetails = collectBusinessDetails(context.draft, errors);
    if (businessDetails && Object.keys(businessDetails).length > 0) {
      body.businessDetails = businessDetails;
    }
  }

  if (Object.keys(errors).length > 0) {
    for (const [key, message] of Object.entries(context.validationMessages ?? {})) {
      if (errors[key] && typeof message === 'string' && message.trim()) errors[key] = message;
    }
    return { ok: false, blocked: 'validation', errors };
  }

  return {
    ok: true,
    url: submissionUrl(baseUrl, context.mode),
    body: allowlistedBody(context.mode, body),
  };
}

export interface SubmitCustomerInputOptions extends CustomerInputSubmissionContext {
  fetchImpl?: typeof fetch;
}

export interface SubmitCustomerInputResult {
  ok: boolean;
  status: 'preview' | 'ignored' | 'validation' | 'success' | 'error';
  message: string;
  errors?: Record<string, string>;
}

const ARTWORK_MAX_BYTES = 8 * 1024 * 1024;
const ARTWORK_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);

export interface ArtworkUploadOptions {
  preview: boolean;
  siteInstanceId?: string | null;
  baseUrl?: string | null;
  file: { name: string; type: string; size: number };
  honeypot?: string;
  onProgress?: (percent: number) => void;
  uploadImpl?: (
    url: string,
    body: FormData,
    onProgress?: (percent: number) => void,
  ) => Promise<{ ok: boolean; json: () => Promise<unknown> }>;
}

export async function uploadCustomerArtwork(
  options: ArtworkUploadOptions,
): Promise<{ ok: true; artworkId: string } | { ok: false; message: string }> {
  if (options.preview) {
    return { ok: false, message: 'Artwork uploads are turned off in the editor preview.' };
  }
  if (options.honeypot?.trim()) return { ok: true, artworkId: '' };
  const siteInstanceId = options.siteInstanceId?.trim() ?? '';
  const baseUrl = options.baseUrl?.trim() ?? '';
  if (!siteInstanceId || !baseUrl) {
    return { ok: false, message: 'This form is not connected to a published website.' };
  }
  if (!ARTWORK_TYPES.has(options.file.type) || options.file.size > ARTWORK_MAX_BYTES || options.file.size <= 0) {
    return { ok: false, message: 'Use a PNG, JPG, or WebP image that is 8 MB or smaller.' };
  }

  const body = new FormData();
  body.append('siteInstanceId', siteInstanceId);
  const file = options.file instanceof Blob
    ? options.file
    : new Blob([options.file.name], { type: options.file.type });
  body.append('file', file, options.file.name);
  const url = `${baseUrl.replace(/\/$/, '')}/site-submissions/artwork`;
  try {
    const response = await (options.uploadImpl ?? postForm)(url, body, options.onProgress);
    const payload = (await response.json().catch(() => null)) as { artworkId?: unknown; message?: unknown } | null;
    if (!response.ok || typeof payload?.artworkId !== 'string' || !payload.artworkId) {
      const message = typeof payload?.message === 'string' ? payload.message : 'The artwork could not be uploaded.';
      return { ok: false, message };
    }
    options.onProgress?.(100);
    return { ok: true, artworkId: payload.artworkId };
  } catch {
    return { ok: false, message: 'The artwork could not be uploaded. Please try again.' };
  }
}

function postForm(
  url: string,
  body: FormData,
  onProgress?: (percent: number) => void,
): Promise<{ ok: boolean; json: () => Promise<unknown> }> {
  if (typeof XMLHttpRequest === 'undefined') {
    return fetch(url, { method: 'POST', body, headers: { Accept: 'application/json' } });
  }
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open('POST', url);
    request.setRequestHeader('Accept', 'application/json');
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress?.(Math.round((event.loaded / event.total) * 100));
    };
    request.onerror = () => reject(new Error('upload failed'));
    request.onload = () => {
      resolve({
        ok: request.status >= 200 && request.status < 300,
        json: async () => JSON.parse(request.responseText || 'null') as unknown,
      });
    };
    request.send(body);
  });
}

export async function submitCustomerInput(
  options: SubmitCustomerInputOptions,
): Promise<SubmitCustomerInputResult> {
  const plan = planCustomerInputSubmission(options);
  if (!plan.ok) {
    if (plan.blocked === 'in-flight') {
      return { ok: false, status: 'ignored', message: plan.message };
    }
    if (plan.blocked === 'validation') {
      return {
        ok: false,
        status: 'validation',
        message: 'Check the highlighted fields and try again.',
        errors: plan.errors,
      };
    }
    return {
      ok: false,
      status: plan.blocked === 'preview' ? 'preview' : 'error',
      message: plan.message,
    };
  }

  const fetchImpl = options.fetchImpl ?? fetch;
  try {
    const response = await fetchImpl(plan.url, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(plan.body),
    });
    if (!response.ok) {
      return {
        ok: false,
        status: 'error',
        message: await readErrorMessage(response),
      };
    }
    return { ok: true, status: 'success', message: '' };
  } catch {
    return {
      ok: false,
      status: 'error',
      message: 'The form could not be sent. Please try again.',
    };
  }
}

function collectBusinessDetails(
  draft: CustomerInputDraft,
  errors: Record<string, string>,
): Record<string, string | number | boolean> | undefined {
  const fields = sortCustomerInputFields(draft.fields);
  const values = draft.fieldValues ?? {};
  const details: Record<string, string | number | boolean> = {};

  if (fields.length > 12) {
    errors.fields = 'This form has too many custom fields.';
    return undefined;
  }

  for (const field of fields) {
    if (!FIELD_KEY.test(field.key) || RESERVED_KEYS.has(field.key)) {
      errors[fieldErrorKey(field.key)] = 'This field is configured incorrectly.';
      continue;
    }
    const value = values[field.key];
    const normalized = normalizeFieldValue(field, value);
    if (normalized.missing) {
      if (field.required) errors[fieldErrorKey(field.key)] = `${field.label} is required.`;
      continue;
    }
    if (normalized.invalid) {
      errors[fieldErrorKey(field.key)] = normalized.invalid;
      continue;
    }
    if (normalized.value !== undefined) {
      const customError = validateConfiguredField(field, normalized.value);
      if (customError) {
        errors[fieldErrorKey(field.key)] = customError;
        continue;
      }
    }
    if (normalized.value !== undefined) details[field.key] = normalized.value;
  }

  return details;
}

function validateConfiguredField(
  field: CustomerInputField,
  value: string | number | boolean,
): string | null {
  const rules = field.validation;
  if (!rules) return null;
  const message = rules.message?.trim() || `${field.label} is invalid.`;
  if (typeof value === 'number') {
    if (rules.min !== undefined && value < rules.min) return message;
    if (rules.max !== undefined && value > rules.max) return message;
  }
  if (typeof value === 'string') {
    if (rules.minLength !== undefined && value.length < rules.minLength) return message;
    if (rules.maxLength !== undefined && value.length > rules.maxLength) return message;
    if (rules.pattern) {
      try {
        if (!new RegExp(rules.pattern).test(value)) return message;
      } catch {
        return `${field.label} is configured incorrectly.`;
      }
    }
  }
  return null;
}

function normalizeFieldValue(
  field: CustomerInputField,
  value: CustomerInputFieldValue | undefined,
): { value?: string | number | boolean; missing?: boolean; invalid?: string } {
  if (field.type === 'checkbox' && field.options && field.options.length > 0) {
    const selected = Array.isArray(value) ? value.map((item) => item.trim()).filter(Boolean) : [];
    if (selected.length === 0) return { missing: true };
    const joined = selected.join(', ');
    if (joined.length > 500) return { invalid: `${field.label} is too long.` };
    return { value: joined };
  }
  if (field.type === 'checkbox') {
    if (value !== true) return { missing: true };
    return { value: true };
  }
  if (field.type === 'number') {
    if (value === '' || value === undefined || value === null) return { missing: true };
    const numeric = typeof value === 'number' ? value : Number(String(value).trim());
    if (!Number.isFinite(numeric)) return { invalid: `Enter a number for ${field.label}.` };
    return { value: numeric };
  }
  const text = typeof value === 'string' ? value.trim() : '';
  if (!text) return { missing: true };
  if (text.length > 500) return { invalid: `${field.label} is too long.` };
  return { value: text };
}

function allowlistedBody(
  mode: CustomerInputsMode,
  body: Record<string, unknown>,
): Record<string, unknown> {
  const keys = mode === 'reviews' ? REVIEW_BODY_KEYS : REQUEST_BODY_KEYS;
  const allowed: Record<string, unknown> = {};
  for (const key of keys) {
    if (body[key] !== undefined) allowed[key] = body[key];
  }
  return allowed;
}

function isValidPhone(phone: string): boolean {
  if (!phone || phone.length > 25 || !PHONE_PATTERN.test(phone)) return false;
  const digitCount = (phone.match(/\d/g) ?? []).length;
  return digitCount >= 7 && digitCount <= 15;
}

function collapseSpaces(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

function fieldErrorKey(key: string): string {
  return `field:${key}`;
}

async function readErrorMessage(response: Response): Promise<string> {
  try {
    const data = (await response.json()) as { message?: unknown };
    if (typeof data.message === 'string' && data.message.trim()) return data.message;
    if (Array.isArray(data.message)) {
      const text = data.message.filter((item) => typeof item === 'string').join(' ');
      if (text.trim()) return text;
    }
  } catch {
    // The response was not JSON.
  }
  return 'The form could not be sent. Please try again.';
}
