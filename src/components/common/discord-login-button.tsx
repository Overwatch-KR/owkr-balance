import type { ComponentPropsWithoutRef, ReactNode } from 'react';
import { DiscordIcon } from './discord-icon';

type DiscordLoginButtonProps = Omit<ComponentPropsWithoutRef<'button'>, 'type' | 'children'> & {
  children: ReactNode;
  iconSize?: number;
};

export function DiscordLoginButton({ children, iconSize, className = '', ...props }: DiscordLoginButtonProps) {
  return <button type="button" {...props} className={`inline-flex min-h-12 w-full items-center justify-center gap-2.5 rounded-md bg-[#5865f2] px-5 py-3 font-semibold text-white disabled:opacity-50 ${className}`}>
    <DiscordIcon size={iconSize} />
    <span>{children}</span>
  </button>;
}
