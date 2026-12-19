import React from 'react';
import { ArrowUp, ArrowDown } from 'lucide-react';

/**
 * Compute updated tables array with two sections' section_order swapped optimistically.
 */
export function swapSectionOrderInTables(tables, sectionA, sectionB) {
  if (!Array.isArray(tables) || !sectionA || !sectionB || sectionA === sectionB) {
    return tables;
  }

  const floorMinRank = new Map();
  tables.forEach((t) => {
    const floor = t.floor || 'Floor 1';
    if (floor === 'Counter') return;
    const rank = Number(t.section_order ?? t.id ?? 999999);
    if (!floorMinRank.has(floor) || rank < floorMinRank.get(floor)) {
      floorMinRank.set(floor, rank);
    }
  });

  const sortedFloors = Array.from(floorMinRank.keys()).sort(
    (a, b) => floorMinRank.get(a) - floorMinRank.get(b)
  );

  const idxA = sortedFloors.indexOf(sectionA);
  const idxB = sortedFloors.indexOf(sectionB);
  if (idxA === -1 || idxB === -1) return tables;

  [sortedFloors[idxA], sortedFloors[idxB]] = [sortedFloors[idxB], sortedFloors[idxA]];

  const newRankMap = new Map();
  sortedFloors.forEach((f, idx) => newRankMap.set(f, idx + 1));

  return tables.map((t) => {
    const floor = t.floor || 'Floor 1';
    if (floor !== 'Counter' && newRankMap.has(floor)) {
      return { ...t, section_order: newRankMap.get(floor) };
    }
    return t;
  });
}

/**
 * Compact Up/Down arrow controls rendered directly to the left of each section name.
 */
const SectionReorderButtons = ({ sectionName, isFirst, isLast, disabled, onMoveUp, onMoveDown }) => {
  const buttonStyle = (isInactive) => ({
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: '24px',
    height: '24px',
    padding: 0,
    borderRadius: '6px',
    border: '1px solid var(--bg-border)',
    backgroundColor: isInactive ? 'transparent' : 'var(--bg-card)',
    color: isInactive ? 'var(--text-muted)' : 'var(--text-primary)',
    opacity: isInactive ? 0.28 : 1,
    cursor: isInactive || disabled ? 'default' : 'pointer',
    transition: 'all 0.15s ease',
    flexShrink: 0
  });

  return (
    <div
      style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', flexShrink: 0 }}
      data-testid={`section-reorder-${sectionName}`}
    >
      <button
        type="button"
        disabled={isFirst || disabled}
        onClick={() => !isFirst && !disabled && onMoveUp()}
        title={isFirst ? 'Already at top' : `Move ${sectionName} up`}
        aria-label={`Move ${sectionName} up`}
        style={buttonStyle(isFirst)}
      >
        <ArrowUp size={13} strokeWidth={2.5} />
      </button>
      <button
        type="button"
        disabled={isLast || disabled}
        onClick={() => !isLast && !disabled && onMoveDown()}
        title={isLast ? 'Already at bottom' : `Move ${sectionName} down`}
        aria-label={`Move ${sectionName} down`}
        style={buttonStyle(isLast)}
      >
        <ArrowDown size={13} strokeWidth={2.5} />
      </button>
    </div>
  );
};

export default SectionReorderButtons;
