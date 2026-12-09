import React from 'react';

export const Card = ({ className = '', children, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
  <div className={`bg-white dark:bg-slate-900/95 p-4 sm:p-6 lg:p-8 rounded-3xl shadow-sm dark:shadow-lg dark:shadow-black/30 border border-slate-200/90 dark:border-slate-700/80 dark:ring-1 dark:ring-white/[0.05] relative overflow-hidden ${className}`} {...props}>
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
