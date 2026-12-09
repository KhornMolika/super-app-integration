import React from 'react';

export const Card = ({ className = '', children, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
  <div className={`bg-white dark:bg-slate-900/95 p-4 sm:p-6 lg:p-8 rounded-3xl shadow-[0_4px_16px_-4px_rgba(15,23,42,0.1),0_1px_4px_0_rgba(15,23,42,0.06)] dark:shadow-lg dark:shadow-black/30 border border-slate-300/85 dark:border-slate-700/80 ring-1 ring-slate-900/[0.04] dark:ring-white/[0.05] relative overflow-hidden ${className}`} {...props}>
    {children}
  </div>
);

export const CardHeader = ({ className = '', title, icon }: { className?: string, title: string, icon?: React.ReactNode }) => (
  <div className={`mb-6 ${className}`}>
    <h3 className="text-base font-bold text-brand-600 uppercase tracking-wider flex items-center">
      {icon && <span className="mr-2.5">{icon}</span>}
      {title}
    </h3>
  </div>
);
