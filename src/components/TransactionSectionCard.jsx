"use client";

export default function TransactionSectionCard({ title, subtitle, icon: Icon, children, className = "" }) {
  return (
    <div className={`px-5 py-6 sm:px-6 ${className}`}>
      {title && (
        <div className="mb-4">
          <h3 className="text-sm font-semibold text-gray-900">
            {title}
          </h3>
          {subtitle && <p className="text-xs text-gray-500 mt-0.5">{subtitle}</p>}
        </div>
      )}
      {children}
    </div>
  );
}
