'use client';

import React, { useId, useRef, useState } from 'react';
import {
  CUSTOMER_INPUTS_CSS,
  CUSTOMER_INPUTS_FORM_ATTRIBUTE,
  sortCustomerInputFields,
  type ArtworkUploadOptions,
  type CustomerInputField,
  type CustomerInputFieldValue,
  type CustomerInputValidationMessages,
  type CustomerInputsMode,
} from './model';
import { useCustomerInputSubmission } from './useCustomerInputSubmission';

export interface CustomerInputsClassNames {
  root?: string;
  heading?: string;
  description?: string;
  previewNotice?: string;
  form?: string;
  field?: string;
  label?: string;
  input?: string;
  textarea?: string;
  select?: string;
  fieldset?: string;
  choiceRow?: string;
  choice?: string;
  error?: string;
  itemsRow?: string;
  secondaryButton?: string;
  artworkSection?: string;
  artworkPreview?: string;
  submitButton?: string;
  status?: string;
}

export interface CustomerInputsProps {
  mode?: CustomerInputsMode;
  heading?: string;
  description?: string;
  submitLabel?: string;
  successMessage?: string;
  fields?: CustomerInputField[];
  showItems?: boolean;
  itemsLabel?: string;
  titleLabel?: string;
  detailsLabel?: string;
  commentLabel?: string;
  ratingLabel?: string;
  loadingLabel?: string;
  previewNotice?: string;
  validationMessages?: CustomerInputValidationMessages;
  nameLabel?: string;
  emailLabel?: string;
  phoneLabel?: string;
  namePlaceholder?: string;
  emailPlaceholder?: string;
  phonePlaceholder?: string;
  titlePlaceholder?: string;
  detailsPlaceholder?: string;
  commentPlaceholder?: string;
  /** Pre-fills title (useful with hideTitle for single-purpose forms). */
  defaultTitle?: string;
  hideTitle?: boolean;
  /** Enables optional PNG/JPEG/WebP artwork upload (customization & requirements). */
  allowArtwork?: boolean;
  artworkLabel?: string;
  artworkHint?: string;
  artworkUploadImpl?: ArtworkUploadOptions['uploadImpl'];
  className?: string;
  classNames?: CustomerInputsClassNames;
  /** When true, omits hardcoded visual inline styles so template CSS controls appearance. */
  unstyled?: boolean;
  style?: React.CSSProperties;
  /** Overrides siteData.api.baseUrl. Intended for tests and explicit installs. */
  apiBaseUrl?: string;
  fetchImpl?: typeof fetch;
  onSuccess?: () => void;
  onError?: (message: string, errors?: Record<string, string>) => void;
}

const DEFAULT_COPY: Record<
  CustomerInputsMode,
  { heading: string; description: string; successMessage: string }
> = {
  customization: {
    heading: 'Request a custom order',
    description: 'Tell the shop what you want made. No account is needed.',
    successMessage: 'Thank you. Your customization request was sent to the shop.',
  },
  requirements: {
    heading: 'Send your requirements',
    description: 'List what you need. The shop will review it. No account is needed.',
    successMessage: 'Thank you. Your requirement list was sent to the shop.',
  },
  reviews: {
    heading: 'Write a review',
    description: 'Share your experience. Your review stays hidden until the shop approves it.',
    successMessage: 'Thank you. Your review was sent and will appear after the shop approves it.',
  },
};

