import { useRef, useState } from "react";
import { Upload } from "lucide-react";
import { supabase } from "../../lib/supabase";
import { parseCsv } from "../../lib/csv";
import { PROPERTY_KIND_LABEL, PROPERTY_KINDS } from "../../lib/property-options";
import type { PropertyKind } from "../../types/database";
import { Button } from "../ui/button";

/** Acepta el código (HOUSE) o la etiqueta en español (Casa); lo desconocido queda como «Otro». */
function parseKind(raw: string | undefined): PropertyKind {
  const v = (raw ?? "").trim().toLowerCase();
  return PROPERTY_KINDS.find((k) => k.toLowerCase() === v || PROPERTY_KIND_LABEL[k].toLowerCase() === v) ?? "OTHER";
}

/** «120», «120.5», «120,5» y «1.200,5». */
function parseM2(raw: string | undefined): number | null {
  const v = (raw ?? "").trim();
  if (!v) return null;
  const n = Number(v.includes(",") ? v.replace(/\./g, "").replace(",", ".") : v);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** CSV mínimo: title,city_zone (obligatorios). Columnas opcionales: kind,address,total_m2 */
export function PropertiesCsvImport({ organizationId, onDone }: { organizationId: string; onDone: () => void }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setPending(true);
    const lines = parseCsv(await file.text());
    /* Permite volver a elegir el mismo archivo después de corregirlo. */
    e.target.value = "";
    if (lines.length < 2) {
      setError("CSV vacío o sin encabezados");
      setPending(false);
      return;
    }
    const header = lines[0].map((h) => h.toLowerCase());
    const ti = header.indexOf("title");
    const ci = header.indexOf("city_zone");
    if (ti < 0 || ci < 0) {
      setError("Faltan columnas title y city_zone en la primera fila");
      setPending(false);
      return;
    }
    const { data: u } = await supabase.auth.getUser();
    const uid = u.user?.id ?? null;
    const rows: { title: string; city_zone: string; kind: PropertyKind; address?: string | null; total_m2?: number | null }[] = [];
    const ki = header.indexOf("kind");
    const ai = header.indexOf("address");
    const mi = header.indexOf("total_m2");
    for (const cols of lines.slice(1)) {
      const title = cols[ti];
      const city_zone = cols[ci];
      if (!title || !city_zone) continue;
      rows.push({
        title,
        city_zone,
        kind: parseKind(cols[ki]),
        address: cols[ai] || null,
        total_m2: parseM2(cols[mi]),
      });
    }
    if (!rows.length) {
      setError("No hay filas válidas");
      setPending(false);
      return;
    }
    const { error: ie } = await supabase.from("Property").insert(
      rows.map((r) => ({
        organization_id: organizationId,
        title: r.title,
        city_zone: r.city_zone,
        kind: r.kind,
        address: r.address ?? null,
        total_m2: r.total_m2 ?? null,
        created_by_id: uid,
      })),
    );
    setPending(false);
    if (ie) setError(ie.message);
    else onDone();
  }

  return (
    <div className="flex items-center gap-3">
      <input
        ref={inputRef}
        type="file"
        accept=".csv,text/csv"
        onChange={(e) => void onFile(e)}
        disabled={pending}
        className="hidden"
      />
      <Button
        type="button"
        variant="ghost"
        size="sm"
        title="Importar propiedades"
        onClick={() => inputRef.current?.click()}
        className="rounded-full border border-[var(--border)]"
      >
        <Upload className="size-4" />
      </Button>
      <span className="text-xs text-[var(--muted)]">{pending ? "Importando propiedades..." : "CSV"}</span>
      {error ? <p className="mt-2 text-sm text-red-400">{error}</p> : null}
    </div>
  );
}
