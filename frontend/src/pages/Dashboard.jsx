import React, { useState, useEffect, useMemo } from 'react';
import { io } from 'socket.io-client';
import api, { getServerOrigin } from '../services/api';
import OrderModal from '../components/OrderModal';
import ConfirmModal from '../components/ConfirmModal';
import { toast } from 'react-hot-toast';
import { PlusCircle, Table as TableIcon, LayoutGrid, Search, X, Hash, Trash2, RefreshCcw, Hotel, Fingerprint, Sun, Moon, ChevronDown, Utensils } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import SwapModal from '../components/SwapModal';
import TableCardSizeToggle from '../components/TableCardSizeToggle';
import SectionReorderButtons, { swapSectionOrderInTables } from '../components/SectionReorderButtons';
import { formatDateDDMMYYYY, formatWeekdayDateDDMMYYYY } from '../utils/dateFormat';

const Dashboard = () => {
  const { user } = useAuth();
  const { theme, toggleTheme, setTheme, isLight } = useTheme();
  const isOwner = user?.role === 'owner';
  const [tables, setTables] = useState([]);
  const [selectedTable, setSelectedTable] = useState(null);
  const [isOrderModalOpen, setOrderModalOpen] = useState(false);
  const [isAddTableOpen, setAddTableOpen] = useState(false);
  const [tableCount, setTableCount] = useState('5');
  const [loading, setLoading] = useState(true);
  const [clickShield, setClickShield] = useState(false);

  const [isDeleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [tableToDelete, setTableToDelete] = useState(null);
  
  const [isEditModalOpen, setEditModalOpen] = useState(false);
  const [editingTable, setEditingTable] = useState(null);
  const [editData, setEditData] = useState({ table_number: '', floor: 'Floor 1' });
  const [newTableFloor, setNewTableFloor] = useState('Floor 1');
  const [isCustomFloor, setIsCustomFloor] = useState(false);
  const [customFloorName, setCustomFloorName] = useState('');
  const [isEditCustomFloor, setIsEditCustomFloor] = useState(false);
  const [editCustomFloorName, setEditCustomFloorName] = useState('');

  // Multiple Menu States
  const [sectionMenuMap, setSectionMenuMap] = useState({});
  const [availableMenus, setAvailableMenus] = useState([
    { menu_number: 1, name: 'Menu 1' },
    { menu_number: 2, name: 'Menu 2' },
    { menu_number: 3, name: 'Menu 3' },
    { menu_number: 4, name: 'Menu 4' }
  ]);
  const [showSectionMenuModal, setShowSectionMenuModal] = useState(false);

  const [isSwapModalOpen, setSwapModalOpen] = useState(false);
  const [menuData, setMenuData] = useState({ categories: [], items: [] });
  const [subStatus, setSubStatus] = useState(null);
  const [timeRemainingStr, setTimeRemainingStr] = useState('');
  const [showCreateDropdown, setShowCreateDropdown] = useState(false);
  const [tableSearchQuery, setTableSearchQuery] = useState('');
  const [reorderingSection, setReorderingSection] = useState(false);

  const tableCardSize = user?.tableCardSize || user?.table_card_size || (typeof window !== 'undefined' && localStorage.getItem('cfg_table_card_size')) || 'big';
  const isSmall = tableCardSize === 'small';

  const fetchSectionMenus = async () => {
    if (!user?.multipleMenuEnabled) return;
    try {
      const [smRes, mRes] = await Promise.all([
        api.get('/tables/section-menus'),
        api.get('/menu/menus')
      ]);
      if (smRes.data && typeof smRes.data === 'object') {
        setSectionMenuMap(smRes.data);
      }
      if (Array.isArray(mRes.data) && mRes.data.length > 0) {
        setAvailableMenus(mRes.data);
      }
    } catch (err) {
      console.error('Failed to fetch section menus:', err);
    }
  };

  const handleAssignMenuToSection = async (floorName, menuNum) => {
    try {
      const res = await api.post('/tables/section-menus', {
        section_name: floorName,
        menu_number: menuNum
      });
      if (res.data?.success) {
        setSectionMenuMap(prev => ({ ...prev, [floorName]: menuNum }));
        setTables(prev => prev.map(t => t.floor === floorName ? { ...t, menu_number: menuNum } : t));
        const menuObj = availableMenus.find(m => m.menu_number === menuNum);
        const menuName = menuObj?.name || `Menu ${menuNum}`;
        toast.success(`Assigned ${menuName} to ${floorName}`);
      }
    } catch (err) {
      console.error('Failed to assign menu to section:', err);
      toast.error('Failed to assign menu');
    }
  };

  const handleMoveSection = async (floorName, direction) => {
    const idx = floors.indexOf(floorName);
    const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (idx === -1 || targetIdx < 0 || targetIdx >= floors.length || reorderingSection) return;

    const targetFloor = floors[targetIdx];
    const previousTables = tables;
    setTables((prev) => swapSectionOrderInTables(prev, floorName, targetFloor));
    setReorderingSection(true);

    try {
      await api.post('/tables/sections/reorder', {
        sectionName: floorName,
        swapWithSection: targetFloor,
        direction
      });
    } catch (err) {
      console.error('Failed to reorder section:', err);
      setTables(previousTables);
      toast.error('Failed to save section order');
    } finally {
      setReorderingSection(false);
    }
  };

  const fetchSubscriptionStatus = async () => {
    try {
      const res = await api.get('/auth/subscription-status');
      setSubStatus(res.data);
    } catch (err) {
      console.error('Failed to fetch subscription status', err);
    }
  };

  useEffect(() => {
    if (!subStatus || !subStatus.expiresAt || subStatus.type === 'permanent') {
      setTimeRemainingStr('');
      return;
    }

    const updateTimer = () => {
      const now = new Date();
      const expires = new Date(subStatus.expiresAt);
      const diffMs = expires.getTime() - now.getTime();
      
      if (diffMs <= 0) {
        setTimeRemainingStr('Expired');
        return;
      }

      const totalSecs = Math.floor(diffMs / 1000);
      const secs = totalSecs % 60;
      const totalMins = Math.floor(totalSecs / 60);
      const mins = totalMins % 60;
      const totalHours = Math.floor(totalMins / 60);
      const hours = totalHours % 24;
      const days = Math.floor(totalHours / 24);

      if (days > 0) {
        setTimeRemainingStr(`${days}d ${hours}h ${mins}m`);
      } else if (hours > 0) {
        setTimeRemainingStr(`${hours}h ${mins}m`);
      } else if (mins > 0) {
        setTimeRemainingStr(`${mins}m ${secs}s`);
      } else {
        setTimeRemainingStr(`${secs}s`);
      }
    };

    updateTimer();
    const interval = setInterval(updateTimer, 1000);
    return () => clearInterval(interval);
  }, [subStatus]);

  const fetchTables = async (isSilent = false) => {
    try {
      // Fetch tables and menu independently so a partial error never wipes out active tables
      const [tablesRes, catRes, itemsRes] = await Promise.allSettled([
        api.get('/tables'),
        api.get('/menu/categories'),
        api.get('/menu/items')
      ]);

      if (tablesRes.status === 'fulfilled') {
        setTables(Array.isArray(tablesRes.value.data) ? tablesRes.value.data : []);
      } else {
        console.error('Tables fetch error:', tablesRes.reason);
        if (!isSilent) {
          toast.error('Failed to load tables');
        }
      }

      setMenuData(prev => ({
        categories: catRes.status === 'fulfilled' ? (catRes.value.data || []) : prev.categories,
        items: itemsRes.status === 'fulfilled' ? (itemsRes.value.data || []) : prev.items
      }));
    } catch (err) {
      console.error('Fetch error:', err);
      if (!isSilent) {
        toast.error('Failed to load dashboard data');
      }
    } finally {
      setLoading(false);
    }
  };

  const getSocketUrl = () => getServerOrigin();

  useEffect(() => {
    fetchTables();
    fetchSubscriptionStatus();
    if (user?.multipleMenuEnabled) {
      fetchSectionMenus();
    }

    const socketUrl = getSocketUrl();
    const socket = io(socketUrl, {
      auth: user?.hotel_id ? { hotelId: user.hotel_id } : undefined,
      query: user?.hotel_id ? { hotelId: user.hotel_id } : undefined,
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 5000,
      timeout: 10000
    });

    const joinHotelRoom = () => {
      if (user?.hotel_id) {
        socket.emit('register-hotel', { hotelId: user.hotel_id });
      }
    };

    socket.on('connect', () => {
      joinHotelRoom();
      fetchTables(true);
    });

    socket.on('reconnect', () => {
      joinHotelRoom();
      fetchTables(true);
    });

    socket.on('table-update', () => {
      fetchTables(true);
    });

    const handleResume = () => {
      if (document.visibilityState === 'visible') {
        if (!socket.connected) socket.connect();
        fetchTables(true);
      }
    };

    const handleOnline = () => {
      if (!socket.connected) socket.connect();
      fetchTables(true);
    };

    // 3-second auto-refresh interval as a bulletproof safety net across mobile devices
    const pollInterval = setInterval(() => {
      if (document.visibilityState === 'visible') {
        fetchTables(true);
      }
    }, 3000);

    document.addEventListener('visibilitychange', handleResume);
    window.addEventListener('online', handleOnline);

    return () => {
      socket.disconnect();
      clearInterval(pollInterval);
      document.removeEventListener('visibilitychange', handleResume);
      window.removeEventListener('online', handleOnline);
    };
  }, [user]);

  const openTable = (table) => {
    if (!table) return;
    setSelectedTable(table);
    setOrderModalOpen(true);
  };

  const initiateDeleteTable = (e, table) => {
    e.stopPropagation();
    if (!isOwner) return;
    setTableToDelete(table);
    setDeleteConfirmOpen(true);
  };

  const initiateEditTable = (e, table) => {
    e.stopPropagation();
    if (!isOwner) return;
    setEditingTable(table);
    setEditData({ table_number: table.table_number, floor: table.floor || 'Floor 1' });
    setIsEditCustomFloor(false);
    setEditCustomFloorName('');
    setEditModalOpen(true);
  };

  const handleEditSubmit = async (e) => {
    e.preventDefault();
    try {
      await api.put(`/tables/${editingTable.id}`, editData);
      toast.success('Table layout synchronized');
      setEditModalOpen(false);
      fetchTables();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to update table details');
    }
  };

  const handleSwapTable = async (targetTableId) => {
    try {
      await api.post(`/tables/${selectedTable.id}/swap`, { targetTableId });
      toast.success('Table migration successful');
      setSwapModalOpen(false);
      fetchTables();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Swap protocol failed');
    }
  };

  const confirmDeleteTable = async () => {
    if (!tableToDelete) return;
    try {
      await api.delete(`/tables/${tableToDelete.id}`);
      fetchTables();
      toast.success('Table removed successfully');
      setDeleteConfirmOpen(false);
      setTableToDelete(null);
    } catch (err) {
      if (err?.isDeleteCancelled) {
        setDeleteConfirmOpen(false);
        setTableToDelete(null);
        return;
      }
      toast.error('Deletion failed');
    }
  };

  const addTables = async (e) => {
    e.preventDefault();
    if (!isOwner) return;
    const count = parseInt(tableCount);
    if (isNaN(count) || count <= 0) return toast.error('Enter valid count');
    
    const loadingToast = toast.loading('Calculating sequence holes...');
    try {
      const floorToCreate = String(newTableFloor || '').trim();
      if (!floorToCreate) return toast.error('Please enter or select a floor/section name', { id: loadingToast });

      const existingInFloor = new Set(tables.filter(t => t.floor === floorToCreate).map(t => parseInt(t.table_number)).filter(n => !isNaN(n)));
      
      const newTableNumbers = [];
      let currentCheck = 1;
      
      while (newTableNumbers.length < count) {
        if (!existingInFloor.has(currentCheck)) {
          newTableNumbers.push(currentCheck.toString());
        }
        currentCheck++;
      }
      
      await api.post('/tables/batch', { tableNumbers: newTableNumbers, floor: floorToCreate });
      fetchTables();
      setAddTableOpen(false);
      setIsCustomFloor(false);
      setCustomFloorName('');
      toast.success(`${count} tables added to ${floorToCreate}!`, { id: loadingToast });
    } catch (err) {
      toast.error('Error adding tables', { id: loadingToast });
    }
  };

  const createParcelCounter = async (e) => {
    e.preventDefault();
    if (!isOwner) return;
    try {
      await api.post('/tables/batch', { tableNumbers: ['Parcel Counter'], floor: 'Counter' });
      toast.success('Parcel Counter activated!');
      fetchTables();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Parcel Counter already exists');
    }
  };

  const createTokenCounter = async (e) => {
    e.preventDefault();
    if (!isOwner) return;
    try {
      await api.post('/tables/batch', { tableNumbers: ['Token Counter'], floor: 'Counter' });
      toast.success('Token Counter activated!');
      fetchTables();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Token Counter already exists');
    }
  };

  const createOnlineCounter = async (e) => {
    e.preventDefault();
    if (!isOwner) return;
    try {
      await api.post('/tables/batch', { tableNumbers: ['Online Order'], floor: 'Counter' });
      toast.success('Online Order counter created!');
      fetchTables();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to create Online Order counter');
    }
  };

  // Extract Parcel Counter tables (filtered by search query if active)
  const parcelTables = useMemo(() => {
    let list = (tables || []).filter(t => String(t.table_number || '').toLowerCase().includes('parcel'));
    if (tableSearchQuery.trim()) {
      const q = tableSearchQuery.toLowerCase().trim();
      list = list.filter(t => {
        const name = String(t.table_number || '').toLowerCase();
        const floor = String(t.floor || '').toLowerCase();
        if (/^\d+$/.test(q)) {
          const exactNumRegex = new RegExp('(^|\\D)' + q + '(\\D|$)');
          return exactNumRegex.test(name);
        }
        return name.includes(q) || `table ${name}`.includes(q) || floor.includes(q);
      });
    }
    return list;
  }, [tables, tableSearchQuery]);

  // Extract Token Counter tables
  const tokenTables = useMemo(() => {
    let list = (tables || []).filter(t => String(t.table_number || '').toLowerCase().includes('token'));
    if (tableSearchQuery.trim()) {
      const q = tableSearchQuery.toLowerCase().trim();
      list = list.filter(t => {
        const name = String(t.table_number || '').toLowerCase();
        const floor = String(t.floor || '').toLowerCase();
        if (/^\d+$/.test(q)) {
          const exactNumRegex = new RegExp('(^|\\D)' + q + '(\\D|$)');
          return exactNumRegex.test(name);
        }
        return name.includes(q) || `table ${name}`.includes(q) || floor.includes(q);
      });
    }
    return list;
  }, [tables, tableSearchQuery]);

  // Extract Online Counter tables
  const onlineTables = useMemo(() => {
    let list = (tables || []).filter(t => String(t.table_number || '').toLowerCase().includes('online'));
    if (tableSearchQuery.trim()) {
      const q = tableSearchQuery.toLowerCase().trim();
      list = list.filter(t => {
        const name = String(t.table_number || '').toLowerCase();
        const floor = String(t.floor || '').toLowerCase();
        if (/^\d+$/.test(q)) {
          const exactNumRegex = new RegExp('(^|\\D)' + q + '(\\D|$)');
          return exactNumRegex.test(name);
        }
        return name.includes(q) || `table ${name}`.includes(q) || floor.includes(q);
      });
    }
    return list;
  }, [tables, tableSearchQuery]);

  // Group tables by floor - Memoized for performance (excluding parcel, token, and online counters)
  const groupedTables = useMemo(() => {
    const q = tableSearchQuery.toLowerCase().trim();
    return (tables || [])
      .filter(t => {
        const name = String(t.table_number || '').toLowerCase();
        const isCounter = name.includes('parcel') || name.includes('token') || name.includes('online');
        if (isCounter) return false;
        if (!q) return true;
        
        const floor = String(t.floor || '').toLowerCase();
        const status = String(t.status || '').toLowerCase();
        
        if (/^\d+$/.test(q)) {
            const exactNumRegex = new RegExp('(^|\\D)' + q + '(\\D|$)');
            return exactNumRegex.test(name);
        }

        return (
          name.includes(q) || 
          `table ${name}`.includes(q) || 
          `table-${name}`.includes(q) || 
          floor.includes(q) || 
          status.includes(q)
        );
      })
      .reduce((acc, table) => {
        let floor = table.floor || 'Floor 1';
        if (!acc[floor]) acc[floor] = [];
        acc[floor].push(table);
        return acc;
      }, {});
  }, [tables, tableSearchQuery]);

  const totalFilteredTables = useMemo(() => {
    const groupedCount = Object.values(groupedTables).reduce((sum, list) => sum + list.length, 0);
    return parcelTables.length + tokenTables.length + onlineTables.length + groupedCount;
  }, [groupedTables, parcelTables, tokenTables, onlineTables]);

  // Dynamically resolve existing floors for selector lists
  const existingFloors = useMemo(() => {
    const defaultFloors = ['Floor 1', 'Floor 2', 'Main Hall', 'Party Hall', 'Rooftop', 'Garden', 'Family Section'];
    const floorsInTables = (tables || [])
      .map(t => t.floor)
      .filter(f => f && f !== 'Counter' && !defaultFloors.includes(f));
    return Array.from(new Set([...defaultFloors, ...floorsInTables]));
  }, [tables]);

  const floors = useMemo(() => {
    const getSectionRank = (floorName) => {
      const list = groupedTables[floorName] || [];
      const orders = list.map(t => Number(t.section_order ?? t.id ?? 999999));
      return orders.length > 0 ? Math.min(...orders) : 999999;
    };
    return Object.keys(groupedTables).sort((a, b) => getSectionRank(a) - getSectionRank(b));
  }, [groupedTables]);

  if (loading) return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '400px' }}>
      <div style={{ width: '40px', height: '40px', borderRadius: '50%', border: '4px solid var(--bg-border)', borderTopColor: '#0ea5e9', animation: 'spin 1s linear infinite' }}></div>
      <style>{`@keyframes spin { 0% { transform: rotate(0deg); } 100% { transform: rotate(360deg); } }`}</style>
    </div>
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px', width: '100%', maxWidth: '1440px', overflow: 'hidden' }}>
      {/* Hotel & Subscription Branding Area */}
      <div className="hotel-title-section" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'nowrap', gap: '20px', width: '100%' }}>
        <div className="hotel-title-left" style={{ display: 'flex', alignItems: 'center', gap: '20px', flex: '1 1 0%', minWidth: 0 }}>
          <div className="mobile-compact-icon" style={{ 
            width: '64px', 
            height: '64px', 
            flexShrink: 0,
            backgroundColor: 'rgba(14, 165, 233, 0.1)', 
            borderRadius: '20px', 
            display: 'flex', 
            alignItems: 'center', 
            justifyContent: 'center',
            border: '1px solid rgba(14, 165, 233, 0.2)'
          }}>
            <Hotel color="#0ea5e9" size={32} />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', minWidth: 0, flex: 1 }}>
            <h1 className="hotel-name-title" style={{fontSize: 'clamp(24px, 2.4vw, 36px)', lineHeight: 1.15, wordBreak: 'break-word', fontWeight: 950, color: 'var(--text-primary)', margin: 0, letterSpacing: '-0.02em' }}>{user?.hotel_name || 'BestBill Hotel'}</h1>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--text-muted)', fontSize: '12px', fontWeight: 700, flexWrap: 'wrap' }}>
              <span>Owner: {user?.name || 'A'}</span>
              <div style={{ width: '4px', height: '4px', borderRadius: '50%', backgroundColor: 'var(--bg-border)' }}></div>
              <span style={{ color: '#10b981' }}>Active Session</span>
            </div>
          </div>
        </div>

        <div className="hotel-title-right" style={{ display: 'flex', flexDirection: 'column', gap: '10px', alignItems: 'flex-end', flexShrink: 0, maxWidth: '55%' }}>
          {/* Current Date */}
          <div className="mobile-hidden" style={{ display: 'flex', flexDirection: 'column', gap: '4px', alignItems: 'flex-end' }}>
            <span style={{ fontSize: '10px', fontWeight: 900, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.1em' }}>Current Date</span>
            <span style={{fontSize: 'clamp(13px, 1.25vw, 16px)', fontWeight: 800, color: 'var(--text-primary)', whiteSpace: 'nowrap' }}>
              {formatWeekdayDateDDMMYYYY(new Date())}
            </span>
          </div>

          {/* Small Premium Subscription Info Block */}
          {subStatus && (
            <div style={{ 
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'flex-end',
              flexWrap: 'wrap',
              gap: '6px 12px',
              backgroundColor: 'var(--glass-card-bg)',
              border: '1px solid var(--bg-border)',
              borderRadius: '12px',
              padding: '6px 12px',
              fontSize: '12px',
              color: 'var(--text-secondary)',
              fontWeight: 700,
              maxWidth: '100%'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <span style={{ color: 'var(--text-muted)', fontSize: '9px', fontWeight: 900, textTransform: 'uppercase', letterSpacing: '0.05em' }}>Plan:</span>
                <span style={{ color: isLight ? 'var(--text-primary)' : '#0ea5e9', fontWeight: 800 }}>
                  {subStatus.type === 'trial' ? 'Free Trial' : 
                   subStatus.type === 'monthly' ? 'Monthly' : 
                   subStatus.type === 'yearly' ? 'Yearly' : 'Lifetime'}
                </span>
              </div>
              {subStatus.type !== 'permanent' && (
                <>
                  <div style={{ width: '4px', height: '4px', borderRadius: '50%', backgroundColor: 'var(--bg-border)' }}></div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <span style={{ color: 'var(--text-muted)', fontSize: '9px', fontWeight: 900, textTransform: 'uppercase', letterSpacing: '0.05em' }}>Expires:</span>
                    <span style={{ color: 'var(--text-primary)', fontWeight: 800 }}>
                      {subStatus.expiresAt ? formatDateDDMMYYYY(subStatus.expiresAt) : 'N/A'}
                    </span>
                  </div>
                  <div style={{ width: '4px', height: '4px', borderRadius: '50%', backgroundColor: 'var(--bg-border)' }}></div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <span style={{ color: 'var(--text-muted)', fontSize: '9px', fontWeight: 900, textTransform: 'uppercase', letterSpacing: '0.05em' }}>Remaining:</span>
                    <span style={{ color: subStatus.daysRemaining <= 3 ? '#f43f5e' : '#10b981', fontWeight: 800 }}>
                      {timeRemainingStr || `${subStatus.daysRemaining} day${subStatus.daysRemaining !== 1 ? 's' : ''}`}
                    </span>
                  </div>
                </>
              )}
            </div>
          )}

          {/* Light / Dark Mode Toggle (Segmented Pill Radio Selector) */}
          <div style={{
            display: 'flex',
            alignItems: 'center',
            backgroundColor: isLight ? 'rgba(0, 0, 0, 0.05)' : 'rgba(255, 255, 255, 0.03)',
            border: '1px solid var(--bg-border)',
            borderRadius: '12px',
            padding: '2px',
            gap: '2px',
            marginTop: '2px',
            width: '160px'
          }}>
            <button
              type="button"
              onClick={() => setTheme('light')}
              style={{
                flex: 1,
                padding: '4px 8px',
                backgroundColor: isLight ? 'var(--bg-card)' : 'transparent',
                color: isLight ? '#0ea5e9' : 'var(--text-muted)',
                borderRadius: '8px',
                border: 'none',
                fontWeight: 800,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '6px',
                fontSize: '12px',
                transition: 'all 0.2s',
                boxShadow: isLight ? '0 2px 4px rgba(0,0,0,0.05)' : 'none'
              }}
            >
              <Sun size={14} /> Light
            </button>
            <button
              type="button"
              onClick={() => setTheme('dark')}
              style={{
                flex: 1,
                padding: '4px 8px',
                backgroundColor: !isLight ? 'var(--bg-card)' : 'transparent',
                color: !isLight ? '#38bdf8' : 'var(--text-muted)',
                borderRadius: '8px',
                border: 'none',
                fontWeight: 800,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '6px',
                fontSize: '12px',
                transition: 'all 0.2s',
                boxShadow: !isLight ? '0 2px 4px rgba(0,0,0,0.15)' : 'none'
              }}
            >
              <Moon size={14} /> Dark
            </button>
          </div>
        </div>
      </div>

      {/* Subscription Alert Banner */}
      {subStatus && subStatus.type !== 'permanent' && subStatus.daysRemaining <= 3 && (
        <div style={{
          backgroundColor: 'rgba(239, 68, 68, 0.1)',
          border: '1px solid rgba(239, 68, 68, 0.2)',
          borderRadius: '16px',
          padding: '16px 20px',
          color: isLight ? 'var(--text-primary)' : '#f87171',
          fontSize: '14px',
          fontWeight: 700,
          display: 'flex',
          alignItems: 'center',
          gap: '12px',
          lineHeight: 1.5,
          marginTop: '-32px',
          marginBottom: '-16px'
        }}>
          <div style={{
            width: '28px',
            height: '28px',
            backgroundColor: 'rgba(239, 68, 68, 0.2)',
            borderRadius: '50%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0
          }}>
            <span style={{ fontWeight: 900, fontSize: '16px' }}>!</span>
          </div>
          <div>
            Your subscription will expire in {timeRemainingStr || `${subStatus.daysRemaining} day(s)`}. Please contact BestBill Solutions to renew your license. Mobile: 9822401802
          </div>
        </div>
      )}

      <div className="dashboard-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: '24px' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', maxWidth: '400px' }}>
          <h2 className="mobile-hidden" style={{fontSize: '24px', fontWeight: 900, letterSpacing: '-0.02em', color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: '12px', margin: 0 }}>
            <LayoutGrid style={{ color: '#0ea5e9' }} size={24} />
            Live Table Management
          </h2>
          <div style={{ position: 'relative' }}>
            <Search style={{ position: 'absolute', top: '14px', left: '16px', color: 'var(--text-muted)' }} size={18} />
            <input
              type="text"
              placeholder="Search tables..."
              value={tableSearchQuery}
              onChange={(e) => setTableSearchQuery(e.target.value)}
              style={{width: '100%',
                backgroundColor: 'var(--bg-card)',
                border: '2px solid var(--bg-border)',
                color: 'var(--text-primary)',
                padding: tableSearchQuery ? '12px 40px 12px 48px' : '12px 16px 12px 48px',
                borderRadius: '16px',
                outline: 'none',
                fontSize: '14px',
                fontWeight: 600
              }}
            />
            {tableSearchQuery && (
              <button
                onClick={() => setTableSearchQuery('')}
                style={{
                  position: 'absolute',
                  top: '12px',
                  right: '16px',
                  background: 'none',
                  border: 'none',
                  color: 'var(--text-muted)',
                  cursor: 'pointer',
                  padding: '2px'
                }}
              >
                <X size={18} />
              </button>
            )}
          </div>
          <TableCardSizeToggle />
        </div>
        {isOwner && (
          <div style={{ position: 'relative' }}>
            <button
              onClick={() => setShowCreateDropdown(!showCreateDropdown)}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                backgroundColor: '#0ea5e9',
                color: 'white',
                padding: '10px 16px',
                borderRadius: '12px',
                fontWeight: 800,
                fontSize: '13px',
                cursor: 'pointer',
                border: 'none',
                boxShadow: '0 4px 12px rgba(14, 165, 233, 0.15)',
                transition: 'all 0.2s',
                justifyContent: 'center',
                width: '180px',
                whiteSpace: 'nowrap'
              }}
            >
              <PlusCircle size={16} style={{ flexShrink: 0 }} />
              Create Tables
              <ChevronDown 
                size={14} 
                style={{ 
                  transform: showCreateDropdown ? 'rotate(180deg)' : 'rotate(0deg)',
                  transition: 'transform 0.2s ease',
                  marginLeft: 'auto'
                }} 
              />
            </button>

            {showCreateDropdown && (
              <div style={{
                position: 'absolute',
                top: '100%',
                right: 0,
                marginTop: '8px',
                backgroundColor: 'var(--bg-card)',
                border: '1px solid var(--bg-border)',
                borderRadius: '12px',
                boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.3), 0 8px 10px -6px rgba(0, 0, 0, 0.3)',
                zIndex: 100,
                padding: '6px',
                display: 'flex',
                flexDirection: 'column',
                gap: '4px',
                width: '180px'
              }}>
                <button
                  onClick={(e) => {
                    setShowCreateDropdown(false);
                    createParcelCounter(e);
                  }}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    backgroundColor: 'transparent',
                    border: 'none',
                    color: '#0ea5e9',
                    padding: '8px 12px',
                    borderRadius: '8px',
                    fontWeight: 700,
                    fontSize: '13px',
                    cursor: 'pointer',
                    width: '100%',
                    textAlign: 'left',
                    transition: 'all 0.15s'
                  }}
                  onMouseEnter={(e) => e.currentTarget.style.backgroundColor = 'var(--bg-border)'}
                  onMouseLeave={(e) => e.currentTarget.style.backgroundColor = 'transparent'}
                >
                  <span style={{ width: '6px', height: '6px', borderRadius: '50%', backgroundColor: '#0ea5e9' }}></span>
                  Parcel Counter
                </button>

                <button
                  onClick={(e) => {
                    setShowCreateDropdown(false);
                    createTokenCounter(e);
                  }}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    backgroundColor: 'transparent',
                    border: 'none',
                    color: '#10b981',
                    padding: '8px 12px',
                    borderRadius: '8px',
                    fontWeight: 700,
                    fontSize: '13px',
                    cursor: 'pointer',
                    width: '100%',
                    textAlign: 'left',
                    transition: 'all 0.15s'
                  }}
                  onMouseEnter={(e) => e.currentTarget.style.backgroundColor = 'var(--bg-border)'}
                  onMouseLeave={(e) => e.currentTarget.style.backgroundColor = 'transparent'}
                >
                  <span style={{ width: '6px', height: '6px', borderRadius: '50%', backgroundColor: '#10b981' }}></span>
                  Token Counter
                </button>

                <button
                  onClick={(e) => {
                    setShowCreateDropdown(false);
                    createOnlineCounter(e);
                  }}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    backgroundColor: 'transparent',
                    border: 'none',
                    color: '#a855f7',
                    padding: '8px 12px',
                    borderRadius: '8px',
                    fontWeight: 700,
                    fontSize: '13px',
                    cursor: 'pointer',
                    width: '100%',
                    textAlign: 'left',
                    transition: 'all 0.15s'
                  }}
                  onMouseEnter={(e) => e.currentTarget.style.backgroundColor = 'var(--bg-border)'}
                  onMouseLeave={(e) => e.currentTarget.style.backgroundColor = 'transparent'}
                >
                  <span style={{ width: '6px', height: '6px', borderRadius: '50%', backgroundColor: '#a855f7' }}></span>
                  Online Orders
                </button>

                <button
                  onClick={() => {
                    setShowCreateDropdown(false);
                    setIsCustomFloor(false);
                    setCustomFloorName('');
                    setNewTableFloor('Floor 1');
                    setAddTableOpen(true);
                  }}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    backgroundColor: 'transparent',
                    border: 'none',
                    color: 'var(--text-primary)',
                    padding: '8px 12px',
                    borderRadius: '8px',
                    fontWeight: 700,
                    fontSize: '13px',
                    cursor: 'pointer',
                    width: '100%',
                    textAlign: 'left',
                    transition: 'all 0.15s'
                  }}
                  onMouseEnter={(e) => e.currentTarget.style.backgroundColor = 'var(--bg-border)'}
                  onMouseLeave={(e) => e.currentTarget.style.backgroundColor = 'transparent'}
                >
                  <span style={{ width: '6px', height: '6px', borderRadius: '50%', backgroundColor: 'var(--text-secondary)' }}></span>
                  Dining Table
                </button>

                {user?.multipleMenuEnabled && (
                  <button
                    onClick={() => {
                      setShowCreateDropdown(false);
                      setShowSectionMenuModal(true);
                    }}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                      backgroundColor: 'transparent',
                      border: 'none',
                      color: '#0ea5e9',
                      padding: '8px 12px',
                      borderRadius: '8px',
                      fontWeight: 700,
                      fontSize: '13px',
                      cursor: 'pointer',
                      width: '100%',
                      textAlign: 'left',
                      transition: 'all 0.15s',
                      borderTop: '1px solid var(--bg-border)',
                      marginTop: '4px',
                      paddingTop: '8px'
                    }}
                    onMouseEnter={(e) => e.currentTarget.style.backgroundColor = 'var(--bg-border)'}
                    onMouseLeave={(e) => e.currentTarget.style.backgroundColor = 'transparent'}
                  >
                    <Utensils size={14} style={{ color: '#0ea5e9' }} />
                    Assign Section Menus
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {(tables || []).length === 0 ? (
        <div style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '80px',
          backgroundColor: 'var(--bg-card)',
          borderRadius: '32px',
          border: '2px dashed var(--bg-border)',
          textAlign: 'center'
        }}>
          <div style={{ width: '80px', height: '80px', backgroundColor: 'var(--bg-border)', borderRadius: '24px', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: '24px' }}>
            <TableIcon size={40} style={{ color: '#334155' }} />
          </div>
          <p style={{ color: 'var(--text-secondary)', fontSize: '18px', fontWeight: 600, margin: 0 }}>No tables found in this hotel.</p>
          <button 
            onClick={() => setAddTableOpen(true)}
            style={{ color: '#0ea5e9', fontWeight: 900, background: 'none', border: 'none', cursor: 'pointer', marginTop: '12px', fontSize: '16px', textDecoration: 'underline' }}>
            Setup Initial Floor Plan
          </button>
        </div>
      ) : tableSearchQuery.trim() && totalFilteredTables === 0 ? (
        <div style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '60px 24px',
          backgroundColor: 'var(--bg-card)',
          borderRadius: '24px',
          border: '2px dashed var(--bg-border)',
          textAlign: 'center'
        }}>
          <div style={{ width: '60px', height: '60px', backgroundColor: 'rgba(14, 165, 233, 0.1)', borderRadius: '18px', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: '16px' }}>
            <Search size={28} style={{ color: '#0ea5e9' }} />
          </div>
          <p style={{ color: 'var(--text-primary)', fontSize: '16px', fontWeight: 800, margin: 0 }}>No tables found matching "{tableSearchQuery}"</p>
          <button 
            onClick={() => setTableSearchQuery('')}
            style={{ color: '#0ea5e9', fontWeight: 800, background: 'none', border: 'none', cursor: 'pointer', marginTop: '12px', fontSize: '14px', textDecoration: 'underline' }}>
            Clear Search
          </button>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '64px' }}>
          
          {/* Fallback for only parcel, token, or online counters, no floors */}
          {floors.length === 0 && (parcelTables.length > 0 || tokenTables.length > 0 || onlineTables.length > 0) && (
             <div className={`dashboard-tables-grid ${isSmall ? 'grid-small' : ''}`}>
                {[...parcelTables, ...tokenTables, ...onlineTables].map((table) => (
                    <TableCard 
                      key={table.id} 
                      table={table} 
                      isOwner={isOwner} 
                      isSmall={isSmall}
                      onOpen={openTable}
                      onEdit={initiateEditTable}
                      onDelete={initiateDeleteTable}
                      onSwap={(e) => {
                        e.stopPropagation();
                        setSelectedTable(table);
                        setSwapModalOpen(true);
                      }}
                    />
                 ))}
             </div>
          )}

          {floors.map((floor, floorIndex) => {
             const floorTables = floorIndex === 0 ? [...parcelTables, ...tokenTables, ...onlineTables, ...groupedTables[floor]] : groupedTables[floor];
             const tableCount = floorTables.length;
             return (
               <div key={floor} style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
                     <SectionReorderButtons
                       sectionName={floor}
                       isFirst={floorIndex === 0}
                       isLast={floorIndex === floors.length - 1}
                       disabled={reorderingSection}
                       onMoveUp={() => handleMoveSection(floor, 'up')}
                       onMoveDown={() => handleMoveSection(floor, 'down')}
                     />
                     <h2 style={{ fontSize: '18px', fontWeight: 900, color: 'var(--text-secondary)', letterSpacing: '0.05em', margin: 0, textTransform: 'uppercase' }}>{floor}</h2>
                     <div style={{ flex: 1, height: '2px', backgroundColor: 'var(--bg-border)', minWidth: '30px' }}></div>
                     {user?.multipleMenuEnabled && (
                       isOwner ? (
                         <div style={{ display: 'flex', alignItems: 'center', gap: '8px', backgroundColor: 'var(--bg-card)', padding: '4px 12px', borderRadius: '12px', border: '1px solid var(--border-rgba-05)' }}>
                           <Utensils size={14} style={{ color: '#0ea5e9' }} />
                           <span style={{ fontSize: '11px', fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase' }}>Menu:</span>
                           <select
                             value={sectionMenuMap[floor] || 1}
                             onChange={(e) => handleAssignMenuToSection(floor, parseInt(e.target.value, 10))}
                             style={{
                               backgroundColor: 'transparent',
                               border: 'none',
                               color: '#0ea5e9',
                               fontWeight: 800,
                               fontSize: '12px',
                               outline: 'none',
                               cursor: 'pointer'
                             }}
                           >
                             {availableMenus.map(m => (
                               <option key={m.menu_number} value={m.menu_number} style={{ backgroundColor: 'var(--bg-card)', color: 'var(--text-primary)' }}>
                                 {m.name || `Menu ${m.menu_number}`} {m.menu_number === 1 ? '(Default)' : ''}
                               </option>
                             ))}
                           </select>
                         </div>
                       ) : (
                         <div style={{ display: 'flex', alignItems: 'center', gap: '6px', backgroundColor: 'var(--bg-card)', padding: '4px 10px', borderRadius: '10px', border: '1px solid var(--border-rgba-05)' }}>
                           <Utensils size={12} style={{ color: '#0ea5e9' }} />
                           <span style={{ fontSize: '11px', fontWeight: 800, color: '#0ea5e9' }}>
                             {availableMenus.find(m => m.menu_number === (sectionMenuMap[floor] || 1))?.name || `Menu ${sectionMenuMap[floor] || 1}`}
                           </span>
                         </div>
                       )
                     )}
                     <span style={{ fontSize: '12px', color: 'var(--text-muted)', fontWeight: 800 }}>{tableCount} TABLES</span>
                  </div>
                  
                  <div className={`dashboard-tables-grid ${isSmall ? 'grid-small' : ''}`}>
                     {floorTables.map((table) => (
                         <TableCard 
                           key={table.id} 
                           table={table} 
                           isOwner={isOwner} 
                           isSmall={isSmall}
                           onOpen={openTable}
                           onEdit={initiateEditTable}
                           onDelete={initiateDeleteTable}
                           onSwap={(e) => {
                             e.stopPropagation();
                             setSelectedTable(table);
                             setSwapModalOpen(true);
                           }}
                         />
                      ))}
                  </div>
               </div>
             );
          })}
        </div>
      )}

      {/* Add Table Modal */}
      {isAddTableOpen && (
        <div style={{
          position: 'fixed',
          inset: 0,
          backgroundColor: 'rgba(2, 6, 23, 0.8)',
          backdropFilter: 'blur(16px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 1000,
          padding: '24px'
        }}>
           <div style={{
             width: '100%',
             maxWidth: '400px',
             backgroundColor: 'var(--bg-card)',
             borderRadius: '32px',
             border: '1px solid var(--border-rgba-1)',
             padding: '40px',
             boxShadow: '0 50px 100px -20px rgba(0, 0, 0, 1)'
           }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '32px' }}>
                <h3 style={{fontSize: '20px', fontWeight: 900, color: 'var(--text-primary)', margin: 0 }}>Add New Tables</h3>
                <button onClick={() => setAddTableOpen(false)} style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}>
                  <X size={24} />
                </button>
              </div>

               <form onSubmit={addTables} style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                     <label style={{ fontSize: '11px', fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.1em', marginLeft: '4px' }}>Select Floor</label>
                     <select 
                        value={isCustomFloor ? '__custom__' : newTableFloor}
                        onChange={(e) => {
                          if (e.target.value === '__custom__') {
                            setIsCustomFloor(true);
                            setNewTableFloor('');
                          } else {
                            setIsCustomFloor(false);
                            setNewTableFloor(e.target.value);
                          }
                        }}
                        style={{width: '100%', backgroundColor: 'var(--bg-base)', border: '2px solid var(--bg-border)', color: 'var(--text-primary)', padding: '14px', borderRadius: '16px', outline: 'none', fontWeight: 600 }}
                     >
                        {existingFloors.map(f => (
                           <option key={f} value={f}>{f}</option>
                        ))}
                        <option value="__custom__">➕ Add Custom Floor...</option>
                     </select>
                     {isCustomFloor && (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', marginTop: '4px' }}>
                           <input 
                             type="text"
                             value={customFloorName}
                             onChange={(e) => {
                               setCustomFloorName(e.target.value);
                               setNewTableFloor(e.target.value);
                             }}
                             placeholder="Type custom floor name (e.g. AC Cabin)..."
                             required
                             style={{width: '100%', backgroundColor: 'var(--bg-base)', border: '2px solid var(--bg-border)', color: 'var(--text-primary)', padding: '12px 14px', borderRadius: '12px', outline: 'none', fontWeight: 600 }}
                           />
                        </div>
                     )}
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                     <label style={{ fontSize: '11px', fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.1em', marginLeft: '4px' }}>How many tables?</label>
                     <div style={{ position: 'relative' }}>
                        <Hash style={{ position: 'absolute', top: '15px', left: '16px', color: 'var(--text-muted)' }} size={18} />
                        <input 
                          type="number"
                          value={tableCount}
                          onChange={(e) => setTableCount(e.target.value)}
                          style={{width: '100%', backgroundColor: 'var(--bg-base)', border: '2px solid var(--bg-border)', color: 'var(--text-primary)', padding: '14px 16px 14px 48px', borderRadius: '16px', outline: 'none', fontWeight: 900, fontSize: '18px' }}
                        />
                     </div>
                  </div>
                  <button type="submit" style={{ width: '100%', backgroundColor: '#0ea5e9', color: 'white', border: 'none', padding: '16px', borderRadius: '16px', fontSize: '15px', fontWeight: 800, cursor: 'pointer', boxShadow: '0 8px 16px rgba(14, 165, 233, 0.2)' }}>
                     Deploy Tables
                  </button>
               </form>
            </div>
         </div>
      )}

      {/* Edit Table Modal */}
      {isEditModalOpen && (
        <div style={{
          position: 'fixed', inset: 0, backgroundColor: 'rgba(2, 6, 23, 0.8)', backdropFilter: 'blur(16px)',
          display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: '24px'
        }}>
           <div style={{ width: '100%', maxWidth: '400px', backgroundColor: 'var(--bg-card)', borderRadius: '32px', padding: '40px' }}>
              <h3 style={{fontSize: '20px', fontWeight: 900, color: 'var(--text-primary)', marginBottom: '24px' }}>Swap Config</h3>
              <form onSubmit={handleEditSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
                 <div>
                    <label style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Table Number</label>
                    <input 
                      type="text" value={editData.table_number} 
                      onChange={(e) => setEditData({...editData, table_number: e.target.value})}
                      style={{width: '100%', backgroundColor: 'var(--bg-base)', border: '2px solid var(--bg-border)', color: 'var(--text-primary)', padding: '14px', borderRadius: '16px' }}
                    />
                 </div>
                 <div>
                     <label style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Floor</label>
                       <select 
                         value={isEditCustomFloor ? '__custom__' : editData.floor} 
                         onChange={(e) => {
                           if (e.target.value === '__custom__') {
                             setIsEditCustomFloor(true);
                             setEditData({...editData, floor: ''});
                           } else {
                             setIsEditCustomFloor(false);
                             setEditData({...editData, floor: e.target.value});
                           }
                         }}
                         style={{width: '100%', backgroundColor: 'var(--bg-base)', border: '2px solid var(--bg-border)', color: 'var(--text-primary)', padding: '14px', borderRadius: '16px', outline: 'none', fontWeight: 600 }}
                       >
                           {existingFloors.map(f => (
                              <option key={f} value={f}>{f}</option>
                           ))}
                           <option value="__custom__">➕ Add Custom Floor...</option>
                       </select>
                       {isEditCustomFloor && (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', marginTop: '8px' }}>
                             <input 
                               type="text"
                               value={editCustomFloorName}
                               onChange={(e) => {
                                 setEditCustomFloorName(e.target.value);
                                 setEditData({...editData, floor: e.target.value});
                               }}
                               placeholder="Type custom floor name (e.g. AC Cabin)..."
                               required
                               style={{width: '100%', backgroundColor: 'var(--bg-base)', border: '2px solid var(--bg-border)', color: 'var(--text-primary)', padding: '12px 14px', borderRadius: '12px', outline: 'none', fontWeight: 600 }}
                             />
                          </div>
                       )}
                  </div>
                 <div style={{ display: 'flex', gap: '12px' }}>
                    <button type="button" onClick={() => setEditModalOpen(false)} style={{flex: 1, backgroundColor: 'var(--bg-border)', color: 'var(--text-primary)', padding: '14px', borderRadius: '16px', border: 'none' }}>Cancel</button>
                    <button type="submit" style={{ flex: 2, backgroundColor: '#0ea5e9', color: 'white', padding: '14px', borderRadius: '16px', border: 'none' }}>Change</button>
                 </div>
              </form>
           </div>
        </div>
      )}

      {/* Confirmation Modal */}
      <ConfirmModal
        isOpen={isDeleteConfirmOpen}
        title="Remove Position?"
        message={`Are you sure you want to permanently decommission Table ${tableToDelete?.table_number}? This record will be archived.`}
        onConfirm={confirmDeleteTable}
        onCancel={() => setDeleteConfirmOpen(false)}
      />

      {isOrderModalOpen && (
        <OrderModal
          table={tables.find(t => t.id === selectedTable.id) || selectedTable}
          initialMenu={menuData}
          allTables={tables}
          floors={floors}
          onClose={() => {
            setOrderModalOpen(false);
            setClickShield(true);
            setTimeout(() => setClickShield(false), 800);
            fetchTables();
          }}
        />
      )}

      {/* Assign Section Menus Modal */}
      {showSectionMenuModal && (
        <div style={{
          position: 'fixed', inset: 0, backgroundColor: 'rgba(2, 6, 23, 0.8)', backdropFilter: 'blur(16px)',
          display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: '24px'
        }}>
          <div style={{
            width: '100%',
            maxWidth: '520px',
            backgroundColor: 'var(--bg-card)',
            borderRadius: '28px',
            border: '1px solid var(--border-rgba-1)',
            padding: '32px',
            boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.5)'
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <div style={{ width: '40px', height: '40px', backgroundColor: 'rgba(14, 165, 233, 0.1)', borderRadius: '12px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <Utensils size={20} style={{ color: '#0ea5e9' }} />
                </div>
                <div>
                  <h3 style={{ fontSize: '18px', fontWeight: 900, color: 'var(--text-primary)', margin: 0 }}>Assign Section Menus</h3>
                  <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: 0 }}>Configure which menu appears for each table section</p>
                </div>
              </div>
              <button onClick={() => setShowSectionMenuModal(false)} style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', padding: '4px' }}>
                <X size={22} />
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', maxHeight: '400px', overflowY: 'auto' }}>
              {existingFloors.filter(f => f && f !== 'Counter').map((f) => {
                const currentMenu = sectionMenuMap[f] || 1;
                return (
                  <div key={f} style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '14px 18px',
                    backgroundColor: 'var(--bg-base)',
                    borderRadius: '16px',
                    border: '1px solid var(--bg-border)'
                  }}>
                    <div>
                      <div style={{ fontSize: '14px', fontWeight: 800, color: 'var(--text-primary)' }}>{f}</div>
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                        Currently: {availableMenus.find(m => m.menu_number === currentMenu)?.name || `Menu ${currentMenu}`}
                      </div>
                    </div>
                    <select
                      value={currentMenu}
                      onChange={(e) => handleAssignMenuToSection(f, parseInt(e.target.value, 10))}
                      style={{
                        backgroundColor: 'var(--bg-card)',
                        border: '1.5px solid var(--border-color)',
                        color: '#0ea5e9',
                        padding: '8px 14px',
                        borderRadius: '12px',
                        outline: 'none',
                        fontWeight: 700,
                        fontSize: '13px',
                        cursor: 'pointer'
                      }}
                    >
                      {availableMenus.map(m => (
                        <option key={m.menu_number} value={m.menu_number}>
                          {m.name || `Menu ${m.menu_number}`} {m.menu_number === 1 ? '(Default)' : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                );
              })}
            </div>

            <div style={{ marginTop: '24px', display: 'flex', justifyContent: 'flex-end' }}>
              <button
                onClick={() => setShowSectionMenuModal(false)}
                style={{
                  backgroundColor: '#0ea5e9',
                  color: 'white',
                  border: 'none',
                  padding: '12px 24px',
                  borderRadius: '14px',
                  fontSize: '14px',
                  fontWeight: 800,
                  cursor: 'pointer'
                }}
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      <SwapModal 
         isOpen={isSwapModalOpen} 
         onClose={() => setSwapModalOpen(false)} 
         tables={tables} 
         floors={floors}
         onSwap={handleSwapTable} 
         currentTable={selectedTable}
      />
      {clickShield && <div style={{ position: 'fixed', inset: 0, zIndex: 99999, cursor: 'not-allowed' }} />}
    </div>
  );
};

// Memoized Table Card for performance
const TableCard = React.memo(({ table, isOwner, isSmall, onOpen, onEdit, onDelete, onSwap }) => {
  const isCounter = String(table.table_number || '').toLowerCase().includes('parcel') || 
                    String(table.table_number || '').toLowerCase().includes('token') ||
                    String(table.table_number || '').toLowerCase().includes('online');

  return (
    <div
      className={`table-card ${isSmall ? 'card-small' : ''}`}
      onClick={() => onOpen(table)}
      style={{
        backgroundColor: 'var(--bg-card)',
        borderRadius: isSmall ? '16px' : '32px',
        padding: isSmall ? '14px 16px' : '32px',
        cursor: 'pointer',
        position: 'relative',
        overflow: 'hidden',
        transition: 'all 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
        border: table.active_order_id ? '2px solid rgba(244, 63, 94, 0.2)' : '2px solid rgba(16, 185, 129, 0.2)',
        boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.1)',
        display: 'flex',
        flexDirection: 'column',
        gap: isSmall ? '8px' : '16px',
        minHeight: isSmall ? '110px' : 'auto'
      }}
      onMouseEnter={(e) => {
        e.currentTarget.style.transform = isSmall ? 'translateY(-4px)' : 'translateY(-8px)';
        e.currentTarget.style.backgroundColor = 'var(--bg-border)';
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.transform = 'translateY(0)';
        e.currentTarget.style.backgroundColor = 'var(--bg-card)';
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span style={{
          fontSize: isSmall ? '9px' : '11px',
          fontWeight: 900,
          color: 'var(--text-muted)',
          textTransform: 'uppercase',
          letterSpacing: isSmall ? '0.04em' : '0.1em',
          whiteSpace: 'nowrap',
          overflow: 'hidden',
          textOverflow: 'ellipsis'
        }}>
          {String(table.table_number || '').toLowerCase().includes('parcel') 
            ? 'SERVICE DESK' 
            : String(table.table_number || '').toLowerCase().includes('token')
              ? 'TOKEN COUNTER'
              : String(table.table_number || '').toLowerCase().includes('online')
                ? 'ONLINE COUNTER'
                : `TABLE ${table.table_number}`
          }
        </span>
        <div style={{ display: 'flex', alignItems: 'center', gap: isSmall ? '6px' : '12px' }}>
           {isOwner && (
              <div style={{ display: 'flex', gap: isSmall ? '6px' : '12px' }}>
                 <button 
                    onClick={table.active_order_id ? onSwap : (e) => onEdit(e, table)}
                    style={{ color: '#0ea5e9', background: 'none', border: 'none', cursor: 'pointer', padding: 0, fontWeight: 900, fontSize: isSmall ? '9px' : '11px', textTransform: 'uppercase' }}
                 >
                    {table.active_order_id ? 'Swap' : 'Edit'}
                 </button>
                 <button 
                    onClick={(e) => onDelete(e, table)} 
                    style={{ color: '#f43f5e', background: 'none', border: 'none', cursor: 'pointer', padding: 0, display: 'flex', alignItems: 'center' }}
                 >
                    <Trash2 size={isSmall ? 11 : 14} />
                  </button>
              </div>
           )}
           <div style={{
             width: isSmall ? '8px' : '12px',
             height: isSmall ? '8px' : '12px',
             borderRadius: '50%',
             backgroundColor: table.active_order_id ? '#f43f5e' : '#10b981',
             boxShadow: table.active_order_id ? `0 0 ${isSmall ? 6 : 12}px #f43f5e` : `0 0 ${isSmall ? 6 : 12}px #10b981`
           }}></div>
        </div>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column' }}>
        <h3 className={`table-card-title ${isCounter ? 'table-card-title-counter' : ''}`} style={{
          fontSize: isCounter ? (isSmall ? '15px' : '28px') : (isSmall ? '24px' : '48px'), 
          fontWeight: 900, 
          color: 'var(--text-primary)', 
          margin: 0, 
          letterSpacing: '-0.05em',
          lineHeight: 1.1,
          whiteSpace: 'nowrap',
          overflow: 'hidden',
          textOverflow: 'ellipsis'
        }}>{table.table_number}</h3>
        <span style={{
          fontSize: isSmall ? '9px' : '12px',
          fontWeight: 800,
          color: table.active_order_id ? '#f43f5e' : '#10b981',
          textTransform: 'uppercase',
          letterSpacing: '0.05em',
          marginTop: isSmall ? '2px' : '0'
        }}>
          {table.active_order_id ? 'OCCUPIED' : 'AVAILABLE'}
        </span>
      </div>

      <div style={{ marginTop: isSmall ? '2px' : '4px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
         {table.active_order_id ? (
            <span style={{ fontSize: isSmall ? '9px' : '11px', color: 'var(--text-secondary)', fontWeight: 700, fontStyle: 'italic' }}>Ongoing Order</span>
         ) : (
            <span style={{ fontSize: isSmall ? '9px' : '11px', color: 'var(--text-muted)', fontWeight: 700 }}>Ready to serve</span>
         )}
         <div style={{ padding: isSmall ? '4px' : '8px', borderRadius: isSmall ? '8px' : '12px', backgroundColor: 'rgba(255, 255, 255, 0.03)', display: 'flex', alignItems: 'center' }}>
            <PlusCircle size={isSmall ? 13 : 18} style={{ color: 'var(--text-muted)' }} />
         </div>
      </div>

      <div style={{
        position: 'absolute',
        bottom: isSmall ? '-10px' : '-20px',
        right: isSmall ? '-10px' : '-20px',
        width: isSmall ? '50px' : '100px',
        height: isSmall ? '50px' : '100px',
        borderRadius: '50%',
        backgroundColor: table.active_order_id ? 'rgba(244, 63, 94, 0.05)' : 'rgba(16, 185, 129, 0.05)',
        filter: 'blur(20px)'
      }}></div>
    </div>
  );
});

export default Dashboard;
