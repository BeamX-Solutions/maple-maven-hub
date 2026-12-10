"use client";

import { usePathname, useRouter } from "next/navigation";
import { useRef, useTransition } from "react";
import { SearchIcon } from "@/components/icons";

export type FilterSelect = {
  name: string;
  label: string; // for screen readers
  value: string;
  options: { value: string; label: string }[];
  /** First option with an empty value, e.g. "All sites". Omit when the select always has a value. */
  emptyLabel?: string;
};

/**
 * Filters kept in the URL (?q=&site=…), so a filtered list can be bookmarked or shared and the server does the
 * filtering. Dropdowns apply on change; search applies on Enter. Re-mount it with a `key` built from the
 * current values so it follows back/forward and "clear filters" links.
 */
export function UrlFilters({
  search,
  selects,
  keep = {},
}: {
  search: { value: string; placeholder: string; label: string };
  selects: FilterSelect[];
  /** Other query values to carry along unchanged (e.g. a toggle shown outside the bar). */
  keep?: Record<string, string>;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const formRef = useRef<HTMLFormElement>(null);
  const [pending, startTransition] = useTransition();

  function apply() {
    const params = new URLSearchParams();
    for (const [key, value] of new FormData(formRef.current!)) {
      const v = String(value).trim();
      if (v) params.set(key, v);
    }
    const query = params.toString();
    startTransition(() => router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false }));
  }

  return (
    <form
      ref={formRef}
      role="search"
      aria-busy={pending}
      onSubmit={(e) => {
        e.preventDefault();
        apply();
      }}
      style={{ "--filter-cols": `1fr repeat(${selects.length}, minmax(0, 175px))` } as React.CSSProperties}
      className={`mb-5 grid grid-cols-1 gap-2.5 transition-opacity md:grid-cols-(--filter-cols) md:items-center ${pending ? "opacity-60" : ""}`}
    >
      {Object.entries(keep).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <label className="relative">
        <span className="sr-only">{search.label}</span>
        <SearchIcon className="icon icon-sm pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-muted" />
        <input className="input pl-10" type="search" name="q" defaultValue={search.value} placeholder={search.placeholder} enterKeyHint="search" />
      </label>
      {selects.map((s) => (
        <div key={s.name} className="select-wrap">
          <select className="select" name={s.name} defaultValue={s.value} onChange={apply} aria-label={s.label}>
            {s.emptyLabel !== undefined && <option value="">{s.emptyLabel}</option>}
            {s.options.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </div>
      ))}
    </form>
  );
}
