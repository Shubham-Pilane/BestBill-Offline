import { useState, useEffect, useRef } from 'react';
import api from '../services/api';
import { toast } from 'react-hot-toast';
import { X, Plus, Minus, Receipt, Send, MessageSquare, Utensils, Trash2, ChevronRight, ChevronsDown, IndianRupee, Clock, CheckCircle, Phone, ArrowLeft, RefreshCcw, Wallet, Printer, Search, User, Calendar, Bed, MessageCircle } from 'lucide-react';
import { QRCodeCanvas } from 'qrcode.react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { getMenuLanguage, getLocalizedItemName } from '../utils/languageHelpers';
import { formatDateDDMMYYYY } from '../utils/dateFormat';
const RoomOrderModal = ({ room, onClose, onRefresh, initialMenu }) => {
  const { user } = useAuth();
  const { menuLanguage } = useLanguage();
  const resolvedMenuLang = getMenuLanguage(user, menuLanguage);
  const isMenuMarathi = resolvedMenuLang === 'mr';
  const [categories, setCategories] = useState(initialMenu?.categories || []);
  const [allItems, setAllItems] = useState([]);
  const [items, setItems] = useState([]);
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [orderItems, setOrderItems] = useState([]);
  const [kitchenNotes, setKitchenNotes] = useState('');
  const [loading, setLoading] = useState(true);
  const [showBill, setShowBill] = useState(false);
  const [billData, setBillData] = useState(null);
  const [customerPhone, setCustomerPhone] = useState(room.guest_phone || '');
  const [selectedPaymentMethod, setSelectedPaymentMethod] = useState('cash');
  const [discount, setDiscount] = useState('');
  const [uncheckedDiscountItemIds, setUncheckedDiscountItemIds] = useState(new Set());
  const [includeRoomChargeInDiscount, setIncludeRoomChargeInDiscount] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  
  const [isEditingStay, setEditingStay] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [editStayCheckIn, setEditStayCheckIn] = useState('');
  const [editStayCheckOut, setEditStayCheckOut] = useState('');
  const [editStayTotalCost, setEditStayTotalCost] = useState('');
  const [editingPriceId, setEditingPriceId] = useState(null);
  const [editPriceValue, setEditPriceValue] = useState('');
  const [syncingItems, setSyncingItems] = useState(new Set());
  const receiptScrollRef = useRef(null);
  const [canScrollReceiptDown, setCanScrollReceiptDown] = useState(false);

  const checkReceiptScroll = () => {
    if (receiptScrollRef.current) {
      const { scrollTop, scrollHeight, clientHeight } = receiptScrollRef.current;
      setCanScrollReceiptDown(scrollHeight - scrollTop - clientHeight > 30);
    }
  };

  const scrollToReceiptBottom = () => {
    if (receiptScrollRef.current) {
      receiptScrollRef.current.scrollTo({ top: receiptScrollRef.current.scrollHeight, behavior: 'smooth' });
    }
  };

  useEffect(() => {
    if (showBill && billData) {
      const t = setTimeout(checkReceiptScroll, 150);
      window.addEventListener('resize', checkReceiptScroll);
      return () => {
        clearTimeout(t);
        window.removeEventListener('resize', checkReceiptScroll);
      };
    }
  }, [showBill, billData]);
  const isOccupied = room.status === 'occupied';
  
  const calculateDaysBetween = (startStr, endStr) => {
    if (!startStr || !endStr) return 1;
    const start = new Date(startStr);
    const end = new Date(endStr);
    start.setHours(0, 0, 0, 0);
    end.setHours(0, 0, 0, 0);
    const diffTime = end.getTime() - start.getTime();
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    return diffDays > 0 ? diffDays : 1;
  };

  const [bookingData, setBookingData] = useState({
    guest_name: room.guest_name || '',
    guest_phone: room.guest_phone || '',
    booking_days: room.booking_days || '1',
    total_cost: room.total_cost || '',
    check_in_date: room.check_in_date ? new Date(room.check_in_date).toISOString().split('T')[0] : new Date().toISOString().split('T')[0],
    check_out_date: room.check_in_date ? new Date(new Date(room.check_in_date).getTime() + (room.booking_days || 1) * 86400000).toISOString().split('T')[0] : new Date(Date.now() + 86400000).toISOString().split('T')[0]
  });

  useEffect(() => {
    if (room) {
      const checkIn = room.check_in_date ? new Date(room.check_in_date).toISOString().split('T')[0] : new Date().toISOString().split('T')[0];
      const checkOut = room.check_in_date ? new Date(new Date(room.check_in_date).getTime() + (room.booking_days || 1) * 86400000).toISOString().split('T')[0] : new Date(Date.now() + 86400000).toISOString().split('T')[0];
      setBookingData({
        guest_name: room.guest_name || '',
        guest_phone: room.guest_phone || '',
        booking_days: room.booking_days || '1',
        total_cost: room.total_cost || '',
        check_in_date: checkIn,
        check_out_date: checkOut
      });
      setCustomerPhone(room.guest_phone || '');
    }
  }, [room]);

  const fetchAllMenu = async () => {
    try {
      const appLang = getMenuLanguage(user, menuLanguage);
      const res = await api.get(`/menu/items?lang=${appLang}`);
      setAllItems(res.data || []);
    } catch (err) {
      console.error(err);
    }
  };

  useEffect(() => {
    const fetchData = async () => {
      try {
        const needsOrderFetch = isOccupied;
        const needsStaticFetch = !initialMenu || categories.length === 0;

        const [catRes, orderRes] = await Promise.all([
          needsStaticFetch ? api.get('/menu/categories') : Promise.resolve({ data: categories }),
          needsOrderFetch ? api.get(`/rooms/${room.id}/order`) : Promise.resolve({ data: { items: [] } })
        ]);
        setCategories(catRes.data || []);
        setOrderItems(orderRes.data.items || []);
        
        await fetchAllMenu();
        
        setLoading(false);
      } catch (err) {
        toast.error('Initialization failed');
      }
    };
    fetchData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [room.id]);

  useEffect(() => {
    let filtered = allItems;
    if (selectedCategory && selectedCategory !== 'all') {
      filtered = filtered.filter(i => String(i.category_id) === String(selectedCategory));
    }
    if (searchQuery.trim().length > 0) {
      const query = searchQuery.toLowerCase().replace(/\s/g, '');
      filtered = filtered.filter(i => {
        const name = i.name.toLowerCase();
        const marathiName = (i.marathi_name || '').toLowerCase();
        const categoryName = (i.category_name || '').toLowerCase();
        if (name.includes(searchQuery.toLowerCase()) || marathiName.includes(searchQuery.toLowerCase()) || categoryName.includes(searchQuery.toLowerCase())) return true;
        
        let patternIdx = 0;
        for (let char of name) {
          if (char === query[patternIdx]) patternIdx++;
          if (patternIdx === query.length) return true;
        }

        patternIdx = 0;
        for (let char of marathiName) {
          if (char === query[patternIdx]) patternIdx++;
          if (patternIdx === query.length) return true;
        }

        patternIdx = 0;
        for (let char of categoryName) {
          if (char === query[patternIdx]) patternIdx++;
          if (patternIdx === query.length) return true;
        }

        return false;
      });
    }
    setTotalPages(Math.ceil(filtered.length / 10) || 1);
    const startIndex = (currentPage - 1) * 10;
    setItems(filtered.slice(startIndex, startIndex + 10));
  }, [allItems, currentPage, selectedCategory, searchQuery]);

  const addToOrder = async (item) => {
    if (!isOccupied) return toast.error('Please confirm booking first');
    
    // Optimistic Update
    const originalItems = [...orderItems];
    let found = false;
    const newItems = originalItems.map(i => {
      if (i.menu_item_id === item.id || i.id === item.id) {
        found = true;
        return { ...i, quantity: i.quantity + 1 };
      }
      return i;
    });
    if (!found) {
      newItems.push({ ...item, quantity: 1, menu_item_id: item.id, tempId: Date.now() });
    }
    setOrderItems(newItems);
    toast.success(`+ ${getLocalizedItemName(item, resolvedMenuLang, allItems)}`, { id: `add-${item.id}` });
    
    try {
      const res = await api.post(`/rooms/${room.id}/order`, {
        menuItemId: item.id,
        quantity: 1
      });
      // Adopting full backend state for perfect ID sync
      setOrderItems(res.data.items);
    } catch (err) {
      setOrderItems(originalItems);
      toast.error('Add failed');
    }
  };

  const updateQuantity = async (itemId, change) => {
    const item = orderItems.find(i => i.id === itemId);
    if (!item) return;
    
    const newQty = item.quantity + change;
    if (newQty < 1) return removeFromOrder(itemId);
    
    // Optimistic Update
    const originalItems = [...orderItems];
    setOrderItems(prev => prev.map(i => i.id === itemId ? { ...i, quantity: newQty } : i));

    try {
      await api.put(`/rooms/${room.id}/order/items/${itemId}`, { quantity: newQty });
      // We rely entirely on our optimistic state
    } catch (err) {
      if (err.response?.status !== 404) {
        setOrderItems(originalItems);
        toast.error('Sync failed');
      }
    }
  };

  const removeFromOrder = async (itemId) => {
    if (!itemId || syncingItems.has(itemId)) return;
    
    const originalItems = [...orderItems];
    setSyncingItems(prev => new Set(prev).add(itemId));
    // Optimistic Update
    setOrderItems(prev => prev.filter(i => i.id !== itemId));
    
    try {
      const res = await api.delete(`/rooms/${room.id}/order/items/${itemId}`);
      // For rooms, we stay in the modal even if the food order is empty
      if (res.data.order_deleted) {
         setOrderItems([]);
      }
    } catch (err) {
      setOrderItems(originalItems);
      if (err.response?.status !== 404) {
        toast.error('Removal failed');
      }
    } finally {
      setSyncingItems(prev => {
        const next = new Set(prev);
        next.delete(itemId);
        return next;
      });
    }
  };

  const savePriceChange = async (orderItemId, menuItemId) => {
    try {
      const originalItem = items.find(i => i.id === menuItemId);
      if (originalItem && editPriceValue) {
        await api.put(`/menu/items/${menuItemId}`, {
           ...originalItem,
           price: parseFloat(editPriceValue)
        });
        setItems(items.map(i => i.id === menuItemId ? { ...i, price: parseFloat(editPriceValue) } : i));
        setOrderItems(orderItems.map(i => i.id === orderItemId ? { ...i, price: parseFloat(editPriceValue) } : i));
        toast.success('Price updated in master menu');
      }
      setEditingPriceId(null);
    } catch (err) {
      toast.error('Failed to update price');
      setEditingPriceId(null);
    }
  };

  const handleBooking = async (e) => {
    e.preventDefault();
    setIsSubmitting(true);
    try {
      await api.post(`/rooms/${room.id}/book`, bookingData);
      toast.success('Guest Onboarded Successfully');
      onRefresh(); 
    } catch (err) {
      toast.error('Booking failed');
    } finally {
      setIsSubmitting(false);
    }
  };

  const generateBill = async () => {
    try {
      const selectedItemIds = orderItems.filter(i => !uncheckedDiscountItemIds.has(i.id)).map(i => i.id);
      const discPct = Math.max(0, Math.min(100, parseFloat(discount) || 0));
      const res = await api.post(`/rooms/${room.id}/bill`, { 
        discount_percentage: discPct,
        selected_discount_item_ids: selectedItemIds,
        include_room_charge_in_discount: includeRoomChargeInDiscount
      });
      setBillData(res.data);
      setShowBill(true);
      toast.success('Bill finalized!', { 
        icon: '🧾',
        style: { 
          borderRadius: '16px', 
          background: 'var(--bg-card)', 
          color: 'var(--text-primary)', 
          fontWeight: 900,
          border: '1px solid var(--border-color, #e2e8f0)',
          boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.15)'
        }
      });
    } catch (err) {
      toast.error(err.response?.data?.message || 'Billing failed');
    }
  };

  const rollbackBill = async () => {
    if (!billData) return;
    try {
      await api.delete(`/rooms/${room.id}/bill/${billData.id}`);
      setShowBill(false);
      setBillData(null);
      toast.success('Bill cancelled. You can now modify the order.');
    } catch (err) {
      toast.error('Rollback failed');
    }
  };

  const handleStartEditStay = () => {
    const checkIn = room.check_in_date ? new Date(room.check_in_date).toISOString().split('T')[0] : new Date().toISOString().split('T')[0];
    const checkOut = room.check_in_date ? new Date(new Date(room.check_in_date).getTime() + (room.booking_days || 1) * 86400000).toISOString().split('T')[0] : new Date(Date.now() + 86400000).toISOString().split('T')[0];
    setEditStayCheckIn(checkIn);
    setEditStayCheckOut(checkOut);
    setEditStayTotalCost(room.total_cost || '0');
    setEditingStay(true);
  };

  const updateStayDetails = async () => {
    try {
      const finalDays = calculateDaysBetween(editStayCheckIn, editStayCheckOut);
      const finalCost = parseFloat(editStayTotalCost) || 0;
      const finalCheckIn = new Date(editStayCheckIn).toISOString();

      await api.put(`/rooms/${room.id}`, {
        booking_days: finalDays,
        total_cost: finalCost,
        check_in_date: finalCheckIn
      });
      setEditingStay(false);
      onRefresh();
      toast.success('Stay Details Updated');
    } catch (err) {
      toast.error('Update failed');
    }
  };

  const confirmPayment = async (method = 'upi') => {
    try {
      await api.put(`/bills/${billData.id}/pay`, { method });
      await api.post(`/rooms/${room.id}/checkout`);
      
      setIsSuccess(true);
      toast.success('Transaction Complete');
      
      setTimeout(() => {
        onClose();
        onRefresh();
      }, 1800);
    } catch (err) {
      toast.error('Checkout automation failed');
    }
  };

  const sendToKitchen = async () => {
    if (orderItems.length === 0) return toast.error('No items to send');
    const t = toast.loading('Sending KOT to kitchen...');
    try {
      await api.post(`/rooms/${room.id}/order/kot`, {
        waiter: user?.name || 'Waiter',
        notes: kitchenNotes
      });
      toast.success('KOT sent to kitchen successfully!', { id: t });
    } catch (err) {
      toast.error('Failed to print KOT', { id: t });
    }
  };
  const printBill = async () => {
    if (!billData) return;
    try {
      await api.post(`/bills/${billData.id}/print`, { paymentMethod: selectedPaymentMethod });
      toast.success('Sent to printer successfully!');
      if (!billData.is_paid) {
        await confirmPayment(selectedPaymentMethod);
      }
    } catch (err) {
      console.error('Print and settle failed:', err);
      toast.error('Print failed');
    }
  };

  const shareViaWhatsApp = () => {
    if (!customerPhone) return toast.error('Enter guest phone number');
    let msg = `*--- ${user?.hotel_name?.toUpperCase() || 'BESTBILL'} ---*\n`;
    if (user?.hotel_location) msg += `${user.hotel_location}\n`;
    if (user?.hotel_phone) msg += `Phone: ${user.hotel_phone}\n`;
    if (user?.fssai_number) msg += `FSSI No: ${user.fssai_number}\n`;
    msg += `\n`;
    msg += `Room: ${room.room_number}\nGuest: ${room.guest_name}\nBill No: #${billData.bill_number || billData.id}\n`;
    msg += `\n*Items:*\n• Room Charge: ₹${billData.room_charge}\n`;
    (billData.items || []).forEach(i => msg += `• ${getLocalizedItemName(i, resolvedMenuLang, allItems)} x ${i.quantity} = ₹${(i.price * i.quantity).toFixed(2)}\n`);
    msg += `\n*GRAND TOTAL: ₹${parseFloat(billData.final_amount).toFixed(2)}*\n\n*Thank you for staying with us!* - ${(user?.hotel_name || 'BestBill').toUpperCase()}`;
    const cleanPhone = customerPhone.replace(/\D/g, '');
    const finalPhone = cleanPhone.length === 10 ? `91${cleanPhone}` : cleanPhone;
    window.open(`https://wa.me/${finalPhone}?text=${encodeURIComponent(msg)}`, '_blank');
  };

  const upiId = user?.upi_id || '';
  const upiLink = `upi://pay?pa=${upiId}&pn=${encodeURIComponent(user?.hotel_name || 'BestBill')}&am=${billData?.final_amount || 0}&cu=INR`;

  const totalFoodAmount = orderItems.reduce((acc, i) => acc + (i.price * i.quantity), 0);
  const subtotalVal = totalFoodAmount + parseFloat(room.total_cost || 0);

  const filteredItems = items;

  if (loading && items.length === 0) return null;

  return (
    <div className="order-modal-overlay" style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(2, 6, 23, 0.95)', backdropFilter: 'blur(8px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000 }}>
      <div style={{ width: '100%', maxWidth: '1440px', height: '90vh', backgroundColor: isSuccess ? '#064e3b' : 'var(--bg-card)', borderRadius: '40px', display: 'flex', flexDirection: 'column', overflow: 'hidden', boxShadow: '0 50px 100px -20px rgba(0,0,0,0.5)', border: '1px solid var(--border-rgba-05)', position: 'relative', transition: 'all 0.5s ease' }}>
        
        {/* Header */}
        <div style={{ padding: '32px 48px', borderBottom: '1px solid var(--border-rgba-05)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', backgroundColor: 'var(--bg-card)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '24px' }}>
             <div style={{width: '64px', height: '64px', backgroundColor: isOccupied ? '#f43f5e' : '#10b981', borderRadius: '20px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-primary)' }}>
                <Bed size={32} />
             </div>
             <div>
                <h2 style={{fontSize: '24px', fontWeight: 900, color: 'var(--text-primary)', margin: 0 }}>Room {room.room_number} <span style={{ fontSize: '14px', color: 'var(--text-muted)' }}>({room.floor})</span></h2>
                <span style={{ fontSize: '11px', fontWeight: 900, color: isOccupied ? '#f43f5e' : '#10b981', textTransform: 'uppercase', letterSpacing: '0.1em' }}>{isOccupied ? 'Occupied - Guest In Residence' : 'Available for Booking'}</span>
             </div>
          </div>
          <button onClick={onClose} style={{ width: '48px', height: '48px', borderRadius: '50%', backgroundColor: 'var(--bg-border)', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><X size={24} /></button>
        </div>

        <div style={{ flex: 1, display: 'flex', overflow: 'hidden' }}>
          {/* Menu */}
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', borderRight: '1px solid var(--border-rgba-05)', overflow: 'hidden', minWidth: 0 }}>
             <div style={{ padding: '16px 24px', display: 'flex', gap: '16px', alignItems: 'center', backgroundColor: 'var(--bg-base)', borderBottom: '1px solid var(--border-rgba-05)', flexWrap: 'wrap' }}>
                <div className="category-bar-container" style={{ display: 'flex', gap: '10px', overflowX: 'auto', flex: 1, paddingBottom: '4px', minWidth: 0 }}>
                   <button onClick={() => { setSelectedCategory('all'); setCurrentPage(1); }} style={{padding: '10px 20px', borderRadius: '12px', border: 'none', backgroundColor: selectedCategory === 'all' ? '#0ea5e9' : 'var(--bg-border)', color: 'var(--text-primary)', fontWeight: 900, fontSize: '12px', cursor: 'pointer', whiteSpace: 'nowrap' }}>ALL MENU</button>
                   {categories.filter(cat => allItems.some(item => String(item.category_id) === String(cat.id))).map(cat => (
                      <button key={cat.id} onClick={() => { setSelectedCategory(cat.id); setCurrentPage(1); }} style={{padding: '10px 20px', borderRadius: '12px', border: 'none', backgroundColor: parseInt(selectedCategory) === cat.id ? '#0ea5e9' : 'var(--bg-border)', color: 'var(--text-primary)', fontWeight: 900, fontSize: '12px', cursor: 'pointer', whiteSpace: 'nowrap' }}>{isMenuMarathi ? (cat.marathi_name || cat.name) : cat.name.toUpperCase()}</button>
                   ))}
                </div>
                <div className="search-bar-container" style={{ position: 'relative', width: '300px' }}>
                    <Search style={{ position: 'absolute', top: '50%', left: '16px', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} size={18} />
                    <input type="text" placeholder="Filter items..." value={searchQuery} onChange={(e) => { setSearchQuery(e.target.value); setCurrentPage(1); }} style={{width: '100%', padding: '14px 48px', borderRadius: '16px', backgroundColor: 'var(--bg-card)', border: '1px solid var(--bg-border)', color: 'var(--text-primary)', fontWeight: 700, outline: 'none', fontSize: '16px' }} />
                </div>
             </div>
             
             <div style={{ flex: 1, padding: '32px 48px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '8px', alignContent: 'start' }}>
                {items.map(item => (
                   <div key={item.id} onClick={() => isOccupied && addToOrder(item)} style={{ 
                     backgroundColor: 'var(--bg-base)', 
                     border: '1px solid var(--bg-border)', 
                     padding: '16px 24px', 
                     borderRadius: '16px', 
                     cursor: isOccupied ? 'pointer' : 'not-allowed', 
                     opacity: isOccupied ? 1 : 0.4, 
                     display: 'flex',
                     alignItems: 'center',
                     justifyContent: 'space-between',
                     transition: 'all 0.2s cubic-bezier(0.4, 0, 0.2, 1)',
                     position: 'relative'
                   }}
                   onMouseEnter={(e) => {
                     if (isOccupied) {
                       e.currentTarget.style.backgroundColor = 'var(--bg-card)';
                       e.currentTarget.style.borderColor = '#0ea5e9';
                       e.currentTarget.style.transform = 'translateX(4px)';
                     }
                   }}
                   onMouseLeave={(e) => {
                     if (isOccupied) {
                       e.currentTarget.style.backgroundColor = 'var(--bg-base)';
                       e.currentTarget.style.borderColor = 'var(--bg-border)';
                       e.currentTarget.style.transform = 'translateX(0)';
                     }
                   }}>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                          <span style={{fontSize: '16px', fontWeight: 900, color: 'var(--text-primary)', textTransform: 'uppercase' }}>{isMenuMarathi ? (item.marathi_name || item.name) : item.name}</span>
                          <span style={{ fontSize: '10px', color: 'var(--text-muted)', fontWeight: 800, backgroundColor: 'rgba(100, 116, 139, 0.1)', padding: '2px 8px', borderRadius: '6px' }}>{(isMenuMarathi ? (item.category_marathi_name || item.category_name) : item.category_name)?.toUpperCase()}</span>
                        </div>
                        <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: 0 }}>{item.description || 'Standard culinary selection'}</p>
                      </div>
                      
                      <div style={{ display: 'flex', alignItems: 'center', gap: '24px' }}>
                        <span style={{ color: '#10b981', fontSize: '18px', fontWeight: 900 }}>₹{item.price}</span>
                        <div style={{ width: '36px', height: '36px', borderRadius: '12px', backgroundColor: 'rgba(14, 165, 233, 0.1)', border: '1px solid #0ea5e9', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#0ea5e9' }}>
                          <Plus size={18} strokeWidth={3} />
                        </div>
                      </div>
                   </div>
                ))}

                {/* Pagination Bar */}
                 {(() => {
                   const getPages = () => {
                     const pages = [];
                     if (totalPages <= 7) { for (let i = 1; i <= totalPages; i++) pages.push(i); return pages; }
                     pages.push(1);
                     if (currentPage > 4) pages.push('...');
                     const start = Math.max(2, currentPage - 1);
                     const end = Math.min(totalPages - 1, currentPage + 1);
                     for (let i = start; i <= end; i++) pages.push(i);
                     if (currentPage < totalPages - 3) pages.push('...');
                     pages.push(totalPages);
                     return pages;
                   };
                   if (totalPages <= 1) return null;
                   const btn = { height: '38px', minWidth: '38px', borderRadius: '10px', border: 'none', cursor: 'pointer', fontWeight: 800, fontSize: '13px', transition: 'all 0.15s' };
                   return (
                     <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '6px', marginTop: '24px', flexWrap: 'wrap' }}>
                       <button disabled={currentPage === 1} onClick={() => setCurrentPage(currentPage - 1)}
                         style={{ ...btn, padding: '0 12px', backgroundColor: currentPage === 1 ? 'rgba(255,255,255,0.02)' : 'var(--bg-border)', color: currentPage === 1 ? 'var(--text-muted)' : 'var(--text-secondary)', cursor: currentPage === 1 ? 'default' : 'pointer' }}
                       >&#8249; Prev</button>
                       {getPages().map((p, i) => p === '...' ? (
                         <span key={`e${i}`} style={{ color: 'var(--text-muted)', fontWeight: 800, padding: '0 4px' }}>...</span>
                       ) : (
                         <button key={p} onClick={() => setCurrentPage(p)}
                           style={{ ...btn, backgroundColor: currentPage === p ? '#0ea5e9' : 'var(--bg-border)', color: currentPage === p ? 'white' : 'var(--text-secondary)', boxShadow: currentPage === p ? '0 4px 12px rgba(14,165,233,0.4)' : 'none' }}
                         >{p}</button>
                       ))}
                       <button disabled={currentPage === totalPages} onClick={() => setCurrentPage(currentPage + 1)}
                         style={{ ...btn, padding: '0 12px', backgroundColor: currentPage === totalPages ? 'rgba(255,255,255,0.02)' : 'var(--bg-border)', color: currentPage === totalPages ? 'var(--text-muted)' : 'var(--text-secondary)', cursor: currentPage === totalPages ? 'default' : 'pointer' }}
                       >Next &#8250;</button>
                     </div>
                   );
                 })()}
             </div>
          </div>

          {/* Cart / Guest Details */}
          <div style={{ width: '420px', backgroundColor: 'var(--bg-base)', display: 'flex', flexDirection: 'column' }}>
             {!isOccupied ? (
                <div style={{ padding: '40px', display: 'flex', flexDirection: 'column', gap: '24px' }}>
                   <div style={{ textAlign: 'center', marginBottom: '16px' }}>
                      <div style={{ width: '80px', height: '80px', backgroundColor: '#10b98110', border: '1px solid #10b981', borderRadius: '24px', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 20px' }}>
                         <User size={40} style={{ color: '#10b981' }} />
                      </div>
                      <h3 style={{fontSize: '20px', fontWeight: 900, color: 'var(--text-primary)' }}>Guest Arrival</h3>
                   </div>
                   <form onSubmit={handleBooking} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                      <input type="text" placeholder="Guest Name" required value={bookingData.guest_name} onChange={(e) => setBookingData({...bookingData, guest_name: e.target.value})} style={{padding: '16px', borderRadius: '16px', backgroundColor: 'var(--bg-card)', border: '1px solid var(--bg-border)', color: 'var(--text-primary)', fontWeight: 700 }} />
                      <input type="text" placeholder="Phone Number" required value={bookingData.guest_phone} onChange={(e) => setBookingData({...bookingData, guest_phone: e.target.value})} style={{padding: '16px', borderRadius: '16px', backgroundColor: 'var(--bg-card)', border: '1px solid var(--bg-border)', color: 'var(--text-primary)', fontWeight: 700 }} />
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                       <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                         <label style={{ fontSize: '10px', color: 'var(--text-muted)', fontWeight: 900 }}>CHECK-IN DATE</label>
                         <input 
                           type="date" 
                           required 
                           value={bookingData.check_in_date || ''} 
                           onChange={(e) => {
                             const newCheckIn = e.target.value;
                             const newCheckOut = bookingData.check_out_date || new Date(Date.now() + 86400000).toISOString().split('T')[0];
                             const days = calculateDaysBetween(newCheckIn, newCheckOut);
                             setBookingData({
                               ...bookingData,
                               check_in_date: newCheckIn,
                               booking_days: String(days)
                             });
                           }} 
                           style={{padding: '16px', borderRadius: '16px', backgroundColor: 'var(--bg-card)', border: '1px solid var(--bg-border)', color: 'var(--text-primary)', fontWeight: 700 }} 
                         />
                       </div>
                       <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                         <label style={{ fontSize: '10px', color: 'var(--text-muted)', fontWeight: 900 }}>CHECK-OUT DATE</label>
                         <input 
                           type="date" 
                           required 
                           value={bookingData.check_out_date || ''} 
                           onChange={(e) => {
                             const newCheckOut = e.target.value;
                             const newCheckIn = bookingData.check_in_date || new Date().toISOString().split('T')[0];
                             const days = calculateDaysBetween(newCheckIn, newCheckOut);
                             setBookingData({
                               ...bookingData,
                               check_out_date: newCheckOut,
                               booking_days: String(days)
                             });
                           }} 
                           style={{padding: '16px', borderRadius: '16px', backgroundColor: 'var(--bg-card)', border: '1px solid var(--bg-border)', color: 'var(--text-primary)', fontWeight: 700 }} 
                         />
                       </div>
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                       <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                         <label style={{ fontSize: '10px', color: 'var(--text-muted)', fontWeight: 900 }}>STAY DAYS</label>
                         <input 
                           type="number" 
                           required 
                           value={bookingData.booking_days} 
                           onFocus={e => e.target.select()} 
                           onChange={(e) => {
                             const days = parseInt(e.target.value) || 1;
                             const checkIn = bookingData.check_in_date || new Date().toISOString().split('T')[0];
                             const checkOutDateObj = new Date(new Date(checkIn).getTime() + days * 86400000);
                             setBookingData({
                               ...bookingData,
                               booking_days: String(days),
                               check_out_date: checkOutDateObj.toISOString().split('T')[0]
                             });
                           }} 
                           style={{padding: '16px', borderRadius: '16px', backgroundColor: 'var(--bg-card)', border: '1px solid var(--bg-border)', color: 'var(--text-primary)', fontWeight: 700 }} 
                         />
                       </div>
                       <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                         <label style={{ fontSize: '10px', color: 'var(--text-muted)', fontWeight: 900 }}>TOTAL RENT</label>
                         <input type="number" required value={bookingData.total_cost} onFocus={e => e.target.select()} onChange={(e) => setBookingData({...bookingData, total_cost: e.target.value})} style={{padding: '16px', borderRadius: '16px', backgroundColor: 'var(--bg-card)', border: '1px solid var(--bg-border)', color: 'var(--text-primary)', fontWeight: 700 }} />
                       </div>
                    </div>
                      <button type="submit" disabled={isSubmitting} style={{padding: '20px', borderRadius: '20px', backgroundColor: isSubmitting ? 'var(--bg-border)' : '#10b981', color: 'var(--text-primary)', border: 'none', fontWeight: 1000, fontSize: '18px', cursor: isSubmitting ? 'not-allowed' : 'pointer', marginTop: '12px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '12px' }}>
                        {isSubmitting ? <><RefreshCcw size={20} className="animate-spin" /> PROVISIONING...</> : 'CHECK-IN GUEST'}
                      </button>
                   </form>
                </div>
             ) : (
                   <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0 }}>
                      <div style={{ padding: '32px', borderBottom: '1px solid var(--bg-border)', backgroundColor: 'var(--bg-card)' }}>
                         {isEditingStay ? (
                             <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                               <div style={{ padding: '12px', backgroundColor: 'var(--bg-base)', borderRadius: '14px', border: '1px dashed var(--bg-border)' }}>
                                  <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 800 }}>CURRENT STAY: {room.booking_days} NIGHTS / ₹{room.total_cost}</div>
                               </div>
                               <div style={{ display: 'flex', gap: '8px' }}>
                                 <div style={{ flex: 1 }}>
                                   <label style={{ fontSize: '10px', color: '#0ea5e9', fontWeight: 900, marginBottom: '4px', display: 'block' }}>CHECK-IN DATE</label>
                                   <input 
                                     type="date" 
                                     value={editStayCheckIn} 
                                     onChange={e => {
                                       const newCheckIn = e.target.value;
                                       setEditStayCheckIn(newCheckIn);
                                     }} 
                                     style={{width: '100%', padding: '12px', borderRadius: '12px', backgroundColor: 'var(--bg-base)', border: '1px solid var(--bg-border)', color: 'var(--text-primary)', fontWeight: 800 }} 
                                   />
                                 </div>
                                 <div style={{ flex: 1 }}>
                                   <label style={{ fontSize: '10px', color: '#0ea5e9', fontWeight: 900, marginBottom: '4px', display: 'block' }}>CHECK-OUT DATE</label>
                                   <input 
                                     type="date" 
                                     value={editStayCheckOut} 
                                     onChange={e => {
                                       const newCheckOut = e.target.value;
                                       setEditStayCheckOut(newCheckOut);
                                     }} 
                                     style={{width: '100%', padding: '12px', borderRadius: '12px', backgroundColor: 'var(--bg-base)', border: '1px solid var(--bg-border)', color: 'var(--text-primary)', fontWeight: 800 }} 
                                   />
                                 </div>
                               </div>
                               <div>
                                 <label style={{ fontSize: '10px', color: '#0ea5e9', fontWeight: 900, marginBottom: '4px', display: 'block' }}>TOTAL RENT (₹)</label>
                                 <input 
                                   type="number" 
                                   value={editStayTotalCost} 
                                   onFocus={e => e.target.select()}
                                   onChange={e => setEditStayTotalCost(e.target.value)} 
                                   style={{width: '100%', padding: '12px', borderRadius: '12px', backgroundColor: 'var(--bg-base)', border: '1px solid var(--bg-border)', color: 'var(--text-primary)', fontWeight: 800 }} 
                                   placeholder="Total Rent" 
                                 />
                               </div>
                               <div style={{ padding: '16px', backgroundColor: '#0ea5e910', borderRadius: '14px', border: '1px solid #0ea5e9' }}>
                                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                     <span style={{ fontSize: '11px', color: '#0ea5e9', fontWeight: 900 }}>NEW STAY DURATION</span>
                                     <span style={{ fontSize: '15px', color: '#0ea5e9', fontWeight: 1000 }}>{calculateDaysBetween(editStayCheckIn, editStayCheckOut)} Nights</span>
                                  </div>
                               </div>
                               <div style={{ display: 'flex', gap: '8px' }}>
                                 <button onClick={() => setEditingStay(false)} style={{flex: 1, padding: '12px', borderRadius: '12px', border: 'none', backgroundColor: 'var(--bg-border)', color: 'var(--text-primary)', fontWeight: 800, cursor: 'pointer' }}>Cancel</button>
                                 <button onClick={updateStayDetails} style={{ flex: 2, padding: '12px', borderRadius: '12px', border: 'none', backgroundColor: '#0ea5e9', color: 'white', fontWeight: 800, cursor: 'pointer' }}>Save Stay Details</button>
                               </div>
                             </div>
                          ) : (
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
                                 <div style={{ width: '48px', height: '48px', borderRadius: '14px', backgroundColor: '#f43f5e', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'white' }}><User size={24} /></div>
                                 <div>
                                    <div style={{color: 'var(--text-primary)', fontWeight: 900 }}>{room.guest_name}</div>
                                    <div style={{ color: 'var(--text-muted)', fontSize: '12px' }}>{room.guest_phone}</div>
                                 </div>
                              </div>
                              <button onClick={handleStartEditStay} style={{ padding: '8px 12px', borderRadius: '10px', backgroundColor: 'var(--bg-border)', color: '#0ea5e9', border: 'none', fontSize: '11px', fontWeight: 800, cursor: 'pointer' }}>EDIT STAY</button>
                            </div>
                          )}
                      </div>
                           <div style={{ flex: 1, overflowY: 'auto', padding: '24px', display: 'flex', flexDirection: 'column', gap: '12px', minHeight: 0 }}>
                         {(() => {
                            const discVal = parseFloat(discount) || 0;
                            const hasDiscountValue = discount !== '' && discount !== null && discount !== undefined && discVal > 0;
                            return (
                               <>
                                 <div style={{ padding: '16px', backgroundColor: 'var(--bg-card)', borderRadius: '16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', border: '1px solid var(--bg-border)', gap: '12px' }}>
                                    {hasDiscountValue && (
                                      <input 
                                        type="checkbox"
                                        checked={includeRoomChargeInDiscount}
                                        onChange={(e) => setIncludeRoomChargeInDiscount(e.target.checked)}
                                        style={{ cursor: 'pointer', width: '16px', height: '16px', accentColor: '#0ea5e9', flexShrink: 0 }}
                                        title={includeRoomChargeInDiscount ? "Discount applied to Room Charge" : "Discount excluded from Room Charge"}
                                      />
                                    )}
                                    <div style={{ flex: 1, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                       <span style={{ color: 'var(--text-muted)', fontSize: '12px', fontWeight: 800 }}>ROOM CHARGE ({room.booking_days}D)</span>
                                       <span style={{ color: '#f43f5e', fontWeight: 900 }}>₹{room.total_cost}</span>
                                    </div>
                                 </div>
                                 {orderItems.map(item => (
                                    <div key={item.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '16px', backgroundColor: 'var(--bg-card)', borderRadius: '16px', gap: '12px' }}>
                                       {hasDiscountValue && (
                                         <input 
                                           type="checkbox"
                                           checked={!uncheckedDiscountItemIds.has(item.id)}
                                           onChange={(e) => {
                                             const checked = e.target.checked;
                                             setUncheckedDiscountItemIds(prev => {
                                               const next = new Set(prev);
                                               if (checked) {
                                                 next.delete(item.id);
                                               } else {
                                                 next.add(item.id);
                                               }
                                               return next;
                                             });
                                           }}
                                           style={{ cursor: 'pointer', width: '16px', height: '16px', accentColor: '#0ea5e9', flexShrink: 0 }}
                                           title={!uncheckedDiscountItemIds.has(item.id) ? "Discount applied to this item" : "Discount excluded from this item"}
                                         />
                                       )}
                                       <div style={{ flex: 1, minWidth: 0 }}>
                                         <div style={{color: 'var(--text-primary)', fontWeight: 900 }}>{getLocalizedItemName(item, resolvedMenuLang, allItems)}</div>
                                         {editingPriceId === item.id ? (
                                           <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '4px' }}>
                                              <span style={{ color: '#10b981', fontSize: '13px' }}>₹</span>
                                              <input 
                                                type="number" 
                                                autoFocus
                                                value={editPriceValue} 
                                                onChange={e => setEditPriceValue(e.target.value)}
                                                onBlur={() => savePriceChange(item.id, item.menu_item_id)}
                                                onKeyDown={e => e.key === 'Enter' && savePriceChange(item.id, item.menu_item_id)}
                                                style={{ width: '85px', backgroundColor: 'var(--bg-base)', border: '1px solid #10b981', color: '#10b981', borderRadius: '6px', padding: '4px 6px', fontSize: '13px', outline: 'none', fontWeight: 800 }}
                                              />
                                              <span style={{ color: 'var(--text-muted)', fontSize: '11px' }}>/ unit</span>
                                           </div>
                                         ) : (
                                           <div 
                                             onClick={() => { setEditingPriceId(item.id); setEditPriceValue(Math.round(item.price)); }}
                                             style={{ color: '#10b981', fontSize: '13px', cursor: 'pointer', display: 'inline-block', borderBottom: '1px dashed rgba(16,185,129,0.4)', paddingBottom: '2px', marginTop: '4px' }}
                                             title="Edit Unit Price (Updates Master Menu)"
                                           >
                                              ₹{Math.round(item.price * item.quantity)} {item.quantity > 1 && <span style={{ color: 'var(--text-muted)', fontSize: '11px', marginLeft: '6px' }}>(₹{Math.round(item.price)} each)</span>}
                                           </div>
                                         )}
                                       </div>
                                       <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                                          <button 
                                            onClick={() => item.id && updateQuantity(item.id, -1)} 
                                            disabled={!item.id}
                                            style={{cursor: !item.id ? 'not-allowed' : 'pointer', opacity: !item.id ? 0.3 : 1, border: 'none', width: '32px', height: '32px', borderRadius: '50%', backgroundColor: 'var(--bg-border)', color: 'var(--text-primary)' }}
                                          >
                                            <Minus size={14} />
                                          </button>
                                          <span style={{color: 'var(--text-primary)', fontWeight: 1000 }}>{item.quantity}</span>
                                          <button 
                                            onClick={() => item.id && updateQuantity(item.id, 1)} 
                                            disabled={!item.id}
                                            style={{cursor: !item.id ? 'not-allowed' : 'pointer', opacity: !item.id ? 0.3 : 1, border: 'none', width: '32px', height: '32px', borderRadius: '50%', backgroundColor: 'var(--bg-border)', color: 'var(--text-primary)' }}
                                          >
                                            <Plus size={14} />
                                          </button>
                                       </div>
                                    </div>
                                 ))}
                               </>
                            );
                         })()}
                      </div>

                   <div style={{ padding: '20px 24px', backgroundColor: 'var(--bg-card)', borderTop: '1px solid var(--bg-border)' }}>
                      <div style={{ marginBottom: '16px' }}>
                         <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-secondary)', fontSize: '11px', fontWeight: 900, marginBottom: '8px' }}>
                            <span>DISCOUNT (%)</span>
                            <input 
                              type="number" 
                              min="0"
                              max="100"
                              value={discount} 
                              placeholder="0"
                              onFocus={e => e.target.select()} 
                              onChange={e => {
                                const val = e.target.value;
                                if (val === '') setDiscount('');
                                else {
                                  const num = Math.max(0, Math.min(100, Number(val)));
                                  setDiscount(isNaN(num) ? '' : String(num));
                                }
                              }} 
                              style={{width: '50px', background: 'none', border: 'none', borderBottom: '2px solid #0ea5e9', color: 'var(--text-primary)', textAlign: 'center', fontWeight: 900, outline: 'none' }} 
                            />
                         </div>
                         <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center', color: 'var(--text-primary)' }}>
                            <span style={{ fontSize: '22px', fontWeight: 1000 }}>Total Due</span>
                            <span style={{ color: '#10b981', fontSize: '22px', fontWeight: 1000 }}>₹{(() => {
                              const discVal = parseFloat(discount) || 0;
                              const hasDiscountValue = discount !== '' && discount !== null && discount !== undefined && discVal > 0;
                              const foodSubtotal = orderItems.reduce((acc, i) => acc + (i.price * i.quantity), 0);
                              const roomCharge = parseFloat(room.total_cost || 0);
                              const subtotalVal = foodSubtotal + roomCharge;
                              const gstRate = parseFloat(user?.gst_percentage || 0);
                              const cgstRate = parseFloat(user?.cgst_percentage || 0);
                              const sgstRate = parseFloat(user?.sgst_percentage || 0);
                              const gstAmt = (subtotalVal * gstRate) / 100;
                              const cgstAmt = (subtotalVal * cgstRate) / 100;
                              const sgstAmt = (subtotalVal * sgstRate) / 100;
                              const preDiscount = subtotalVal + gstAmt + cgstAmt + sgstAmt;

                              let discountAmount = 0;
                              if (hasDiscountValue && discVal > 0) {
                                const selectedFoodSubtotal = orderItems.reduce((acc, i) => (!uncheckedDiscountItemIds.has(i.id) ? acc + (i.price * i.quantity) : acc), 0);
                                const selectedSubtotal = selectedFoodSubtotal + (includeRoomChargeInDiscount ? roomCharge : 0);
                                discountAmount = selectedSubtotal * (1 + (gstRate + cgstRate + sgstRate) / 100) * (discVal / 100);
                              }

                              const unrounded = Math.max(0, preDiscount - discountAmount);
                              const grandTotal = Math.ceil(unrounded);
                              return grandTotal.toFixed(2);
                            })()}</span>
                         </div>
                      </div>
                      <div style={{ marginBottom: '16px' }}>
                        <input 
                          type="text" 
                          value={kitchenNotes} 
                          onChange={e => setKitchenNotes(e.target.value)}
                          placeholder="Add notes for kitchen (e.g. less spicy)..." 
                          style={{width: '100%', padding: '12px 16px', borderRadius: '12px', backgroundColor: 'var(--bg-border)', border: '1px solid #334155', color: 'var(--text-primary)', fontWeight: 600, outline: 'none', fontSize: '13px' }} 
                        />
                      </div>
                       {user?.role === 'waiter' ? (
                          <button 
                             disabled={orderItems.length === 0} 
                             onClick={sendToKitchen} 
                             style={{ width: '100%', padding: '16px', borderRadius: '16px', backgroundColor: '#f59e0b', color: 'white', border: 'none', fontWeight: 1000, fontSize: '15px', cursor: 'pointer', opacity: orderItems.length === 0 ? 0.3 : 1 }}
                          >
                             PRINT KOT
                          </button>
                       ) : (
                          <button onClick={generateBill} style={{ width: '100%', padding: '16px', borderRadius: '16px', backgroundColor: '#0ea5e9', color: 'white', border: 'none', fontWeight: 1000, fontSize: '15px', cursor: 'pointer' }}>SETTLE ROOM BILL</button>
                       )}
                   </div>
                </div>
             )}
          </div>
        </div>
      </div>

      {showBill && billData && (
        <div className="bill-modal-overlay" style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(0,0,0,0.95)', zIndex: 2000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '40px' }}>
             <div className="bill-container" style={{ width: '100%', maxWidth: '850px', height: '90vh', maxHeight: '90vh', minHeight: 0, backgroundColor: 'var(--bg-card)', borderRadius: '32px', overflow: 'hidden', display: 'flex', flexDirection: 'column', boxShadow: '0 50px 100px -20px rgba(0,0,0,0.5)', border: '1px solid var(--border-rgba-05)', position: 'relative' }}>
               <div className="bill-topbar" style={{ padding: '12px 20px', borderBottom: '1px solid var(--border-rgba-05)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', backgroundColor: 'var(--bg-card)', flexShrink: 0, zIndex: 20 }}>
                 <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                   <Receipt size={16} color="#0ea5e9" style={{ flexShrink: 0 }} />
                   <h3 style={{ fontSize: '15px', fontWeight: 900, color: 'var(--text-primary)', margin: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>Settle Transaction</h3>
                 </div>
                 {!billData?.is_paid && !isSuccess && (
                   <button
                     type="button"
                     onClick={rollbackBill}
                     style={{ padding: '6px 14px', borderRadius: '16px', backgroundColor: 'var(--border-rgba-05)', border: '1px solid var(--bg-border)', color: 'var(--text-primary)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', fontSize: '12px', fontWeight: 800, letterSpacing: '0.02em', flexShrink: 0 }}
                   >
                     Back
                   </button>
                 )}
               </div>
               <div className="bill-body" style={{ flex: 1, minHeight: 0, display: 'flex', overflow: 'hidden', position: 'relative' }}>
                <div 
                  ref={receiptScrollRef}
                  onScroll={checkReceiptScroll}
                  className="bill-preview-scroll"
                  style={{ flex: 1, height: '100%', minHeight: 0, padding: '28px 36px', borderRight: '1px solid var(--bg-border)', backgroundColor: billData?.is_paid ? '#10b981' : 'var(--bg-card)', overflowY: 'auto', position: 'relative', transition: 'all 0.6s', WebkitOverflowScrolling: 'touch' }}
                >
                 {isSuccess && (
                    <div style={{ position: 'absolute', inset: 0, backgroundColor: '#10b981', zIndex: 100, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', animation: 'fadeIn 0.3s ease-out' }}>
                       <div style={{width: '120px', height: '120px', borderRadius: '50%', backgroundColor: '#ffffff', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#10b981', marginBottom: '24px', boxShadow: '0 20px 40px rgba(0,0,0,0.1)', animation: 'scaleIn 0.5s cubic-bezier(0.34, 1.56, 0.64, 1)' }}>
                          <CheckCircle size={80} strokeWidth={3} />
                       </div>
                       <h2 style={{fontSize: '32px', fontWeight: 1000, color: '#ffffff', margin: 0 }}>Transaction Complete</h2>
                       <p style={{ fontSize: '16px', color: 'rgba(255,255,255,0.9)', marginTop: '8px', fontWeight: 800 }}>Redirecting...</p>
                    </div>
                 )}
                 {!!billData?.is_paid && !isSuccess && (
                    <div style={{ position: 'absolute', top: '10%', left: '50%', transform: 'translateX(-50%)', zIndex: 10 }}>
                       <div style={{backgroundColor: '#ffffff', padding: '24px', borderRadius: '50%', boxShadow: '0 20px 40px rgba(0,0,0,0.2)' }}><CheckCircle size={100} color="#10b981" /></div>
                    </div>
                 )}
                 <div style={{ textAlign: 'center', marginBottom: '24px', opacity: billData?.is_paid ? 0.3 : 1 }}>
                    <h1 style={{ margin: 0, fontWeight: 950, fontSize: '28px', color: billData?.is_paid ? '#ffffff' : 'var(--text-primary)' }}>{(user?.hotel_name || 'BESTBILL').toUpperCase()}</h1>
                    <div style={{ color: billData?.is_paid ? 'rgba(255,255,255,0.8)' : 'var(--text-secondary)', fontWeight: 800, fontSize: '14px', marginTop: '4px' }}>{user?.hotel_location}</div>
                 </div>
                 
                 <div style={{ borderTop: billData?.is_paid ? '2px dashed rgba(255,255,255,0.35)' : '2px dashed var(--bg-border)', borderBottom: billData?.is_paid ? '2px dashed rgba(255,255,255,0.35)' : '2px dashed var(--bg-border)', padding: '16px 0', marginBottom: '24px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '14px', fontWeight: 900, color: billData?.is_paid ? '#ffffff' : 'var(--text-primary)' }}>
                       <span>ROOM NO: {room?.room_number}</span>
                       <span>BILL NO: #{billData?.bill_number || billData?.id}</span>
                    </div>
                    <div style={{ fontSize: '13px', color: billData?.is_paid ? 'rgba(255,255,255,0.75)' : 'var(--text-muted)', fontWeight: 800 }}>GUEST: {room?.guest_name?.toUpperCase()}</div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', color: billData?.is_paid ? 'rgba(255,255,255,0.75)' : 'var(--text-secondary)', fontWeight: 800, marginTop: '4px' }}>
                       <span>CHECK-IN: {room?.check_in_date ? formatDateDDMMYYYY(room.check_in_date, '') : ''}</span>
                       <span>CHECK-OUT: {room?.check_in_date ? formatDateDDMMYYYY(new Date(new Date(room.check_in_date).getTime() + (room.booking_days || 1) * 86400000), '') : ''}</span>
                    </div>
                 </div>

                 <div style={{ marginBottom: '24px' }}>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 80px 100px', borderBottom: billData?.is_paid ? '1px dashed rgba(255,255,255,0.3)' : '1px dashed var(--bg-border)', paddingBottom: '8px', marginBottom: '12px', fontSize: '12px', fontWeight: 900, color: billData?.is_paid ? 'rgba(255,255,255,0.8)' : 'var(--text-muted)' }}>
                       <span>Service / Item</span><span style={{ textAlign: 'right' }}>Qty</span><span style={{ textAlign: 'right' }}>Total</span>
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 80px 100px', fontSize: '15px', fontWeight: 800, marginBottom: '8px', color: billData?.is_paid ? '#ffffff' : 'var(--text-primary)' }}>
                       <span>Room Charge ({room?.booking_days} Days)</span><span style={{ textAlign: 'right' }}>1</span><span style={{ textAlign: 'right' }}>₹{billData?.room_charge}</span>
                    </div>
                    {(billData?.items || []).map((i, idx) => (
                       <div key={idx} style={{ display: 'grid', gridTemplateColumns: '1fr 80px 100px', fontSize: '15px', fontWeight: 800, marginBottom: '8px', color: billData?.is_paid ? '#ffffff' : 'var(--text-primary)' }}>
                          <span>{i?.name}</span><span style={{ textAlign: 'right' }}>{i?.quantity}</span><span style={{ textAlign: 'right' }}>₹{(i?.price * i?.quantity).toFixed(2)}</span>
                       </div>
                    ))}
                 </div>

                 <div style={{ borderTop: billData?.is_paid ? '1px dashed rgba(255,255,255,0.3)' : '1px dashed var(--bg-border)', paddingTop: '16px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '15px', fontWeight: 800, color: billData?.is_paid ? 'rgba(255,255,255,0.9)' : 'var(--text-secondary)' }}>
                        <span>Subtotal</span>
                        <span>₹{parseFloat(billData?.subtotal || 0).toFixed(2)}</span>
                    </div>
                    {parseFloat(billData?.gst || 0) > 0 && (
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '15px', fontWeight: 800, color: billData?.is_paid ? 'rgba(255,255,255,0.9)' : 'var(--text-secondary)' }}>
                            <span>GST {billData?.gst_percentage ? `(${billData.gst_percentage}%)` : ''}</span>
                            <span>₹{parseFloat(billData?.gst || 0).toFixed(2)}</span>
                        </div>
                    )}
                    {parseFloat(billData?.cgst || 0) > 0 && (
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '15px', fontWeight: 800, color: billData?.is_paid ? 'rgba(255,255,255,0.9)' : 'var(--text-secondary)' }}>
                            <span>CGST {billData?.cgst_percentage ? `(${billData.cgst_percentage}%)` : ''}</span>
                            <span>₹{parseFloat(billData?.cgst || 0).toFixed(2)}</span>
                        </div>
                    )}
                    {parseFloat(billData?.sgst || 0) > 0 && (
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '15px', fontWeight: 800, color: billData?.is_paid ? 'rgba(255,255,255,0.9)' : 'var(--text-secondary)' }}>
                            <span>SGST {billData?.sgst_percentage ? `(${billData.sgst_percentage}%)` : ''}</span>
                            <span>₹{parseFloat(billData?.sgst || 0).toFixed(2)}</span>
                        </div>
                    )}
                    {parseFloat(billData?.discount_amount || 0) > 0 && (
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '15px', fontWeight: 800, color: '#ef4444' }}>
                            <span>DISCOUNT {billData?.discount_percentage ? `(${billData.discount_percentage}%)` : ''}</span>
                            <span>-₹{parseFloat(billData?.discount_amount || 0).toFixed(2)}</span>
                        </div>
                    )}
                    {parseFloat(billData?.round_off || 0) > 0 && (
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '15px', fontWeight: 800, color: '#0284c7' }}>
                            <span>ROUND OFF</span>
                            <span>+₹{parseFloat(billData?.round_off || 0).toFixed(2)}</span>
                        </div>
                    )}
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '42px', fontWeight: 1000, color: billData?.is_paid ? '#ffffff' : '#10b981', borderTop: billData?.is_paid ? '4px double rgba(255,255,255,0.4)' : '4px double var(--bg-border)', marginTop: '12px', paddingTop: '12px' }}>
                        <span>TOTAL</span>
                        <span>₹{parseFloat(billData?.final_amount || 0).toFixed(2)}</span>
                    </div>
                 </div>

                 {!billData?.is_paid && (
                   <div 
                     onClick={() => {
                       const btn = document.querySelector('.btn-modify-invoice');
                       if (btn) btn.scrollIntoView({ behavior: 'smooth' });
                     }}
                     style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)', margin: '20px 0 10px 0', cursor: 'pointer', opacity: canScrollReceiptDown ? 0 : 0.85, transition: 'opacity 0.2s' }}
                     title="Scroll down to Modify Invoice"
                   >
                     <ChevronsDown size={28} style={{ animation: 'bounce 1.5s infinite' }} />
                   </div>
                 )}

                 {!billData?.is_paid && (
                   <button onClick={rollbackBill} className="btn-modify-invoice" style={{ width: '100%', marginTop: '16px', padding: '14px', borderRadius: '14px', border: '1px solid var(--bg-border)', backgroundColor: 'var(--bg-base)', color: 'var(--text-primary)', fontWeight: 800, cursor: 'pointer', boxShadow: '0 2px 8px rgba(0, 0, 0, 0.08)', transition: 'background-color 0.2s' }}>MODIFY INVOICE</button>
                 )}
              </div>

              {/* Floating Bouncing Down Arrow when more items are below */}
              {!billData?.is_paid && canScrollReceiptDown && (
                <button
                  type="button"
                  onClick={scrollToReceiptBottom}
                  style={{
                    position: 'absolute',
                    bottom: '16px',
                    left: 'calc((100% - 380px) / 2)',
                    transform: 'translateX(-50%)',
                    zIndex: 100,
                    backgroundColor: 'var(--bg-card)',
                    border: '1px solid rgba(56, 189, 248, 0.45)',
                    borderRadius: '50%',
                    width: '44px',
                    height: '44px',
                    padding: 0,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'pointer',
                    boxShadow: '0 6px 18px rgba(0, 0, 0, 0.45)',
                    color: '#38bdf8',
                    backdropFilter: 'blur(6px)',
                    outline: 'none'
                  }}
                  title="Scroll down to Modify Invoice"
                >
                  <ChevronsDown size={24} style={{ animation: 'bounce 1.2s infinite' }} />
                </button>
              )}
              <div style={{ width: '380px', height: '100%', minHeight: 0, padding: '32px', backgroundColor: 'var(--bg-base)', display: 'flex', flexDirection: 'column', gap: '20px', overflowY: 'auto' }}>
                 <div style={{ textAlign: 'center', backgroundColor: 'var(--bg-card)', padding: '24px', borderRadius: '32px', border: '1px solid var(--bg-border)' }}>
                    <div style={{ backgroundColor: 'white', padding: '16px', borderRadius: '20px', display: 'inline-block', marginBottom: '16px' }}>
                      <QRCodeCanvas id="upi-qr-canvas" value={upiLink} size={180} />
                    </div>
                    {!billData?.is_paid && (
                       <div style={{ display: 'flex', gap: '12px', marginTop: '12px' }}>
                         <button 
                           type="button"
                           onClick={() => setSelectedPaymentMethod('cash')} 
                           style={{ 
                             flex: 1, 
                             padding: '14px 8px', 
                             backgroundColor: selectedPaymentMethod === 'cash' ? '#10b981' : 'var(--bg-base)', 
                             color: selectedPaymentMethod === 'cash' ? 'white' : 'var(--text-primary)', 
                             border: selectedPaymentMethod === 'cash' ? 'none' : '1px solid var(--bg-border)', 
                             borderRadius: '16px', 
                             fontWeight: 900, 
                             cursor: 'pointer', 
                             fontSize: '12px', 
                             textTransform: 'uppercase', 
                             letterSpacing: '0.05em', 
                             boxShadow: selectedPaymentMethod === 'cash' ? '0 4px 12px rgba(16, 185, 129, 0.2)' : 'none',
                             transition: 'all 0.2s'
                           }}
                         >
                           Cash Payment
                         </button>
                         <button 
                           type="button"
                           onClick={() => setSelectedPaymentMethod('upi')} 
                           style={{ 
                             flex: 1, 
                             padding: '14px 8px', 
                             backgroundColor: selectedPaymentMethod === 'upi' ? '#0ea5e9' : 'var(--bg-base)', 
                             color: selectedPaymentMethod === 'upi' ? 'white' : 'var(--text-primary)', 
                             border: selectedPaymentMethod === 'upi' ? 'none' : '1px solid var(--bg-border)', 
                             borderRadius: '16px', 
                             fontWeight: 900, 
                             cursor: 'pointer', 
                             fontSize: '12px', 
                             textTransform: 'uppercase', 
                             letterSpacing: '0.05em', 
                             boxShadow: selectedPaymentMethod === 'upi' ? '0 4px 12px rgba(14, 165, 233, 0.2)' : 'none',
                             transition: 'all 0.2s'
                           }}
                         >
                           Online Payment
                         </button>
                       </div>
                    )}
                 </div>
                 {user?.whatsAppBillingEnabled && (
                   <div style={{ backgroundColor: 'var(--bg-card)', padding: '16px 20px', borderRadius: '20px', display: 'flex', alignItems: 'center', gap: '12px', border: '1px solid var(--bg-border)' }}>
                      <Phone size={18} style={{ color: 'var(--text-muted)' }} />
                      <input 
                        value={customerPhone} 
                        onChange={e => setCustomerPhone(e.target.value)} 
                        style={{ border: 'none', outline: 'none', fontWeight: 800, fontSize: '15px', width: '100%', background: 'transparent', color: 'var(--text-primary)' }} 
                        placeholder="Guest Phone Number" 
                      />
                   </div>
                 )}
                 <div style={{ display: 'flex', gap: '12px' }}>
                    <button onClick={printBill} style={{ flex: 1, padding: '16px', borderRadius: '16px', backgroundColor: '#3b82f6', color: 'white', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', fontWeight: '800', fontSize: '14px', boxShadow: '0 4px 12px rgba(59, 130, 246, 0.2)' }}>
                       <Printer size={18} /> {!billData?.is_paid ? 'Print' : 'Re-Print'}
                    </button>
                    {user?.whatsAppBillingEnabled && (
                      <button onClick={shareViaWhatsApp} style={{ flex: 1, padding: '16px', borderRadius: '16px', backgroundColor: '#22c55e', color: 'white', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', fontWeight: '800', fontSize: '14px', boxShadow: '0 4px 12px rgba(34, 197, 94, 0.2)' }}>
                         <MessageCircle size={18} /> WhatsApp
                      </button>
                    )}
                 </div>
              </div>
             </div>
           </div>
        </div>
      )}
    </div>
  );
};

export default RoomOrderModal;
