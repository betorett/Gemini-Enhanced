// content.js
// Responsible for dynamically applying/removing the custom styles 
// based on the extension's toggle state.

// ==========================================
// MERMAID.JS — Sandbox Iframe Approach
// Chrome bloquea mermaid.min.js como content_script (validación UTF-8 estricta)
// y Gemini bloquea scripts inline (CSP). La solución es usar un iframe oculto
// que corre dentro del contexto de la extensión (sin restricciones CSP de Google)
// y comunicarnos con él vía postMessage.
// ==========================================
let mermaidIframe = null;
const mermaidCallbacks = {};

const mermaidReady = new Promise((resolve) => {
    function setupMermaidSandbox() {
        if (document.getElementById('gemini-serif-mermaid-frame')) {
            resolve();
            return;
        }
        mermaidIframe = document.createElement('iframe');
        mermaidIframe.id = 'gemini-serif-mermaid-frame';
        mermaidIframe.src = chrome.runtime.getURL('mermaid-sandbox.html');
        // CRÍTICO: El iframe NO puede tener display:none ni ser de 0x0, porque el 
        // motor de renderizado de Mermaid.js necesita calcular las cajas delimitadoras
        // de los textos (bounding boxes) para dibujar las flechas. Si el iframe es "invisible"
        // para el motor de render, crashea por división por cero.
        mermaidIframe.style.cssText = 'width: 1000px; height: 1000px; opacity: 0; position: absolute; top: -9999px; pointer-events: none; border: none;';
        
        // Escuchamos la señal de que el sandbox está listo
        function onReady(e) {
            if (e.data && e.data.type === 'mermaid-ready') {
                window.removeEventListener('message', onReady);
                resolve();
            }
        }
        window.addEventListener('message', onReady);
        
        (document.body || document.documentElement).appendChild(mermaidIframe);
    }
    
    if (document.body) {
        setupMermaidSandbox();
    } else {
        document.addEventListener('DOMContentLoaded', setupMermaidSandbox);
    }
});

// Escuchamos las respuestas del sandbox (SVGs renderizados o cambios de altura)
window.addEventListener('message', (e) => {
    // Mermaid
    if (e.data && e.data.id && mermaidCallbacks[e.data.id]) {
        mermaidCallbacks[e.data.id](e.data);
        delete mermaidCallbacks[e.data.id];
    }
    
    // UI Widgets Height Auto-resize
    if (e.data && e.data.type === 'WIDGET_HEIGHT') {
        const frames = document.querySelectorAll('iframe.gemini-ui-widget-frame');
        frames.forEach(frame => {
            if (frame.contentWindow === e.source) {
                frame.style.height = e.data.height + 'px';
            }
        });
    }
});

const FONT_URL = 'https://fonts.googleapis.com/css2?family=Lora:ital,wght@0,400..700;1,400..700&family=Inter:wght@400;500;600&family=Roboto+Mono&display=swap';
const DEV_CSS_URL = chrome.runtime.getURL('styles.css');

let fontLinkElement = null;
let customCssElement = null;

function applyStyles() {
    // 1. Inject Google Fonts Data
    if (!fontLinkElement) {
        fontLinkElement = document.createElement('link');
        fontLinkElement.rel = 'stylesheet';
        fontLinkElement.href = FONT_URL;
        fontLinkElement.id = 'gemini-serif-ext-fonts';
        appendToHead(fontLinkElement);
    }
    
    // 2. Inject Our Custom CSS
    if (!customCssElement) {
        customCssElement = document.createElement('link');
        customCssElement.rel = 'stylesheet';
        customCssElement.type = 'text/css';
        customCssElement.href = DEV_CSS_URL;
        customCssElement.id = 'gemini-serif-ext-styles';
        appendToHead(customCssElement);
    }
}

function removeStyles() {
    if (fontLinkElement && fontLinkElement.parentNode) {
        fontLinkElement.parentNode.removeChild(fontLinkElement);
        fontLinkElement = null;
    }
    if (customCssElement && customCssElement.parentNode) {
        customCssElement.parentNode.removeChild(customCssElement);
        customCssElement = null;
    }
}

