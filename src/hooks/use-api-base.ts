import { useEffect, useState } from "react";

// Stable address of the published app. Editor previews are private, so they show this address too.
const PUBLISHED_ORIGIN = "https://project--25846475-de0d-4e0f-a725-55207e79252c.lovable.app";
export const API_PATH = "/api/public/v1";

function isPrivateHost(host: string): boolean {
  return (
    host === "localhost" ||
    host === "127.0.0.1" ||
    host.startsWith("id-preview--") ||
    host.endsWith("-dev.lovable.app") ||
    host.endsWith(".lovableproject.com")
  );
}

/** Base URL of the API that outside callers can reach. */
export function useApiBase(): string {
  const [origin, setOrigin] = useState(PUBLISHED_ORIGIN);
  useEffect(() => {
    if (!isPrivateHost(window.location.hostname)) setOrigin(window.location.origin);
  }, []);
  return `${origin}${API_PATH}`;
}
