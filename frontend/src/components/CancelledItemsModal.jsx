import React from 'react';
import { X, Ban, Printer, Clock, CheckCircle2 } from 'lucide-react';

const formatTime = (dateStr) => {
  if (!dateStr) return '';
  try {
    const d = new Date(String(dateStr).includes('Z') ? dateStr : String(dateStr).replace(' ', 'T') + 'Z');
    if (isNaN(d.getTime())) return String(dateStr);
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
};

const CancelledItemsModal = ({
  isOpen,
  onClose,
  table,
  cancelledItems = [],
  isMarathi = false,
  onPrintCancelledKot,
  printing = false
}) => {
  if (!isOpen) return null;

  const getUnprintedQty = (item) => {
    const total = Number(item.cancelled_quantity || 0);
    const printedQty = Number(item.kot_printed_quantity || 0);
    if (printedQty > 0) return Math.max(0, total - printedQty);
    return Number(item.kot_printed_count || 0) > 0 ? 0 : total;
  };
  const pendingItems = cancelledItems.filter((item) => getUnprintedQty(item) > 0);
  const hasPending = pendingItems.length > 0;
  const totalCancelledQty = cancelledItems.reduce((sum, item) => sum + Number(item.cancelled_quantity || 0), 0);

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'rgba(2, 6, 23, 0.85)',
        backdropFilter: 'blur(8px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 10050,
        padding: '16px'
      }}
      onClick={onClose}
    >
      <div
        style={{
          backgroundColor: 'var(--bg-card)',
          borderRadius: '20px',
          width: '100%',
          maxWidth: '720px',
          maxHeight: '85vh',
          display: 'flex',
          flexDirection: 'column',
          border: '1px solid var(--bg-border)',
          boxShadow: '0 25px 60px rgba(0, 0, 0, 0.5)',
          overflow: 'hidden'
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          style={{
            padding: '18px 22px',
            borderBottom: '1px solid var(--bg-border)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            <div
              style={{
                width: '36px',
                height: '36px',
                borderRadius: '10px',
                backgroundColor: 'rgba(239, 68, 68, 0.14)',
                color: '#ef4444',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0
              }}
            >
              <Ban size={18} />
            </div>
            <div>
              <h3 style={{ margin: 0, fontSize: '17px', fontWeight: 900, color: 'var(--text-primary)' }}>
                Cancelled Items — {String(table?.table_number || '').toLowerCase().includes('parcel') ? table.table_number : `Table ${table?.table_number}`}
              </h3>
              <p style={{ margin: '2px 0 0 0', fontSize: '12px', color: 'var(--text-muted)', fontWeight: 600 }}>
                {cancelledItems.length} record{cancelledItems.length === 1 ? '' : 's'} · Total Cancelled Qty: {totalCancelledQty}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            style={{
              width: '34px',
              height: '34px',
              borderRadius: '10px',
              border: '1px solid var(--bg-border)',
              backgroundColor: 'var(--bg-base)',
              color: 'var(--text-muted)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer'
            }}
          >
            <X size={18} />
          </button>
        </div>

        {/* Cancelled Items Table */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '16px 22px' }}>
          {cancelledItems.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '32px', color: 'var(--text-muted)', fontWeight: 600 }}>
              No cancelled items recorded for this order.
            </div>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '13px' }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid var(--bg-border)', color: 'var(--text-muted)', fontSize: '11px', textTransform: 'uppercase' }}>
                    <th style={{ padding: '10px 8px', fontWeight: 800 }}>Item No.</th>
                    <th style={{ padding: '10px 8px', fontWeight: 800 }}>Item Name</th>
                    <th style={{ padding: '10px 8px', fontWeight: 800, textAlign: 'center' }}>Cancelled Qty</th>
                    <th style={{ padding: '10px 8px', fontWeight: 800, textAlign: 'center' }}>Original Qty</th>
                    <th style={{ padding: '10px 8px', fontWeight: 800 }}>Cancellation Details</th>
                  </tr>
                </thead>
                <tbody>
                  {cancelledItems.map((row) => {
                    const unprintedQty = getUnprintedQty(row);
                    const isPrinted = unprintedQty === 0;
                    const displayName = isMarathi && row.marathi_name ? row.marathi_name : row.item_name;
                    const rawDetail = String(row.cancellation_details || 'Item removed from order');
                    const cleanDetail = /reduced\s+from|removed/i.test(rawDetail)
                      ? 'Item removed from order'
                      : (rawDetail.replace(/\s*\(?\b(?:qty|quantity)\b[^)]*\)?/gi, '').trim() || 'Item removed from order');
                    return (
                      <tr key={row.id} style={{ borderBottom: '1px solid var(--border-rgba-05)' }}>
                        <td style={{ padding: '12px 8px', fontWeight: 800, color: '#0ea5e9', whiteSpace: 'nowrap' }}>
                          {row.item_number ? `#${row.item_number}` : '-'}
                        </td>
                        <td style={{ padding: '12px 8px' }}>
                          <div style={{ fontWeight: 800, color: 'var(--text-primary)', textTransform: 'uppercase' }}>
                            {displayName}
                          </div>
                          <div style={{ marginTop: '4px', display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                            <span
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px',
                                fontSize: '10px',
                                fontWeight: 800,
                                padding: '2px 7px',
                                borderRadius: '6px',
                                backgroundColor: isPrinted ? 'rgba(16, 185, 129, 0.12)' : 'rgba(245, 158, 11, 0.14)',
                                color: isPrinted ? '#10b981' : '#f59e0b'
                              }}
                            >
                              {isPrinted ? <CheckCircle2 size={10} /> : <Clock size={10} />}
                              {isPrinted ? 'KOT Printed' : 'Pending KOT'}
                            </span>
                          </div>
                        </td>
                        <td style={{ padding: '12px 8px', textAlign: 'center', fontWeight: 900, fontSize: '15px', color: '#ef4444' }}>
                          {row.cancelled_quantity}
                        </td>
                        <td style={{ padding: '12px 8px', textAlign: 'center', fontWeight: 700, color: 'var(--text-secondary)' }}>
                          {row.original_quantity > 0 ? row.original_quantity : '-'}
                        </td>
                        <td style={{ padding: '12px 8px', color: 'var(--text-muted)', fontSize: '12px' }}>
                          <div style={{ fontWeight: 600, color: 'var(--text-secondary)' }}>
                            {cleanDetail}
                          </div>
                          <div style={{ fontSize: '11px', marginTop: '2px' }}>
                            {row.cancelled_by ? `By ${row.cancelled_by}` : ''}
                            {row.created_at ? ` · ${formatTime(row.created_at)}` : ''}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div
          style={{
            padding: '16px 22px',
            borderTop: '1px solid var(--bg-border)',
            backgroundColor: 'var(--bg-base)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'flex-end',
            flexWrap: 'wrap',
            gap: '10px'
          }}
        >
          <button
            type="button"
            onClick={onClose}
            style={{
              padding: '10px 18px',
              borderRadius: '10px',
              border: '1px solid var(--bg-border)',
              backgroundColor: 'transparent',
              color: 'var(--text-muted)',
              fontWeight: 700,
              fontSize: '13px',
              cursor: 'pointer'
            }}
          >
            Close
          </button>

          <button
            type="button"
            disabled={printing || cancelledItems.length === 0}
            onClick={() => onPrintCancelledKot()}
            style={{
              padding: '11px 20px',
              borderRadius: '10px',
              border: 'none',
              backgroundColor: '#ef4444',
              color: '#ffffff',
              fontWeight: 900,
              fontSize: '13px',
              cursor: printing ? 'wait' : 'pointer',
              opacity: printing ? 0.7 : (!hasPending ? 0.75 : 1),
              display: 'inline-flex',
              alignItems: 'center',
              gap: '8px',
              boxShadow: '0 4px 12px rgba(239, 68, 68, 0.25)'
            }}
          >
            <Printer size={15} />
            {printing ? 'Printing...' : 'PRINT CANCELLED ITEMS KOT'}
          </button>
        </div>
      </div>
    </div>
  );
};

export default CancelledItemsModal;
