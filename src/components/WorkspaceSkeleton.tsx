import React from 'react';

export const WorkspaceSkeleton: React.FC = () => (
  <div className="space-y-4" aria-busy="true" aria-label="Memuat halaman...">
    <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
      <div className="ui-skeleton h-5 w-48 rounded-md" />
      <div className="ui-skeleton h-3.5 w-72 max-w-full rounded-md" />
    </div>
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
      <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-2.5">
        <div className="ui-skeleton h-4 w-28 rounded-md" />
        <div className="ui-skeleton h-7 w-16 rounded-md" />
      </div>
      <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-2.5">
        <div className="ui-skeleton h-4 w-32 rounded-md" />
        <div className="ui-skeleton h-7 w-20 rounded-md" />
      </div>
      <div className="hidden lg:block rounded-xl border border-slate-200 bg-white p-5 space-y-2.5">
        <div className="ui-skeleton h-4 w-24 rounded-md" />
        <div className="ui-skeleton h-7 w-14 rounded-md" />
      </div>
    </div>
    <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
      <div className="ui-skeleton h-4 w-full rounded-md" />
      <div className="ui-skeleton h-4 w-5/6 rounded-md" />
      <div className="ui-skeleton h-4 w-4/6 rounded-md" />
      <div className="ui-skeleton h-4 w-full rounded-md" />
      <div className="ui-skeleton h-4 w-3/4 rounded-md" />
    </div>
  </div>
);

export const ModalSkeleton: React.FC = () => (
  <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4">
    <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 space-y-3 shadow-xl">
      <div className="ui-skeleton h-5 w-40 rounded-md" />
      <div className="ui-skeleton h-4 w-64 max-w-full rounded-md" />
      <div className="ui-skeleton h-28 w-full rounded-xl" />
    </div>
  </div>
);
