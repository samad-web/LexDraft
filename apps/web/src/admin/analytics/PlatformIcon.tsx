import { Icon } from '@lexdraft/ui';
import { platformLabel } from './channels';

/** Website = screen, apps = phone, with the name for screen readers and on hover. */
export function PlatformIcon({ platform, withText = false }: { platform: string; withText?: boolean }) {
  const label = platformLabel(platform);
  return (
    <span className="acc-platform" title={label}>
      <Icon name={platform === 'web' ? 'monitor' : 'phone'} size={14} {...(withText ? {} : { role: 'img', 'aria-label': label })} />
      {withText && <span>{label}</span>}
    </span>
  );
}
