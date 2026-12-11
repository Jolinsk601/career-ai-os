const CONSENT_KEY = "career-ai-os:privacy-consent";
const PROMPT_PENDING_KEY = "career-ai-os:privacy-prompt-pending";

export function hasPrivacyConsent(): boolean {
  if (typeof window === "undefined") return false;
  return window.localStorage.getItem(CONSENT_KEY) === "accepted";
}

export function acceptPrivacyConsent(): void {
  window.localStorage.setItem(CONSENT_KEY, "accepted");
  window.sessionStorage.removeItem(PROMPT_PENDING_KEY);
}

export function clearPrivacyConsent(): void {
  window.localStorage.removeItem(CONSENT_KEY);
  window.sessionStorage.removeItem(PROMPT_PENDING_KEY);
}

export function markPrivacyPromptPending(): void {
  window.sessionStorage.setItem(PROMPT_PENDING_KEY, "1");
}

export function isPrivacyPromptPending(): boolean {
  if (typeof window === "undefined") return false;
  return window.sessionStorage.getItem(PROMPT_PENDING_KEY) === "1";
}
