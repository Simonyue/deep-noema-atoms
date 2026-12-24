'use client';

import type { SupportedModel } from './llm/provider';

const WORKSPACE_KEY = 'atoms_studio_workspace_id';
const MODEL_KEY = 'atoms_studio_model';
const API_KEY_STORAGE = 'atoms_studio_custom_gemini_key';

export function getOrCreateWorkspaceId(): string {
  if (typeof window === 'undefined') return '';
  let id = localStorage.getItem(WORKSPACE_KEY);
  if (!id) {
    id = `ws_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`;
    localStorage.setItem(WORKSPACE_KEY, id);
  }
  return id;
}

export function getStoredModel(): SupportedModel {
  if (typeof window === 'undefined') return 'gemini-3.1-pro-preview';
  const val = localStorage.getItem(MODEL_KEY);
  if (val === 'gemini-3.5-flash' || val === 'gemini-3.1-pro-preview') return val;
  return 'gemini-3.1-pro-preview';
}

export function setStoredModel(model: SupportedModel): void {
  if (typeof window === 'undefined') return;
  localStorage.setItem(MODEL_KEY, model);
}

export function getStoredCustomApiKey(): string {
  if (typeof window === 'undefined') return '';
  return localStorage.getItem(API_KEY_STORAGE) || '';
}

export function setStoredCustomApiKey(key: string): void {
  if (typeof window === 'undefined') return;
  const trimmed = key.trim();
  if (trimmed) {
    localStorage.setItem(API_KEY_STORAGE, trimmed);
  } else {
    localStorage.removeItem(API_KEY_STORAGE);
  }
}