function appendToHead(element) {
    if (document.head) {
        document.head.appendChild(element);
    } else {
        document.addEventListener('DOMContentLoaded', () => {
            document.head.appendChild(element);
        });
    }
}

// Initial load: check storage and apply if enabled
chrome.storage.local.get(['isEnabled'], (result) => {
    // Default is exactly true if unset
    if (result.isEnabled !== false) {
        applyStyles();
        startOptionsScanner();
    }
});

// Listen for toggle changes from the popup
chrome.storage.onChanged.addListener((changes, namespace) => {
    if (namespace === 'local' && changes.isEnabled) {
        if (changes.isEnabled.newValue) {
            applyStyles();
            startOptionsScanner();
        } else {
            removeStyles();
            stopOptionsScanner();
        }
    }
});

// ==========================================
// INTERACTIVE OPTIONS MENU LOGIC
// ==========================================

let domObserver = null;
let scanTimeout = null;

function scanOptionsDOM() {
    // SEGURIDAD CRÍTICA:
    // Si Gemini está escribiendo activamente, su motor (Angular) está mutando el DOM.
    // Si nosotros inyectamos un botón dentro de su <ul> mientras él escribe, Angular colapsa
    // y el botón de "Detener" se queda pillado para siempre en la interfaz.
    // Solución: Solo modificamos el DOM cuando haya terminado de generar.
    let isGenerating = false;
    const mainSendBtn = document.querySelector('[data-test-id="send-button"], .send-button');
    if (mainSendBtn) {
        const btnLabel = (mainSendBtn.getAttribute('aria-label') || '').toLowerCase();
        if (btnLabel.includes('stop') || btnLabel.includes('detener') || btnLabel.includes('parar')) {
            isGenerating = true;
        }
    }
    if (isGenerating) return; // Wait for the generation to stop

    const paragraphs = document.querySelectorAll('.markdown p, .markdown h1, .markdown h2, .markdown h3, .markdown div');
    paragraphs.forEach(p => {
        // Buscamos la etiqueta de una forma súper flexible
        const text = p.textContent.trim().toUpperCase();
        
        // Gemini a veces combina la pregunta y la etiqueta "⚡OPCIONES⚡" en el mismo párrafo (ej. usando un Shift+Enter).
        // Por tanto, la verificamos buscando que contenga la etiqueta sin restringir la longitud máxima.
        const hasTrigger = text.includes('⚡') && text.includes('OPCIONES');
        
        if (hasTrigger && !p.classList.contains('gemini-options-hidden')) {
            p.classList.add('gemini-options-hidden');

            // EXTRAER LA PREGUNTA VISUALMENTE
            // Usamos split partiendo por el texto literal del trigger para separarlos.
            const parts = p.innerHTML.split(/⚡\s*OPCIONES\s*⚡/i);
            let questionText = "";
            
            // Si hay contenido ANTES de la etiqueta magica en el mismo párrafo (ej. la pregunta estaba pegada)
            if (parts[0] && parts[0].replace(/<[^>]*>?/gm, '').trim() !== '') {
                // Extraemos el texto limpio para el Prompt futuro
                questionText = p.textContent.split(/⚡\s*OPCIONES\s*⚡/i)[0].trim();
                // Limpiamos la URL visible dejando SOLO la pregunta visible, eliminando la etiqueta fea del DOM
                p.innerHTML = parts[0];
            } else {
                // Si el párrafo era SOLO la etiqueta (comportamiento normal), lo ocultamos entero
                p.style.display = 'none';
                
                // Buscamos el párrafo anterior con texto real para obtener el contexto de la pregunta
                let prevEl = p.previousElementSibling;
                while (prevEl && prevEl.textContent.trim() === '') {
                    prevEl = prevEl.previousElementSibling;
                }
                questionText = prevEl ? prevEl.textContent.trim() : "Aclaración solicitada";
            }
            
            let nextEl = p.nextElementSibling;
            // Verificamos si el siguiente elemento es una lista (saltando posibles <p> vacíos generados por la IA)
            while (nextEl && nextEl.tagName !== 'UL' && nextEl.tagName !== 'OL') {
                if (nextEl.textContent.trim() !== '') {
                    break; // Si hay otro texto real en medio, no es la lista.
                }
                nextEl = nextEl.nextElementSibling;
            }

            if (nextEl && (nextEl.tagName === 'UL' || nextEl.tagName === 'OL')) {

                if (!nextEl.classList.contains('gemini-interactive-menu')) {
                    nextEl.classList.add('gemini-interactive-menu');
                    
                    // Si ya tenía un listener, lo ignoramos usando un dataset
                    if (!nextEl.dataset.listenerAdded) {
                        nextEl.dataset.listenerAdded = 'true';
                        
                        // Añadimos nuestro botón extra inyectado
                        const extraBtn = document.createElement('li');
                        extraBtn.textContent = '✏️ Escribir mi propia respuesta...';
                        extraBtn.classList.add('gemini-custom-option');
                        nextEl.appendChild(extraBtn);

                        nextEl.addEventListener('click', (e) => {
                            const li = e.target.closest('li');
                            if (li) {
                                if (li.classList.contains('gemini-custom-option')) {
                                    // Focus without sending, inject the formatted prefix
                                    const payload = `P: [${questionText}]\nR: [He elegido escribir otra cosa porque: `;
                                    sendToGemini(payload, false);
                                } else {
                                    // Regular option, format and send immediately
                                    const payload = `P: [${questionText}]\nR: [${li.textContent.trim()}]`;
                                    sendToGemini(payload, true);
                                }
                            }
                        });
                    }
                }
            }
        }
    });

    // ==========================================
    // MERMAID.JS GRAFIC RENDERING LOGIC
    // ==========================================
    // Gemini NO usa clases como "language-mermaid". Sus bloques de código usan
    // clases genéricas ("code-container", "formatted"). Por tanto, detectamos
    // el contenido Mermaid analizando el texto del bloque con una regex.
    const MERMAID_PATTERN = /^\s*(graph\s+(TD|TB|BT|RL|LR)|flowchart|sequenceDiagram|classDiagram|stateDiagram|erDiagram|gantt|pie|mindmap|gitgraph|journey|timeline|xychart|block-beta|sankey)/i;
    
    const codeBlocks = document.querySelectorAll('[data-test-id="code-content"]:not(.mermaid-processed)');
    
    codeBlocks.forEach(codeEl => {
        const code = codeEl.textContent.trim();
        if (!MERMAID_PATTERN.test(code)) return; // No es Mermaid, lo ignoramos
        
        codeEl.classList.add('mermaid-processed');
        
        // Buscamos el contenedor visual padre (la "caja negra" que envuelve el bloque de código)
        const wrapper = codeEl.closest('.code-block') || codeEl.closest('code-block') || codeEl.closest('pre');
        if (!wrapper) return;
        
        const containerId = `mermaid-container-${Math.random().toString(36).substr(2, 9)}`;
        
        // Creamos el contenedor "premium" para el gráfico SVG
        const container = document.createElement('div');
        container.className = 'gemini-mermaid-container';
        container.id = containerId;
        container.textContent = '⏳ Renderizando diagrama...';
        wrapper.parentNode.insertBefore(container, wrapper.nextSibling);
        wrapper.style.display = 'none';
        
        // Enviamos el código al iframe sandbox para renderizar vía postMessage
        mermaidReady.then(() => {
            if (!mermaidIframe || !mermaidIframe.contentWindow) return;
            
            mermaidCallbacks[containerId] = function(data) {
                const el = document.getElementById(containerId);
                if (!el) return;
                if (data.success && data.svg) {
                    el.innerHTML = data.svg;
                    
                    // ESCALADO ABSOLUTO (Cure for "Huge Text / 100% width" bug)
                    const svgNode = el.querySelector('svg');
                    if (svgNode) {
                        // 1. Matamos los atributos estilo "100%" y capados que pone Dagre
                        svgNode.removeAttribute('width');
                        svgNode.removeAttribute('style'); 
                        
                        // 2. Extraemos el ratio y tamaño real en píxeles que midió el Sandbox
                        const viewBox = svgNode.getAttribute('viewBox');
                        if (viewBox) {
                            const dims = viewBox.split(' ');
                            if (dims.length === 4) {
                                // Inyectamos sus píxeles matemáticos verdaderos
                                svgNode.style.width = parseFloat(dims[2]) + 'px';
                                svgNode.style.height = parseFloat(dims[3]) + 'px';
                                
                                // INICIALIZAR NAVEGACIÓN TIPO MAPA (NUEVO)
                                setupPanZoom(el, svgNode);
                            }
                        }
                    }
                } else {
                    // Error: revertimos mostrando el código original
                    el.previousElementSibling.style.display = '';
                    el.remove();
                    console.error('[Gemini-Serif] Mermaid error:', data.error);
                }
            };
            
            mermaidIframe.contentWindow.postMessage({ id: containerId, code: code }, '*');
        });
    });

    // ==========================================
    // DYNAMIC INTERACTIVE FORMS LOGIC
    // ==========================================
    const formBlocks = document.querySelectorAll('[data-test-id="code-content"]:not(.form-processed)');
    
    formBlocks.forEach(codeEl => {
        const fullContent = codeEl.textContent;
        // Buscamos la etiqueta de apertura y el cierre del widget de forma flexible en el contenido
        const formMatch = fullContent.match(/<form-widget([\s\S]*?)>([\s\S]*?)<\/form-widget>/i);
        if (!formMatch) return;
        
        codeEl.classList.add('form-processed');
        const [fullWidgetMatch, formAttrs, formInner] = formMatch;

        const wrapper = codeEl.closest('.code-block') || codeEl.closest('code-block') || codeEl.closest('pre');
        if (!wrapper) return;

        // Función helper para extraer atributos usando Regex (Robusto a caracteres especiales)
        const getAttr = (source, name) => {
            // Buscamos name="value" tolerando espacios
            const regex = new RegExp(`${name}\\s*=\\s*"([^"]*)"`, 'i');
            const match = source.match(regex);
            return match ? match[1] : null;
        };

        const container = document.createElement('div');
        container.className = 'gemini-dynamic-form-container';
        
        const formTitle = getAttr(formAttrs, 'title') || 'Formulario Estructurado';
        const submitLabel = getAttr(formAttrs, 'submitLabel') || 'Enviar datos';
        
        let htmlContent = `
            <div class="form-header">
                <span class="form-badge">Formulario dinámico UI</span>
                <span class="form-title">${formTitle}</span>
            </div>
            <div class="form-body">
        `;

        // Extraemos todos los tags <field ... /> usando regex global
        const fieldRegex = /<field([\s\S]*?)\/?>/gi;
        let fieldMatch;
        let fieldCount = 0;

        while ((fieldMatch = fieldRegex.exec(formInner)) !== null) {
            const attrs = fieldMatch[1];
            const id = getAttr(attrs, 'id') || `field-${fieldCount++}`;
            const type = getAttr(attrs, 'type') || 'text';
            const label = getAttr(attrs, 'label') || '';
            const optionsStr = getAttr(attrs, 'options') || '';
            const multiselect = /\bmultiselect\b/i.test(attrs);

            htmlContent += `<div class="form-field-group">
                <label class="form-field-label" for="form-input-${id}">${label}</label>`;
                
            if (type === 'text') {
                htmlContent += `<input id="form-input-${id}" class="form-input-text" type="text" data-id="${id}" placeholder="Escribe aquí..."/>`;
            } else if (type === 'textarea') {
                htmlContent += `<textarea id="form-input-${id}" class="form-input-textarea" data-id="${id}" rows="2" placeholder="Describe en detalle..."></textarea>`;
            } else if (type === 'select') {
                const options = optionsStr.split(',').map(o => o.trim()).filter(o => o);
                htmlContent += `<select id="form-input-${id}" class="form-input-select" data-id="${id}">
                    <option value="" disabled selected>Seleccione una opción...</option>
                    ${options.map(o => `<option value="${o}">${o}</option>`).join('')}
                </select>`;
            } else if (type === 'chips') {
                const options = optionsStr.split(',').map(o => o.trim()).filter(o => o);
                htmlContent += `<div class="form-chip-group" data-id="${id}" data-multiselect="${multiselect ? 'true' : 'false'}">
                    ${options.map(o => `<button class="form-chip-btn" type="button" data-val="${o}">${o}</button>`).join('')}
                </div>`;
            }
            htmlContent += `</div>`;
        }

        htmlContent += `</div>
            <div class="form-footer">
                <button class="form-submit-btn" type="button">${submitLabel}</button>
            </div>
        `;
        
        container.innerHTML = htmlContent;
        wrapper.parentNode.insertBefore(container, wrapper.nextSibling);
        wrapper.style.display = 'none'; // Ocultamos el XML de la IA
        
        // Logica interactiva de selector único vs múltiple
        const chipGroups = container.querySelectorAll('.form-chip-group');
        chipGroups.forEach(group => {
            const isMulti = group.getAttribute('data-multiselect') === 'true';
            const btns = group.querySelectorAll('.form-chip-btn');
            btns.forEach(btn => {
                btn.addEventListener('click', () => {
                    if (isMulti) {
                        btn.classList.toggle('selected');
                    } else {
                        btns.forEach(b => {
                            if(b !== btn) b.classList.remove('selected');
                        });
                        btn.classList.toggle('selected');
                    }
                });
            });
        });
        
        // Logic de Botón Final
        const submitBtn = container.querySelector('.form-submit-btn');
        submitBtn.addEventListener('click', () => {
            submitBtn.textContent = 'Enviando...';
            submitBtn.disabled = true;
            
            let payload = {};
            
            const inputs = container.querySelectorAll('.form-input-text, .form-input-textarea, .form-input-select');
            inputs.forEach(input => {
                payload[input.getAttribute('data-id')] = input.value.trim();
            });
            
            const groups = container.querySelectorAll('.form-chip-group');
            groups.forEach(group => {
                const selected = Array.from(group.querySelectorAll('.form-chip-btn.selected')).map(b => b.getAttribute('data-val'));
                payload[group.getAttribute('data-id')] = selected;
            });
            
            // Enviamos payload como Option B pura
            const promptStr = JSON.stringify(payload, null, 2);
            sendToGemini(promptStr, true);
        });
    });

    // ==========================================
    // UI WIDGETS SANDBOXED RENDERER
    // ==========================================
    const uiWidgetBlocks = document.querySelectorAll('[data-test-id="code-content"]:not(.ui-widget-processed)');
    
    uiWidgetBlocks.forEach(codeEl => {
        const fullContent = codeEl.textContent.trim();
        let widgetBody = "";
        
        // Formato 1: Encapsulado en <ui-widget>...</ui-widget>
        const widgetMatch = fullContent.match(/<ui-widget([\s\S]*?)>([\s\S]*?)<\/ui-widget>/i);
        
        if (widgetMatch) {
            widgetBody = widgetMatch[2];
        } 
        // Formato 2: Disparador por comentario (Más robusto para la IA)
        else if (fullContent.includes('<!-- UI-WIDGET -->') || fullContent.includes('<!-- UI_WIDGET -->')) {
            widgetBody = fullContent;
        } 
        else {
            return;
        }

        codeEl.classList.add('ui-widget-processed');

        const wrapper = codeEl.closest('.code-block') || codeEl.closest('code-block') || codeEl.closest('pre');
        if (!wrapper) return;

        const container = document.createElement('div');
        container.className = 'gemini-ui-widget-container';
        
        const iframe = document.createElement('iframe');
        iframe.className = 'gemini-ui-widget-frame';
        iframe.src = chrome.runtime.getURL('ui-widget-sandbox.html');
        iframe.style.cssText = 'width: 100%; height: 50px; border: none; overflow: hidden; background: transparent; transition: height 0.2s ease;';
        
        container.appendChild(iframe);
        wrapper.parentNode.insertBefore(container, wrapper.nextSibling);
        wrapper.style.display = 'none';

        // Una vez cargado el sandbox, enviamos el HTML
        iframe.onload = () => {
            iframe.contentWindow.postMessage({
                type: 'RENDER_WIDGET',
                code: widgetBody
            }, '*');
        };
    });
}

