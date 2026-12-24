"use client";

import { useCallback, useEffect, useMemo } from "react";
import { useSessionState } from "./useSessionState";
import { DEFAULT_FORM_STATE, clampRunVolume } from "../lib/constants";
import { trackLeadgenChange } from "../lib/interactionAnalytics";

const STORAGE_KEY = "renoweb-leadgen-form";

function normalizeFormState(saved) {
  // # Keep existing filters while replacing old 1,000-row session values with
  // # valid volumes. Every consumer receives capped state before rendering.
  const values =
    saved && typeof saved === "object" && !Array.isArray(saved) ? saved : {};
  return {
    ...DEFAULT_FORM_STATE,
    ...values,
    totalResults: clampRunVolume(values.totalResults),
    jobsRows: clampRunVolume(values.jobsRows),
  };
}

/**
 * Custom Hook: useFormState
 * 
 * WHAT IT DOES:
 * Acts as the centralized state manager for the entire lead generation form.
 * It wraps `useSessionState` to ensure all form configurations are persisted
 * across browser refreshes and provides helper methods to update individual 
 * fields or clear the entire form state.
 * 
 * WHERE IT IS USED:
 * - Used directly in: e:\WORK\Renoweb\lead-gen\app\components\LeadGenApp.js
 * 
 * STATE EXPORTED:
 * - `formState`: Object containing all current form field values.
 * - `updateField`: Function(field, value) to update a single form field.
 * - `updateFields`: Function(updates) to apply multiple field updates at once.
 * - `clearAll`: Function() to wipe all form state back to defaults and clear storage.
 */
export function useFormState() {
  const [savedFormState, setFormState, clearState] = useSessionState(
    STORAGE_KEY,
    DEFAULT_FORM_STATE
  );

  const formState = useMemo(
    () => normalizeFormState(savedFormState),
    [savedFormState]
  );

  useEffect(() => {
    // # Repair persisted volumes too, so refreshes and other subscribers no
    // # longer reload an obsolete value. This migration does not reset filters.
    if (
      savedFormState?.totalResults !== formState.totalResults ||
      savedFormState?.jobsRows !== formState.jobsRows
    ) {
      setFormState(formState);
    }
  }, [savedFormState, formState, setFormState]);

  /** Update a single field */
  const updateField = useCallback(
    (field, value) => {
      // # Tracking is fire-and-forget and does not alter the persisted form value.
      trackLeadgenChange(field, value);
      setFormState((prev) => normalizeFormState({ ...prev, [field]: value }));
    },
    [setFormState]
  );

  /** Update multiple fields at once */
  const updateFields = useCallback(
    (updates) => {
      // # Only explicitly approved settings are inspected by the analytics helper.
      Object.entries(updates).forEach(([field, value]) => trackLeadgenChange(field, value));
      setFormState((prev) => normalizeFormState({ ...prev, ...updates }));
    },
    [setFormState]
  );

  /** Reset everything to defaults and clear storage */
  const clearAll = useCallback(() => {
    clearState();
  }, [clearState]);

  return {
    formState,
    updateField,
    updateFields,
    clearAll,
  };
}
