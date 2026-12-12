let promptHandler = null;

export function registerDeletePromptHandler(fn) {
  promptHandler = fn;
  return () => {
    if (promptHandler === fn) {
      promptHandler = null;
    }
  };
}

/**
 * Triggers the global Delete Password modal and resolves with the verified password,
 * or null if the user cancelled.
 */
export function requestDeletePassword() {
  if (!promptHandler) {
    return Promise.resolve(null);
  }
  return promptHandler();
}
