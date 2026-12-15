'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { isPreviewValidation, useSiteData } from '../SiteDataProvider';
import {
  beginSubmit,
  readApiBaseUrl,
  readSiteInstanceId,
  submitCustomerInput,
  uploadCustomerArtwork,
  type ArtworkUploadOptions,
  type CustomerInputDraft,
  type CustomerInputValidationMessages,
  type CustomerInputsMode,
  type SubmitCustomerInputResult,
} from './model';

const MAX_ARTWORK_BYTES = 8 * 1024 * 1024;
const ALLOWED_ARTWORK_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);

export type CustomerInputSubmissionStatus =
  | 'idle'
  | 'submitting'
  | 'success'
  | 'error'
  | 'preview';

export interface UseCustomerInputSubmissionOptions {
  apiBaseUrl?: string;
  fetchImpl?: typeof fetch;
  artworkUploadImpl?: ArtworkUploadOptions['uploadImpl'];
  validationMessages?: CustomerInputValidationMessages;
  onSuccess?: () => void;
  onError?: (message: string, errors?: Record<string, string>) => void;
}

export function useCustomerInputSubmission(
  options: UseCustomerInputSubmissionOptions = {},
) {
  const siteData = useSiteData();
  const preview = isPreviewValidation(siteData);
  const siteInstanceId = readSiteInstanceId(siteData);
  const resolvedApiBaseUrl = options.apiBaseUrl ?? readApiBaseUrl(siteData);

  const lock = useRef(false);
  const [status, setStatus] = useState<CustomerInputSubmissionStatus>('idle');
  const [statusMessage, setStatusMessage] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [artworkFile, setArtworkFile] = useState<File | null>(null);
  const [artworkPreview, setArtworkPreview] = useState<string | null>(null);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);

  useEffect(() => {
    return () => {
      if (artworkPreview) URL.revokeObjectURL(artworkPreview);
    };
  }, [artworkPreview]);

  const clearArtwork = useCallback(() => {
    setArtworkFile(null);
    setArtworkPreview((current) => {
      if (current) URL.revokeObjectURL(current);
      return null;
    });
    setUploadProgress(null);
  }, []);

  const selectArtwork = useCallback(
    (file: File | null): { ok: boolean; message?: string } => {
      clearArtwork();
      if (!file) return { ok: true };
      if (
        !ALLOWED_ARTWORK_TYPES.has(file.type) ||
        file.size <= 0 ||
        file.size > MAX_ARTWORK_BYTES
      ) {
        const message =
          'Choose a PNG, JPG, or WebP image that is 8 MB or smaller.';
        setStatus('error');
        setStatusMessage(message);
        setErrors((current) => ({ ...current, artwork: message }));
        return { ok: false, message };
      }
      setArtworkFile(file);
      if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
        setArtworkPreview(URL.createObjectURL(file));
      }
      setStatus('idle');
      setStatusMessage('');
      setErrors((current) => {
        if (!current.artwork) return current;
        const next = { ...current };
        delete next.artwork;
        return next;
      });
      return { ok: true };
    },
    [clearArtwork],
  );

  const submit = useCallback(
    async (
      mode: CustomerInputsMode,
      draft: CustomerInputDraft,
      successMessage = '',
    ): Promise<SubmitCustomerInputResult> => {
      if (!beginSubmit(lock)) {
        return {
          ok: false,
          status: 'ignored',
          message: 'This form is already being sent.',
        };
      }

      setStatus('submitting');
      setStatusMessage('');
      setErrors({});
      setUploadProgress(null);

      try {
        if (preview) {
          const message = 'Submissions are turned off in the editor preview.';
          setStatus('preview');
          setStatusMessage(message);
          return { ok: false, status: 'preview', message };
        }

        if (!siteInstanceId || siteInstanceId.length > 64 || !resolvedApiBaseUrl?.trim()) {
          const message = !siteInstanceId || siteInstanceId.length > 64
            ? 'This form is not connected to a published website.'
            : 'The website submission address is not available.';
          setStatus('error');
          setStatusMessage(message);
          options.onError?.(message);
          return { ok: false, status: 'error', message };
        }

        let artworkId = draft.artworkId?.trim() ?? '';
        if (mode !== 'reviews' && artworkFile && !draft.honeypot?.trim()) {
          const uploaded = await uploadCustomerArtwork({
            preview,
            siteInstanceId,
            baseUrl: resolvedApiBaseUrl,
            file: artworkFile,
            honeypot: draft.honeypot,
            onProgress: setUploadProgress,
            uploadImpl: options.artworkUploadImpl,
          });
          if (!uploaded.ok) {
            setStatus('error');
            setStatusMessage(uploaded.message);
            setErrors({ artwork: uploaded.message });
            options.onError?.(uploaded.message, { artwork: uploaded.message });
            return { ok: false, status: 'error', message: uploaded.message };
          }
          artworkId = uploaded.artworkId;
        }

        const result = await submitCustomerInput({
          preview,
          siteInstanceId,
          baseUrl: resolvedApiBaseUrl,
          mode,
          validationMessages: options.validationMessages,
          draft: {
            ...draft,
            ...(artworkId ? { artworkId } : {}),
          },
          fetchImpl: options.fetchImpl,
        });

        if (result.status === 'preview') {
          setStatus('preview');
          setStatusMessage(result.message);
          return result;
        }
        if (result.status === 'ignored') {
          return result;
        }
        if (result.status === 'validation') {
          setStatus('error');
          setErrors(result.errors ?? {});
          setStatusMessage(result.message);
          options.onError?.(result.message, result.errors);
          return result;
        }
        if (!result.ok) {
          setStatus('error');
          setStatusMessage(result.message);
          options.onError?.(result.message);
          return result;
        }

        setStatus('success');
        setStatusMessage(successMessage);
        clearArtwork();
        options.onSuccess?.();
        return result;
      } catch {
        const message = 'The form could not be sent. Please try again.';
        setStatus('error');
        setStatusMessage(message);
        options.onError?.(message);
        return { ok: false, status: 'error', message };
      } finally {
        lock.current = false;
      }
    },
    [
      artworkFile,
      clearArtwork,
      options,
      preview,
      resolvedApiBaseUrl,
      siteInstanceId,
    ],
  );

  return {
    siteData,
    preview,
    siteInstanceId,
    apiBaseUrl: resolvedApiBaseUrl,
    status,
    statusMessage,
    errors,
    artworkFile,
    artworkPreview,
    uploadProgress,
    selectArtwork,
    clearArtwork,
    submit,
    setStatus,
    setStatusMessage,
    setErrors,
  };
}
