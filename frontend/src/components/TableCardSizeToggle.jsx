import React, { useState } from 'react';
import { toast } from 'react-hot-toast';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';

/**
 * Compact Table Card Size selector ("Table Card Size: BIG [Toggle] SMALL")
 * placed below the Search bar on Table Dashboard screens.
 */
const TableCardSizeToggle = () => {
  const { user, updateUser } = useAuth();
  const [saving, setSaving] = useState(false);

  const currentSize =
    user?.tableCardSize ||
    user?.table_card_size ||
    (typeof window !== 'undefined' && localStorage.getItem('cfg_table_card_size')) ||
    'big';
  const isSmall = currentSize === 'small';

  const handleSetSize = async (nextSize) => {
    const target = nextSize === 'small' ? 'small' : 'big';
    if (target === currentSize || saving) return;

    localStorage.setItem('cfg_table_card_size', target);
    updateUser({ tableCardSize: target, table_card_size: target });

    if (user?.role === 'owner') {
      setSaving(true);
      try {
        await api.post('/hotel/table-card-size', { size: target });
      } catch (err) {
        toast.error('Failed to save table card size preference');
      } finally {
        setSaving(false);
      }
    }
  };

  return (
    <div
      data-testid="table-card-size-toggle"
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '10px',
        padding: '6px 12px',
        borderRadius: '12px',
        backgroundColor: 'var(--bg-card)',
        border: '1px solid var(--bg-border)',
        width: 'fit-content',
        userSelect: 'none'
      }}
    >
      <span
        style={{
          fontSize: '12px',
          fontWeight: 700,
          color: 'var(--text-muted)',
          letterSpacing: '0.01em',
          whiteSpace: 'nowrap'
        }}
      >
        Table Card Size:
      </span>

      <button
        type="button"
        onClick={() => handleSetSize('big')}
        style={{
          background: !isSmall ? 'rgba(14, 165, 233, 0.14)' : 'transparent',
          border: 'none',
          borderRadius: '6px',
          padding: '2px 7px',
          fontSize: '11px',
          fontWeight: !isSmall ? 900 : 700,
          color: !isSmall ? '#0ea5e9' : 'var(--text-muted)',
          cursor: 'pointer',
          letterSpacing: '0.04em',
          transition: 'all 0.15s ease'
        }}
      >
        BIG
      </button>

      <button
        type="button"
        role="switch"
        aria-checked={isSmall}
        aria-label="Toggle Table Card Size between BIG and SMALL"
        onClick={() => handleSetSize(isSmall ? 'big' : 'small')}
        style={{
          position: 'relative',
          width: '40px',
          height: '22px',
          borderRadius: '999px',
          border: 'none',
          padding: 0,
          cursor: 'pointer',
          backgroundColor: isSmall ? '#0ea5e9' : 'rgba(14, 165, 233, 0.25)',
          transition: 'background-color 0.2s ease',
          flexShrink: 0
        }}
      >
        <span
          style={{
            position: 'absolute',
            top: '3px',
            left: isSmall ? '21px' : '3px',
            width: '16px',
            height: '16px',
            borderRadius: '50%',
            backgroundColor: '#ffffff',
            boxShadow: '0 1px 3px rgba(0, 0, 0, 0.25)',
            transition: 'left 0.2s ease'
          }}
        />
      </button>

      <button
        type="button"
        onClick={() => handleSetSize('small')}
        style={{
          background: isSmall ? 'rgba(14, 165, 233, 0.14)' : 'transparent',
          border: 'none',
          borderRadius: '6px',
          padding: '2px 7px',
          fontSize: '11px',
          fontWeight: isSmall ? 900 : 700,
          color: isSmall ? '#0ea5e9' : 'var(--text-muted)',
          cursor: 'pointer',
          letterSpacing: '0.04em',
          transition: 'all 0.15s ease'
        }}
      >
        SMALL
      </button>
    </div>
  );
};

export default TableCardSizeToggle;
