import React from 'react';

interface AvatarProps {
  firstName: string;
  lastName: string;
  color: string;
  size?: 'sm' | 'md' | 'lg';
  online?: boolean;
}

export const Avatar: React.FC<AvatarProps> = ({
  firstName,
  lastName,
  color,
  size = 'md',
  online,
}) => {
  const firstInitial = firstName.trim().charAt(0) || '؟';
  const lastInitial = lastName.trim().charAt(0) || '';
  const initials = `${firstInitial}${lastInitial ? ` ${lastInitial}` : ''}`.trim();

  const sizeClasses =
    size === 'sm'
      ? 'w-9 h-9 text-xs'
      : size === 'lg'
        ? 'w-12 h-12 text-base'
        : 'w-11 h-11 text-sm';

  return (
    <div className="relative shrink-0 select-none">
      <div
        className={`${sizeClasses} rounded-full flex items-center justify-center font-bold text-white shadow-xs`}
        style={{ backgroundColor: color }}
        aria-hidden="true"
      >
        {initials}
      </div>
      {online === true && (
        <span
          className="absolute bottom-0 left-0 w-3 h-3 rounded-full bg-emerald-500 ring-2 ring-white"
          title="متصل الآن"
        />
      )}
    </div>
  );
};