/**
 * Motor de interacción Pan & Zoom para diagramas (Estilo Mapa)
 */
function setupPanZoom(container, svg) {
    let state = {
        currentScale: 1,
        targetScale: 1,
        currentX: 0,
        targetX: 0,
        currentY: 0,
        targetY: 0,
        isDragging: false,
        startX: 0,
        startY: 0,
        animating: false
    };

    const updateTransform = () => {
        svg.style.transform = `translate(${state.currentX}px, ${state.currentY}px) scale(${state.currentScale})`;
    };

    const autoCenter = () => {
        const containerRect = container.getBoundingClientRect();
        const scaleX = (containerRect.width * 0.9) / svg.clientWidth;
        const scaleY = (containerRect.height * 0.9) / svg.clientHeight;
        const newScale = Math.min(1, scaleX, scaleY);
        
        state.targetScale = newScale;
        state.targetX = (containerRect.width - (svg.clientWidth * state.targetScale)) / 2;
        state.targetY = (containerRect.height - (svg.clientHeight * state.targetScale)) / 2;
        
        // Si es el arranque, igualamos para evitar animar el primer centrado
        if (!state.animating && state.currentX === 0) {
            state.currentScale = state.targetScale;
            state.currentX = state.targetX;
            state.currentY = state.targetY;
            updateTransform();
        }
    };

    // --- BUCLE DE ANIMACIÓN (LERP) ---
    const tick = () => {
        const lerp = 0.15; // Factor de suavidad (15% del camino cada frame)
        
        state.currentScale += (state.targetScale - state.currentScale) * lerp;
        state.currentX += (state.targetX - state.currentX) * lerp;
        state.currentY += (state.targetY - state.currentY) * lerp;

        updateTransform();

        const diff = Math.abs(state.targetScale - state.currentScale) + 
                     Math.abs(state.targetX - state.currentX) + 
                     Math.abs(state.targetY - state.currentY);
                     
        if (diff > 0.001 || state.isDragging) {
            requestAnimationFrame(tick);
        } else {
            state.animating = false;
        }
    };

    const wakeUp = () => {
        if (!state.animating) {
            state.animating = true;
            requestAnimationFrame(tick);
        }
    };

    // --- EVENTOS DE ZOOM (RUEDA) ---
    container.addEventListener('wheel', (e) => {
        e.preventDefault();
        
        const zoomIntensity = 0.001;
        const delta = Math.exp(-e.deltaY * zoomIntensity);
        const newScale = Math.min(Math.max(0.05, state.targetScale * delta), 20);

        const rect = container.getBoundingClientRect();
        const mouseX = (e.clientX - rect.left);
        const mouseY = (e.clientY - rect.top);

        const xs = (mouseX - state.targetX) / state.targetScale;
        const ys = (mouseY - state.targetY) / state.targetScale;

        state.targetScale = newScale;
        state.targetX = mouseX - xs * state.targetScale;
        state.targetY = mouseY - ys * state.targetScale;

        wakeUp();
    }, { passive: false });

    // --- EVENTOS DE PAN (ARRASTRE) ---
    container.addEventListener('mousedown', (e) => {
        if (e.button !== 0) return; // Solo click izquierdo
        state.isDragging = true;
        state.startX = e.clientX - state.targetX;
        state.startY = e.clientY - state.targetY;
        container.style.cursor = 'grabbing';
        wakeUp();
    });

    window.addEventListener('mousemove', (e) => {
        if (!state.isDragging) return;
        state.targetX = e.clientX - state.startX;
        state.targetY = e.clientY - state.startY;
        wakeUp();
    });

    window.addEventListener('mouseup', () => {
        state.isDragging = false;
        container.style.cursor = 'grab';
    });

    // --- RESET (DOBLE CLICK) ---
    container.addEventListener('dblclick', () => {
        autoCenter();
        wakeUp();
    });

    // Ejecutamos el centrado inicial con un pequeño delay para que el DOM se asiente
    setTimeout(() => {
        autoCenter();
        wakeUp();
    }, 50);
}

