// src/utils/generadorSep/separadores.js
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { pdf417ToCanvas } from './pdf417';

const A4 = { w: 595.28, h: 841.89 };

/**
 * Pinta el PDF417 leyendo el canvas por BLOQUES de módulo (scaleX × scaleY),
 * no pixel a pixel. Así evitamos “bolitas” y distorsión.
 *
 * cols = cw / scaleX
 * rows = ch / scaleY
 * moduleWpt = targetCodeW / cols
 * rowHpt    = moduleWpt * rowAspect   (o, si prefieres, = (targetCodeH / rows))
 */
function paintModulesAsVectors(
  page,
  canvas,
  {
    x,
    y,
    scaleX,
    scaleY,
    cols,
    rows,
    moduleWpt,
    rowHpt,
    quietLeftPt = 0,
    color = rgb(0, 0, 0),
  }
) {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const { width: cw, height: ch } = canvas;
  const data = ctx.getImageData(0, 0, cw, ch).data;

  // Helper: ¿el bloque (r,c) es negro?
  const isBlockBlack = (r, c) => {
    // límites del bloque en píxeles
    const x0 = c * scaleX;
    const y0 = r * scaleY;
    let sum = 0;
    let cnt = 0;

    for (let yy = 0; yy < scaleY; yy++) {
      const rowBase = (y0 + yy) * cw * 4 + x0 * 4;
      for (let xx = 0; xx < scaleX; xx++) {
        const i = rowBase + xx * 4;
        const r8 = data[i],
          g8 = data[i + 1],
          b8 = data[i + 2],
          a8 = data[i + 3];
        // luminancia + alpha
        const yLum = 0.2126 * r8 + 0.7152 * g8 + 0.0722 * b8;
        // convertimos a 0..1 (negro≈1, blanco≈0) ponderando alpha
        const v = (a8 / 255) * (1 - yLum / 255);
        sum += v;
        cnt++;
      }
    }
    const avg = sum / cnt;
    // umbral robusto: si el bloque tiene suficiente “negro” promedio
    return avg > 0.6;
  };

  // Recorremos por filas de módulos (no por píxeles)
  for (let r = 0; r < rows; r++) {
    let c = 0;
    while (c < cols) {
      if (!isBlockBlack(r, c)) {
        c++;
        continue;
      }
      const start = c;
      c++;
      while (c < cols && isBlockBlack(r, c)) c++;
      const end = c; // [start, end)

      // posición en pt (PDF y crece hacia arriba)
      const rectX = x + quietLeftPt + start * moduleWpt;
      const rectY = y + (rows - 1 - r) * rowHpt;
      const rectW = (end - start) * moduleWpt;

      page.drawRectangle({
        x: rectX,
        y: rectY,
        width: rectW,
        height: rowHpt,
        color,
        borderWidth: 0,
      });
    }
  }
}

/**
 * PDF A4 con título centrado y PDF417 centrado (vector puro, sin distorsión).
 * Ajustes:
 *  - scaleX/scaleY: tamaño de bloque que genera la librería (módulo en px)
 *  - rowAspect    : altura de fila en múltiplos del ancho de módulo (0.35–0.60 suele ir bien)
 *  - quietModules : quiet zones laterales en nº de módulos (≥2 recomendado)
 */
export async function buildSeparatorPDF({
  title,
  code,
  titleSize = 26,
  margin = 40,
}) {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([A4.w, A4.h]);
  const { width, height } = page.getSize();

  // Título
  const font = await pdf.embedFont(StandardFonts.HelveticaBold);
  const tWidth = font.widthOfTextAtSize(title, titleSize);
  const titleY = height - margin - titleSize;
  page.drawText(title, {
    x: (width - tWidth) / 2,
    y: titleY,
    size: titleSize,
    font,
    color: rgb(0, 0, 0),
  });

  // 1) Genera canvas del PDF417 con bloque enteros (scaleX × scaleY)
  //    Valores recomendados para salida estable:
  const scaleX = 6;                           // ancho de módulo en px del canvas
  const scaleY = 3;                           // alto de módulo en px del canvas
  const canvas = pdf417ToCanvas(code, scaleX, scaleY);

  // 2) Deriva grid de módulos a partir del canvas y las escalas
  const cw = canvas.width;
  const ch = canvas.height;
  const cols = Math.floor(cw / scaleX);       // número de módulos en X
  const rows = Math.floor(ch / scaleY);       // número de filas en Y

  // 3) Dimensiones objetivo del símbolo en la página
  const usableW = width - margin * 2;
  const targetCodeW = usableW * 0.90;         // ocupa ~90% del ancho útil
  const moduleWpt = targetCodeW / cols;       // ancho de 1 módulo en pt

  // --- PARÁMETROS PARA AFINAR ---
  const rowAspect = 0.45;                     // altura fila = rowAspect * moduleWpt
  // 0.35 más fino | 0.45 default | 0.55–0.60 más alto/grueso
  const quietModules = 3;                     // quiet zone por lado (≥2 recomendado)
  // --------------------------------

  const rowHpt = moduleWpt * rowAspect;       // altura de una fila en pt
  const codeH = rows * rowHpt;                // alto total
  const quietPt = quietModules * moduleWpt;   // márgenes blancos laterales

  // 4) Coordenadas centradas para el área NEGRA (sin contar quiet zones)
  const drawW = targetCodeW - quietPt * 2;
  const drawH = codeH;
  const x = (width - drawW) / 2;
  const y = (height - drawH) / 2;

  // 5) Pintado vectorial por bloques (nítido y sin “bolitas”)
  paintModulesAsVectors(page, canvas, {
    x,
    y,
    scaleX,
    scaleY,
    cols,
    rows,
    moduleWpt,
    rowHpt,
    quietLeftPt: quietPt,
    color: rgb(0, 0, 0),
  });

  const bytes = await pdf.save();
  return new Blob([bytes], { type: 'application/pdf' });
}

// Descarga robusta
export async function downloadSeparator({ title, code, filename }) {
  try {
    const blob = await buildSeparatorPDF({ title, code });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename || `Separador_${code}.pdf`;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch (e) {
    console.error('Error al generar/descargar PDF:', e);
    try {
      const blob = await buildSeparatorPDF({ title, code });
      const url = URL.createObjectURL(blob);
      window.open(url, '_blank');
      setTimeout(() => URL.revokeObjectURL(url), 30000);
    } catch (e2) {
      console.error('Fallback también falló:', e2);
      alert('No se pudo generar el PDF. Revisa la consola para más detalles.');
    }
  }
}
