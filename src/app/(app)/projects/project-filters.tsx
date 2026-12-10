"use client";

import { usePathname, useRouter } from "next/navigation";
import { useRef, useTransition } from "react";
import { SearchIcon } from "@/components/icons";

type Option = { value: string; label: string };
type Values = { q: string; site: string; status: string; pm: string };

/**
 * Filters live in the URL (?q=&site=&status=&pm=), so a filtered list can be bookmarked or shared and the
 * server does the filtering. Dropdowns apply on change; search applies on Enter.
 */
export function ProjectFilters({
  values,
  sites,
  statuses,
  pms,
}: {
  values: Values;
  sites: { id: string; name: string }[];
  statuses: Option[];
  pms: { id: string; name: string }[] | null;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const formRef = useRef<HTMLFormElement>(null);
  const [pending, startTransition] = useTransition();

  function apply() {
    const data = new FormData(formRef.current!);
    const params = new URLSearchParams();
    for (const [key, value] of data) {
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
      className={`mb-5 grid grid-cols-1 gap-2.5 transition-opacity md:items-center ${
        pms ? "md:grid-cols-[1fr_160px_160px_180px]" : "md:grid-cols-[1fr_160px_160px]"
      } ${pending ? "opacity-60" : ""}`}
    >
      <label className="relative">
        <span className="sr-only">Search projects</span>
        <SearchIcon className="icon icon-sm pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-muted" />
        <input
          className="input pl-10"
          type="search"
          name="q"
          defaultValue={values.q}
          placeholder="Search by name or code"
          enterKeyHint="search"
        />
      </label>
      <Select name="site" label="Filter by site" value={values.site} onChange={apply} all="All sites"
        options={sites.map((s) => ({ value: s.id, label: s.name }))} />
      <Select name="status" label="Filter by status" value={values.status} onChange={apply} all="All statuses"
        options={statuses} />
      {pms && (
        <Select name="pm" label="Filter by project manager" value={values.pm} onChange={apply} all="All PMs"
          options={pms.map((u) => ({ value: u.id, label: u.name }))} />
      )}
    </form>
  );
}

function Select({
  name,
  label,
  value,
  all,
  options,
  onChange,
}: {
  name: string;
  label: string;
  value: string;
  all: string;
  options: Option[];
  onChange: () => void;
}) {
  return (
    <div className="select-wrap">
      <select className="select" name={name} defaultValue={value} onChange={onChange} aria-label={label}>
        <option value="">{all}</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
}