export function CustomerInputs({
  mode = 'customization',
  heading,
  description,
  submitLabel = 'Send',
  successMessage,
  fields = [],
  showItems,
  itemsLabel = 'Requirements',
  titleLabel = 'Title',
  detailsLabel = 'Details',
  commentLabel = 'Review',
  ratingLabel = 'Rating',
  loadingLabel = 'Sending…',
  previewNotice = 'Preview only. This form will not send a submission.',
  validationMessages,
  nameLabel = 'Full name',
  emailLabel = 'Email address',
  phoneLabel = 'Phone number',
  namePlaceholder = 'Your name',
  emailPlaceholder = 'Email address',
  phonePlaceholder = 'Phone number',
  titlePlaceholder = 'What do you need?',
  detailsPlaceholder = 'Describe the request.',
  commentPlaceholder = 'How was your experience?',
  defaultTitle = '',
  hideTitle = false,
  allowArtwork = false,
  artworkLabel = 'Artwork or reference image',
  artworkHint = 'Choose a PNG, JPG, or WebP image up to 8 MB.',
  artworkUploadImpl,
  className = '',
  classNames = {},
  unstyled = false,
  style,
  apiBaseUrl,
  fetchImpl,
  onSuccess,
  onError,
}: CustomerInputsProps) {
  const formId = useId();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const orderedFields = sortCustomerInputFields(fields);
  const itemsEnabled = showItems ?? mode === 'requirements';
  const artworkEnabled = allowArtwork && mode !== 'reviews';
  const copy = DEFAULT_COPY[mode];
  const resolvedHeading = heading || copy.heading;
  const resolvedDescription = description || copy.description;
  const resolvedSuccess = successMessage || copy.successMessage;

  const {
    preview,
    status,
    statusMessage,
    errors,
    artworkFile,
    artworkPreview,
    uploadProgress,
    selectArtwork,
    clearArtwork,
    submit,
  } = useCustomerInputSubmission({
    apiBaseUrl,
    fetchImpl,
    artworkUploadImpl,
    validationMessages,
    onSuccess,
    onError,
  });

  const [customerName, setCustomerName] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [title, setTitle] = useState(defaultTitle);
  const [details, setDetails] = useState('');
  const [comment, setComment] = useState('');
  const [rating, setRating] = useState<number | null>(null);
  const [items, setItems] = useState<string[]>(['']);
  const [fieldValues, setFieldValues] = useState<Record<string, CustomerInputFieldValue>>({});
  const [honeypot, setHoneypot] = useState('');

  const setFieldValue = (key: string, value: CustomerInputFieldValue) => {
    setFieldValues((current) => ({ ...current, [key]: value }));
  };

  const handleClearArtwork = () => {
    clearArtwork();
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const resolvedTitle = hideTitle ? defaultTitle || resolvedHeading : title;
    const result = await submit(
      mode,
      {
        customerName,
        customerEmail,
        customerPhone,
        title: resolvedTitle,
        details,
        comment,
        rating,
        items: itemsEnabled ? items : [],
        fields: orderedFields,
        fieldValues,
        honeypot,
      },
      resolvedSuccess,
    );

    if (result.ok) {
      setCustomerName('');
      setCustomerEmail('');
      setCustomerPhone('');
      setTitle(defaultTitle);
      setDetails('');
      setComment('');
      setRating(null);
      setItems(['']);
      setFieldValues({});
      setHoneypot('');
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const path = (key: string) => `customerInputs.${mode}.${key}`;
  const styled = (value: React.CSSProperties) => (unstyled ? undefined : value);

  return (
    <section
      className={`deneb-customer-inputs ${className} ${classNames.root ?? ''}`.trim()}
      style={style}
      data-design-section="customer-inputs"
      data-section-id={`customer-inputs-${mode}`}
    >
      {!unstyled ? <style>{CUSTOMER_INPUTS_CSS}</style> : null}
      <h2
        data-preview-field-path={path('heading')}
        className={classNames.heading}
        style={styled(headingStyle)}
      >
        {resolvedHeading}
      </h2>
      <p
        data-preview-field-path={path('description')}
        className={classNames.description}
        style={styled(descriptionStyle)}
      >
        {resolvedDescription}
      </p>
      {preview ? (
        <p role="status" className={classNames.previewNotice} style={styled(previewStyle)}>
          {previewNotice}
        </p>
      ) : null}
      <form
        onSubmit={(event) => {
          void handleSubmit(event);
        }}
        noValidate
        {...{ [CUSTOMER_INPUTS_FORM_ATTRIBUTE]: true }}
        className={`deneb-customer-inputs-fields ${classNames.form ?? ''}`.trim()}
      >
        <Field
          id={`${formId}-name`}
          label={nameLabel}
          labelPath={path('nameLabel')}
          required
          error={errors.customerName}
        >
          <input
            id={`${formId}-name`}
            name="customerName"
            type="text"
            autoComplete="name"
            required
            aria-invalid={Boolean(errors.customerName)}
            placeholder={namePlaceholder}
            value={customerName}
            onChange={(event) => setCustomerName(event.target.value)}
            style={inputStyle}
          />
        </Field>
        <Field
          id={`${formId}-email`}
          label={emailLabel}
          labelPath={path('emailLabel')}
          required
          error={errors.customerEmail}
        >
          <input
            id={`${formId}-email`}
            name="customerEmail"
            type="email"
            autoComplete="email"
            required
            aria-invalid={Boolean(errors.customerEmail)}
            placeholder={emailPlaceholder}
            value={customerEmail}
            onChange={(event) => setCustomerEmail(event.target.value)}
            style={inputStyle}
          />
        </Field>
        <Field
          id={`${formId}-phone`}
          label={phoneLabel}
          labelPath={path('phoneLabel')}
          required
          error={errors.customerPhone}
        >
          <input
            id={`${formId}-phone`}
            name="customerPhone"
            type="tel"
            autoComplete="tel"
            required
            aria-invalid={Boolean(errors.customerPhone)}
            placeholder={phonePlaceholder}
            value={customerPhone}
            onChange={(event) => setCustomerPhone(event.target.value)}
            style={inputStyle}
          />
        </Field>

        {mode === 'reviews' ? (
          <>
            <fieldset style={fieldsetStyle}>
              <legend style={labelStyle}>
                {ratingLabel} <RequiredMark />
              </legend>
              <div className="deneb-customer-inputs-choice-row" role="radiogroup" aria-label={ratingLabel}>
                {[1, 2, 3, 4, 5].map((value) => (
                  <label key={value} style={choiceStyle}>
                    <input
                      type="radio"
                      name={`${formId}-rating`}
                      value={value}
                      checked={rating === value}
                      onChange={() => setRating(value)}
                    />
                    {value}
                  </label>
                ))}
              </div>
              {errors.rating ? <FieldError message={errors.rating} /> : null}
            </fieldset>
            <Field
              id={`${formId}-comment`}
              label={commentLabel}
              labelPath={path('commentLabel')}
              required
              error={errors.comment}
            >
              <textarea
                id={`${formId}-comment`}
                name="comment"
                required
                rows={5}
                aria-invalid={Boolean(errors.comment)}
                placeholder={commentPlaceholder}
                value={comment}
                onChange={(event) => setComment(event.target.value)}
                style={inputStyle}
              />
            </Field>
          </>
        ) : (
          <>
            {!hideTitle ? (
              <Field
                id={`${formId}-title`}
                label={titleLabel}
                labelPath={path('titleLabel')}
                required
                error={errors.title}
                className={classNames.field}
                labelClassName={classNames.label}
                errorClassName={classNames.error}
                unstyled={unstyled}
              >
                <input
                  id={`${formId}-title`}
                  name="title"
                  type="text"
                  required
                  aria-invalid={Boolean(errors.title)}
                  placeholder={titlePlaceholder}
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                  className={classNames.input}
                  style={styled(inputStyle)}
                />
              </Field>
            ) : null}
            <Field
              id={`${formId}-details`}
              label={detailsLabel}
              labelPath={path('detailsLabel')}
              required
              error={errors.details}
            >
              <textarea
                id={`${formId}-details`}
                name="details"
                required
                rows={5}
                aria-invalid={Boolean(errors.details)}
                placeholder={detailsPlaceholder}
                value={details}
                onChange={(event) => setDetails(event.target.value)}
                style={inputStyle}
              />
            </Field>
            {orderedFields.map((field) => (
              <DynamicField
                key={field.key}
                formId={formId}
                field={field}
                value={fieldValues[field.key]}
                error={errors[`field:${field.key}`]}
                onChange={(value) => setFieldValue(field.key, value)}
              />
            ))}
            {errors.fields ? <FieldError message={errors.fields} /> : null}
            {itemsEnabled ? (
              <fieldset style={fieldsetStyle}>
                <legend style={labelStyle} data-preview-field-path={path('itemsLabel')}>
                  {itemsLabel} {mode === 'requirements' ? <RequiredMark /> : null}
                </legend>
                {items.map((item, index) => (
                  <div key={index} style={{ display: 'flex', gap: '0.5rem', marginTop: '0.5rem' }}>
                    <input
                      aria-label={`${itemsLabel} ${index + 1}`}
                      type="text"
                      value={item}
                      onChange={(event) => {
                        const next = [...items];
                        next[index] = event.target.value;
                        setItems(next);
                      }}
                      style={{ ...inputStyle, flex: 1 }}
                    />
                    {items.length > 1 ? (
                      <button
                        type="button"
                        onClick={() => setItems(items.filter((_, itemIndex) => itemIndex !== index))}
                        style={secondaryButtonStyle}
                      >
                        Remove
                      </button>
                    ) : null}
                  </div>
                ))}
                <button
                  type="button"
                  onClick={() => setItems([...items, ''])}
                  style={{ ...secondaryButtonStyle, marginTop: '0.5rem' }}
                  disabled={items.length >= 30}
                >
                  Add item
                </button>
                {errors.items ? <FieldError message={errors.items} /> : null}
              </fieldset>
            ) : null}
            {artworkEnabled ? (
              <div className={classNames.artworkSection}>
                <label
                  htmlFor={`${formId}-artwork`}
                  data-preview-field-path={path('artworkLabel')}
                  className={classNames.label}
                  style={styled(labelStyle)}
                >
                  {artworkLabel}
                </label>
                {artworkHint ? (
                  <p
                    data-preview-field-path={path('artworkHint')}
                    style={styled(descriptionStyle)}
                  >
                    {artworkHint}
                  </p>
                ) : null}
                <input
                  ref={fileInputRef}
                  id={`${formId}-artwork`}
                  name="artwork"
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={(event) => {
                    selectArtwork(event.target.files?.[0] ?? null);
                  }}
                />
                {artworkFile ? (
                  <div style={styled({ display: 'flex', alignItems: 'center', gap: '0.75rem', marginTop: '0.5rem' })}>
                    {artworkPreview ? (
                      <img
                        src={artworkPreview}
                        alt="Artwork preview"
                        className={classNames.artworkPreview}
                        style={styled({ width: '64px', height: '64px', objectFit: 'cover', borderRadius: '8px' })}
                      />
                    ) : null}
                    <span>{artworkFile.name}</span>
                    <button
                      type="button"
                      onClick={handleClearArtwork}
                      className={classNames.secondaryButton}
                      style={styled(secondaryButtonStyle)}
                    >
                      Remove
                    </button>
                  </div>
                ) : null}
                {uploadProgress !== null && status === 'submitting' ? (
                  <p role="status">Uploading artwork… {uploadProgress}%</p>
                ) : null}
                {errors.artwork ? (
                  <FieldError
                    message={errors.artwork}
                    className={classNames.error}
                    unstyled={unstyled}
                  />
                ) : null}
              </div>
            ) : null}
          </>
        )}

        <div style={honeypotStyle} aria-hidden="true">
          <label htmlFor={`${formId}-website`}>Website</label>
          <input
            id={`${formId}-website`}
            name="honeypot"
            type="text"
            tabIndex={-1}
            autoComplete="off"
            value={honeypot}
            onChange={(event) => setHoneypot(event.target.value)}
          />
        </div>

        <button
          type="submit"
          className={`deneb-customer-inputs-submit ${classNames.submitButton ?? ''}`.trim()}
          disabled={status === 'submitting' || preview}
          data-preview-field-path={path('submitLabel')}
          style={styled(submitStyle(status === 'submitting' || preview))}
        >
          {status === 'submitting' ? loadingLabel : submitLabel}
        </button>

        {statusMessage ? (
          <div
            role={status === 'error' || status === 'idle' ? 'alert' : 'status'}
            className={classNames.status}
            style={styled(status === 'success' ? successStyle : status === 'error' ? errorStyle : previewStyle)}
          >
            {statusMessage}
          </div>
        ) : null}
      </form>
    </section>
  );
}

function DynamicField({
  formId,
  field,
  value,
  error,
  onChange,
}: {
  formId: string;
  field: CustomerInputField;
  value: CustomerInputFieldValue | undefined;
  error?: string;
  onChange: (value: CustomerInputFieldValue) => void;
}) {
  const id = `${formId}-${field.key}`;
  if (field.type === 'textarea') {
    return (
      <Field id={id} label={field.label} required={field.required} error={error}>
        <textarea
          id={id}
          name={field.key}
          rows={4}
          required={field.required}
          aria-invalid={Boolean(error)}
          placeholder={field.placeholder}
          value={typeof value === 'string' ? value : ''}
          onChange={(event) => onChange(event.target.value)}
          style={inputStyle}
        />
      </Field>
    );
  }
  if (field.type === 'select') {
    return (
      <Field id={id} label={field.label} required={field.required} error={error}>
        <select
          id={id}
          name={field.key}
          required={field.required}
          aria-invalid={Boolean(error)}
          value={typeof value === 'string' ? value : ''}
          onChange={(event) => onChange(event.target.value)}
          style={inputStyle}
        >
          <option value="">{field.placeholder || 'Select'}</option>
          {(field.options ?? []).map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </Field>
    );
  }
  if (field.type === 'radio') {
    return (
      <fieldset style={fieldsetStyle}>
        <legend style={labelStyle}>
          {field.label} {field.required ? <RequiredMark /> : null}
        </legend>
        <div className="deneb-customer-inputs-choice-row" role="radiogroup" aria-label={field.label}>
          {(field.options ?? []).map((option) => (
            <label key={option.value} style={choiceStyle}>
              <input
                type="radio"
                name={id}
                value={option.value}
                checked={value === option.value}
                onChange={() => onChange(option.value)}
              />
              {option.label}
            </label>
          ))}
        </div>
        {error ? <FieldError message={error} /> : null}
      </fieldset>
    );
  }
  if (field.type === 'checkbox' && field.options && field.options.length > 0) {
    const selected = Array.isArray(value) ? value : [];
    return (
      <fieldset style={fieldsetStyle}>
        <legend style={labelStyle}>
          {field.label} {field.required ? <RequiredMark /> : null}
        </legend>
        <div className="deneb-customer-inputs-choice-row">
          {field.options.map((option) => (
            <label key={option.value} style={choiceStyle}>
              <input
                type="checkbox"
                name={field.key}
                value={option.value}
                checked={selected.includes(option.value)}
                onChange={(event) => {
                  const next = event.target.checked
                    ? [...selected, option.value]
                    : selected.filter((item) => item !== option.value);
                  onChange(next);
                }}
              />
              {option.label}
            </label>
          ))}
        </div>
        {error ? <FieldError message={error} /> : null}
      </fieldset>
    );
  }
  if (field.type === 'checkbox') {
    return (
      <label style={choiceStyle}>
        <input
          type="checkbox"
          name={field.key}
          checked={value === true}
          onChange={(event) => onChange(event.target.checked)}
        />
        {field.label} {field.required ? <RequiredMark /> : null}
        {error ? <FieldError message={error} /> : null}
      </label>
    );
  }
  return (
    <Field id={id} label={field.label} required={field.required} error={error}>
      <input
        id={id}
        name={field.key}
        type={field.type === 'number' ? 'number' : 'text'}
        inputMode={field.type === 'number' ? 'decimal' : undefined}
        required={field.required}
        aria-invalid={Boolean(error)}
        placeholder={field.placeholder}
        value={value === undefined || Array.isArray(value) ? '' : String(value)}
        onChange={(event) => onChange(field.type === 'number' ? event.target.value : event.target.value)}
        style={inputStyle}
      />
    </Field>
  );
}

function Field({
  id,
  label,
  labelPath,
  required,
  error,
  className,
  labelClassName,
  errorClassName,
  unstyled = false,
  children,
}: {
  id: string;
  label: string;
  labelPath?: string;
  required?: boolean;
  error?: string;
  className?: string;
  labelClassName?: string;
  errorClassName?: string;
  unstyled?: boolean;
  children: React.ReactNode;
}) {
  const errorId = `${id}-error`;
  return (
    <div className={className}>
      <label
        htmlFor={id}
        data-preview-field-path={labelPath}
        className={labelClassName}
        style={unstyled ? undefined : labelStyle}
      >
        {label} {required ? <RequiredMark /> : null}
      </label>
      {React.isValidElement(children)
        ? React.cloneElement(children as React.ReactElement<{ 'aria-describedby'?: string }>, {
            'aria-describedby': error ? errorId : undefined,
          })
        : children}
      {error ? (
        <FieldError
          id={errorId}
          message={error}
          className={errorClassName}
          unstyled={unstyled}
        />
      ) : null}
    </div>
  );
}

function RequiredMark() {
  return (
    <span aria-hidden="true" style={{ color: 'var(--brand-color, #b91c1c)' }}>
      *
    </span>
  );
}

function FieldError({
  id,
  message,
  className,
  unstyled = false,
}: {
  id?: string;
  message: string;
  className?: string;
  unstyled?: boolean;
}) {
  return (
    <p id={id} role="alert" className={className} style={unstyled ? undefined : fieldErrorStyle}>
      {message}
    </p>
  );
}

const headingStyle: React.CSSProperties = {
  fontSize: '1.5rem',
  fontWeight: 700,
  color: 'var(--heading-color, #0f172a)',
  margin: '0 0 0.5rem 0',
};

const descriptionStyle: React.CSSProperties = {
  margin: '0 0 1.25rem 0',
  color: 'var(--muted-text, #475569)',
  lineHeight: 1.5,
};

const labelStyle: React.CSSProperties = {
  display: 'block',
  fontSize: '0.875rem',
  fontWeight: 600,
  marginBottom: '0.375rem',
  color: 'var(--heading-color, #0f172a)',
};

const inputStyle: React.CSSProperties = {
  width: '100%',
  padding: '0.75rem 1rem',
  borderRadius: '10px',
  border: '1px solid var(--input-border, #cbd5e1)',
  fontSize: '0.95rem',
  outline: 'none',
  backgroundColor: 'var(--input-bg, #ffffff)',
  color: 'var(--input-color, var(--page-text, inherit))',
  boxSizing: 'border-box',
  fontFamily: 'inherit',
};

const fieldsetStyle: React.CSSProperties = {
  border: 'none',
  margin: 0,
  padding: 0,
};

const choiceStyle: React.CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: '0.4rem',
  fontSize: '0.95rem',
};

const fieldErrorStyle: React.CSSProperties = {
  margin: '0.35rem 0 0',
  color: '#b91c1c',
  fontSize: '0.85rem',
};

const honeypotStyle: React.CSSProperties = {
  position: 'absolute',
  left: '-10000px',
  height: 0,
  overflow: 'hidden',
};

function submitStyle(disabled: boolean): React.CSSProperties {
  return {
    padding: '0.875rem 1.5rem',
    borderRadius: '10px',
    border: 'none',
    backgroundColor: 'var(--brand-color, #2563eb)',
    color: '#ffffff',
    fontSize: '1rem',
    fontWeight: 600,
    cursor: disabled ? 'not-allowed' : 'pointer',
    opacity: disabled ? 0.7 : 1,
  };
}

const secondaryButtonStyle: React.CSSProperties = {
  padding: '0.75rem 0.9rem',
  borderRadius: '10px',
  border: '1px solid var(--input-border, #cbd5e1)',
  background: 'transparent',
  color: 'var(--heading-color, #0f172a)',
  cursor: 'pointer',
};

const successStyle: React.CSSProperties = {
  padding: '1rem',
  borderRadius: '10px',
  backgroundColor: 'rgba(34, 197, 94, 0.1)',
  border: '1px solid rgba(34, 197, 94, 0.3)',
  color: '#15803d',
};

const errorStyle: React.CSSProperties = {
  padding: '1rem',
  borderRadius: '10px',
  backgroundColor: 'rgba(239, 68, 68, 0.1)',
  border: '1px solid rgba(239, 68, 68, 0.3)',
  color: '#b91c1c',
};

const previewStyle: React.CSSProperties = {
  padding: '0.75rem 1rem',
  borderRadius: '10px',
  backgroundColor: 'rgba(37, 99, 235, 0.08)',
  color: 'var(--heading-color, #1e3a8a)',
  marginBottom: '1rem',
};
