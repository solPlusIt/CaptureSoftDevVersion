// src/pages/GeneradorSeparadores.jsx
import React, { useMemo, useState } from 'react';
import CategoryCascade from '../components/softexpert/CategoryCascade';
import { downloadSeparator } from '../utils/generadorSep/separadores';

export default function GeneradorSeparadores() {
  const [rawPath, setRawPath] = useState([]);

  // 1) Limpia: sin null/undefined y con algún dato identificable
  const path = useMemo(
    () => rawPath.filter(n => n && (n.IDCATEGORY || n.NMCATEGORY)),
    [rawPath]
  );

  // 2) Toma SIEMPRE el más profundo del path limpio
  const lastNode = path.length ? path[path.length - 1] : null;

  const generarUltimo = async () => {
    if (!lastNode) return;

    // Diagnóstico (déjalo un rato para confirmar):
    console.log('LAST NODE >>>', lastNode);

    try {
      await downloadSeparator({
        title: lastNode.NMCATEGORY,           // debe ser "Actas Consejo de Vigilancia"
        code:  lastNode.IDCATEGORY,           // debe ser el del NIVEL 3
        filename: `Separador_${lastNode.IDCATEGORY}.pdf`,
      });
    } catch (e) {
      console.error('Generar separador falló:', e);
    }
  };

  return (
    <div className="flex flex-col items-center mt-8 px-4">
      <div className="w-full max-w-5xl flex flex-col gap-6">
        <header className="flex items-center justify-between">
          <h1 className="text-2xl font-bold text-center w-full">Generador de Separadores</h1>
        </header>

        {/* Limpieza al entrar: evita que nos llegue un placeholder */}
        <CategoryCascade onPathChange={(p) => setRawPath(Array.isArray(p) ? p : [])} />

        <div className="flex gap-3 flex-wrap">
          <button
            className="bg-slate-600 text-white px-4 py-2 rounded disabled:opacity-50"
            onClick={generarUltimo}
            disabled={!lastNode}
          >
            Generar separador
          </button>

          <button className="border px-4 py-2 rounded" onClick={() => setRawPath([])}>
            Limpiar
          </button>
        </div>

        {/* Muestra rápida para validar que sí es el nivel 3 */}
        <div className="text-sm opacity-70">
          Selección actual: {lastNode ? `${lastNode.NMCATEGORY} (${lastNode.IDCATEGORY})` : '—'}
        </div>
      </div>
    </div>
  );
}
