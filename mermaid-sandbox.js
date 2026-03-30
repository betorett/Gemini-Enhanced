mermaid.initialize({ 
    startOnLoad: false, 
    theme: 'base',
    useMaxWidth: false,
    fontFamily: '"Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
    themeVariables: {
        fontSize: '14px',
        fontFamily: '"Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif'
    }
});

let renderQueue = [];
let isRendering = false;

window.addEventListener('message', function(event) {
    var data = event.data;
    if (!data || !data.id || !data.code) return;
    
    renderQueue.push({ data: data, source: event.source, origin: event.origin || '*' });
    processQueue();
});

async function processQueue() {
    if (isRendering || renderQueue.length === 0) return;
    isRendering = true;
    
    var task = renderQueue.shift();
    try {
        var result = await mermaid.render(task.data.id + '-svg', task.data.code);
        task.source.postMessage({ id: task.data.id, svg: result.svg, success: true }, task.origin);
    } catch (err) {
        console.error("Sandbox Mermaid Error:", err);
        task.source.postMessage({ id: task.data.id, error: err.toString(), success: false }, task.origin);
    } finally {
        isRendering = false;
        processQueue(); // Loop automatically until queue is empty
    }
}

// Signal to the content script that the sandbox is ready
if (window.parent !== window) {
    window.parent.postMessage({ type: 'mermaid-ready' }, '*');
}
