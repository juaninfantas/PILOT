import { useRouteError } from "react-router-dom";
import { Button } from "./ui/button";

/** Tras publicar una versión nueva, las pestañas viejas piden archivos que ya no existen. */
function isStaleChunkError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error);
  return /dynamically imported module|importing a module script failed|error loading dynamically|valid javascript mime|unable to preload css/i.test(
    msg,
  );
}

export function RouteError() {
  const error = useRouteError();
  const stale = isStaleChunkError(error);
  console.error(error);
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-[var(--background)] px-4 text-center">
      <h1 className="text-xl font-semibold text-[var(--foreground)]">
        {stale ? "Hay una versión nueva de Pilot" : "Algo salió mal"}
      </h1>
      <p className="max-w-md text-sm text-[var(--muted)]">
        {stale
          ? "Recargá la página para seguir trabajando."
          : "No pudimos mostrar esta pantalla. Recargá la página; si vuelve a pasar, avisale al administrador."}
      </p>
      <Button type="button" onClick={() => window.location.reload()}>
        Recargar
      </Button>
    </div>
  );
}
