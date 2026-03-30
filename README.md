# ⚡ Gemini Enhanced & Interactive UI
> **A high-performance aesthetic and functional engine for Google Gemini.**

![Version](https://img.shields.io/badge/version-1.0.1-orange?style=for-the-badge)
![License](https://img.shields.io/badge/license-MIT-blue?style=for-the-badge)
![Platform](https://img.shields.io/badge/platform-Chrome%20Extension-lightgrey?style=for-the-badge)

---

## 🎨 Visión del Proyecto
Gemini Enhanced transforma la experiencia plana de Material Design en un entorno de **lectura literaria avanzada** combinado con una **capa de interacción dinámica**. No es solo un tema visual; es un sistema que otorga a la IA la capacidad de generar interfaces reales.

---

## ✨ Características Principales

### 🖋️ Estética Literaria ('Serif Mode')
- **Tipografía Premium**: Inyección de `Lora` para lectura, `Inter` para control y `Roboto Mono` para desarrollo.
- **Efecto Claude-Notion**: Fondos crema cálidos y acentos terracota para reducir la fatiga visual.
- **Dark Mode Refinado**: Paleta de grises profundos optimizada para alto contraste sin deslumbramiento.

### 🧭 Navegación Fluida de Diagramas
- **Motor Mermaid.js**: Renderizado de diagramas de flujo, secuencias y cronogramas en tiempo real.
- **Navegación tipo Mapa**: Desplazamiento y Zoom ultra-suave mediante algoritmos **L.E.R.P. (60fps)**.

### ⚡ Interfaz Dinámica Asistida
- **Menús Interactivos**: Convierte listas estáticas en botones pulsables automáticos (`⚡OPCIONES⚡`).
- **Formularios Dinámicos**: Parsing robusto de etiquetas `<form-widget>` para recolección masiva de datos.
- **UI Widgets Micro-Apps**: Renderizado de HTML/Tailwind aislado para dashboards y herramientas a medida.

---

## 🛠️ Instalación Rápida

1.  **Descarga**: Clona o descarga este repositorio en tu equipo.
2.  **Extensiones**: Abre `chrome://extensions/` en tu navegador.
3.  **Developer Mode**: Activa el "Modo de desarrollador" en la esquina superior derecha.
4.  **Cargar**: Haz clic en **Cargar descomprimida** y selecciona la carpeta del proyecto.
5.  **Pin**: Fija la extensión en tu barra de herramientas para acceder al popup de control.

---

## 📂 Estructura Técnica

```text
gemini-serif-extension/
├── 📄 manifest.json      # Configuración V3 y sandbox permissions
├── 🧠 content.js         # Orquestador del DOM y detectores reactivos
├── 🎨 styles.css         # Sistema de diseño y variables de estilo
├── 🏗️ sandboxes/         # Entornos aislados para Mermaid y UI Widgets
└── 🖱️ popup/            # Control de estados y sincronización local
```

---

## ⚙️ Configuración del Prompt Maestro (AILAYER)

> [!IMPORTANT]
> Para que todas estas funciones se activen, debes copiar y pegar el siguiente bloque en tus **"Instrucciones Personalizadas"** dentro de la configuración de Gemini.

```text
**Habilidad Visual (Diagramas):**
Genera bloques `mermaid` para explicaciones visuales. 
Sintaxis: Envuelve textos con caracteres especiales en comillas dobles, ej: A["Texto [Extra]"].

**Habilidad de Interfaz (Menús):**
Si hay opciones de decisión, usa el disparador:
⚡OPCIONES⚡
- Opción A
- Opción B
(Debe ser lo último en el mensaje).

**Habilidad de Recolección (Formularios):**
Si necesitas múltiples datos a la vez, genera:
<form-widget title="Título" submitLabel="Botón">
  <field id="id" type="text" label="Label" options="opc1, opc2" multiselect/>
</form-widget>

**Habilidad de Aplicación (UI Widgets):**
Para dashboards/herramientas, genera un bloque markdown `html` con:
<!-- UI-WIDGET -->
(Usa Tailwind CSS v3 y Lucide Icons <i data-lucide="name"></i>. Silencio técnico obligatorio).
```

---

## 📝 Nota Legal & Seguridad
Esta extensión opera totalmente en local y **no recopila datos personales**. Los widgets y diagramas se ejecutan en entornos `sandbox` para garantizar que la IA no pueda acceder a tus cookies o sesiones de Google.

---
*Desarrollado con ❤️ para mejorar la productividad con Gemini.*
