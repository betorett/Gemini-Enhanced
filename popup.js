document.addEventListener('DOMContentLoaded', () => {
  const toggle = document.getElementById('toggle-switch');

  // Load current state (default is true)
  chrome.storage.local.get(['isEnabled'], (result) => {
    // If it's not set yet, default to true
    if (result.isEnabled !== undefined) {
      toggle.checked = result.isEnabled;
    } else {
      toggle.checked = true;
      chrome.storage.local.set({ isEnabled: true });
    }
  });

  // Save state on change
  toggle.addEventListener('change', () => {
    chrome.storage.local.set({ isEnabled: toggle.checked });
  });
});