function startOptionsScanner() {
    if (domObserver) return;
    
    // First immediate scan in case it's already there
    scanOptionsDOM();
    
    // Setup reactive observer for future changes
    domObserver = new MutationObserver((mutations) => {
        let shouldScan = false;
        
        for (let m of mutations) {
            // Check if there are meaningful DOM additions
            if (m.addedNodes.length > 0) {
                shouldScan = true;
                break;
            }
            // If the send button state changed (from 'stop' to 'send' etc)
            if (m.type === 'attributes' && (m.attributeName === 'aria-label' || m.attributeName === 'disabled')) {
                shouldScan = true;
                break;
            }
        }
        
        if (shouldScan) {
            // Debounce to prevent blocking UI thread when many elements are added rapidly (streaming)
            if (scanTimeout) clearTimeout(scanTimeout);
            scanTimeout = setTimeout(() => {
                scanOptionsDOM();
            }, 150); 
        }
    });
    
    domObserver.observe(document.body, { 
        childList: true, 
        subtree: true,
        attributes: true,
        attributeFilter: ['aria-label', 'disabled'] 
    });
}

function stopOptionsScanner() {
    if (domObserver) {
        domObserver.disconnect();
        domObserver = null;
    }
    if (scanTimeout) {
        clearTimeout(scanTimeout);
        scanTimeout = null;
    }
    
    // Opcional: limpiar clases de elementos ya modificados para revertir al estilo default
    document.querySelectorAll('.gemini-options-hidden').forEach(el => {
        el.classList.remove('gemini-options-hidden');
        el.style.display = '';
    });
    document.querySelectorAll('.gemini-interactive-menu').forEach(el => el.classList.remove('gemini-interactive-menu'));
}

