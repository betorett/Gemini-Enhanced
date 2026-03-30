window.addEventListener('message', async (event) => {
  const { code, type } = event.data;
  
  if (type === 'RENDER_WIDGET') {
    const container = document.getElementById('widget-container');
    
    // Clear and inject code
    container.innerHTML = code;
    
    // Execute any scripts found in the injected code
    const scripts = container.querySelectorAll('script');
    scripts.forEach(oldScript => {
      const newScript = document.createElement('script');
      Array.from(oldScript.attributes).forEach(attr => newScript.setAttribute(attr.name, attr.value));
      newScript.appendChild(document.createTextNode(oldScript.innerHTML));
      oldScript.parentNode.replaceChild(newScript, oldScript);
    });

    // Render Lucide icons
    if (window.lucide) {
      window.lucide.createIcons();
    }

    // Wait a brief moment for Tailwind Reflow and images to load
    // Then report height to parent
    setTimeout(() => {
      const height = document.documentElement.scrollHeight;
      window.parent.postMessage({
        type: 'WIDGET_HEIGHT',
        height: height
      }, '*');
    }, 100);
  }
});

// Periodic height check to handle dynamic content
setInterval(() => {
  const height = document.documentElement.scrollHeight;
  window.parent.postMessage({
    type: 'WIDGET_HEIGHT',
    height: height
  }, '*');
}, 500);
