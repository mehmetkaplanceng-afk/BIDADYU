import React from 'react';
import { Tooltip, Typography } from 'antd';
import { plainText } from '../../lib/format';

const hueOf = (text: string) => [...text].reduce((sum, ch) => (sum * 31 + ch.codePointAt(0)!) % 6, 7);

/** Adın baş harfleri; rengi addan gelir ve değişmez. */
export const Avatar: React.FC<{ name: string; size?: number }> = ({ name, size = 36 }) => {
  const words = name.trim().split(/\s+/);
  const initials = [words[0], words.length > 1 ? words[words.length - 1] : ''].map((w) => w?.[0] ?? '').join('');
  return (
    <span className={`avatar tint-${hueOf(name)}`} style={{ width: size, height: size, fontSize: size * 0.38 }} aria-hidden="true">
      {initials.toLocaleUpperCase('tr')}
    </span>
  );
};

/** Programların gerçek ikonu sunucuda yok; adının baş harfinden tutarlı bir kutu çizilir. */
export const SoftwareIcon: React.FC<{ name: string; size?: number }> = ({ name, size = 38 }) => (
  <span
    className={`software-icon tint-${hueOf(name.toLocaleLowerCase('tr'))}`}
    style={{ width: size, height: size, fontSize: size * 0.42 }}
    aria-hidden="true"
  >
    {(plainText(name).match(/[\p{L}\p{N}]/u)?.[0] ?? '?').toLocaleUpperCase('tr')}
  </span>
);

/** Yanında kopyalama düğmesi olan teknik değer */
export const CopyText: React.FC<{ value: string | null | undefined }> = ({ value }) =>
  value ? (
    <Typography.Text className="mono" copyable={{ text: value, tooltips: ['Kopyala', 'Kopyalandı'] }}>
      {value}
    </Typography.Text>
  ) : (
    <>—</>
  );

export const Kbd: React.FC<{ children: React.ReactNode }> = ({ children }) => <kbd>{children}</kbd>;

/** Tamamlanan bölümün içinde başarılı ve başarısız ayrı görünür. */
export const JobProgress: React.FC<{ total: number; success: number; failed: number; active: number; label: string }> = ({
  total,
  success,
  failed,
  active,
  label,
}) => (
  <Tooltip title={label}>
    <span
      className="job-progress"
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={total}
      aria-valuenow={success + failed}
      data-active={active > 0 || undefined}
    >
      <i className="ok" style={{ width: `${(success / Math.max(1, total)) * 100}%` }} />
      <i className="bad" style={{ width: `${(failed / Math.max(1, total)) * 100}%` }} />
      <i className="busy" style={{ width: `${(active / Math.max(1, total)) * 100}%` }} />
    </span>
  </Tooltip>
);