function sendToGemini(text, autoSend = true) {
    // Buscamos la caja de texto editable de Gemini
    const editor = document.querySelector('rich-textarea [contenteditable="true"], .ql-editor');
    if (editor) {
        editor.focus();
        
        // Si hay texto, lo insertamos simulando que escribimos
        if (text) {
            document.execCommand('insertText', false, text);
        }
        
        // Si autoSend es false, simplemente dejamos el foco en la caja para que el usuario escriba
        if (!autoSend) return;

        // Utilizamos un patrón de observer efímero para auto-enviar al instante
        const actionBtnSelector = '[data-test-id="send-button"], button[aria-label*="enviar" i], button[aria-label*="send" i], .send-button';
        
        const trySend = () => {
            const actionBtn = document.querySelector(actionBtnSelector);
            if (actionBtn && !actionBtn.disabled) {
                const ariaLabel = (actionBtn.getAttribute('aria-label') || '').toLowerCase();
                if (!(ariaLabel.includes('stop') || ariaLabel.includes('detener') || ariaLabel.includes('parar'))) {
                    // ¡Es el botón de Enviar! Procede al auto-envío inmediatamente
                    actionBtn.click();
                    return true;
                }
            }
            return false;
        };

        // 1. Intento primario
        if (trySend()) return;
        
        // 2. Observer reactivo de un solo uso
        const sendObserver = new MutationObserver((mutations, obs) => {
            if (trySend()) {
                obs.disconnect();
            }
        });
        
        // Escuchamos los cambios en botones que se habiliten/deshabilite
        sendObserver.observe(document.body, { 
            childList: true, 
            subtree: true, 
            attributes: true, 
            attributeFilter: ['disabled', 'aria-label'] 
        });
        
        // Timeout de seguridad: ~15 segundos
        setTimeout(() => {
            sendObserver.disconnect();
        }, 15000);
    }
}
