import type { ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';

/** A row of tabs over pages that share one sidebar link. Each tab keeps its own address. */
export default function PageTabs({ label, tabs, children }: { label: string; tabs: { path: string; label: string }[]; children: ReactNode }) {
  const { pathname } = useLocation();
  return (
    <>
      <nav aria-label={label} className="-mt-1 mb-4 border-b border-gray-200">
        <div className="flex flex-wrap gap-x-1">
          {tabs.map(t => {
            const active = pathname === t.path;
            return (
              <Link key={t.path} to={t.path} aria-current={active ? 'page' : undefined}
                className={`px-3 py-2 text-sm whitespace-nowrap border-b-2 -mb-px transition-colors ${
                  active ? 'border-blue-600 text-blue-700 font-medium' : 'border-transparent text-gray-600 hover:text-gray-900 hover:border-gray-300'
                }`}>
                {t.label}
              </Link>
            );
          })}
        </div>
      </nav>
      {children}
    </>
  );
}
