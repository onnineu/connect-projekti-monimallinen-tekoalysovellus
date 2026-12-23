import { Ellipsis } from 'lucide-react';
import { useId, useRef, type ReactNode } from 'react';
import { IconButton } from './Button.tsx';

export interface MenuItem {
  label: string;
  icon: ReactNode;
  danger?: boolean;
  disabled?: boolean;
  onSelect: () => void;
}

const WIDTH = 216;

/** Kolmen pisteen valikko. Selaimen popover sulkeutuu itse, kun painaa muualle tai Esc. */
export function Menu({ label, items, className }: { label: string; items: MenuItem[]; className?: string }) {
  const id = useId();
  const menu = useRef<HTMLDivElement>(null);

  const place = (button: HTMLElement) => {
    const box = button.getBoundingClientRect();
    const height = items.length * 38 + 12;
    const top = box.bottom + height + 8 > window.innerHeight ? box.top - height - 4 : box.bottom + 4;
    const left = Math.min(Math.max(8, box.right - WIDTH), window.innerWidth - WIDTH - 8);
    Object.assign(menu.current!.style, { top: `${Math.max(8, top)}px`, left: `${left}px`, width: `${WIDTH}px` });
  };

  return (
    <>
      <IconButton label={label} popoverTarget={id} className={className} onClick={(event) => place(event.currentTarget)}>
        <Ellipsis size={17} />
      </IconButton>
      <div ref={menu} id={id} popover="auto" className="fixed rounded-xl border border-line bg-surface p-1.5 shadow-float">
        {items.map((item) => (
          <button
            key={item.label}
            type="button"
            disabled={item.disabled}
            onClick={() => {
              menu.current?.hidePopover();
              item.onSelect();
            }}
            className={`flex h-9.5 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-sm hover:bg-raised disabled:opacity-40 ${item.danger ? 'text-danger' : ''}`}
          >
            {item.icon}
            {item.label}
          </button>
        ))}
      </div>
    </>
  );
}
