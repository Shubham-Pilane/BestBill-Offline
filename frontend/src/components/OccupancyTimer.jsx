import React, { useState, useEffect } from 'react';
import { Clock } from 'lucide-react';
import { parseAppDate } from '../utils/businessDay';

export const formatElapsedDuration = (startMs, nowMs = Date.now()) => {
  if (!Number.isFinite(startMs)) return '00:00:00';
  const totalSeconds = Math.max(0, Math.floor((nowMs - startMs) / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
};

const OccupancyTimer = React.memo(({ startedAt, isPendingPayment, isSmall }) => {
  const startDate = startedAt ? parseAppDate(startedAt) : null;
  const startMs = startDate ? startDate.getTime() : NaN;

  const [elapsed, setElapsed] = useState(() =>
    Number.isFinite(startMs) ? formatElapsedDuration(startMs, Date.now()) : ''
  );

  useEffect(() => {
    if (!Number.isFinite(startMs)) {
      setElapsed('');
      return;
    }

    setElapsed(formatElapsedDuration(startMs, Date.now()));
    const interval = setInterval(() => {
      setElapsed(formatElapsedDuration(startMs, Date.now()));
    }, 1000);

    return () => clearInterval(interval);
  }, [startMs]);

  if (!elapsed) return null;

  const accentColor = isPendingPayment ? '#f97316' : '#f43f5e';
  const bgColor = isPendingPayment ? 'rgba(249, 115, 22, 0.10)' : 'rgba(244, 63, 94, 0.08)';
  const borderColor = isPendingPayment ? 'rgba(249, 115, 22, 0.28)' : 'rgba(244, 63, 94, 0.22)';

  return (
    <div
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: isSmall ? '3px' : '5px',
        marginTop: isSmall ? '4px' : '6px',
        padding: isSmall ? '2px 6px' : '3px 9px',
        borderRadius: '999px',
        backgroundColor: bgColor,
        border: `1px solid ${borderColor}`,
        width: 'fit-content',
        maxWidth: '100%'
      }}
      title="Table occupied duration"
    >
      <Clock size={isSmall ? 9 : 11} style={{ color: accentColor, flexShrink: 0 }} />
      <span
        style={{
          fontSize: isSmall ? '9px' : '11px',
          fontWeight: 800,
          color: 'var(--text-primary)',
          fontVariantNumeric: 'tabular-nums',
          letterSpacing: '0.03em',
          lineHeight: 1.1,
          whiteSpace: 'nowrap'
        }}
      >
        {elapsed}
      </span>
    </div>
  );
});

export default OccupancyTimer;
