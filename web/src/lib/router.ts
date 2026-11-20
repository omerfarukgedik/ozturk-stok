import { useEffect, useState } from "react";

// Tiny hash router: "#/satis", "#/urunler/12", "#/urunler?f=critical".
const read = () => {
  const h = location.hash.replace(/^#\/?/, "");
  const [path, query = ""] = h.split("?");
  return { parts: path.split("/").filter(Boolean), query: new URLSearchParams(query) };
};

export function useRoute(): string[] {
  const [r, setR] = useState(read);
  useEffect(() => {
    const on = () => setR(read());
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  return r.parts;
}

export function hashQuery(): URLSearchParams {
  return read().query;
}

export function go(path: string) {
  location.hash = path.startsWith("/") ? path : `/${path}`;
}
