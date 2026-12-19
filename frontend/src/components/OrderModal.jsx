import { useState, useEffect, useMemo, useRef } from 'react';
import api from '../services/api';
import { toast } from 'react-hot-toast';
import { X, Plus, Minus, Receipt, Send, MessageSquare, MessageCircle, Utensils, Trash2, ChevronRight, ChevronDown, ChevronsDown, IndianRupee, Clock, Check, CheckCircle, Phone, ArrowLeft, RefreshCcw, Wallet, Printer, Search, Edit2, Pin, FileText } from 'lucide-react';
import { QRCodeCanvas } from 'qrcode.react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { getMenuLanguage, getLocalizedItemName } from '../utils/languageHelpers';
import SwapModal from './SwapModal';
import { formatDateTimeDDMMYYYY } from '../utils/dateFormat';

const categoryMarathiMap = {
  "SIDE BY SIDE": "साइड बाय साइड",
  "CHINESE SOUP VEG": "व्हेज चायनीज सूप",
  "CHINESE SOUP NON-VEG": "नॉन-व्हेज चायनीज सूप",
  "CHINESE STARTER VEG": "व्हेज चायनीज स्टार्टर",
  "CHINESE RICE / NOODLES NON-VEG": "नॉन-व्हेज चायनीज राईस / नूडल्स",
  "CHINESE RICE / VEG NOODLES": "व्हेज चायनीज राईस / नूडल्स",
  "TANDOORI KHAS NON-VEG": "नॉन-व्हेज तंदूरी खास",
  "MUTTON MATKA": "मटण मटका",
  "MUTTON HANDI": "मटण हांडी",
  "CHICKEN MATKA": "चिकन मटका",
  "CHICKEN HANDI": "चिकन हांडी",
  "SPECIAL FISH FRY": "स्पेशल फिश फ्राय",
  "INDIAN VEG MAIN COURSE": "व्हेज मेन कोर्स",
  "EXTRA": "एक्सट्रा",
  "VEG MAIN COURSE": "व्हेज मेन कोर्स",
  "INDIAN BREADS": "इंडियन ब्रेड्स",
  "ICE CREAM SINGLE / DOUBLE SCOOP": "आईस्क्रीम सिंगल / डबल स्कूप"
};

