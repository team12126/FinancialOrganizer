"use client";
import { useData } from "./DataProvider";
import { cx } from "./ui";

/** Switches every budget figure between "including" and "excluding" student dues. */
export function DuesToggle() {
  const { includeDues, setIncludeDues } = useData();
  return (
    <div role="radiogroup" aria-label="Budget basis" className="inline-flex rounded-lg border border-line bg-panel p-0.5 text-sm">
      {[true, false].map((v) => (
        <button
          key={String(v)}
          role="radio"
          aria-checked={includeDues === v}
          onClick={() => setIncludeDues(v)}
          className={cx("rounded-md px-3 py-1", includeDues === v ? "bg-accent font-medium text-black" : "text-muted hover:text-white")}
        >
          {v ? "Incl. student dues" : "Excl. student dues"}
        </button>
      ))}
    </div>
  );
}
