import { Bell, House, Inbox, LifeBuoy, Settings, Shield } from 'lucide-react';
import type { ComponentType } from 'react';
import { Logo } from './ui';

export interface NavItem { href: string; label: string; icon: ComponentType<{ size?: number }> }

export const navItems = (admin: boolean): NavItem[] => [
  { href: '#/', label: 'Home', icon: House },
  { href: '#/alerts', label: 'Alerts', icon: Bell },
  { href: '#/invites', label: 'Invites', icon: Inbox },
  { href: '#/safety', label: 'Safety', icon: LifeBuoy },
  ...(admin ? [{ href: '#/admin', label: 'Admin', icon: Shield }] : []),
  { href: '#/settings', label: 'Settings', icon: Settings },
];

/** Which item a route belongs to (patient pages live under Home). */
export const activeHref = (route: string) =>
  route.startsWith('/p/') || route === '/' ? '#/' : `#/${route.split('/')[1]}`;

/** Phones: the app's floating frosted tab bar; the neutral capsule slides to the active tab. */
export function TabBar({ items, active }: { items: NavItem[]; active: string }) {
  const i = Math.max(0, items.findIndex((x) => x.href === active));
  return (
    <nav className="tabbar phone-only" aria-label="Main">
      <div className="bar" style={{ ['--n' as string]: items.length }}>
        <span className="capsule" aria-hidden style={{ width: `calc((100% - 12px) / ${items.length})`, transform: `translateX(${i * 100}%)` }} />
        {items.map(({ href, label, icon: Icon }) => (
          <a key={href} href={href} className="tab" aria-current={href === active ? 'page' : undefined}>
            <Icon size={22} />
            <span>{label}</span>
          </a>
        ))}
      </div>
    </nav>
  );
}

/** Tablets and desktops: a left rail with the same icons (labels under the icon; beside it on wide screens). */
export function Rail({ items, active, who }: { items: NavItem[]; active: string; who: string }) {
  return (
    <nav className="rail wide-only" aria-label="Main">
      <a href="#/" className="brand" aria-label="LYRA home"><Logo height={30} /></a>
      {items.filter((x) => x.href !== '#/settings').map(({ href, label, icon: Icon }) => (
        <a key={href} href={href} className="nav" aria-current={href === active ? 'page' : undefined}>
          <Icon size={22} />
          <span>{label}</span>
        </a>
      ))}
      <div className="grow" />
      <p className="t-caption muted wordmark" style={{ padding: '0 14px', overflowWrap: 'anywhere' }}>{who}</p>
      {items.filter((x) => x.href === '#/settings').map(({ href, label, icon: Icon }) => (
        <a key={href} href={href} className="nav" aria-current={href === active ? 'page' : undefined}>
          <Icon size={22} />
          <span>{label}</span>
        </a>
      ))}
    </nav>
  );
}