const translateCategory = (name) => {
  if (!name) return '';
  return categoryMarathiMap[name.toUpperCase()] || name;
};
const OrderModal = ({ table, onClose, initialMenu, allTables: passedTables, floors: passedFloors }) => {
  const { user } = useAuth();
  const { language, menuLanguage, t } = useLanguage();
  const resolvedMenuLang = getMenuLanguage(user, menuLanguage);
  const isMenuMarathi = resolvedMenuLang === 'mr';
  const targetMenuNumber = user?.multipleMenuEnabled ? (table?.menu_number || 1) : 1;
  const [categories, setCategories] = useState((!user?.multipleMenuEnabled && initialMenu?.categories) || []);
  const [allItems, setAllItems] = useState([]);
  const [items, setItems] = useState([]);
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [kitchenNotes, setKitchenNotes] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [orderItems, setOrderItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showBill, setShowBill] = useState(false);
  const [billData, setBillData] = useState(null);
  const [customerPhone, setCustomerPhone] = useState('');
  const [selectedPaymentMethod, setSelectedPaymentMethod] = useState('cash');
  const [partialCashAmount, setPartialCashAmount] = useState('');
  const [partialOnlineAmount, setPartialOnlineAmount] = useState('');
  const [selectedDeliveryPartner, setSelectedDeliveryPartner] = useState('');
  const [discount, setDiscount] = useState('');
  const [discountType, setDiscountType] = useState('percentage');
  const [uncheckedDiscountItemIds, setUncheckedDiscountItemIds] = useState(new Set());
  const [isSwapModalOpen, setSwapModalOpen] = useState(false);
  const [allTables, setAllTables] = useState(passedTables || []);
  const [searchQuery, setSearchQuery] = useState('');
  const [suggestions, setSuggestions] = useState([]);
  const [selectedSuggestionIndex, setSelectedSuggestionIndex] = useState(0);
  const searchInputRef = useRef(null);
  const suggestionRefs = useRef([]);
  const [syncingItems, setSyncingItems] = useState(new Set());
  const [editingPriceId, setEditingPriceId] = useState(null);
  const [editPriceValue, setEditPriceValue] = useState('');
  const savingPriceRef = useRef(false);
  const [isSuccess, setIsSuccess] = useState(false);
  const [partyType, setPartyType] = useState('customer'); // 'customer' or 'vendor'
  const [customerName, setCustomerName] = useState('');
  const [selectedVendorId, setSelectedVendorId] = useState('');
  const [vendors, setVendors] = useState([]);
  const [savedCustomers, setSavedCustomers] = useState([]);
  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [isSavedCustomerOpen, setIsSavedCustomerOpen] = useState(false);
  const [savedCustomerSearch, setSavedCustomerSearch] = useState('');
  const savedCustomerDropdownRef = useRef(null);
  const savedCustomerSearchRef = useRef(null);

  const filteredSavedCustomers = useMemo(() => {
    const q = savedCustomerSearch.trim().toLowerCase();
    if (!q) return savedCustomers;
    return savedCustomers.filter(c =>
      String(c.customer_name || '').toLowerCase().includes(q) ||
      String(c.customer_phone || '').toLowerCase().includes(q)
    );
  }, [savedCustomers, savedCustomerSearch]);

  useEffect(() => {
    if (!isSavedCustomerOpen) return;
    const handleOutsideClick = (e) => {
      if (savedCustomerDropdownRef.current && !savedCustomerDropdownRef.current.contains(e.target)) {
        setIsSavedCustomerOpen(false);
      }
    };
    const handleEsc = (e) => {
      if (e.key === 'Escape') setIsSavedCustomerOpen(false);
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleEsc);
    const focusTimer = setTimeout(() => savedCustomerSearchRef.current?.focus(), 30);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleEsc);
      clearTimeout(focusTimer);
    };
  }, [isSavedCustomerOpen]);
  const [cancelOrdersEnabled, setCancelOrdersEnabled] = useState(false);
  const [showCancelConfirmModal, setShowCancelConfirmModal] = useState(false);
  const receiptScrollRef = useRef(null);
  const [canScrollReceiptDown, setCanScrollReceiptDown] = useState(false);

  const checkReceiptScroll = () => {
    if (receiptScrollRef.current) {
      const { scrollTop, scrollHeight, clientHeight } = receiptScrollRef.current;
      const canScroll = scrollHeight > clientHeight && (scrollHeight - scrollTop - clientHeight > 15);
      setCanScrollReceiptDown(canScroll);
    }
  };

  const scrollToReceiptBottom = () => {
    if (receiptScrollRef.current) {
      receiptScrollRef.current.scrollTo({ top: receiptScrollRef.current.scrollHeight, behavior: 'smooth' });
    }
  };

  useEffect(() => {
    if (showBill && billData) {
      const t1 = setTimeout(checkReceiptScroll, 50);
      const t2 = setTimeout(checkReceiptScroll, 200);
      const t3 = setTimeout(checkReceiptScroll, 500);
      window.addEventListener('resize', checkReceiptScroll);
      return () => {
        clearTimeout(t1);
        clearTimeout(t2);
        clearTimeout(t3);
        window.removeEventListener('resize', checkReceiptScroll);
      };
    }
  }, [showBill, billData]);
  const [settleWithoutPrintEnabled, setSettleWithoutPrintEnabled] = useState(() => {
    return typeof window !== 'undefined' && localStorage.getItem('cfg_settle_without_print') === 'true';
  });
  const [customDeliveryPartners, setCustomDeliveryPartners] = useState(() => {
    try {
      const saved = localStorage.getItem('cfg_custom_delivery_partners');
      return saved ? JSON.parse(saved) : ['Zomato', 'Swiggy'];
    } catch (e) {
      return ['Zomato', 'Swiggy'];
    }
  });
  const [showAddPartnerInput, setShowAddPartnerInput] = useState(false);
  const [newPartnerName, setNewPartnerName] = useState('');
  const [partnerToDelete, setPartnerToDelete] = useState(null);
  const [partnerToRename, setPartnerToRename] = useState(null);
  const [renameValue, setRenameValue] = useState('');
  const [editingNoteItemId, setEditingNoteItemId] = useState(null);
  const [itemNoteInput, setItemNoteInput] = useState('');
  const [currentFilteredItems, setCurrentFilteredItems] = useState([]);

  const handleSaveItemNote = async (itemId, notes) => {
    const trimmedNotes = String(notes || '').trim();
    setOrderItems(prev => prev.map(i => (i.id === itemId || i.tempId === itemId || i.menu_item_id === itemId) ? { ...i, notes: trimmedNotes } : i));
    setEditingNoteItemId(null);
    if (itemId) {
      try {
        await api.put(`/tables/${table.id}/order/items/${itemId}/notes`, { notes: trimmedNotes });
        toast.success(trimmedNotes ? 'Note saved for item' : 'Note cleared');
      } catch (err) {
        console.error('Failed to update item note:', err);
      }
    }
  };

  const orderCalculations = useMemo(() => {
    const hasDiscountValue = discount !== '' && discount !== null && discount !== undefined;
    const totalSubtotal = orderItems.reduce((acc, i) => acc + (Number(i.price || 0) * Number(i.quantity || 1)), 0);
    const gstRate = parseFloat(user?.gst_percentage || 0);
    const cgstRate = parseFloat(user?.cgst_percentage || 0);
    const sgstRate = parseFloat(user?.sgst_percentage || 0);
    const gstAmount = Number(((totalSubtotal * gstRate) / 100).toFixed(2));
    const cgstAmount = Number(((totalSubtotal * cgstRate) / 100).toFixed(2));
    const sgstAmount = Number(((totalSubtotal * sgstRate) / 100).toFixed(2));
    const preDiscountTotal = totalSubtotal + gstAmount + cgstAmount + sgstAmount;

    const selectedSubtotal = orderItems.reduce((acc, i) => {
      const idStr = String(i.id !== undefined && i.id !== null ? i.id : (i.menu_item_id || ''));
      const isExcluded = idStr && uncheckedDiscountItemIds.has(idStr);
      return !isExcluded ? acc + (Number(i.price || 0) * Number(i.quantity || 1)) : acc;
    }, 0);
    const selectedTaxFactor = 1 + (gstRate + cgstRate + sgstRate) / 100;
    const maxApplicableTotal = selectedSubtotal * selectedTaxFactor;

    let discountAmount = 0;
    let discountPct = 0;
    if (hasDiscountValue) {
      if (discountType === 'amount') {
        const rawAmt = Math.max(0, parseFloat(discount) || 0);
        discountAmount = Math.min(maxApplicableTotal, rawAmt);
        discountPct = maxApplicableTotal > 0 ? Number(((discountAmount / maxApplicableTotal) * 100).toFixed(2)) : 0;
      } else {
        discountPct = Math.max(0, Math.min(100, parseFloat(discount) || 0));
        discountAmount = Number((maxApplicableTotal * (discountPct / 100)).toFixed(2));
      }
    }

    const unroundedTotal = Math.max(0, Number((preDiscountTotal - discountAmount).toFixed(2)));
    const grandTotal = Math.ceil(unroundedTotal);
    let roundOff = Number((grandTotal - unroundedTotal).toFixed(2));
    if (roundOff < 0.001 || roundOff >= 1) {
      roundOff = 0;
    }

    return {
      subtotal: totalSubtotal,
      gstRate,
      cgstRate,
      sgstRate,
      gstAmount,
      cgstAmount,
      sgstAmount,
      discountType,
      discountPct,
      discountAmount,
      unroundedTotal,
      roundOff,
      grandTotal
    };
  }, [orderItems, discount, discountType, uncheckedDiscountItemIds, user?.gst_percentage, user?.cgst_percentage, user?.sgst_percentage]);

  const handleAddDeliveryPartner = (e) => {
    if (e && e.preventDefault) e.preventDefault();
    const name = newPartnerName.trim();
    if (!name) return;
    const updated = Array.from(new Set([...customDeliveryPartners, name]));
    setCustomDeliveryPartners(updated);
    localStorage.setItem('cfg_custom_delivery_partners', JSON.stringify(updated));
    setSelectedDeliveryPartner(name);
    setNewPartnerName('');
    setShowAddPartnerInput(false);
    toast.success(`Added ${name}`);
  };

  const handleRenamePartner = (oldName) => {
    setPartnerToRename(oldName);
    setRenameValue(oldName);
  };

  const handleDeletePartner = (partnerName) => {
    setPartnerToDelete(partnerName);
  };

  const isOnlineCounter = String(table?.table_number || table?.id || '').toLowerCase().includes('online');
  const isCancelEnabled = Boolean(user?.cancelOrdersEnabled || cancelOrdersEnabled);

  useEffect(() => {
    const fetchCancelStatus = async () => {
      try {
        const res = await api.get('/hotel/cancel-orders-status');
        setCancelOrdersEnabled(!!res.data?.cancelOrdersEnabled);
      } catch (err) {
        setCancelOrdersEnabled(false);
      }
    };
    fetchCancelStatus();
  }, []);

  const handleConfirmClearTable = async () => {
    try {
      await api.post(`/tables/${table.id}/clear-order`, { reason: 'Order Cancelled' });
      toast.success('Order cancelled successfully!');
      setShowCancelConfirmModal(false);
      onClose();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to cancel order');
    }
  };

  useEffect(() => {
    if (selectedPaymentMethod === 'credit') {
      const fetchCreditData = async () => {
        try {
          const [vendorRes, customerRes] = await Promise.all([
            api.get('/credit/vendors').catch(() => ({ data: [] })),
            api.get('/credit/customers').catch(() => ({ data: [] }))
          ]);
          setVendors(vendorRes.data || []);
          setSavedCustomers(customerRes.data || []);
        } catch (err) {
          toast.error('Failed to load credit options');
        }
      };
      fetchCreditData();
    }
  }, [selectedPaymentMethod]);


  const fetchAllMenu = async () => {
    try {
      const res = await api.get(`/menu/items?menu_number=${targetMenuNumber}`);
      setAllItems(res.data || []);
    } catch (err) {
      console.error(err);
    }
  };

  useEffect(() => {
    const fetchData = async () => {
      try {
        const needsOrderFetch = !!table.active_order_id;
        const needsStaticFetch = user?.multipleMenuEnabled || !initialMenu || !passedTables;

        const [catRes, orderRes, tablesRes] = await Promise.all([
          needsStaticFetch ? api.get(`/menu/categories?menu_number=${targetMenuNumber}`) : Promise.resolve({ data: initialMenu.categories }),
          needsOrderFetch ? api.get(`/tables/${table.id}/order`) : Promise.resolve({ data: { items: [] } }),
          (!passedTables) ? api.get('/tables') : Promise.resolve({ data: passedTables })
        ]);

        if (needsStaticFetch) {
            setCategories(catRes.data || []);
            setAllTables(tablesRes.data || []);
        } else {
            setAllTables(passedTables || []);
        }
        setOrderItems(orderRes.data.items || []);
        
        await fetchAllMenu();
        
        setLoading(false);
      } catch (err) {
        console.error('Modal Init Error:', err);
        toast.error('Initialization failed');
      }
    };
    fetchData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [table.id, table.menu_number]);

  const togglePinItem = async (e, item) => {
    e.stopPropagation();
    try {
      const res = await api.put(`/menu/items/${item.id}/pin`);
      const isPinned = Boolean(res.data.is_pinned);
      setAllItems(prev => prev.map(i => i.id === item.id ? { ...i, is_pinned: isPinned } : i));
      toast.success(isPinned ? `Pinned ${item.name} to top!` : `Unpinned ${item.name}`);
    } catch (err) {
      toast.error('Failed to update pin status');
    }
  };

  const addManualItem = async () => {
    try {
      const res = await api.post(`/tables/${table.id}/order/manual-item`, { name: 'OTHER', price: 0 });
      setOrderItems(res.data.items);
      toast.success('Added Manual Item ("OTHER")', { icon: '✨' });
    } catch (err) {
      toast.error('Failed to add manual item');
    }
  };

  const handleUpdateCustomItem = async (itemId, customName, customPrice) => {
    try {
      const res = await api.put(`/tables/${table.id}/order/items/${itemId}/custom`, {
        name: customName,
        price: customPrice
      });
      setOrderItems(res.data.items);
    } catch (err) {
      toast.error('Failed to update manual item');
    }
  };

  useEffect(() => {
    let filtered = [...allItems];
    filtered.sort((a, b) => {
      const numA = (a.item_number !== undefined && a.item_number !== null && a.item_number !== '') ? Number(a.item_number) : 999999;
      const numB = (b.item_number !== undefined && b.item_number !== null && b.item_number !== '') ? Number(b.item_number) : 999999;
      if (numA !== numB) return numA - numB;
      return String(a.name || '').localeCompare(String(b.name || ''));
    });

    if (selectedCategory && selectedCategory !== 'all') {
      filtered = filtered.filter(i => String(i.category_id) === String(selectedCategory));
    }
    if (searchQuery.trim().length > 0) {
      const trimmedQuery = searchQuery.trim().toLowerCase();
      const query = trimmedQuery.replace(/\s/g, '');
      filtered = filtered.filter(i => {
        // Number matching (Feature 2.D)
        if (i.item_number !== undefined && i.item_number !== null) {
          const itemNumStr = String(i.item_number);
          if (itemNumStr === trimmedQuery || itemNumStr.startsWith(trimmedQuery)) return true;
        }

        const name = i.name.toLowerCase();
        const marathiName = (i.marathi_name || '').toLowerCase();
        const categoryName = (i.category_name || '').toLowerCase();
        if (name.includes(trimmedQuery) || marathiName.includes(trimmedQuery) || categoryName.includes(trimmedQuery)) return true;
        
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
    setCurrentFilteredItems(filtered);
    setTotalPages(Math.ceil(filtered.length / 10) || 1);
    const startIndex = (currentPage - 1) * 10;
    setItems(filtered.slice(startIndex, startIndex + 10));
    
    if (searchQuery.trim().length > 0) {
      setSuggestions(filtered);
    } else {
      setSuggestions([]);
    }
  }, [allItems, currentPage, selectedCategory, searchQuery]);

  // Keep first search suggestion automatically highlighted whenever results change
  useEffect(() => {
    if (suggestions.length > 0) {
      setSelectedSuggestionIndex(0);
    } else {
      setSelectedSuggestionIndex(-1);
    }
  }, [suggestions]);

  const addToOrder = async (item) => {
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
      const res = await api.post(`/tables/${table.id}/order`, {
        menuItemId: item.id,
        quantity: 1
      });
      // Replace with official state from backend to ensure all IDs are perfect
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
      await api.put(`/tables/${table.id}/order/items/${itemId}`, { quantity: newQty });
      // We rely entirely on our optimistic state, no need to overwrite with API response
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
    setOrderItems(prev => prev.filter(i => i.id !== itemId));
    
    try {
      const res = await api.delete(`/tables/${table.id}/order/items/${itemId}`);
      if (res.data.order_deleted) {
         toast.success('Table Cleared', { icon: '✨' });
         onClose();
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
    if (savingPriceRef.current) return;
    const rawVal = String(editPriceValue ?? '').trim();
    const parsedPrice = parseFloat(rawVal);
    if (rawVal === '' || isNaN(parsedPrice) || parsedPrice < 0) {
      setEditingPriceId(null);
      return;
    }

    const currentOrderItem = orderItems.find(i => i.id === orderItemId);
    if (currentOrderItem && Math.abs(Number(currentOrderItem.price) - parsedPrice) < 0.0001) {
      setEditingPriceId(null);
      return;
    }

    savingPriceRef.current = true;
    try {
      // Find the full menu item across allItems or current page slice
      const originalItem =
        allItems.find(i => Number(i.id) === Number(menuItemId)) ||
        items.find(i => Number(i.id) === Number(menuItemId));

      if (originalItem && menuItemId) {
        await api.put(`/menu/items/${menuItemId}`, {
          ...originalItem,
          price: parsedPrice
        });

        if (currentOrderItem?.custom_price !== null && currentOrderItem?.custom_price !== undefined && orderItemId) {
          await api.put(`/tables/${table.id}/order/items/${orderItemId}/custom`, {
            price: parsedPrice
          });
        }

        setAllItems(prev => prev.map(i => Number(i.id) === Number(menuItemId) ? { ...i, price: parsedPrice } : i));
        setItems(prev => prev.map(i => Number(i.id) === Number(menuItemId) ? { ...i, price: parsedPrice } : i));
        setOrderItems(prev => prev.map(i =>
          (i.id === orderItemId || Number(i.menu_item_id) === Number(menuItemId))
            ? { ...i, price: parsedPrice, ...(i.custom_price != null ? { custom_price: parsedPrice } : {}) }
            : i
        ));
        toast.success('Price updated in master menu');
      } else if (orderItemId) {
        const res = await api.put(`/tables/${table.id}/order/items/${orderItemId}/custom`, {
          price: parsedPrice
        });
        if (res.data?.items) {
          setOrderItems(res.data.items);
        } else {
          setOrderItems(prev => prev.map(i => i.id === orderItemId ? { ...i, price: parsedPrice, custom_price: parsedPrice } : i));
        }
        toast.success('Item price updated');
      }
      setEditingPriceId(null);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to update price');
      setEditingPriceId(null);
    } finally {
      savingPriceRef.current = false;
    }
  };

  const validatePartialPayment = () => {
    if (selectedPaymentMethod !== 'partial') return true;
    const billTotal = parseFloat(billData?.final_amount || 0);
    const cash = parseFloat(partialCashAmount || 0);
    const online = parseFloat(partialOnlineAmount || 0);

    if (isNaN(cash) || isNaN(online)) {
      toast.error('Please enter valid numbers for Cash and Online amounts');
      return false;
    }
    if (cash < 0 || online < 0) {
      toast.error('Payment amounts cannot be negative');
      return false;
    }
    if (cash > billTotal || online > billTotal) {
      toast.error('Neither payment amount can exceed the total bill amount');
      return false;
    }
    if (cash === 0 && online === 0) {
      toast.error('At least one payment amount must be greater than zero');
      return false;
    }
    const sum = Math.round((cash + online) * 100) / 100;
    const roundedTotal = Math.round(billTotal * 100) / 100;
    if (Math.abs(sum - roundedTotal) > 0.01) {
      const diff = Math.round((roundedTotal - sum) * 100) / 100;
      if (diff > 0) {
        toast.error(`Total paid does not match bill total. ₹${diff.toFixed(2)} remaining`);
      } else {
        toast.error(`Total paid does not match bill total. ₹${Math.abs(diff).toFixed(2)} excess`);
      }
      return false;
    }
    return true;
  };

  const generateBill = async () => {
    try {
      const selectedItemIds = orderItems
        .filter(i => {
          const idStr = String(i.id !== undefined && i.id !== null ? i.id : (i.menu_item_id || ''));
          return !uncheckedDiscountItemIds.has(idStr);
        })
        .map(i => i.id !== undefined && i.id !== null ? i.id : i.menu_item_id);

      const res = await api.post(`/tables/${table.id}/bill`, { 
        discount_percentage: orderCalculations.discountPct,
        discount_type: discountType,
        discount_amount: orderCalculations.discountAmount,
        discount_value: discount,
        selected_discount_item_ids: selectedItemIds,
        notes: kitchenNotes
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

  const sendToKitchen = async () => {
    if (orderItems.length === 0) return toast.error('No items to send');
    const t = toast.loading('Sending KOT to kitchen...');
    try {
      const res = await api.post(`/tables/${table.id}/order/kot`, {
        waiter: user?.name || 'Waiter',
        notes: kitchenNotes
      });
      
      if (res.data && res.data.success === false) {
          toast.error(res.data.message || 'No new item added to cart', { id: t });
          return;
      }
      
      toast.success('KOT sent to kitchen successfully!', { id: t });
      
      if (table.table_number !== 'Parcel Counter') {
        onClose();
        // Force navigation to dashboard just in case the user feels they are not redirected
        if (window.location.hash !== '#/') {
            window.location.hash = '#/';
        }
      }
    } catch (err) {
      const errorMsg = err.response?.data?.message || 'Failed to print KOT';
      toast.error(errorMsg, { id: t });
    }
  };
  const printBill = async () => {
    if (!billData) return;
    if (selectedPaymentMethod === 'partial' && !validatePartialPayment()) return;
    try {
      const cashVal = selectedPaymentMethod === 'partial' ? parseFloat(partialCashAmount || 0) : undefined;
      const onlineVal = selectedPaymentMethod === 'partial' ? parseFloat(partialOnlineAmount || 0) : undefined;
      await api.post(`/bills/${billData.id}/print`, { 
        paymentMethod: selectedPaymentMethod,
        cash_amount: cashVal,
        online_amount: onlineVal
      });
      toast.success('Sent to printer successfully!');
      if (!billData.is_paid) {
        await confirmPayment(selectedPaymentMethod);
      }
    } catch (err) {
      console.error('Print and settle failed:', err);
      toast.error('Print failed');
    }
  };

  const rollbackBill = async () => {
    if (billData?.is_paid) return toast.error('Paid invoices cannot be rolled back');
    try {
      await api.delete(`/tables/${table.id}/bill/${billData.id}`);
      setShowBill(false);
      setBillData(null);
      toast.success('Bill cancelled. Returning to order.');
    } catch (err) {
      toast.error('Rollback failed');
    }
  };

  const settleWithoutPrint = async () => {
    if (!billData) return;
    if (selectedPaymentMethod === 'partial' && !validatePartialPayment()) return;
    try {
      if (!billData.is_paid) {
        await confirmPayment(selectedPaymentMethod);
      } else {
        toast.success('Transaction settled!');
        setTimeout(() => onClose(), 1500);
      }
    } catch (err) {
      console.error('Settlement failed:', err);
      toast.error(err.response?.data?.message || 'Settlement failed');
    }
  };

  const confirmPayment = async (method = 'upi') => {
    try {
       if (method === 'credit') {
          const payload = {
            bill_id: billData.id,
            party_type: partyType,
            amount: parseFloat(billData.final_amount),
            vendor_id: partyType === 'vendor' ? Number(selectedVendorId) : null,
            customer_name: partyType === 'customer' ? customerName : null,
            customer_phone: partyType === 'customer' ? customerPhone : null
          };
          if (partyType === 'customer' && !customerName.trim()) {
            return toast.error('Customer Name is required');
          }
          if (partyType === 'vendor' && !selectedVendorId) {
            return toast.error('Please select a vendor');
          }
          await api.post('/credit/save', payload);
          setBillData(prev => ({ ...prev, is_paid: false, payment_method: 'credit' }));
          setIsSuccess(true);
          toast.success('Credit Bill Recorded!');
          setTimeout(() => {
             onClose();
          }, 1800);
          return;
       }
       if (method === 'partial') {
          if (!validatePartialPayment()) return;
          const cashVal = parseFloat(partialCashAmount || 0);
          const onlineVal = parseFloat(partialOnlineAmount || 0);
          await api.put(`/tables/bill/${billData.id}/pay`, { 
            method: 'partial',
            cash_amount: cashVal,
            online_amount: onlineVal
          });
          setBillData(prev => ({ 
            ...prev, 
            is_paid: true, 
            payment_method: 'partial',
            cash_amount: cashVal,
            online_amount: onlineVal
          }));
          setIsSuccess(true);
          toast.success('Transaction Completed');
          setTimeout(() => {
             onClose();
          }, 1800);
          return;
       }
       await api.put(`/tables/bill/${billData.id}/pay`, { method });
       setBillData(prev => ({ ...prev, is_paid: true, payment_method: method }));
       setIsSuccess(true);
       toast.success('Transaction Completed');
       
       setTimeout(() => {
          onClose();
       }, 1800);
    } catch (err) {
       toast.error(err.response?.data?.message || 'Payment verification failed');
    }
  };

  const sendNotification = async (method) => {
    if (!customerPhone || customerPhone.length < 10) {
      return toast.error('Enter a valid mobile number');
    }
    try {
      await api.post(`/tables/${table.id}/bill/send`, { 
        method, 
        customerPhone,
        billId: billData.id
      });
      toast.success(`Invoice dispatched via ${method.toUpperCase()}!`);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Transmission failed');
    }
  };

  const handleSwapTable = async (targetTableId) => {
    try {
      await api.post(`/tables/${table.id}/swap`, { targetTableId });
      toast.success('Table migration successful');
      onClose();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Swap protocol failed');
    }
  };

  const handleSearchChange = (e) => {
    const query = e.target.value;
    setSearchQuery(query);
    setCurrentPage(1);
  };

  const handleSearchKeyDown = (e) => {
    if (suggestions.length === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedSuggestionIndex(prev => {
        const nextIdx = prev < suggestions.length - 1 ? prev + 1 : 0;
        const el = suggestionRefs.current[nextIdx];
        if (el) el.scrollIntoView({ block: 'nearest' });
        return nextIdx;
      });
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedSuggestionIndex(prev => {
        const nextIdx = prev > 0 ? prev - 1 : suggestions.length - 1;
        const el = suggestionRefs.current[nextIdx];
        if (el) el.scrollIntoView({ block: 'nearest' });
        return nextIdx;
      });
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const chosenIdx = selectedSuggestionIndex >= 0 && selectedSuggestionIndex < suggestions.length
        ? selectedSuggestionIndex
        : 0;
      const targetItem = suggestions[chosenIdx];
      if (targetItem) {
        addToOrder(targetItem);
        setSearchQuery('');
        setSuggestions([]);
        setSelectedSuggestionIndex(0);
        setTimeout(() => {
          if (searchInputRef.current) searchInputRef.current.focus();
        }, 10);
      }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setSearchQuery('');
      setSuggestions([]);
      setSelectedSuggestionIndex(0);
    }
  };

  const shareViaWhatsApp = () => {
    if (!customerPhone) {
      toast.error('Please enter a phone number first');
      return;
    }
    const subVal = parseFloat(billData.subtotal || 0);
    const taxVal = parseFloat(billData.gst || 0);
    const cgstVal = parseFloat(billData.cgst || 0);
    const sgstVal = parseFloat(billData.sgst || 0);
    const roundOffVal = parseFloat(billData.round_off || 0);
    const preVal = subVal + taxVal + cgstVal + sgstVal;
    const finalVal = parseFloat(billData.final_amount || 0);
    const discountAmt = billData.discount_amount !== undefined ? parseFloat(billData.discount_amount) : (preVal - (finalVal - roundOffVal));
    
    let msg = `*--- ${user?.hotel_name?.toUpperCase() || 'BESTBILL'} RECEIPT ---*\n`;
    if (user?.hotel_location) msg += `${user.hotel_location}\n`;
    if (user?.hotel_phone) msg += `Phone: ${user.hotel_phone}\n`;
    if (user?.fssai_number) msg += `FSSI No: ${user.fssai_number}\n`;
    msg += `\n`;
    msg += `Table No: ${table.table_numberByFloor || table.table_number}\n`;
    msg += `Bill No: #${billData.bill_number || billData.id}\n`;
    msg += `Date: ${formatDateTimeDDMMYYYY(new Date(), { includeComma: false })}\n`;
    msg += `\n*Items:*\n`;
    (billData.items || []).filter(i => Number(i.quantity !== undefined ? i.quantity : (i.qty !== undefined ? i.qty : 0)) > 0).forEach(i => msg += `• ${i.name} x ${i.quantity || i.qty} = ₹${(i.price * (i.quantity || i.qty)).toFixed(2)}\n`);
    msg += `\n*------------------------*\n`;
    msg += `*Subtotal:* ₹${subVal.toFixed(2)}\n`;
    if (parseFloat(billData.gst_percentage || 0) > 0 && taxVal > 0) msg += `*GST (${billData.gst_percentage}%):* ₹${taxVal.toFixed(2)}\n`;
    if (parseFloat(billData.cgst_percentage || 0) > 0 && cgstVal > 0) msg += `*CGST (${billData.cgst_percentage}%):* ₹${cgstVal.toFixed(2)}\n`;
    if (parseFloat(billData.sgst_percentage || 0) > 0 && sgstVal > 0) msg += `*SGST (${billData.sgst_percentage}%):* ₹${sgstVal.toFixed(2)}\n`;
    if (discountAmt > 0) {
      const discLbl = billData.discount_type === 'amount' ? 'Discount (Fixed):' : `Discount (${billData.discount_percentage}%):`;
      msg += `*${discLbl}* -₹${discountAmt.toFixed(2)}\n`;
    }
    if (roundOffVal > 0) msg += `*Round Off:* +₹${roundOffVal.toFixed(2)}\n`;
    msg += `*GRAND TOTAL: ₹${finalVal.toFixed(2)}*\n`;
    if (billData.is_paid) {
      if (billData.payment_method?.toLowerCase() === 'partial') {
        msg += `*Payment:* PARTIAL (Cash: ₹${parseFloat(billData.cash_amount || 0).toFixed(2)}, Online: ₹${parseFloat(billData.online_amount || 0).toFixed(2)})\n`;
      } else {
        msg += `*Payment:* ${(billData.payment_method || 'CASH').toUpperCase()}\n`;
      }
    }
    msg += `\n*Visit Again!* - ${(user?.hotel_name || 'BestBill').toUpperCase()}\n`;
    
    const cleanPhone = customerPhone.replace(/\D/g, '');
    const finalPhone = cleanPhone.length === 10 ? `91${cleanPhone}` : cleanPhone;
    window.open(`https://wa.me/${finalPhone}?text=${encodeURIComponent(msg)}`, '_blank');
  };

  const upiId = user?.upi_id || '';
  const hname = user?.hotel_name || 'BestBill';
  const amountVal = billData?.final_amount || 0;
  const upiLink = `upi://pay?pa=${upiId}&pn=${encodeURIComponent(hname)}&am=${amountVal}&cu=INR`;

  if (loading) return null;

  return (
    <div className="order-modal-overlay" style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(2, 6, 23, 0.95)', backdropFilter: 'blur(8px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000 }}>
      <div className="order-modal-container" style={{ width: '100%', maxWidth: '1440px', height: '90vh', backgroundColor: 'var(--bg-card)', borderRadius: '40px', display: 'flex', flexDirection: 'column', overflow: 'hidden', boxShadow: '0 50px 100px -20px rgba(0,0,0,0.8)', border: '1px solid var(--border-rgba-05)' }}>
        {/* Header */}
        <div className="order-modal-header" style={{ padding: '24px 32px', borderBottom: '1px solid var(--border-rgba-05)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '24px' }}>
            <div style={{ minWidth: '64px', padding: '0 12px', height: '64px', backgroundColor: table.active_order_id ? '#f43f5e' : '#10b981', borderRadius: '20px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#ffffff', fontWeight: 900, fontSize: String(table.table_number || '').length > 6 ? '16px' : '28px', whiteSpace: 'nowrap', flexShrink: 0 }}>
              {String(table.table_number || '').toLowerCase().includes('parcel') 
                ? 'PC' 
                : String(table.table_number || '').toLowerCase().includes('token') 
                  ? 'TC' 
                  : String(table.table_number || '').toLowerCase().includes('online')
                    ? 'ONLINE'
                    : table.table_number
              }
            </div>
            <div>
              <h2 style={{ fontSize: '24px', fontWeight: 900, color: 'var(--text-primary)', margin: 0 }}>
                {String(table.table_number || '').toLowerCase().includes('parcel') 
                  ? 'Parcel Counter Summary' 
                  : String(table.table_number || '').toLowerCase().includes('token') 
                    ? 'Token Counter Summary' 
                    : String(table.table_number || '').toLowerCase().includes('online')
                      ? (selectedDeliveryPartner ? `${selectedDeliveryPartner.toUpperCase()} Order` : 'Online Order Summary')
                      : `Table ${table.table_number} Summary`
                }
              </h2>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                 <span style={{ fontSize: '12px', fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase' }}>BestBill POS</span>
                 {user?.multipleMenuEnabled && (
                   <span style={{ fontSize: '11px', fontWeight: 800, color: '#38bdf8', backgroundColor: 'rgba(56, 189, 248, 0.1)', padding: '2px 8px', borderRadius: '6px' }}>
                     {table.floor ? `${table.floor} • ` : ''}Menu {targetMenuNumber}
                   </span>
                 )}
                 {table.active_order_id && !showBill && (
                    <button onClick={() => setSwapModalOpen(true)} style={{ backgroundColor: 'rgba(14, 165, 233, 0.1)', border: '1px solid #0ea5e9', color: '#0ea5e9', padding: '2px 8px', borderRadius: '6px', fontSize: '10px', fontWeight: 900, cursor: 'pointer' }}>SWAP TABLE</button>
                 )}
              </div>
            </div>
          </div>
          <button onClick={onClose} style={{ width: '48px', height: '48px', borderRadius: '50%', backgroundColor: 'var(--bg-border)', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><X size={24} /></button>
        </div>

        <div className="order-modal-content" style={{ flex: 1, display: 'flex', overflow: 'hidden', minHeight: 0 }}>
          {/* Left Column: Vertical Categories */}
          <div
            className="order-modal-categories category-bar"
            style={{
              width: '215px',
              flexShrink: 0,
              borderRight: '1px solid var(--border-rgba-05)',
              backgroundColor: 'var(--bg-base)',
              display: 'flex',
              flexDirection: 'column',
              gap: '8px',
              padding: '16px 12px',
              overflowY: 'auto'
            }}
          >
            <div style={{ fontSize: '10px', fontWeight: 900, color: 'var(--text-muted)', letterSpacing: '0.08em', textTransform: 'uppercase', padding: '0 6px 4px' }}>
              {language === 'mr' ? 'वर्गवारी' : 'Categories'}
            </div>
            <button
              onClick={() => { setSelectedCategory('all'); setCurrentPage(1); }}
              style={{
                width: '100%',
                textAlign: 'left',
                padding: '11px 14px',
                borderRadius: '12px',
                border: selectedCategory === 'all' ? '1px solid #0ea5e9' : '1px solid var(--bg-border)',
                fontWeight: 900,
                cursor: 'pointer',
                backgroundColor: selectedCategory === 'all' ? '#0ea5e9' : 'var(--bg-card)',
                color: selectedCategory === 'all' ? '#ffffff' : 'var(--text-primary)',
                fontSize: '12px',
                boxShadow: selectedCategory === 'all' ? '0 4px 12px rgba(14, 165, 233, 0.25)' : 'none',
                transition: 'all 0.15s ease',
                lineHeight: 1.35
              }}
            >
              {language === 'mr' ? 'सर्व पदार्थ' : 'ALL ITEMS'}
            </button>
            {categories.map(cat => {
              const isSelected = selectedCategory === cat.id;
              return (
                <button
                  key={cat.id}
                  onClick={() => { setSelectedCategory(cat.id); setCurrentPage(1); }}
                  style={{
                    width: '100%',
                    textAlign: 'left',
                    padding: '11px 14px',
                    borderRadius: '12px',
                    border: isSelected ? '1px solid #0ea5e9' : '1px solid var(--bg-border)',
                    fontWeight: 800,
                    cursor: 'pointer',
                    backgroundColor: isSelected ? '#0ea5e9' : 'var(--bg-card)',
                    color: isSelected ? '#ffffff' : 'var(--text-primary)',
                    fontSize: '12px',
                    boxShadow: isSelected ? '0 4px 12px rgba(14, 165, 233, 0.25)' : 'none',
                    transition: 'all 0.15s ease',
                    lineHeight: 1.35,
                    wordBreak: 'break-word'
                  }}
                >
                  {isMenuMarathi ? (cat.marathi_name || translateCategory(cat.name) || cat.name) : cat.name.toUpperCase()}
                </button>
              );
            })}
          </div>

          {/* Center Column: Search & Menu Items */}
          <div className="order-modal-menu" style={{ flex: 1, borderRight: '1px solid var(--border-rgba-05)', display: 'flex', flexDirection: 'column', overflow: 'hidden', minWidth: 0 }}>
            <div className="order-modal-top-bar" style={{ padding: '14px 24px', display: 'flex', gap: '12px', alignItems: 'center', backgroundColor: 'var(--bg-base)', borderBottom: '1px solid var(--border-rgba-05)' }}>
              <div className="search-bar-container" style={{ position: 'relative', width: '100%' }}>
                <div style={{ position: 'absolute', left: '16px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }}>
                  <Search size={18} />
                </div>
                <input 
                   ref={searchInputRef}
                   type="text" 
                   placeholder="Search Menu..."
                   value={searchQuery}
                   onChange={handleSearchChange}
                   onKeyDown={handleSearchKeyDown}
                   style={{width: '100%', padding: '14px 44px 14px 48px', borderRadius: '16px', backgroundColor: 'var(--bg-card)', border: '1px solid var(--bg-border)', color: 'var(--text-primary)', fontWeight: 700, outline: 'none', fontSize: '16px' }}
                />
                {searchQuery && (
                  <button 
                    onClick={() => { setSearchQuery(''); setSuggestions([]); setSelectedSuggestionIndex(0); }}
                    style={{ position: 'absolute', right: '16px', top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', padding: 0, display: 'flex', alignItems: 'center' }}
                  >
                    <X size={16} />
                  </button>
                )}
                {suggestions.length > 0 && (
                  <div className="search-suggestions-scrollbar" style={{ position: 'absolute', top: '100%', left: 0, right: 0, backgroundColor: 'var(--bg-card)', borderRadius: '16px', marginTop: '8px', boxShadow: '0 20px 50px rgba(0,0,0,0.5)', zIndex: 100, border: '1px solid var(--bg-border)', overflowY: 'auto', maxHeight: '350px' }}>
                    {suggestions.map((s, idx) => {
                      const isSelected = idx === selectedSuggestionIndex;
                      return (
                        <div 
                          key={s.id} 
                          ref={el => suggestionRefs.current[idx] = el}
                          onMouseEnter={() => setSelectedSuggestionIndex(idx)}
                          onClick={() => { 
                            addToOrder(s); 
                            setSearchQuery(''); 
                            setSuggestions([]); 
                            setSelectedSuggestionIndex(0); 
                            setTimeout(() => {
                              if (searchInputRef.current) searchInputRef.current.focus();
                            }, 10);
                          }} 
                          style={{
                            padding: '12px 18px', 
                            cursor: 'pointer', 
                            borderBottom: '1px solid var(--bg-border)', 
                            color: isSelected ? '#ffffff' : 'var(--text-primary)', 
                            fontWeight: 800, 
                            display: 'flex', 
                            justifyContent: 'space-between', 
                            alignItems: 'center', 
                            transition: 'all 0.15s ease',
                            backgroundColor: isSelected ? '#0ea5e9' : 'transparent',
                            borderLeft: isSelected ? '5px solid #38bdf8' : '5px solid transparent'
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                            <Plus size={15} color={isSelected ? '#ffffff' : '#0ea5e9'} />
                            <span style={{ fontSize: '14px', textTransform: 'uppercase' }}>
                              {s.item_number ? <span style={{ opacity: 0.9, marginRight: '4px' }}>{s.item_number} -</span> : ''}
                              {isMenuMarathi ? (s.marathi_name || s.name) : s.name}
                            </span>
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                            <span style={{ color: isSelected ? '#ffffff' : '#10b981', fontWeight: 900, fontSize: '14px' }}>₹{s.price}</span>
                          </div>
                        </div>
                      );
                    })}
                    {suggestions.length > 6 && (
                      <div style={{
                        position: 'sticky',
                        bottom: 0,
                        backgroundColor: 'var(--bg-card)',
                        padding: '10px 20px',
                        textAlign: 'center',
                        fontSize: '11px',
                        color: '#0ea5e9',
                        fontWeight: 900,
                        borderTop: '1px solid var(--bg-border)',
                        textTransform: 'uppercase',
                        letterSpacing: '0.05em',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '6px',
                        opacity: 0.95,
                        backdropFilter: 'blur(8px)',
                        boxShadow: '0 -4px 12px rgba(0, 0, 0, 0.25)',
                        borderBottomLeftRadius: '16px',
                        borderBottomRightRadius: '16px',
                        pointerEvents: 'none'
                      }}>
                        <span>Scroll for more results</span>
                        <span className="bounce-arrow" style={{ display: 'inline-block' }}>↓</span>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
            
            <div style={{ flex: 1, padding: '18px 24px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '8px', alignContent: 'start' }}>
              {items.map(item => (
                <div key={item.id} onClick={() => addToOrder(item)} style={{ 
                  backgroundColor: 'var(--bg-base)', 
                  border: '1px solid var(--bg-border)', 
                  padding: '12px 18px', 
                  borderRadius: '16px', 
                  cursor: 'pointer', 
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '16px',
                  transition: 'all 0.2s cubic-bezier(0.4, 0, 0.2, 1)',
                  position: 'relative'
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.backgroundColor = 'var(--bg-card)';
                  e.currentTarget.style.borderColor = '#0ea5e9';
                  e.currentTarget.style.transform = 'translateX(4px)';
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.backgroundColor = 'var(--bg-base)';
                  e.currentTarget.style.borderColor = 'var(--bg-border)';
                  e.currentTarget.style.transform = 'translateX(0)';
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
                        <button
                          onClick={(e) => togglePinItem(e, item)}
                          style={{ background: 'none', border: 'none', cursor: 'pointer', padding: '2px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: item.is_pinned ? '#f59e0b' : 'var(--text-muted)' }}
                          title={item.is_pinned ? "Unpin item" : "Pin item to top"}
                        >
                          <Pin size={16} fill={item.is_pinned ? '#f59e0b' : 'none'} />
                        </button>
                        <span style={{fontSize: '16px', fontWeight: 900, color: 'var(--text-primary)', textTransform: 'uppercase' }}>
                           {item.item_number ? `${item.item_number} - ` : ''}{isMenuMarathi ? (item.marathi_name || item.name) : item.name}
                        </span>
                        {user?.app_language === 'hinglish' && item.marathi_name && (
                           <span style={{ fontSize: '14px', color: 'var(--text-muted)', fontWeight: 800 }}>{item.marathi_name}</span>
                        )}
                        <span style={{ fontSize: '10px', color: 'var(--text-muted)', fontWeight: 800, backgroundColor: 'rgba(100, 116, 139, 0.1)', padding: '2px 8px', borderRadius: '6px' }}>
                           {isMenuMarathi ? translateCategory(item.category_name) : item.category_name?.toUpperCase()}
                        </span>
                      </div>
                      <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: 0 }}>{item.description || 'Standard culinary selection'}</p>
                    </div>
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

          {/* Cart */}
          <div className="order-modal-cart" style={{ width: '420px', backgroundColor: 'var(--bg-base)', display: 'flex', flexDirection: 'column', height: '100%' }}>
             <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--bg-border)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px' }}>
               <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                 <Receipt size={18} color="#0ea5e9" />
                 <h3 style={{fontSize: '16px', fontWeight: 900, color: 'var(--text-primary)', margin: 0 }}>
                   {t('active_selection', 'Active Selection')} ({orderItems.length})
                 </h3>
               </div>
               <button
                 onClick={addManualItem}
                 style={{
                   backgroundColor: 'rgba(16, 185, 129, 0.15)',
                   border: '1px solid #10b981',
                   color: '#10b981',
                   padding: '6px 12px',
                   borderRadius: '10px',
                   fontSize: '12px',
                   fontWeight: 800,
                   cursor: 'pointer',
                   display: 'flex',
                   alignItems: 'center',
                   gap: '4px'
                 }}
               >
                 <Plus size={14} /> Add Manual Item
               </button>
            </div>
            <div style={{ flex: 1, overflowY: 'auto', padding: '12px 16px', display: 'flex', flexDirection: 'column', gap: '8px', minHeight: 0 }}>
              {(() => {
                const discVal = parseFloat(discount) || 0;
                const hasDiscountValue = discount !== '' && discount !== null && discount !== undefined && discVal > 0;
                return orderItems.map((item, idx) => {
                  const itemIdStr = String(item.id !== undefined && item.id !== null ? item.id : (item.menu_item_id || ''));
                  return (
                  <div key={item.id || item.tempId || item.menu_item_id} style={{ display: 'flex', flexDirection: 'column', padding: '10px 14px', backgroundColor: 'var(--bg-card)', borderRadius: '12px', gap: '6px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                      {hasDiscountValue && (
                        <input 
                          type="checkbox"
                          checked={!uncheckedDiscountItemIds.has(itemIdStr)}
                          onChange={(e) => {
                            const checked = e.target.checked;
                            setUncheckedDiscountItemIds(prev => {
                              const next = new Set(prev);
                              if (checked) {
                                next.delete(itemIdStr);
                              } else {
                                next.add(itemIdStr);
                              }
                              return next;
                            });
                          }}
                          style={{ cursor: 'pointer', width: '16px', height: '16px', accentColor: '#0ea5e9', flexShrink: 0 }}
                          title={!uncheckedDiscountItemIds.has(itemIdStr) ? "Discount applied to this item" : "Discount excluded from this item"}
                        />
                      )}

                      <div style={{ flex: 1, minWidth: 0, paddingRight: '8px' }}>
                        {item.is_manual ? (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                            <input
                              type="text"
                              value={item.name}
                              onChange={(e) => {
                                const newName = e.target.value;
                                setOrderItems(prev => prev.map(i => i.id === item.id ? { ...i, name: newName } : i));
                              }}
                              onBlur={(e) => handleUpdateCustomItem(item.id, e.target.value, item.price)}
                              placeholder="Item Name (e.g. Chips)"
                              style={{ width: '100%', backgroundColor: 'var(--bg-base)', border: '1px solid #0ea5e9', color: 'var(--text-primary)', borderRadius: '6px', padding: '3px 6px', fontSize: '13px', fontWeight: 800, outline: 'none', textTransform: 'uppercase' }}
                            />
                            <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                              <span style={{ color: '#10b981', fontSize: '12px', fontWeight: 800 }}>₹</span>
                              <input
                                type="number"
                                step="1"
                                value={item.price === 0 || item.price === '0' || item.price === '' ? '' : item.price}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  const newPrice = val === '' ? '' : (parseFloat(val) || 0);
                                  setOrderItems(prev => prev.map(i => i.id === item.id ? { ...i, price: newPrice } : i));
                                }}
                                onBlur={(e) => handleUpdateCustomItem(item.id, item.name, parseFloat(e.target.value) || 0)}
                                placeholder="0"
                                style={{ width: '70px', backgroundColor: 'var(--bg-base)', border: '1px solid #10b981', color: '#10b981', borderRadius: '6px', padding: '2px 6px', fontSize: '12px', fontWeight: 800, outline: 'none' }}
                              />
                              <span style={{ fontSize: '10px', color: 'var(--text-muted)' }}>(Manual Item)</span>
                            </div>
                          </div>
                        ) : (
                          <>
                            <div style={{color: 'var(--text-primary)', fontWeight: 800, fontSize: '13px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', textTransform: 'uppercase' }}>
                              {item.item_number ? `${item.item_number} - ` : ''}{getLocalizedItemName(item, resolvedMenuLang, allItems)}
                              {item.notes && String(item.notes).trim() ? <span style={{ color: '#f59e0b', fontWeight: 700, marginLeft: '6px' }}>({String(item.notes).trim()})</span> : null}
                            </div>
                            {user?.app_language === 'hinglish' && item.marathi_name && (
                                <div style={{color: 'var(--text-muted)', fontWeight: 700, fontSize: '11px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', marginTop: '2px' }}>
                                   {item.marathi_name}
                                </div>
                            )}
                            {editingPriceId === item.id ? (
                              <div
                                onClick={e => e.stopPropagation()}
                                style={{ display: 'flex', alignItems: 'center', gap: '6px', marginTop: '2px' }}
                              >
                                 <span style={{ color: '#10b981', fontSize: '12px' }}>₹</span>
                                 <input 
                                   type="number" 
                                   autoFocus
                                   value={editPriceValue} 
                                   onChange={e => setEditPriceValue(e.target.value)}
                                   onFocus={e => e.target.select()}
                                   onBlur={() => savePriceChange(item.id, item.menu_item_id)}
                                   onKeyDown={e => {
                                     if (e.key === 'Enter') {
                                       e.preventDefault();
                                       e.stopPropagation();
                                       savePriceChange(item.id, item.menu_item_id);
                                     } else if (e.key === 'Escape') {
                                       e.preventDefault();
                                       setEditingPriceId(null);
                                     }
                                   }}
                                   style={{ width: '70px', backgroundColor: 'var(--bg-base)', border: '1px solid #10b981', color: '#10b981', borderRadius: '4px', padding: '2px 4px', fontSize: '12px', outline: 'none', fontWeight: 800 }}
                                 />
                                 <span style={{ color: 'var(--text-muted)', fontSize: '10px' }}>/ unit</span>
                              </div>
                            ) : (
                              <div 
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setEditingPriceId(item.id);
                                  setEditPriceValue(String(Number(item.price || 0)));
                                }}
                                style={{ color: '#10b981', fontSize: '12px', cursor: 'pointer', display: 'inline-block', borderBottom: '1px dashed rgba(16,185,129,0.4)', paddingBottom: '1px', marginTop: '2px' }}
                                title="Edit Unit Price (Updates Master Menu)"
                              >
                                 ₹{Math.round(item.price * item.quantity)} {item.quantity > 1 && <span style={{ color: 'var(--text-muted)', fontSize: '10px', marginLeft: '4px' }}>(₹{Math.round(item.price)} each)</span>}
                              </div>
                            )}
                          </>
                        )}
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <button 
                          onClick={() => updateQuantity(item.id, -1)} 
                          disabled={!item.id}
                          style={{cursor: !item.id ? 'not-allowed' : 'pointer', opacity: !item.id ? 0.3 : 1, border: 'none', width: '26px', height: '26px', borderRadius: '50%', backgroundColor: 'var(--bg-border)', color: 'var(--text-primary)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                        >
                          <Minus size={12} />
                        </button>
                        <span style={{color: 'var(--text-primary)', fontWeight: 900, fontSize: '13px', minWidth: '16px', textAlign: 'center' }}>{item.quantity}</span>
                        <button 
                          onClick={() => updateQuantity(item.id, 1)} 
                          disabled={!item.id}
                          style={{cursor: !item.id ? 'not-allowed' : 'pointer', opacity: !item.id ? 0.3 : 1, border: 'none', width: '26px', height: '26px', borderRadius: '50%', backgroundColor: 'var(--bg-border)', color: 'var(--text-primary)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                        >
                          <Plus size={12} />
                        </button>
                      </div>
                    </div>

                    {/* Item Notes Row */}
                    {editingNoteItemId === (item.id || item.tempId || item.menu_item_id) ? (
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', paddingTop: '4px', borderTop: '1px dashed var(--bg-border)' }}>
                        <input
                          type="text"
                          autoFocus
                          value={itemNoteInput}
                          placeholder="Note: e.g. Less spicy, No onion..."
                          onChange={e => setItemNoteInput(e.target.value)}
                          onBlur={() => handleSaveItemNote(item.id || item.menu_item_id, itemNoteInput)}
                          onKeyDown={e => {
                            if (e.key === 'Enter') handleSaveItemNote(item.id || item.menu_item_id, itemNoteInput);
                            if (e.key === 'Escape') setEditingNoteItemId(null);
                          }}
                          style={{
                            flex: 1,
                            backgroundColor: 'var(--bg-base)',
                            border: '1.5px solid #f59e0b',
                            color: 'var(--text-primary)',
                            borderRadius: '6px',
                            padding: '3px 8px',
                            fontSize: '11px',
                            fontWeight: 600,
                            outline: 'none'
                          }}
                        />
                        <button
                          type="button"
                          onClick={() => handleSaveItemNote(item.id || item.menu_item_id, itemNoteInput)}
                          style={{
                            backgroundColor: '#f59e0b',
                            border: 'none',
                            color: '#ffffff',
                            borderRadius: '6px',
                            padding: '3px 8px',
                            fontSize: '11px',
                            fontWeight: 800,
                            cursor: 'pointer'
                          }}
                        >
                          Save
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingNoteItemId(null)}
                          style={{
                            backgroundColor: 'transparent',
                            border: 'none',
                            color: 'var(--text-muted)',
                            cursor: 'pointer',
                            padding: '2px 4px',
                            fontSize: '11px'
                          }}
                        >
                          ✕
                        </button>
                      </div>
                    ) : (
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        {item.notes && String(item.notes).trim() ? (
                          <div
                            onClick={() => {
                              setEditingNoteItemId(item.id || item.tempId || item.menu_item_id);
                              setItemNoteInput(item.notes || '');
                            }}
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px',
                              backgroundColor: 'rgba(245, 158, 11, 0.12)',
                              border: '1px solid rgba(245, 158, 11, 0.3)',
                              color: '#f59e0b',
                              fontSize: '11px',
                              fontWeight: 700,
                              padding: '2px 8px',
                              borderRadius: '6px',
                              cursor: 'pointer'
                            }}
                            title="Click to edit item note"
                          >
                            <FileText size={11} />
                            <span>{item.notes}</span>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingNoteItemId(item.id || item.tempId || item.menu_item_id);
                              setItemNoteInput('');
                            }}
                            style={{
                              background: 'none',
                              border: 'none',
                              color: 'var(--text-muted)',
                              cursor: 'pointer',
                              padding: '1px 4px',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '3px',
                              fontSize: '10px',
                              opacity: 0.6,
                              borderRadius: '4px',
                              transition: 'opacity 0.15s'
                            }}
                            onMouseEnter={e => e.currentTarget.style.opacity = '1'}
                            onMouseLeave={e => e.currentTarget.style.opacity = '0.6'}
                            title="Add note for this item (e.g. Less spicy)"
                          >
                            <FileText size={11} />
                            <span>+ Note</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              });
              })()}
            </div>
            <div style={{ padding: '12px 16px', backgroundColor: 'var(--bg-card)', borderTop: '1px solid var(--bg-border)' }}>
              <div style={{ marginBottom: '8px' }}>
                 <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', color: 'var(--text-secondary)', fontSize: '10px', fontWeight: 900, marginBottom: '4px', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                   <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                     <span>{t('loyalty_discount', 'Loyalty Discount')}</span>
                     <div style={{ display: 'inline-flex', borderRadius: '4px', overflow: 'hidden', border: '1px solid var(--bg-border)', backgroundColor: 'var(--bg-base)' }}>
                       <button
                         type="button"
                         onClick={() => setDiscountType('percentage')}
                         style={{
                           padding: '1px 6px',
                           fontSize: '10px',
                           fontWeight: 900,
                           border: 'none',
                           cursor: 'pointer',
                           backgroundColor: discountType === 'percentage' ? '#0ea5e9' : 'transparent',
                           color: discountType === 'percentage' ? '#ffffff' : 'var(--text-muted)'
                         }}
                       >
                         %
                       </button>
                       <button
                         type="button"
                         onClick={() => setDiscountType('amount')}
                         style={{
                           padding: '1px 6px',
                           fontSize: '10px',
                           fontWeight: 900,
                           border: 'none',
                           cursor: 'pointer',
                           backgroundColor: discountType === 'amount' ? '#0ea5e9' : 'transparent',
                           color: discountType === 'amount' ? '#ffffff' : 'var(--text-muted)'
                         }}
                       >
                         ₹
                       </button>
                     </div>
                   </div>
                   <div style={{ display: 'flex', alignItems: 'center', gap: '2px' }}>
                     {discountType === 'amount' && <span style={{ fontSize: '12px', fontWeight: 900, color: '#0ea5e9' }}>₹</span>}
                     <input 
                        type="number" 
                        min="0"
                        max={discountType === 'percentage' ? 100 : undefined}
                        step="any"
                        value={discount} 
                        placeholder="0"
                        onFocus={e => e.target.select()}
                        onChange={e => {
                          const val = e.target.value;
                          if (val === '') {
                            setDiscount('');
                          } else {
                            if (discountType === 'percentage') {
                              const num = Math.max(0, Math.min(100, Number(val)));
                              setDiscount(isNaN(num) ? '' : String(num));
                            } else {
                              const num = Math.max(0, Number(val));
                              setDiscount(isNaN(num) ? '' : String(num));
                            }
                          }
                        }} 
                        style={{ width: discountType === 'amount' ? '60px' : '45px', background: 'none', border: 'none', borderBottom: '2px solid #0ea5e9', color: 'var(--text-primary)', textAlign: 'center', fontWeight: 900, outline: 'none', fontSize: '12px' }} 
                     />
                     {discountType === 'percentage' && <span style={{ fontSize: '12px', fontWeight: 900, color: '#0ea5e9' }}>%</span>}
                   </div>
                 </div>
                 <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center', color: 'var(--text-primary)' }}>
                   <span style={{ fontSize: '16px', fontWeight: 900 }}>{t('final_due', 'Final Due')}</span>
                   <span style={{ color: '#10b981', fontSize: '18px', fontWeight: 1000 }}>₹{orderCalculations.grandTotal.toFixed(2)}</span>
                 </div>
              </div>
              <div style={{ marginBottom: '10px' }}>
                <input 
                  type="text" 
                  value={kitchenNotes} 
                  onChange={e => setKitchenNotes(e.target.value)}
                  placeholder={t('notes_placeholder', 'Add notes for kitchen (e.g. less spicy)...')} 
                  style={{width: '100%', padding: '8px 12px', borderRadius: '8px', backgroundColor: 'var(--bg-border)', border: '1px solid #334155', color: 'var(--text-primary)', fontWeight: 600, outline: 'none', fontSize: '12px' }} 
                />
              </div>
              {user?.role === 'waiter' && !Boolean(user?.can_settle_bill) ? (
                <div style={{ display: 'grid', gridTemplateColumns: isCancelEnabled ? '1fr 1fr' : '1fr', gap: '8px' }}>
                  <button 
                    disabled={orderItems.length === 0} 
                    onClick={sendToKitchen} 
                    style={{ padding: '10px 6px', borderRadius: '10px', backgroundColor: '#f59e0b', color: 'white', border: 'none', fontWeight: 900, fontSize: '11px', cursor: 'pointer', opacity: orderItems.length === 0 ? 0.3 : 1, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}
                  >
                    {t('send_to_kitchen', 'PRINT KOT')}
                  </button>
                  {isCancelEnabled && (
                    <button disabled={orderItems.length === 0} onClick={() => setShowCancelConfirmModal(true)} style={{ padding: '10px 6px', borderRadius: '10px', backgroundColor: '#ef4444', color: 'white', border: 'none', fontWeight: 900, fontSize: '11px', cursor: 'pointer', opacity: orderItems.length === 0 ? 0.3 : 1, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {t('cancel_order', 'CANCEL ORDER')}
                    </button>
                  )}
                </div>
              ) : (
                <div style={{ display: 'grid', gridTemplateColumns: isCancelEnabled ? '1fr 1.15fr 1fr' : '1fr 1fr', gap: '8px' }}>
                  <button disabled={orderItems.length === 0} onClick={sendToKitchen} style={{ padding: '10px 6px', borderRadius: '10px', backgroundColor: '#f59e0b', color: 'white', border: 'none', fontWeight: 900, fontSize: '11px', cursor: 'pointer', opacity: orderItems.length === 0 ? 0.3 : 1, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {t('send_to_kitchen', 'PRINT KOT')}
                  </button>
                  <button disabled={orderItems.length === 0} onClick={generateBill} style={{ padding: '10px 6px', borderRadius: '10px', backgroundColor: '#0ea5e9', color: 'white', border: 'none', fontWeight: 900, fontSize: '11px', cursor: 'pointer', opacity: orderItems.length === 0 ? 0.3 : 1, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {t('settle_transaction', 'SETTLE & PRINT')}
                  </button>
                  {isCancelEnabled && (
                    <button disabled={orderItems.length === 0} onClick={() => setShowCancelConfirmModal(true)} style={{ padding: '10px 6px', borderRadius: '10px', backgroundColor: '#ef4444', color: 'white', border: 'none', fontWeight: 900, fontSize: '11px', cursor: 'pointer', opacity: orderItems.length === 0 ? 0.3 : 1, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {t('cancel_order', 'CANCEL ORDER')}
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {showBill && billData && (
        <div className="bill-modal-overlay" style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(0,0,0,0.85)', zIndex: 2000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '40px', backdropFilter: 'blur(10px)' }}>
          <div className="bill-container" style={{ width: '100%', maxWidth: '850px', height: '90vh', maxHeight: '90vh', minHeight: 0, backgroundColor: 'var(--bg-card)', borderRadius: '32px', overflow: 'hidden', display: 'flex', flexDirection: 'column', boxShadow: '0 50px 100px -20px rgba(0,0,0,0.5)', border: '1px solid var(--border-rgba-05)', position: 'relative' }}>
            <div className="bill-topbar" style={{ padding: '12px 20px', borderBottom: '1px solid var(--border-rgba-05)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', backgroundColor: 'var(--bg-card)', flexShrink: 0, zIndex: 20 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                <Receipt size={16} color="#0ea5e9" style={{ flexShrink: 0 }} />
                <h3 style={{ fontSize: '15px', fontWeight: 900, color: 'var(--text-primary)', margin: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>Settle Transaction</h3>
              </div>
              {!billData.is_paid && !isSuccess && (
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
               style={{ flex: 1, height: '100%', minHeight: 0, padding: '28px 36px', borderRight: '1px solid var(--bg-border)', backgroundColor: billData.is_paid ? '#10b981' : 'var(--bg-card)', transition: 'all 0.6s', overflowY: 'auto', position: 'relative', WebkitOverflowScrolling: 'touch' }}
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
                {!!billData.is_paid && !isSuccess && (
                   <div style={{ position: 'absolute', top: '10%', left: '50%', transform: 'translateX(-50%)', zIndex: 10 }}>
                      <div style={{backgroundColor: '#ffffff', padding: '24px', borderRadius: '50%', boxShadow: '0 20px 40px rgba(0,0,0,0.2)' }}>
                         <CheckCircle size={100} color="#10b981" />
                      </div>
                   </div>
                )}
                <div style={{ textAlign: 'center', marginBottom: '24px', opacity: billData.is_paid ? 0.3 : 1 }}>
                   <h1 style={{ margin: 0, fontWeight: 950, fontSize: '28px', color: billData.is_paid ? '#ffffff' : 'var(--text-primary)' }}>{(billData.hotel_name || user?.hotel_name || 'BESTBILL').toUpperCase()}</h1>
                   <div style={{ color: billData.is_paid ? 'rgba(255,255,255,0.8)' : 'var(--text-secondary)', fontWeight: 800, fontSize: '14px', marginTop: '4px' }}>{billData.hotel_location}</div>
                </div>
                
                <div style={{ borderTop: billData.is_paid ? '2px dashed rgba(255,255,255,0.35)' : '2px dashed var(--bg-border)', borderBottom: billData.is_paid ? '2px dashed rgba(255,255,255,0.35)' : '2px dashed var(--bg-border)', padding: '16px 0', marginBottom: '24px' }}>
                   <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '14px', fontWeight: 900, color: billData.is_paid ? '#ffffff' : 'var(--text-primary)' }}>
                      <span>TABLE NO: {table.table_numberByFloor || table.table_number}</span>
                      <span>BILL NO: #{billData.bill_number || billData.id}</span>
                   </div>
                   <div style={{ fontSize: '13px', color: billData.is_paid ? 'rgba(255,255,255,0.75)' : 'var(--text-muted)' }}>DATE: {formatDateTimeDDMMYYYY(new Date(), { includeSeconds: true, includeComma: false })}</div>
                </div>

                <div style={{ marginBottom: '24px' }}>
                   <div style={{ display: 'grid', gridTemplateColumns: '1fr 80px 60px 100px', borderBottom: billData.is_paid ? '1px dashed rgba(255,255,255,0.3)' : '1px dashed var(--bg-border)', paddingBottom: '8px', marginBottom: '12px', fontSize: '12px', fontWeight: 900, color: billData.is_paid ? 'rgba(255,255,255,0.8)' : 'var(--text-muted)' }}>
                      <span>Item</span><span style={{ textAlign: 'right' }}>Price</span><span style={{ textAlign: 'right' }}>Qty</span><span style={{ textAlign: 'right' }}>Total</span>
                   </div>
                   {billData.items.map((i, idx) => (
                      <div key={idx} style={{ marginBottom: '8px' }}>
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 80px 60px 100px', fontSize: '15px', fontWeight: 800, color: billData.is_paid ? '#ffffff' : 'var(--text-primary)' }}>
                          <span style={{ textTransform: 'uppercase' }}>
                            {getLocalizedItemName(i, resolvedMenuLang, allItems)}
                            {i.notes && String(i.notes).trim() ? <span style={{ color: '#d97706', fontStyle: 'italic', marginLeft: '6px' }}>({String(i.notes).trim()})</span> : null}
                          </span>
                          <span style={{ textAlign: 'right' }}>₹{Math.round(i.price)}</span>
                          <span style={{ textAlign: 'right' }}>{i.quantity}</span>
                          <span style={{ textAlign: 'right' }}>₹{(i.price * i.quantity).toFixed(2)}</span>
                        </div>
                      </div>
                   ))}
                   {billData.notes && String(billData.notes).trim() && (
                      <div style={{ marginTop: '8px', padding: '6px 10px', backgroundColor: 'rgba(245, 158, 11, 0.1)', border: '1px dashed rgba(245, 158, 11, 0.35)', borderRadius: '6px', fontSize: '12px', color: '#d97706', fontStyle: 'italic' }}>
                        Note: {String(billData.notes).trim()}
                      </div>
                   )}
                </div>

                <div style={{ borderTop: billData.is_paid ? '1px dashed rgba(255,255,255,0.3)' : '1px dashed var(--bg-border)', paddingTop: '16px', display: 'flex', flexDirection: 'column', gap: '8px', color: billData.is_paid ? 'rgba(255,255,255,0.9)' : 'var(--text-secondary)' }}>
                   <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '14px', fontWeight: 800 }}><span>SUBTOTAL</span><span>₹{parseFloat(billData.subtotal || 0).toFixed(2)}</span></div>
                   {parseFloat(billData.gst || 0) > 0 && (
                     <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '14px', fontWeight: 800 }}><span>GST {billData.gst_percentage ? `(${billData.gst_percentage}%)` : ''}</span><span>₹{parseFloat(billData.gst).toFixed(2)}</span></div>
                   )}
                   {parseFloat(billData.cgst || 0) > 0 && (
                     <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '14px', fontWeight: 800 }}><span>CGST {billData.cgst_percentage ? `(${billData.cgst_percentage}%)` : ''}</span><span>₹{parseFloat(billData.cgst).toFixed(2)}</span></div>
                   )}
                   {parseFloat(billData.sgst || 0) > 0 && (
                     <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '14px', fontWeight: 800 }}><span>SGST {billData.sgst_percentage ? `(${billData.sgst_percentage}%)` : ''}</span><span>₹{parseFloat(billData.sgst).toFixed(2)}</span></div>
                   )}
                   {(parseFloat(billData.discount_amount || 0) > 0 || parseFloat(billData.discount_percentage || 0) > 0) && (
                     <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '14px', fontWeight: 800, color: '#ef4444' }}>
                       <span>DISCOUNT {billData.discount_type === 'amount' ? '(₹)' : (billData.discount_percentage ? `(${billData.discount_percentage}%)` : '')}</span>
                       <span>-₹{parseFloat(billData.discount_amount || 0).toFixed(2)}</span>
                     </div>
                   )}
                   {parseFloat(billData.round_off || 0) > 0 && (
                     <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '14px', fontWeight: 800, color: '#0284c7' }}><span>ROUND OFF</span><span>+₹{parseFloat(billData.round_off).toFixed(2)}</span></div>
                   )}
                   <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '42px', fontWeight: 1000, color: billData.is_paid ? '#ffffff' : '#10b981', borderTop: billData.is_paid ? '4px double rgba(255,255,255,0.4)' : '4px double var(--bg-border)', marginTop: '12px', paddingTop: '12px' }}><span>TOTAL</span><span>₹{parseFloat(billData.final_amount || 0).toFixed(2)}</span></div>
                </div>

                {!billData.is_paid && (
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

                <div style={{ marginTop: '16px' }}>
                  {!billData.is_paid ? (
                    <button onClick={rollbackBill} className="btn-modify-invoice" style={{ width: '100%', padding: '14px', borderRadius: '14px', border: '1px solid var(--bg-border)', backgroundColor: 'var(--bg-base)', color: 'var(--text-primary)', fontWeight: 800, cursor: 'pointer', boxShadow: '0 2px 8px rgba(0, 0, 0, 0.08)', transition: 'background-color 0.2s' }}>MODIFY INVOICE</button>
                  ) : (
                    <div style={{textAlign: 'center', padding: '18px', backgroundColor: 'rgba(255, 255, 255, 0.2)', borderRadius: '18px', color: '#ffffff', fontWeight: 950, fontSize: '18px' }}>SUCCESSFULLY SETTLED</div>
                  )}
                </div>
              </div>

              {/* Floating Bouncing Down Arrow when more items are below */}
              {!billData.is_paid && canScrollReceiptDown && (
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
              <div style={{ width: '380px', height: '100%', minHeight: 0, padding: '32px', backgroundColor: 'var(--bg-card)', display: 'flex', flexDirection: 'column', gap: '20px', overflowY: 'auto' }}>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                     {!billData.is_paid && (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                          
                          {/* Payment Method Section */}
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                            <label style={{ fontSize: '11px', fontWeight: 900, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                              PAYMENT METHOD
                            </label>
                            <div style={{ display: 'flex', gap: '6px' }}>
                              <button 
                                type="button"
                                onClick={() => setSelectedPaymentMethod('cash')} 
                                style={{ 
                                  flex: 1, 
                                  padding: '12px 6px', 
                                  backgroundColor: selectedPaymentMethod === 'cash' ? '#10b981' : '#ffffff', 
                                  color: selectedPaymentMethod === 'cash' ? 'white' : '#475569', 
                                  border: selectedPaymentMethod === 'cash' ? 'none' : '1px solid #cbd5e1', 
                                  borderRadius: '12px', 
                                  fontWeight: 1000, 
                                  cursor: 'pointer', 
                                  fontSize: '12px', 
                                  textTransform: 'uppercase', 
                                  transition: 'all 0.2s'
                                }}
                              >
                                Cash
                              </button>
                              <button 
                                type="button"
                                onClick={() => setSelectedPaymentMethod('upi')} 
                                style={{ 
                                  flex: 1, 
                                  padding: '12px 6px', 
                                  backgroundColor: selectedPaymentMethod === 'upi' ? '#0ea5e9' : '#ffffff', 
                                  color: selectedPaymentMethod === 'upi' ? 'white' : '#475569', 
                                  border: selectedPaymentMethod === 'upi' ? 'none' : '1px solid #cbd5e1', 
                                  borderRadius: '12px', 
                                  fontWeight: 1000, 
                                  cursor: 'pointer', 
                                  fontSize: '12px', 
                                  textTransform: 'uppercase', 
                                  transition: 'all 0.2s'
                                }}
                              >
                                Online
                              </button>
                              <button 
                                type="button"
                                onClick={() => {
                                  setSelectedPaymentMethod('partial');
                                  if (!partialCashAmount && !partialOnlineAmount) {
                                    const tot = parseFloat(billData?.final_amount || 0);
                                    const half = Math.floor(tot / 2);
                                    setPartialCashAmount(String(half));
                                    setPartialOnlineAmount(String(Math.round((tot - half) * 100) / 100));
                                  }
                                }} 
                                style={{ 
                                  flex: 1, 
                                  padding: '12px 6px', 
                                  backgroundColor: selectedPaymentMethod === 'partial' ? '#8b5cf6' : '#ffffff', 
                                  color: selectedPaymentMethod === 'partial' ? 'white' : '#475569', 
                                  border: selectedPaymentMethod === 'partial' ? 'none' : '1px solid #cbd5e1', 
                                  borderRadius: '12px', 
                                  fontWeight: 1000, 
                                  cursor: 'pointer', 
                                  fontSize: '12px', 
                                  textTransform: 'uppercase', 
                                  transition: 'all 0.2s',
                                  whiteSpace: 'nowrap'
                                }}
                              >
                                {t('partial', 'Partial')}
                              </button>
                              <button 
                                type="button"
                                onClick={() => setSelectedPaymentMethod('credit')} 
                                style={{ 
                                  flex: 1, 
                                  padding: '12px 6px', 
                                  backgroundColor: selectedPaymentMethod === 'credit' ? '#f59e0b' : '#ffffff', 
                                  color: selectedPaymentMethod === 'credit' ? 'white' : '#475569', 
                                  border: selectedPaymentMethod === 'credit' ? 'none' : '1px solid #cbd5e1', 
                                  borderRadius: '12px', 
                                  fontWeight: 1000, 
                                  cursor: 'pointer', 
                                  fontSize: '12px', 
                                  textTransform: 'uppercase', 
                                  transition: 'all 0.2s'
                                }}
                              >
                                Credit
                              </button>
                            </div>
                          </div>

                          {/* Food Delivery Partner Section (Only for Online Counter!) */}
                          {isOnlineCounter && (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', paddingTop: '8px', borderTop: '1px solid var(--bg-border)' }}>
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                <label style={{ fontSize: '11px', fontWeight: 900, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                                  FOOD DELIVERY SERVICE (OPTIONAL)
                                </label>
                                {selectedDeliveryPartner && (
                                  <button 
                                    type="button" 
                                    onClick={() => setSelectedDeliveryPartner('')} 
                                    style={{ background: 'none', border: 'none', color: '#f43f5e', fontSize: '11px', fontWeight: 800, cursor: 'pointer', padding: 0 }}
                                  >
                                    Clear
                                  </button>
                                )}
                              </div>

                              <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                                {customDeliveryPartners.map(partner => {
                                  const isSelected = selectedDeliveryPartner === partner;
                                  return (
                                    <div 
                                      key={partner}
                                      style={{ 
                                        display: 'inline-flex', 
                                        alignItems: 'center', 
                                        gap: '6px',
                                        padding: '8px 10px', 
                                        backgroundColor: isSelected ? (partner === 'Zomato' ? '#e11d48' : partner === 'Swiggy' ? '#ea580c' : '#8b5cf6') : '#ffffff', 
                                        color: isSelected ? 'white' : '#475569', 
                                        border: isSelected ? 'none' : '1px solid #cbd5e1', 
                                        borderRadius: '12px', 
                                        fontWeight: 1000, 
                                        fontSize: '12px',
                                        transition: 'all 0.2s'
                                      }}
                                    >
                                      <span 
                                        onClick={() => setSelectedDeliveryPartner(isSelected ? '' : partner)}
                                        style={{ cursor: 'pointer', textTransform: 'uppercase' }}
                                      >
                                        {partner}
                                      </span>
                                      <button 
                                        type="button" 
                                        title={`Rename ${partner}`}
                                        onClick={(e) => { e.stopPropagation(); handleRenamePartner(partner); }}
                                        style={{ background: 'none', border: 'none', color: isSelected ? 'rgba(255,255,255,0.9)' : '#94a3b8', cursor: 'pointer', padding: '1px', display: 'flex', alignItems: 'center' }}
                                      >
                                        <Edit2 size={12} />
                                      </button>
                                      <button 
                                        type="button" 
                                        title={`Delete ${partner}`}
                                        onClick={(e) => { e.stopPropagation(); handleDeletePartner(partner); }}
                                        style={{ background: 'none', border: 'none', color: isSelected ? 'rgba(255,255,255,0.9)' : '#ef4444', cursor: 'pointer', padding: '1px', display: 'flex', alignItems: 'center' }}
                                      >
                                        <Trash2 size={12} />
                                      </button>
                                    </div>
                                  );
                                })}
                              </div>

                              {!showAddPartnerInput ? (
                                <button 
                                  type="button" 
                                  onClick={() => setShowAddPartnerInput(true)} 
                                  style={{ background: 'none', border: 'none', color: '#a855f7', fontSize: '12px', fontWeight: 800, cursor: 'pointer', textAlign: 'left', marginTop: '2px', padding: '2px 0' }}
                                >
                                  + Add Food Delivery Service
                                </button>
                              ) : (
                                <div style={{ display: 'flex', gap: '6px', marginTop: '4px' }}>
                                  <input 
                                    type="text" 
                                    placeholder="Partner Name (e.g. UberEats)" 
                                    value={newPartnerName}
                                    onChange={e => setNewPartnerName(e.target.value)}
                                    onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); handleAddDeliveryPartner(); } }}
                                    style={{ flex: 1, padding: '8px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', backgroundColor: '#ffffff', color: '#0f172a', fontSize: '12px', outline: 'none' }}
                                  />
                                  <button type="button" onClick={handleAddDeliveryPartner} style={{ padding: '8px 12px', borderRadius: '8px', backgroundColor: '#a855f7', color: 'white', border: 'none', fontWeight: 800, fontSize: '12px', cursor: 'pointer' }}>Add</button>
                                  <button type="button" onClick={() => setShowAddPartnerInput(false)} style={{ padding: '8px', borderRadius: '8px', backgroundColor: '#e2e8f0', border: 'none', color: '#64748b', cursor: 'pointer' }}><X size={14} /></button>
                                </div>
                              )}
                            </div>
                          )}

                          {selectedPaymentMethod === 'partial' && (
                            <div style={{
                              backgroundColor: 'var(--bg-card)',
                              borderRadius: '16px',
                              padding: '16px',
                              border: '1.5px solid #8b5cf6',
                              display: 'flex',
                              flexDirection: 'column',
                              gap: '12px',
                              boxShadow: '0 4px 16px rgba(139,92,246,0.1)'
                            }}>
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                <span style={{ fontSize: '11px', fontWeight: 900, color: '#8b5cf6', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                                  {t('partial_payment', 'Partial Payment')}
                                </span>
                                <span style={{ fontSize: '12px', fontWeight: 900, color: 'var(--text-primary)' }}>
                                  {t('bill_total', 'Bill Total')}: ₹{parseFloat(billData?.final_amount || 0).toFixed(2)}
                                </span>
                              </div>

                              {/* Quick Split Buttons */}
                              <div style={{ display: 'flex', gap: '8px' }}>
                                <button
                                  type="button"
                                  onClick={() => {
                                    const tot = parseFloat(billData?.final_amount || 0);
                                    const half = Math.floor(tot / 2);
                                    setPartialCashAmount(String(half));
                                    setPartialOnlineAmount(String(Math.round((tot - half) * 100) / 100));
                                  }}
                                  style={{
                                    flex: 1,
                                    padding: '6px 8px',
                                    borderRadius: '8px',
                                    backgroundColor: 'rgba(139,92,246,0.12)',
                                    color: '#8b5cf6',
                                    border: '1px solid rgba(139,92,246,0.3)',
                                    fontSize: '11px',
                                    fontWeight: 800,
                                    cursor: 'pointer'
                                  }}
                                >
                                  ⚡ {t('split_50_50', '50 / 50 Split')}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    const tot = parseFloat(billData?.final_amount || 0);
                                    const cash = parseFloat(partialCashAmount || 0);
                                    const rem = Math.max(0, Math.round((tot - cash) * 100) / 100);
                                    setPartialOnlineAmount(String(rem));
                                  }}
                                  style={{
                                    flex: 1,
                                    padding: '6px 8px',
                                    borderRadius: '8px',
                                    backgroundColor: 'rgba(14,165,233,0.12)',
                                    color: '#0ea5e9',
                                    border: '1px solid rgba(14,165,233,0.3)',
                                    fontSize: '11px',
                                    fontWeight: 800,
                                    cursor: 'pointer'
                                  }}
                                >
                                  Fill Online Rem.
                                </button>
                              </div>

                              {/* Cash Amount Field */}
                              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                  <label style={{ fontSize: '11px', fontWeight: 800, color: '#10b981' }}>
                                    💵 {t('cash_amount', 'Cash Amount')} (₹)
                                  </label>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const tot = parseFloat(billData?.final_amount || 0);
                                      const online = parseFloat(partialOnlineAmount || 0);
                                      const rem = Math.max(0, Math.round((tot - online) * 100) / 100);
                                      setPartialCashAmount(String(rem));
                                    }}
                                    style={{ fontSize: '10px', background: 'none', border: 'none', color: '#10b981', fontWeight: 800, cursor: 'pointer', textDecoration: 'underline' }}
                                  >
                                    {t('fill_balance', 'Fill Balance')}
                                  </button>
                                </div>
                                <input
                                  type="number"
                                  min="0"
                                  max={billData?.final_amount || undefined}
                                  step="any"
                                  placeholder="0.00"
                                  value={partialCashAmount}
                                  onChange={(e) => setPartialCashAmount(e.target.value)}
                                  style={{
                                    padding: '10px 12px',
                                    borderRadius: '10px',
                                    border: '1px solid var(--border-color)',
                                    backgroundColor: 'var(--bg-base)',
                                    color: 'var(--text-primary)',
                                    fontWeight: 800,
                                    fontSize: '14px',
                                    outline: 'none',
                                    width: '100%',
                                    boxSizing: 'border-box'
                                  }}
                                />
                              </div>

                              {/* Online Amount Field */}
                              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                  <label style={{ fontSize: '11px', fontWeight: 800, color: '#0ea5e9' }}>
                                    💳 {t('online_amount', 'Online Amount')} (₹)
                                  </label>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const tot = parseFloat(billData?.final_amount || 0);
                                      const cash = parseFloat(partialCashAmount || 0);
                                      const rem = Math.max(0, Math.round((tot - cash) * 100) / 100);
                                      setPartialOnlineAmount(String(rem));
                                    }}
                                    style={{ fontSize: '10px', background: 'none', border: 'none', color: '#0ea5e9', fontWeight: 800, cursor: 'pointer', textDecoration: 'underline' }}
                                  >
                                    {t('fill_balance', 'Fill Balance')}
                                  </button>
                                </div>
                                <input
                                  type="number"
                                  min="0"
                                  max={billData?.final_amount || undefined}
                                  step="any"
                                  placeholder="0.00"
                                  value={partialOnlineAmount}
                                  onChange={(e) => setPartialOnlineAmount(e.target.value)}
                                  style={{
                                    padding: '10px 12px',
                                    borderRadius: '10px',
                                    border: '1px solid var(--border-color)',
                                    backgroundColor: 'var(--bg-base)',
                                    color: 'var(--text-primary)',
                                    fontWeight: 800,
                                    fontSize: '14px',
                                    outline: 'none',
                                    width: '100%',
                                    boxSizing: 'border-box'
                                  }}
                                />
                              </div>

                              {/* Summary & Difference Calculation Banner */}
                              {(() => {
                                const billTotal = parseFloat(billData?.final_amount || 0);
                                const cash = parseFloat(partialCashAmount || 0);
                                const online = parseFloat(partialOnlineAmount || 0);
                                const totalPaid = Math.round((cash + online) * 100) / 100;
                                const roundedTotal = Math.round(billTotal * 100) / 100;
                                const diff = Math.round((roundedTotal - totalPaid) * 100) / 100;
                                const isMatch = Math.abs(diff) < 0.01 && (cash > 0 || online > 0);
                                const isUnder = diff > 0.009;
                                const isOver = diff < -0.009;

                                return (
                                  <div style={{
                                    padding: '10px 12px',
                                    borderRadius: '10px',
                                    backgroundColor: isMatch ? 'rgba(16,185,129,0.1)' : isOver ? 'rgba(239,68,68,0.1)' : 'rgba(245,158,11,0.1)',
                                    border: `1px solid ${isMatch ? '#10b981' : isOver ? '#ef4444' : '#f59e0b'}`,
                                    display: 'flex',
                                    flexDirection: 'column',
                                    gap: '4px'
                                  }}>
                                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', fontWeight: 800 }}>
                                      <span style={{ color: 'var(--text-secondary)' }}>{t('total_paid', 'Total Paid')}:</span>
                                      <span style={{ color: isMatch ? '#10b981' : isOver ? '#ef4444' : '#f59e0b', fontWeight: 900 }}>
                                        ₹{totalPaid.toFixed(2)} / ₹{roundedTotal.toFixed(2)}
                                      </span>
                                    </div>
                                    {isMatch ? (
                                      <div style={{ color: '#10b981', fontSize: '11px', fontWeight: 900, display: 'flex', alignItems: 'center', gap: '4px' }}>
                                        ✓ {t('amounts_match_ready', 'Amounts match! Ready to settle.')}
                                      </div>
                                    ) : isUnder ? (
                                      <div style={{ color: '#f59e0b', fontSize: '11px', fontWeight: 900 }}>
                                        ⚠️ ₹{diff.toFixed(2)} {t('remaining_to_allocate', 'remaining to allocate')}
                                      </div>
                                    ) : isOver ? (
                                      <div style={{ color: '#ef4444', fontSize: '11px', fontWeight: 900 }}>
                                        ❌ ₹{Math.abs(diff).toFixed(2)} {t('excess_amount', 'excess amount (exceeds bill)')}
                                      </div>
                                    ) : (
                                      <div style={{ color: '#f59e0b', fontSize: '11px', fontWeight: 800 }}>
                                        Enter cash and online payment amounts
                                      </div>
                                    )}
                                  </div>
                                );
                              })()}
                            </div>
                          )}

                         {selectedPaymentMethod === 'credit' && (
                           <div style={{ marginTop: '4px', display: 'flex', flexDirection: 'column', gap: '10px', textAlign: 'left' }}>
                             {/* Compact Customer / Vendor segmented toggle */}
                             <div style={{ display: 'flex', gap: '4px', padding: '3px', borderRadius: '9px', backgroundColor: 'var(--bg-card)', border: '1px solid var(--bg-border)' }}>
                               <button 
                                 type="button" 
                                 className="btn-no-override"
                                 onClick={() => setPartyType('customer')}
                                 style={{ 
                                   flex: 1, 
                                   padding: '7px 10px', 
                                   borderRadius: '6px', 
                                   fontSize: '12px', 
                                   fontWeight: 700, 
                                   backgroundColor: partyType === 'customer' ? '#0ea5e9' : 'transparent', 
                                   color: partyType === 'customer' ? '#ffffff' : 'var(--text-secondary)', 
                                   border: 'none', 
                                   cursor: 'pointer', 
                                   transition: 'all 0.15s'
                                 }}
                               >
                                 Customer
                               </button>
                               <button 
                                 type="button" 
                                 className="btn-no-override"
                                 onClick={() => { setPartyType('vendor'); setIsSavedCustomerOpen(false); }}
                                 style={{ 
                                   flex: 1, 
                                   padding: '7px 10px', 
                                   borderRadius: '6px', 
                                   fontSize: '12px', 
                                   fontWeight: 700, 
                                   backgroundColor: partyType === 'vendor' ? '#0ea5e9' : 'transparent', 
                                   color: partyType === 'vendor' ? '#ffffff' : 'var(--text-secondary)', 
                                   border: 'none', 
                                   cursor: 'pointer', 
                                   transition: 'all 0.15s'
                                 }}
                               >
                                 Vendor
                               </button>
                             </div>
 
                             {partyType === 'customer' ? (
                               <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                                 {savedCustomers.length > 0 && (
                                   <div ref={savedCustomerDropdownRef} style={{ position: 'relative' }}>
                                     <button
                                       type="button"
                                       className="btn-no-override"
                                       onClick={() => {
                                         setIsSavedCustomerOpen(prev => {
                                           if (!prev) setSavedCustomerSearch('');
                                           return !prev;
                                         });
                                       }}
                                       style={{
                                         width: '100%',
                                         padding: '8px 10px',
                                         borderRadius: '8px',
                                         border: `1px solid ${isSavedCustomerOpen ? '#0ea5e9' : 'var(--bg-border)'}`,
                                         backgroundColor: 'var(--bg-card)',
                                         color: selectedCustomerId ? 'var(--text-primary)' : 'var(--text-secondary)',
                                         fontSize: '12px',
                                         fontWeight: 600,
                                         display: 'flex',
                                         alignItems: 'center',
                                         justifyContent: 'space-between',
                                         gap: '8px',
                                         cursor: 'pointer',
                                         boxSizing: 'border-box',
                                         textAlign: 'left'
                                       }}
                                     >
                                       <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1 }}>
                                         {selectedCustomerId
                                           ? (() => {
                                               const sel = savedCustomers.find(c => String(c.customer_phone) === String(selectedCustomerId));
                                               return sel ? `${sel.customer_name} (${sel.customer_phone})` : '-- Select Saved Customer --';
                                             })()
                                           : 'Select Saved Customer'}
                                       </span>
                                       <span style={{ display: 'flex', alignItems: 'center', gap: '4px', flexShrink: 0 }}>
                                         {selectedCustomerId && (
                                           <span
                                             role="button"
                                             aria-label="Clear selected customer"
                                             onClick={(e) => {
                                               e.stopPropagation();
                                               setSelectedCustomerId('');
                                               setCustomerName('');
                                               setCustomerPhone('');
                                             }}
                                             style={{ display: 'inline-flex', alignItems: 'center', padding: '1px', color: 'var(--text-muted)', cursor: 'pointer' }}
                                           >
                                             <X size={13} />
                                           </span>
                                         )}
                                         <ChevronDown size={14} style={{ color: 'var(--text-muted)', transform: isSavedCustomerOpen ? 'rotate(180deg)' : 'rotate(0deg)', transition: 'transform 0.15s' }} />
                                       </span>
                                     </button>

                                     {isSavedCustomerOpen && (
                                       <div
                                         style={{
                                           position: 'absolute',
                                           top: 'calc(100% + 4px)',
                                           left: 0,
                                           right: 0,
                                           zIndex: 80,
                                           backgroundColor: 'var(--bg-card)',
                                           border: '1px solid var(--bg-border)',
                                           borderRadius: '10px',
                                           boxShadow: '0 14px 32px rgba(0, 0, 0, 0.28)',
                                           overflow: 'hidden',
                                           display: 'flex',
                                           flexDirection: 'column'
                                         }}
                                       >
                                         {/* Search Box at Top */}
                                         <div style={{ padding: '7px', borderBottom: '1px solid var(--bg-border)', backgroundColor: 'var(--bg-base)', position: 'relative' }}>
                                           <Search size={13} style={{ position: 'absolute', left: '15px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)', pointerEvents: 'none' }} />
                                           <input
                                             ref={savedCustomerSearchRef}
                                             type="text"
                                             value={savedCustomerSearch}
                                             onChange={e => setSavedCustomerSearch(e.target.value)}
                                             placeholder="Search name or mobile..."
                                             style={{
                                               width: '100%',
                                               padding: '6px 26px 6px 28px',
                                               borderRadius: '6px',
                                               border: '1px solid var(--bg-border)',
                                               backgroundColor: 'var(--bg-card)',
                                               color: 'var(--text-primary)',
                                               fontSize: '12px',
                                               fontWeight: 500,
                                               outline: 'none',
                                               boxSizing: 'border-box'
                                             }}
                                           />
                                           {savedCustomerSearch && (
                                             <button
                                               type="button"
                                               onClick={() => { setSavedCustomerSearch(''); savedCustomerSearchRef.current?.focus(); }}
                                               style={{ position: 'absolute', right: '13px', top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', padding: 0, cursor: 'pointer', color: 'var(--text-muted)', display: 'flex' }}
                                             >
                                               <X size={12} />
                                             </button>
                                           )}
                                         </div>

                                         {/* Scrollable List showing 10-12+ customers */}
                                         <div style={{ maxHeight: '360px', overflowY: 'auto', padding: '4px' }}>
                                           {filteredSavedCustomers.length === 0 ? (
                                             <div style={{ padding: '12px 10px', textAlign: 'center', fontSize: '12px', color: 'var(--text-muted)' }}>
                                               No matching customer found
                                             </div>
                                           ) : (
                                             filteredSavedCustomers.map(c => {
                                               const isSelected = String(selectedCustomerId) === String(c.customer_phone);
                                               return (
                                                 <button
                                                   key={c.customer_phone}
                                                   type="button"
                                                   onClick={() => {
                                                     setSelectedCustomerId(c.customer_phone);
                                                     setCustomerName(c.customer_name || '');
                                                     setCustomerPhone(c.customer_phone || '');
                                                     setSavedCustomerSearch('');
                                                     setIsSavedCustomerOpen(false);
                                                   }}
                                                   style={{
                                                     width: '100%',
                                                     padding: '6px 8px',
                                                     borderRadius: '6px',
                                                     border: 'none',
                                                     backgroundColor: isSelected ? 'rgba(14, 165, 233, 0.14)' : 'transparent',
                                                     color: 'var(--text-primary)',
                                                     display: 'flex',
                                                     alignItems: 'center',
                                                     justifyContent: 'space-between',
                                                     gap: '8px',
                                                     cursor: 'pointer',
                                                     textAlign: 'left',
                                                     fontSize: '12px',
                                                     lineHeight: 1.25
                                                   }}
                                                   onMouseEnter={e => { if (!isSelected) e.currentTarget.style.backgroundColor = 'var(--bg-base)'; }}
                                                   onMouseLeave={e => { if (!isSelected) e.currentTarget.style.backgroundColor = 'transparent'; }}
                                                 >
                                                   <span style={{ display: 'flex', alignItems: 'center', gap: '6px', minWidth: 0, flex: 1 }}>
                                                     <span style={{ fontWeight: isSelected ? 700 : 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                                       {c.customer_name}
                                                     </span>
                                                     <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 500, whiteSpace: 'nowrap', flexShrink: 0 }}>
                                                       {c.customer_phone}
                                                     </span>
                                                   </span>
                                                   {isSelected && <Check size={13} color="#0ea5e9" style={{ flexShrink: 0 }} />}
                                                 </button>
                                               );
                                             })
                                           )}
                                         </div>
                                         <div style={{ padding: '4px 10px', borderTop: '1px solid var(--bg-border)', backgroundColor: 'var(--bg-base)', fontSize: '10px', fontWeight: 600, color: 'var(--text-muted)', display: 'flex', justifyContent: 'space-between' }}>
                                           <span>{filteredSavedCustomers.length} customer{filteredSavedCustomers.length === 1 ? '' : 's'}</span>
                                           <span>Esc to close</span>
                                         </div>
                                       </div>
                                     )}
                                   </div>
                                 )}
                                 <div style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
                                   <label style={{ fontSize: '10px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Customer Name</label>
                                   <input 
                                     placeholder="Enter customer name"
                                     value={customerName}
                                     onChange={e => setCustomerName(e.target.value)}
                                     style={{ 
                                       padding: '8px 10px', 
                                       borderRadius: '8px', 
                                       border: '1px solid var(--bg-border)', 
                                       backgroundColor: 'var(--bg-card)', 
                                       color: 'var(--text-primary)', 
                                       fontWeight: 600, 
                                       fontSize: '12.5px', 
                                       outline: 'none', 
                                       width: '100%', 
                                       boxSizing: 'border-box'
                                     }}
                                   />
                                 </div>
                                 <div style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
                                   <label style={{ fontSize: '10px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Mobile Number</label>
                                   <input 
                                     placeholder="Enter mobile number"
                                     value={customerPhone}
                                     onChange={async (e) => {
                                       const val = e.target.value;
                                       setCustomerPhone(val);
                                       const match = savedCustomers.find(c => String(c.customer_phone) === val.trim());
                                       if (match) {
                                         setSelectedCustomerId(match.customer_phone);
                                         if (!customerName) setCustomerName(match.customer_name);
                                       } else {
                                         setSelectedCustomerId('');
                                       }
                                       if (val.trim().length >= 10 && !match) {
                                         try {
                                           const res = await api.get('/credit/customers/lookup', { params: { phone: val.trim() } });
                                           if (res.data && res.data.customer_name && !customerName) {
                                             setCustomerName(res.data.customer_name);
                                             toast.success(`Found customer: ${res.data.customer_name}`, { id: 'cust-lookup' });
                                           }
                                         } catch (err) {}
                                       }
                                     }}
                                     style={{ 
                                       padding: '8px 10px', 
                                       borderRadius: '8px', 
                                       border: '1px solid var(--bg-border)', 
                                       backgroundColor: 'var(--bg-card)', 
                                       color: 'var(--text-primary)', 
                                       fontWeight: 600, 
                                       fontSize: '12.5px', 
                                       outline: 'none', 
                                       width: '100%', 
                                       boxSizing: 'border-box'
                                     }}
                                   />
                                 </div>
                               </div>
                             ) : (
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                                  <label style={{ fontSize: '10px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Vendor</label>
                                  {vendors.length === 0 ? (
                                    <div style={{ color: 'var(--text-muted)', fontSize: '12px', textAlign: 'center', padding: '10px', backgroundColor: 'var(--bg-card)', borderRadius: '8px', border: '1px dashed var(--bg-border)' }}>No vendors registered.</div>
                                  ) : (
                                    <select 
                                      value={selectedVendorId || ''} 
                                      onChange={(e) => setSelectedVendorId(e.target.value)}
                                      style={{
                                        padding: '8px 10px', 
                                        borderRadius: '8px', 
                                        border: '1px solid var(--bg-border)', 
                                        backgroundColor: 'var(--bg-card)', 
                                        color: 'var(--text-primary)', 
                                        fontWeight: 600, 
                                        fontSize: '12.5px', 
                                        outline: 'none', 
                                        width: '100%', 
                                        boxSizing: 'border-box',
                                        cursor: 'pointer'
                                      }}
                                    >
                                      <option value="" disabled>Select Vendor</option>
                                      {vendors.map(v => (
                                        <option key={v.id} value={v.id}>{v.name} {v.phone ? `(${v.phone})` : ''}</option>
                                      ))}
                                    </select>
                                  )}
                                </div>
                              )}
                           </div>
                         )}
                       </div>
                     )}
                  </div>
 
                  {user?.whatsAppBillingEnabled && selectedPaymentMethod !== 'credit' && (
                     <div style={{ backgroundColor: 'var(--bg-card)', padding: '10px 12px', borderRadius: '10px', display: 'flex', alignItems: 'center', gap: '8px', border: '1px solid var(--bg-border)' }}>
                        <Phone size={15} style={{ color: 'var(--text-muted)' }} />
                        <input 
                           placeholder="Enter Mobile No" 
                           value={customerPhone} 
                           onChange={(e) => setCustomerPhone(e.target.value)}
                           style={{ border: 'none', width: '100%', outline: 'none', fontWeight: 600, fontSize: '13px', background: 'transparent', color: 'var(--text-primary)' }}
                        />
                     </div>
                   )}

                  <div style={{ display: 'flex', gap: '8px', flexWrap: 'nowrap' }}>
                     {selectedPaymentMethod === 'credit' && !billData.is_paid && (
                       <button
                         type="button"
                         className="btn-no-override"
                         onClick={() => confirmPayment('credit')}
                         style={{ flex: 1.25, padding: '10px 8px', borderRadius: '8px', backgroundColor: '#10b981', color: '#ffffff', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '5px', fontWeight: 700, fontSize: '12px', whiteSpace: 'nowrap' }}
                       >
                         <CheckCircle size={14} /> Settle (No Print)
                       </button>
                     )}
                     <button onClick={printBill} style={{ flex: 1, padding: '10px 8px', borderRadius: '8px', backgroundColor: '#3b82f6', color: 'white', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '5px', fontWeight: 700, fontSize: '12px', whiteSpace: 'nowrap' }}>
                        <Printer size={14} /> {!billData.is_paid ? 'Print' : 'Re-Print'}
                     </button>
                     {settleWithoutPrintEnabled && selectedPaymentMethod !== 'credit' && (
                       <button onClick={settleWithoutPrint} style={{ flex: 1, padding: '10px 8px', borderRadius: '8px', backgroundColor: '#10b981', color: 'white', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '5px', fontWeight: 700, fontSize: '12px', whiteSpace: 'nowrap' }}>
                          <CheckCircle size={14} /> Settle Only
                       </button>
                     )}
                     {user?.whatsAppBillingEnabled && selectedPaymentMethod !== 'credit' && (
                       <button onClick={shareViaWhatsApp} style={{ flex: 1, padding: '10px 8px', borderRadius: '8px', backgroundColor: '#22c55e', color: 'white', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '5px', fontWeight: 700, fontSize: '12px', whiteSpace: 'nowrap' }}>
                          <MessageCircle size={14} /> WhatsApp
                       </button>
                     )}
                 </div>
             </div>
            </div>
          </div>
        </div>
      )}
      {showCancelConfirmModal && (
        <div style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(0,0,0,0.75)', zIndex: 2000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px', backdropFilter: 'blur(4px)' }}>
          <div style={{ width: '100%', maxWidth: '420px', backgroundColor: 'var(--bg-card)', borderRadius: '24px', border: '1px solid var(--bg-border)', padding: '28px', boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.5)' }}>
            <h3 style={{ fontSize: '18px', fontWeight: 900, color: 'var(--text-primary)', margin: '0 0 12px' }}>
              Cancel Order & Clear Table
            </h3>
            <p style={{ fontSize: '14px', color: 'var(--text-secondary)', margin: '0 0 20px', lineHeight: '1.5' }}>
              Are you sure you want to cancel this order and clear Table {table.table_numberByFloor || table.table_number}? A record will be logged in Cancel Orders.
            </p>

            <div style={{ display: 'flex', gap: '12px' }}>
              <button 
                type="button" 
                onClick={() => setShowCancelConfirmModal(false)}
                style={{ flex: 1, padding: '12px', borderRadius: '12px', border: '1px solid var(--bg-border)', backgroundColor: 'var(--bg-base)', color: 'var(--text-primary)', fontWeight: 800, cursor: 'pointer' }}
              >
                Keep Order
              </button>
              <button 
                type="button" 
                onClick={handleConfirmClearTable}
                style={{ flex: 1, padding: '12px', borderRadius: '12px', border: 'none', backgroundColor: '#ef4444', color: 'white', fontWeight: 900, cursor: 'pointer' }}
              >
                Confirm Cancel
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Custom Delete Partner Modal */}
      {partnerToDelete && (
        <div style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(0, 0, 0, 0.8)', backdropFilter: 'blur(8px)', zIndex: 10000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}>
          <div style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-color)', borderRadius: '24px', padding: '24px', maxWidth: '400px', width: '100%', boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.5)', textAlign: 'center' }}>
            <div style={{ width: '48px', height: '48px', borderRadius: '50%', backgroundColor: 'rgba(239, 68, 68, 0.15)', color: '#ef4444', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px' }}>
              <Trash2 size={24} />
            </div>
            <h3 style={{ fontSize: '18px', fontWeight: 800, color: 'var(--text-primary)', margin: '0 0 8px' }}>Remove Delivery Partner?</h3>
            <p style={{ fontSize: '14px', color: 'var(--text-secondary)', margin: '0 0 24px', lineHeight: 1.5 }}>
              Are you sure you want to remove <strong style={{ color: 'var(--text-primary)' }}>"{partnerToDelete}"</strong>? This service option will be removed from your counter options.
            </p>
            <div style={{ display: 'flex', gap: '12px' }}>
              <button
                type="button"
                onClick={() => setPartnerToDelete(null)}
                style={{ flex: 1, padding: '12px', borderRadius: '12px', border: '1px solid var(--border-color)', backgroundColor: 'var(--bg-base)', color: 'var(--text-primary)', fontWeight: 700, fontSize: '14px', cursor: 'pointer' }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const updated = customDeliveryPartners.filter(p => p !== partnerToDelete);
                  setCustomDeliveryPartners(updated);
                  localStorage.setItem('cfg_custom_delivery_partners', JSON.stringify(updated));
                  if (selectedDeliveryPartner === partnerToDelete) setSelectedDeliveryPartner('');
                  toast.success(`Removed ${partnerToDelete}`);
                  setPartnerToDelete(null);
                }}
                style={{ flex: 1, padding: '12px', borderRadius: '12px', border: 'none', backgroundColor: '#ef4444', color: '#ffffff', fontWeight: 800, fontSize: '14px', cursor: 'pointer', boxShadow: '0 4px 12px rgba(239, 68, 68, 0.3)' }}
              >
                Yes, Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Custom Rename Partner Modal */}
      {partnerToRename && (
        <div style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(0, 0, 0, 0.8)', backdropFilter: 'blur(8px)', zIndex: 10000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}>
          <div style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-color)', borderRadius: '24px', padding: '24px', maxWidth: '400px', width: '100%', boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.5)' }}>
            <div style={{ width: '48px', height: '48px', borderRadius: '50%', backgroundColor: 'rgba(168, 85, 247, 0.15)', color: '#a855f7', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px' }}>
              <Edit2 size={24} />
            </div>
            <h3 style={{ fontSize: '18px', fontWeight: 800, color: 'var(--text-primary)', margin: '0 0 8px', textAlign: 'center' }}>Rename Delivery Service</h3>
            <p style={{ fontSize: '13px', color: 'var(--text-secondary)', margin: '0 0 16px', textAlign: 'center' }}>
              Enter a new name for <strong style={{ color: 'var(--text-primary)' }}>"{partnerToRename}"</strong>
            </p>
            <input
              type="text"
              value={renameValue}
              onChange={(e) => setRenameValue(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  if (renameValue.trim() && renameValue.trim() !== partnerToRename) {
                    const updated = customDeliveryPartners.map(p => p === partnerToRename ? renameValue.trim() : p);
                    setCustomDeliveryPartners(updated);
                    localStorage.setItem('cfg_custom_delivery_partners', JSON.stringify(updated));
                    if (selectedDeliveryPartner === partnerToRename) setSelectedDeliveryPartner(renameValue.trim());
                    toast.success(`Renamed to ${renameValue.trim()}`);
                  }
                  setPartnerToRename(null);
                }
              }}
              placeholder="Delivery Service Name"
              style={{ width: '100%', padding: '12px 16px', borderRadius: '12px', border: '1px solid var(--border-color)', backgroundColor: 'var(--bg-base)', color: 'var(--text-primary)', fontSize: '14px', outline: 'none', marginBottom: '20px', boxSizing: 'border-box' }}
              autoFocus
            />
            <div style={{ display: 'flex', gap: '12px' }}>
              <button
                type="button"
                onClick={() => setPartnerToRename(null)}
                style={{ flex: 1, padding: '12px', borderRadius: '12px', border: '1px solid var(--border-color)', backgroundColor: 'var(--bg-base)', color: 'var(--text-primary)', fontWeight: 700, fontSize: '14px', cursor: 'pointer' }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  if (renameValue.trim() && renameValue.trim() !== partnerToRename) {
                    const updated = customDeliveryPartners.map(p => p === partnerToRename ? renameValue.trim() : p);
                    setCustomDeliveryPartners(updated);
                    localStorage.setItem('cfg_custom_delivery_partners', JSON.stringify(updated));
                    if (selectedDeliveryPartner === partnerToRename) setSelectedDeliveryPartner(renameValue.trim());
                    toast.success(`Renamed to ${renameValue.trim()}`);
                  }
                  setPartnerToRename(null);
                }}
                style={{ flex: 1, padding: '12px', borderRadius: '12px', border: 'none', backgroundColor: '#a855f7', color: '#ffffff', fontWeight: 800, fontSize: '14px', cursor: 'pointer', boxShadow: '0 4px 12px rgba(168, 85, 247, 0.3)' }}
              >
                Save
              </button>
            </div>
          </div>
        </div>
      )}

      <SwapModal isOpen={isSwapModalOpen} onClose={() => setSwapModalOpen(false)} tables={allTables} floors={passedFloors} onSwap={handleSwapTable} currentTable={table} />
    </div>
  );
};

export default OrderModal;
