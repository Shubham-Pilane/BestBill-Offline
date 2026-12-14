import { useState, useEffect, useMemo } from 'react';
import api from '../services/api';
import { toast } from 'react-hot-toast';
import { Receipt, History, IndianRupee, Calendar, Search, Ban, CheckCircle, Phone, Printer, MessageCircle, BarChart2, Download, ArrowLeft, ArrowUp, ArrowDown, Edit2, Lock, Eye, EyeOff } from 'lucide-react';
import { QRCodeCanvas } from 'qrcode.react';
import { useAuth } from '../context/AuthContext';
import EditBillModal from '../components/EditBillModal';
import pdfMake from 'pdfmake/build/pdfmake';
import pdfFonts from 'pdfmake/build/vfs_fonts';

if (pdfFonts && pdfFonts.pdfMake) {
  pdfMake.vfs = pdfFonts.pdfMake.vfs;
}

const BillingHistory = () => {
    const { user } = useAuth();
    const [authChecking, setAuthChecking] = useState(true);
    const [isUnlocked, setIsUnlocked] = useState(false);
    const [billingPasswordInput, setBillingPasswordInput] = useState('');
    const [showBillingPwd, setShowBillingPwd] = useState(false);
    const [billingPasswordError, setBillingPasswordError] = useState('');
    const [verifyingBillingPwd, setVerifyingBillingPwd] = useState(false);

    const [bills, setBills] = useState([]);
    const [loading, setLoading] = useState(true);
    const [searchTerm, setSearchTerm] = useState('');
    const [selectedBill, setSelectedBill] = useState(null);
    const [editingBill, setEditingBill] = useState(null);
    const [customerPhone, setCustomerPhone] = useState('');
    const [currentPage, setCurrentPage] = useState(1);
    const itemsPerPage = 15;
    const [allItems, setAllItems] = useState([]);
    const [paymentFilter, setPaymentFilter] = useState('ALL');
    const [dateFilter, setDateFilter] = useState('today'); // 'today', 'yesterday', 'specific', 'all'
    const [specificDate, setSpecificDate] = useState(() => {
        const d = new Date();
        const year = d.getFullYear();
        const month = String(d.getMonth() + 1).padStart(2, '0');
        const day = String(d.getDate()).padStart(2, '0');
        return `${year}-${month}-${day}`;
    });

    const formatLocalDate = (d) => {
        const dateObj = d instanceof Date ? d : new Date(d);
        if (isNaN(dateObj.getTime())) return '';
        const year = dateObj.getFullYear();
        const month = String(dateObj.getMonth() + 1).padStart(2, '0');
        const day = String(dateObj.getDate()).padStart(2, '0');
        return `${year}-${month}-${day}`;
    };

    const getCurrentWeekRange = () => {
        const now = new Date();
        const dayOfWeek = now.getDay();
        const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
        const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() + diffToMonday);
        const sunday = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 6);
        return {
            start: formatLocalDate(monday),
            end: formatLocalDate(sunday)
        };
    };

    const [activeView, setActiveView] = useState('history'); // 'history' or 'analytics'
    const [analyticsFilter, setAnalyticsFilter] = useState('Daily'); // 'Daily', 'Weekly', 'Monthly', 'Specific', 'Custom', 'Year'
    const [selectedMonth, setSelectedMonth] = useState(new Date().getMonth().toString());
    const [selectedYear, setSelectedYear] = useState(new Date().getFullYear().toString());
    const [analyticsSpecificDate, setAnalyticsSpecificDate] = useState(() => formatLocalDate(new Date()));
    const [startDate, setStartDate] = useState(() => formatLocalDate(new Date()));
    const [endDate, setEndDate] = useState(() => formatLocalDate(new Date()));
    const [itemSortConfig, setItemSortConfig] = useState({ key: 'quantity', direction: 'desc' });
    const [itemSearchTerm, setItemSearchTerm] = useState('');
    const [analyticsPage, setAnalyticsPage] = useState(1);
    const analyticsItemsPerPage = 15;
    const [totalExpenses, setTotalExpenses] = useState(0);

    const fetchExpensesForAnalytics = async () => {
        try {
            let expFilter = 'Today';
            let sDate = startDate;
            let eDate = endDate;

            if (analyticsFilter === 'Daily') {
                expFilter = 'Today';
            } else if (analyticsFilter === 'Weekly') {
                expFilter = 'Custom';
                const { start, end } = getCurrentWeekRange();
                sDate = start;
                eDate = end;
            } else if (analyticsFilter === 'Monthly') {
                expFilter = 'Custom';
                const y = parseInt(selectedYear, 10);
                const m = parseInt(selectedMonth, 10);
                sDate = formatLocalDate(new Date(y, m, 1));
                eDate = formatLocalDate(new Date(y, m + 1, 0));
            } else if (analyticsFilter === 'Specific') {
                expFilter = 'Custom';
                sDate = analyticsSpecificDate;
                eDate = analyticsSpecificDate;
            } else if (analyticsFilter === 'Custom') {
                expFilter = 'Custom';
                sDate = startDate;
                eDate = endDate;
            } else if (analyticsFilter === 'Year') {
                expFilter = 'Custom';
                sDate = `${selectedYear}-01-01`;
                eDate = `${selectedYear}-12-31`;
            } else if (analyticsFilter === 'All') {
                expFilter = 'All Time';
            }

            const res = await api.get('/expenses/summary', {
                params: {
                    filter: expFilter,
                    startDate: sDate,
                    endDate: eDate
                }
            });
            setTotalExpenses(parseFloat(res.data.total_expenses || 0));
        } catch (err) {
            console.error('Failed to fetch expenses for analytics', err);
        }
    };

    useEffect(() => {
        let active = true;
        const checkAccessLock = async () => {
            try {
                const res = await api.get('/hotel/internal-passwords/status');
                if (!active) return;
                if (!res.data?.hasBillingHistoryPassword) {
                    setIsUnlocked(true);
                } else {
                    setIsUnlocked(false);
                    setLoading(false);
                }
            } catch (err) {
                if (!active) return;
                setIsUnlocked(true);
            } finally {
                if (active) setAuthChecking(false);
            }
        };
        checkAccessLock();
        return () => {
            active = false;
        };
    }, []);

    useEffect(() => {
        if (isUnlocked) {
            fetchExpensesForAnalytics();
        }
    }, [isUnlocked, analyticsFilter, selectedMonth, selectedYear, analyticsSpecificDate, startDate, endDate]);

    const fetchHistory = async () => {
        setLoading(true);
        try {
            const res = await api.get('/bills/history');
            const data = Array.isArray(res.data) ? res.data : [];
            // Parse items_json if it exists (from our backend modification)
            const parsedData = data.map(b => {
                let parsedItems = [];
                if (b.items_json) {
                    try {
                        parsedItems = JSON.parse(b.items_json);
                    } catch (e) {}
                }
                return { ...b, parsedItems };
            });
            setBills(parsedData);
            
            // Fetch all items for translation
            const itemsRes = await api.get('/menu/items');
            setAllItems(Array.isArray(itemsRes.data) ? itemsRes.data : []);
        } catch (err) {
            toast.error('Failed to load transaction history');
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        if (isUnlocked) {
            fetchHistory();
        }
    }, [isUnlocked]);

    const handleUnlockBillingHistory = async (e) => {
        e.preventDefault();
        if (!billingPasswordInput.trim()) {
            setBillingPasswordError('Wrong Password');
            return;
        }
        setVerifyingBillingPwd(true);
        setBillingPasswordError('');
        try {
            const res = await api.post('/hotel/internal-passwords/verify', {
                target: 'billingHistory',
                password: billingPasswordInput
            });
            if (res.data?.valid) {
                setBillingPasswordInput('');
                setLoading(true);
                setIsUnlocked(true);
            } else {
                setBillingPasswordError('Wrong Password');
                toast.error('Wrong Password');
            }
        } catch (err) {
            const msg = err.response?.data?.message || 'Wrong Password';
            setBillingPasswordError(msg);
            toast.error(msg);
        } finally {
            setVerifyingBillingPwd(false);
        }
    };

    // --- Helper for detecting Parcel ---
    const isParcel = (tableNo) => {
        return tableNo && tableNo.toLowerCase().includes('parcel');
    };

    // Helper to extract cash & online amounts accurately for single & partial payment bills
    const getBillCashAndOnline = (b) => {
        const finalAmt = parseFloat(b.final_amount ?? b.total_amount ?? 0);
        const method = (b.payment_method || '').toLowerCase();
        if (method === 'partial') {
            const c = parseFloat(b.cash_amount != null ? b.cash_amount : 0);
            const o = parseFloat(b.online_amount != null ? b.online_amount : 0);
            return { cash: c, online: o };
        } else if (method === 'cash') {
            const c = b.cash_amount != null && parseFloat(b.cash_amount) > 0 ? parseFloat(b.cash_amount) : finalAmt;
            return { cash: c, online: 0 };
        } else if (method === 'credit') {
            return { cash: 0, online: 0 };
        } else {
            // upi / online / default
            const o = b.online_amount != null && parseFloat(b.online_amount) > 0 ? parseFloat(b.online_amount) : finalAmt;
            return { cash: 0, online: o };
        }
    };

    const parseBillDate = (dateInput) => {
        if (!dateInput) return null;
        if (dateInput instanceof Date) return isNaN(dateInput.getTime()) ? null : dateInput;
        const raw = String(dateInput).trim();
        // SQLite CURRENT_TIMESTAMP in db.js is stored in localtime ("YYYY-MM-DD HH:MM:SS")
        const normalized = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(\.\d+)?$/.test(raw)
            ? raw.replace(' ', 'T')
            : raw;
        const d = new Date(normalized);
        return isNaN(d.getTime()) ? null : d;
    };

    // Helper to extract local date string YYYY-MM-DD
    const getLocalDateString = (dateInput) => {
        const d = parseBillDate(dateInput);
        if (!d) return '';
        const year = d.getFullYear();
        const month = String(d.getMonth() + 1).padStart(2, '0');
        const day = String(d.getDate()).padStart(2, '0');
        return `${year}-${month}-${day}`;
    };

    // --- History View Logic ---
    const filteredBills = useMemo(() => {
        const todayStr = getLocalDateString(new Date());
        const yDate = new Date();
        yDate.setDate(yDate.getDate() - 1);
        const yesterdayStr = getLocalDateString(yDate);

        return bills.filter(b => {
            // Date Filter
            const bDateStr = getLocalDateString(b.created_at);
            if (dateFilter === 'today' && bDateStr !== todayStr) return false;
            if (dateFilter === 'yesterday' && bDateStr !== yesterdayStr) return false;
            if (dateFilter === 'specific' && bDateStr !== specificDate) return false;
            // 'all' includes all dates

            // Payment Filter
            if (paymentFilter !== 'ALL') {
                const method = (b.payment_method || 'cash').toLowerCase();
                if (paymentFilter === 'cash' && method !== 'cash') return false;
                if (paymentFilter === 'online' && method !== 'upi' && method !== 'online') return false;
                if (paymentFilter === 'partial' && method !== 'partial') return false;
                if (paymentFilter === 'credit' && method !== 'credit') return false;
            }

            // Search Filter
            const s = (searchTerm || '').trim().toLowerCase();
            if (!s) return true;
            const bNum = (b.bill_number != null ? b.bill_number : '').toString();
            const bId = (b.id != null ? b.id : '').toString();
            const matchesSearch = bNum.includes(s) || 
                                  bId.includes(s) || 
                                  (b.table_number && b.table_number.toLowerCase().includes(s));
            return matchesSearch;
        });
    }, [bills, dateFilter, specificDate, searchTerm, paymentFilter]);

    useEffect(() => {
        setCurrentPage(1);
    }, [dateFilter, specificDate, paymentFilter, searchTerm]);

    const totalPages = Math.ceil(filteredBills.length / itemsPerPage);
    const currentBills = filteredBills.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage);

    const filteredRevenue = filteredBills.reduce((acc, b) => acc + parseFloat(b.final_amount || 0), 0);
    const todayBills = bills.filter(b => getLocalDateString(b.created_at) === getLocalDateString(new Date()));
    const todayRevenue = todayBills.reduce((acc, b) => acc + parseFloat(b.final_amount || 0), 0);

    // --- Analytics View Logic ---
    const getFilteredAnalyticsBills = () => {
        const todayStr = getLocalDateString(new Date());
        const weekRange = getCurrentWeekRange();

        return bills.filter(b => {
            if (analyticsFilter === 'All') return true;
            const billDate = parseBillDate(b.created_at);
            const billLocalDateStr = getLocalDateString(b.created_at);
            if (!billDate || !billLocalDateStr) return false;

            if (analyticsFilter === 'Daily') {
                return billLocalDateStr === todayStr;
            } else if (analyticsFilter === 'Weekly') {
                return billLocalDateStr >= weekRange.start && billLocalDateStr <= weekRange.end;
            } else if (analyticsFilter === 'Monthly') {
                return billDate.getMonth().toString() === selectedMonth && billDate.getFullYear().toString() === selectedYear;
            } else if (analyticsFilter === 'Specific') {
                return billLocalDateStr === analyticsSpecificDate;
            } else if (analyticsFilter === 'Custom') {
                return billLocalDateStr >= startDate && billLocalDateStr <= endDate;
            } else if (analyticsFilter === 'Year') {
                return billDate.getFullYear().toString() === selectedYear;
            }
            return false;
        });
    };

    const analyticsBills = getFilteredAnalyticsBills();

    const parcelBills = analyticsBills.filter(b => isParcel(b.table_number));
    const dineInBills = analyticsBills.filter(b => !isParcel(b.table_number));

    const totalParcelRevenue = parcelBills.reduce((acc, b) => acc + parseFloat(b.final_amount || 0), 0);
    const totalDineInRevenue = dineInBills.reduce((acc, b) => acc + parseFloat(b.final_amount || 0), 0);
    const grandTotalRevenue = totalParcelRevenue + totalDineInRevenue;

    const totalCashRevenue = analyticsBills
        .reduce((acc, b) => acc + getBillCashAndOnline(b).cash, 0);

    const totalOnlineRevenue = analyticsBills
        .reduce((acc, b) => acc + getBillCashAndOnline(b).online, 0);

    const itemSales = useMemo(() => {
        const itemMap = {};
        analyticsBills.forEach(b => {
            if (Array.isArray(b.parsedItems)) {
                b.parsedItems.forEach(item => {
                    const itemName = String(item.name || 'Other').trim() || 'Other';
                    const qty = Number(item.quantity || 0);
                    const unitPrice = Number(item.price || 0);
                    if (qty <= 0) return;

                    if (!itemMap[itemName]) {
                        itemMap[itemName] = {
                            name: itemName,
                            marathi_name: item.marathi_name || '',
                            price: unitPrice,
                            quantity: 0,
                            revenue: 0
                        };
                    }
                    itemMap[itemName].quantity += qty;
                    itemMap[itemName].revenue += (unitPrice * qty);
                    if (itemMap[itemName].quantity > 0) {
                        itemMap[itemName].price = itemMap[itemName].revenue / itemMap[itemName].quantity;
                    }
                });
            }
        });
        
        let arr = Object.values(itemMap);
        if (itemSearchTerm) {
            const term = itemSearchTerm.toLowerCase();
            arr = arr.filter(i => {
                const mrName = (i.marathi_name || allItems.find(a => a.name === i.name)?.marathi_name || '').toLowerCase();
                return i.name.toLowerCase().includes(term) || mrName.includes(term);
            });
        }
        
        arr.sort((a, b) => {
            if (a[itemSortConfig.key] < b[itemSortConfig.key]) {
                return itemSortConfig.direction === 'asc' ? -1 : 1;
            }
            if (a[itemSortConfig.key] > b[itemSortConfig.key]) {
                return itemSortConfig.direction === 'asc' ? 1 : -1;
            }
            return 0;
        });
        
        return arr;
    }, [analyticsBills, allItems, itemSortConfig, itemSearchTerm]);

    const totalItemQtySold = useMemo(() => itemSales.reduce((acc, i) => acc + i.quantity, 0), [itemSales]);
    const totalItemSalesRevenue = useMemo(() => itemSales.reduce((acc, i) => acc + i.revenue, 0), [itemSales]);

    useEffect(() => {
        setAnalyticsPage(1);
    }, [analyticsFilter, selectedMonth, selectedYear, analyticsSpecificDate, startDate, endDate, itemSearchTerm, itemSortConfig]);

    const analyticsTotalPages = Math.ceil(itemSales.length / analyticsItemsPerPage);
    const currentItemSales = itemSales.slice((analyticsPage - 1) * analyticsItemsPerPage, analyticsPage * analyticsItemsPerPage);

    // --- Yearly Analytics (12 Months) ---
    const yearlyData = useMemo(() => {
        if (analyticsFilter !== 'Year') return [];
        const months = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
        const data = months.map(m => ({ month: m, parcelRev: 0, dineInRev: 0, totalRev: 0, cashRev: 0, onlineRev: 0 }));
        
        bills.forEach(b => {
            const d = parseBillDate(b.created_at);
            if (d && d.getFullYear().toString() === selectedYear) {
                const isP = isParcel(b.table_number);
                const amt = parseFloat(b.final_amount || 0);
                const { cash: billCash, online: billOnline } = getBillCashAndOnline(b);
                const mIdx = d.getMonth();
                if (isP) data[mIdx].parcelRev += amt;
                else data[mIdx].dineInRev += amt;
                data[mIdx].cashRev += billCash;
                data[mIdx].onlineRev += billOnline;
                data[mIdx].totalRev += amt;
            }
        });
        return data;
    }, [bills, analyticsFilter, selectedYear]);

    const uniqueYears = useMemo(() => {
        const parsedYears = bills
            .map(b => parseBillDate(b.created_at)?.getFullYear())
            .filter(y => Number.isFinite(y));
        const earliest = parsedYears.length > 0 ? Math.min(...parsedYears) : new Date().getFullYear();
        const years = [];
        for (let i = new Date().getFullYear(); i >= earliest; i--) years.push(i.toString());
        return years;
    }, [bills]);

    const analyticsFilterOptions = [
        { value: 'Daily', label: 'Daily' },
        { value: 'Weekly', label: 'Weekly' },
        { value: 'Monthly', label: 'Monthly' },
        { value: 'Specific', label: 'Specific Date' },
        { value: 'Custom', label: 'Custom Range' },
        { value: 'Year', label: 'Yearly' },
        { value: 'All', label: 'All' }
    ];

    const renderAnalyticsFilters = () => (
        <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', backgroundColor: 'var(--bg-base)', border: '1px solid var(--bg-border)', borderRadius: '8px', padding: '4px', gap: '4px', flexWrap: 'wrap' }}>
                {analyticsFilterOptions.map(opt => (
                    <button
                        key={opt.value}
                        type="button"
                        onClick={() => setAnalyticsFilter(opt.value)}
                        style={{
                            padding: '7px 12px',
                            borderRadius: '6px',
                            border: 'none',
                            cursor: 'pointer',
                            fontSize: '12px',
                            fontWeight: 800,
                            backgroundColor: analyticsFilter === opt.value ? '#0ea5e9' : 'transparent',
                            color: analyticsFilter === opt.value ? '#ffffff' : 'var(--text-muted)',
                            transition: 'all 0.15s'
                        }}
                    >
                        {opt.label}
                    </button>
                ))}
            </div>

            {analyticsFilter === 'Monthly' && (
                <>
                    <select value={selectedMonth} onChange={e => setSelectedMonth(e.target.value)} style={{ padding: '8px 12px', borderRadius: '8px', border: '1px solid var(--bg-border)', backgroundColor: 'var(--bg-base)', color: 'var(--text-primary)', fontWeight: 700, outline: 'none', cursor: 'pointer', fontSize: '13px' }}>
                        {monthsList.map(m => <option key={m.value} value={m.value}>{m.label}</option>)}
                    </select>
                    <select value={selectedYear} onChange={e => setSelectedYear(e.target.value)} style={{ padding: '8px 12px', borderRadius: '8px', border: '1px solid var(--bg-border)', backgroundColor: 'var(--bg-base)', color: 'var(--text-primary)', fontWeight: 700, outline: 'none', cursor: 'pointer', fontSize: '13px' }}>
                        {uniqueYears.map(y => <option key={y} value={y}>{y}</option>)}
                    </select>
                </>
            )}

            {analyticsFilter === 'Year' && (
                <select value={selectedYear} onChange={e => setSelectedYear(e.target.value)} style={{ padding: '8px 12px', borderRadius: '8px', border: '1px solid var(--bg-border)', backgroundColor: 'var(--bg-base)', color: 'var(--text-primary)', fontWeight: 700, outline: 'none', cursor: 'pointer', fontSize: '13px' }}>
                    {uniqueYears.map(y => <option key={y} value={y}>{y}</option>)}
                </select>
            )}

            {analyticsFilter === 'Specific' && (
                <input 
                    type="date" 
                    value={analyticsSpecificDate} 
                    onChange={e => setAnalyticsSpecificDate(e.target.value)} 
                    style={{ padding: '7px 12px', borderRadius: '8px', border: '1px solid #0ea5e9', backgroundColor: 'var(--bg-base)', color: 'var(--text-primary)', fontWeight: 700, outline: 'none', cursor: 'pointer', fontSize: '13px' }}
                />
            )}

            {analyticsFilter === 'Custom' && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    <input 
                        type="date" 
                        value={startDate} 
                        onChange={e => setStartDate(e.target.value)} 
                        style={{ padding: '7px 12px', borderRadius: '8px', border: '1px solid #0ea5e9', backgroundColor: 'var(--bg-base)', color: 'var(--text-primary)', fontWeight: 700, outline: 'none', cursor: 'pointer', fontSize: '13px' }}
                    />
                    <span style={{ color: 'var(--text-muted)', fontWeight: 800, fontSize: '12px' }}>to</span>
                    <input 
                        type="date" 
                        value={endDate} 
                        onChange={e => setEndDate(e.target.value)} 
                        style={{ padding: '7px 12px', borderRadius: '8px', border: '1px solid #0ea5e9', backgroundColor: 'var(--bg-base)', color: 'var(--text-primary)', fontWeight: 700, outline: 'none', cursor: 'pointer', fontSize: '13px' }}
                    />
                </div>
            )}
        </div>
    );

    const monthsList = [
        { value: '0', label: 'January' }, { value: '1', label: 'February' }, { value: '2', label: 'March' }, { value: '3', label: 'April' },
        { value: '4', label: 'May' }, { value: '5', label: 'June' }, { value: '6', label: 'July' }, { value: '7', label: 'August' },
        { value: '8', label: 'September' }, { value: '9', label: 'October' }, { value: '10', label: 'November' }, { value: '11', label: 'December' }
    ];

    // --- Actions ---
    const handleBillClick = async (billId) => {
        try {
             const res = await api.get(`/bills/${billId}`);
             setSelectedBill(res.data);
        } catch (err) {
             toast.error('Failed to load bill details');
        }
    };

    const handleEditBillClick = async (billId) => {
        try {
             const res = await api.get(`/bills/${billId}`);
             setEditingBill(res.data);
        } catch (err) {
             toast.error('Failed to load bill for editing');
        }
    };

    const handleBillUpdated = (updatedBill) => {
        fetchHistory();
        if (updatedBill && selectedBill && Number(selectedBill.id) === Number(updatedBill.id)) {
            setSelectedBill(updatedBill);
        }
    };

    const printBill = async () => {
        if (!selectedBill) return;
        try {
            await api.post(`/bills/${selectedBill.id}/print`);
            toast.success('Print job spooled successfully');
        } catch (err) {
            toast.error(err.response?.data?.message || 'Failed to trigger offline printing');
        }
    };

    const shareViaWhatsApp = () => {
        if (!selectedBill) return;
        if (!customerPhone) {
            toast.error('Please enter a phone number first');
            return;
        }
        const subVal = parseFloat(selectedBill.subtotal || 0);
        const taxVal = parseFloat(selectedBill.gst || 0);
        const cgstVal = parseFloat(selectedBill.cgst || 0);
        const sgstVal = parseFloat(selectedBill.sgst || 0);
        const roundOffVal = parseFloat(selectedBill.round_off || 0);
        const preVal = subVal + taxVal + cgstVal + sgstVal;
        
        let msg = `*--- ${user?.hotel_name?.toUpperCase() || 'BESTBILL'} RECEIPT ---*\n\n`;
        msg += `Table No: ${selectedBill.table_number}\n`;
        msg += `Bill No: #${selectedBill.bill_number || selectedBill.id}\n`;
        msg += `Date: ${new Date(selectedBill.created_at).toLocaleDateString()} ${new Date(selectedBill.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}\n`;
        msg += `\n*Items:*\n`;
        (selectedBill.items || []).filter(i => Number(i.quantity !== undefined ? i.quantity : (i.qty !== undefined ? i.qty : 0)) > 0).forEach(i => msg += `• ${i.name} x ${i.quantity || i.qty} = ₹${(i.price * (i.quantity || i.qty)).toFixed(2)}\n`);
        msg += `\n*------------------------*\n`;
        msg += `*Subtotal:* ₹${subVal.toFixed(2)}\n`;
        if (taxVal > 0) msg += `*GST (${selectedBill.gst_percentage || selectedBill.effective_gst_percentage || 0}%):* ₹${taxVal.toFixed(2)}\n`;
        if (cgstVal > 0) msg += `*CGST (${selectedBill.cgst_percentage || selectedBill.effective_cgst_percentage || 0}%):* ₹${cgstVal.toFixed(2)}\n`;
        if (sgstVal > 0) msg += `*SGST (${selectedBill.sgst_percentage || selectedBill.effective_sgst_percentage || 0}%):* ₹${sgstVal.toFixed(2)}\n`;
        const discAmt = selectedBill.discount_amount !== undefined ? parseFloat(selectedBill.discount_amount) : (preVal - (parseFloat(selectedBill.final_amount) - roundOffVal));
        if (discAmt > 0) {
            const discLabel = selectedBill.discount_type === 'amount' ? 'Discount (Fixed)' : `Discount (${selectedBill.discount_percentage}%)`;
            msg += `*${discLabel}:* -₹${discAmt.toFixed(2)}\n`;
        }
        if (roundOffVal > 0) msg += `*Round Off:* +₹${roundOffVal.toFixed(2)}\n`;
        msg += `*GRAND TOTAL: ₹${parseFloat(selectedBill.final_amount).toFixed(2)}*\n`;
        msg += `\n*Visit Again!* - ${(user?.hotel_name || 'BestBill').toUpperCase()}\n`;
        
        const cleanPhone = customerPhone.replace(/\D/g, '');
        const finalPhone = cleanPhone.length === 10 ? `91${cleanPhone}` : cleanPhone;
        window.open(`https://wa.me/${finalPhone}?text=${encodeURIComponent(msg)}`, '_blank');
    };

    const exportPDF = () => {
        const docDefinition = {
            content: [
                { text: (user?.hotel_name || 'BESTBILL').toUpperCase(), style: 'header', alignment: 'center' },
                { text: user?.hotel_location || 'Address not available', alignment: 'center', margin: [0, 0, 0, 5] },
                { text: `Mobile: ${user?.hotel_phone || 'N/A'}`, alignment: 'center' },
                user?.fssai_number ? { text: `FSSI No: ${user.fssai_number}`, alignment: 'center' } : {},
                { text: `${analyticsFilter} Sales Report`, style: 'subheader', alignment: 'center', margin: [0, 15, 0, 10] },
            ],
            styles: {
                header: { fontSize: 22, bold: true },
                subheader: { fontSize: 16, bold: true },
                tableHeader: { bold: true, fontSize: 12, color: 'black', fillColor: '#eeeeee' }
            },
            defaultStyle: { fontSize: 10 }
        };

        if (analyticsFilter !== 'Year') {
            if (analyticsFilter === 'Daily') {
                docDefinition.content.push({ text: `Date: ${new Date().toLocaleDateString()}`, margin: [0, 0, 0, 10] });
            } else if (analyticsFilter === 'Weekly') {
                const { start, end } = getCurrentWeekRange();
                docDefinition.content.push({ text: `Week: ${new Date(start).toLocaleDateString()} to ${new Date(end).toLocaleDateString()}`, margin: [0, 0, 0, 10] });
            } else if (analyticsFilter === 'Specific') {
                docDefinition.content.push({ text: `Date: ${new Date(analyticsSpecificDate).toLocaleDateString()}`, margin: [0, 0, 0, 10] });
            } else if (analyticsFilter === 'Custom') {
                docDefinition.content.push({ text: `Period: ${new Date(startDate).toLocaleDateString()} to ${new Date(endDate).toLocaleDateString()}`, margin: [0, 0, 0, 10] });
            } else if (analyticsFilter === 'All') {
                docDefinition.content.push({ text: 'Period: All Time', margin: [0, 0, 0, 10] });
            } else {
                docDefinition.content.push({ text: `Selected Month: ${monthsList.find(m => m.value === selectedMonth)?.label} ${selectedYear}`, margin: [0, 0, 0, 10] });
            }
            
            // Revenue Summary
            docDefinition.content.push({
                table: {
                    widths: ['*', '*'],
                    body: [
                        [{text: 'Revenue Type', style: 'tableHeader'}, {text: 'Amount (₹)', style: 'tableHeader'}],
                        ['Dine-In Revenue', totalDineInRevenue.toFixed(2)],
                        ['Parcel Revenue', totalParcelRevenue.toFixed(2)],
                        ['Cash Collection', totalCashRevenue.toFixed(2)],
                        ['Online Collection', totalOnlineRevenue.toFixed(2)],
                        [{text: 'Total Revenue', bold: true}, {text: grandTotalRevenue.toFixed(2), bold: true}],
                        ['Total Expenses', totalExpenses.toFixed(2)],
                        [{text: 'Net Revenue (Total Rev - Expenses)', bold: true}, {text: (grandTotalRevenue - totalExpenses).toFixed(2), bold: true}]
                    ]
                },
                margin: [0, 0, 0, 20]
            });

            if (itemSales.length > 0) {
                const itemBody = [
                    [
                        { text: 'Item Name', style: 'tableHeader' },
                        { text: 'Price (₹)', style: 'tableHeader' },
                        { text: 'Quantity Sold', style: 'tableHeader' },
                        { text: 'Revenue (₹)', style: 'tableHeader' }
                    ]
                ];
                itemSales.forEach(item => {
                    itemBody.push([
                        item.name,
                        item.price.toFixed(2),
                        String(item.quantity),
                        item.revenue.toFixed(2)
                    ]);
                });
                docDefinition.content.push({ text: 'Item Sales Summary', style: 'subheader', margin: [0, 0, 0, 8] });
                docDefinition.content.push({
                    table: {
                        widths: ['*', 'auto', 'auto', 'auto'],
                        body: itemBody
                    }
                });
            }
        } else if (analyticsFilter === 'Year') {
            docDefinition.content.push({ text: `Selected Year: ${selectedYear}`, margin: [0, 0, 0, 10] });
            
            const yearlyBody = [
                [
                    {text: 'Month', style: 'tableHeader'}, 
                    {text: 'Cash Collection', style: 'tableHeader'}, 
                    {text: 'Online Collection', style: 'tableHeader'}, 
                    {text: 'Parcel Revenue', style: 'tableHeader'}, 
                    {text: 'Dine-In Revenue', style: 'tableHeader'}, 
                    {text: 'Total Revenue', style: 'tableHeader'}
                ]
            ];
            
            let yrTotalCash = 0, yrTotalOnline = 0, yrTotalParcel = 0, yrTotalDine = 0, yrTotal = 0;
            
            yearlyData.forEach(row => {
                yearlyBody.push([
                    row.month, 
                    row.cashRev.toFixed(2), 
                    row.onlineRev.toFixed(2), 
                    row.parcelRev.toFixed(2), 
                    row.dineInRev.toFixed(2), 
                    row.totalRev.toFixed(2)
                ]);
                yrTotalCash += row.cashRev;
                yrTotalOnline += row.onlineRev;
                yrTotalParcel += row.parcelRev;
                yrTotalDine += row.dineInRev;
                yrTotal += row.totalRev;
            });
            
            yearlyBody.push([
                {text: 'TOTAL', bold: true}, 
                {text: yrTotalCash.toFixed(2), bold: true}, 
                {text: yrTotalOnline.toFixed(2), bold: true}, 
                {text: yrTotalParcel.toFixed(2), bold: true}, 
                {text: yrTotalDine.toFixed(2), bold: true}, 
                {text: yrTotal.toFixed(2), bold: true}
            ]);

            docDefinition.content.push({
                table: {
                    widths: ['*', 'auto', 'auto', 'auto', 'auto', 'auto'],
                    body: yearlyBody
                }
            });
        }

        pdfMake.createPdf(docDefinition).download(`${analyticsFilter}_Sales_Report.pdf`);
    };

    const handleSort = (key) => {
        let direction = 'desc';
        if (itemSortConfig.key === key && itemSortConfig.direction === 'desc') {
            direction = 'asc';
        }
        setItemSortConfig({ key, direction });
    };

    if (authChecking) return null;

    if (!isUnlocked) {
        return (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '70vh', width: '100%', padding: '20px' }}>
                <div style={{ width: '100%', maxWidth: '420px', backgroundColor: 'var(--bg-card)', borderRadius: '24px', padding: '32px', border: '1px solid var(--bg-border)', boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.35)' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '14px', marginBottom: '16px' }}>
                        <div style={{ width: '48px', height: '48px', borderRadius: '16px', backgroundColor: 'rgba(14, 165, 233, 0.15)', color: '#0ea5e9', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                            <Lock size={24} />
                        </div>
                        <div>
                            <h2 style={{ margin: 0, fontSize: '20px', fontWeight: 900, color: 'var(--text-primary)' }}>Billing History Locked</h2>
                            <p style={{ margin: '4px 0 0 0', fontSize: '13px', color: 'var(--text-muted)', fontWeight: 600 }}>Enter Billing History password to view data</p>
                        </div>
                    </div>

                    <form onSubmit={handleUnlockBillingHistory} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                        <div style={{ position: 'relative' }}>
                            <input
                                type={showBillingPwd ? 'text' : 'password'}
                                value={billingPasswordInput}
                                onChange={(e) => {
                                    setBillingPasswordInput(e.target.value);
                                    if (billingPasswordError) setBillingPasswordError('');
                                }}
                                placeholder="Enter Billing History Password"
                                autoFocus
                                style={{
                                    width: '100%',
                                    padding: '14px 42px 14px 16px',
                                    borderRadius: '12px',
                                    border: billingPasswordError ? '1.5px solid #ef4444' : '1px solid var(--bg-border)',
                                    backgroundColor: 'var(--bg-base)',
                                    color: 'var(--text-primary)',
                                    fontSize: '15px',
                                    fontWeight: 700,
                                    outline: 'none'
                                }}
                            />
                            <button
                                type="button"
                                onClick={() => setShowBillingPwd((p) => !p)}
                                style={{ position: 'absolute', right: '12px', top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}
                            >
                                {showBillingPwd ? <EyeOff size={16} /> : <Eye size={16} />}
                            </button>
                        </div>

                        {billingPasswordError && (
                            <div style={{ color: '#ef4444', fontSize: '13px', fontWeight: 800 }}>
                                {billingPasswordError}
                            </div>
                        )}

                        <button
                            type="submit"
                            disabled={verifyingBillingPwd}
                            style={{
                                width: '100%',
                                padding: '14px',
                                borderRadius: '12px',
                                border: 'none',
                                backgroundColor: '#0ea5e9',
                                color: '#ffffff',
                                fontSize: '15px',
                                fontWeight: 800,
                                cursor: verifyingBillingPwd ? 'not-allowed' : 'pointer',
                                opacity: verifyingBillingPwd ? 0.7 : 1
                            }}
                        >
                            {verifyingBillingPwd ? 'Verifying...' : 'Unlock Billing History'}
                        </button>
                    </form>
                </div>
            </div>
        );
    }

    if (loading) return null;

    // --- Base Styles ---
    const tableStyle = { width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '14px', backgroundColor: 'var(--bg-card)', borderRadius: '12px', overflow: 'hidden' };
    const thStyle = { padding: '16px', borderBottom: '2px solid var(--bg-border)', color: 'var(--text-muted)', fontWeight: '800', textTransform: 'uppercase', fontSize: '12px', letterSpacing: '0.05em' };
    const tdStyle = { padding: '16px', borderBottom: '1px solid var(--border-rgba-05)', color: 'var(--text-primary)', fontWeight: '600' };

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '32px', width: '100%', maxWidth: '1400px' }}>
            
            {/* Header & Dashboard Summary */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                   <h2 style={{fontSize: '28px', fontWeight: 900, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: '12px', margin: 0 }}>
                      <History style={{ color: '#0ea5e9' }} size={32} />
                      Billing History
                   </h2>
                   <p style={{ color: 'var(--text-muted)', fontWeight: 600, fontSize: '15px', marginTop: '8px' }}>Manage past transactions and analyze sales.</p>
                </div>
            </div>

            {/* Summary Cards */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '24px' }}>
                <div style={{ backgroundColor: 'var(--bg-card)', borderRadius: '16px', padding: '24px', border: '1px solid var(--bg-border)', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    <span style={{ fontSize: '13px', fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                        {dateFilter === 'today' ? "Today's Revenue" : (dateFilter === 'yesterday' ? "Yesterday's Revenue" : (dateFilter === 'specific' ? `Revenue (${specificDate})` : "Total Revenue (All)"))}
                    </span>
                    <h3 style={{ fontSize: '32px', fontWeight: 900, color: '#10b981', margin: 0 }}>₹{filteredRevenue.toFixed(2)}</h3>
                </div>
                <div style={{ backgroundColor: 'var(--bg-card)', borderRadius: '16px', padding: '24px', border: '1px solid var(--bg-border)', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    <span style={{ fontSize: '13px', fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                        {dateFilter === 'today' ? "Total Invoices Today" : (dateFilter === 'yesterday' ? "Total Invoices Yesterday" : (dateFilter === 'specific' ? `Total Invoices (${specificDate})` : "Total Invoices (All)"))}
                    </span>
                    <h3 style={{ fontSize: '32px', fontWeight: 900, color: 'var(--text-primary)', margin: 0 }}>{filteredBills.length}</h3>
                </div>
                <div 
                    onClick={() => setActiveView(activeView === 'history' ? 'analytics' : 'history')}
                    style={{ backgroundColor: '#0ea5e9', borderRadius: '16px', padding: '24px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '12px', cursor: 'pointer', transition: 'all 0.2s', boxShadow: '0 8px 16px rgba(14, 165, 233, 0.2)' }}
                    onMouseOver={(e) => e.currentTarget.style.transform = 'translateY(-2px)'}
                    onMouseOut={(e) => e.currentTarget.style.transform = 'translateY(0)'}
                >
                    {activeView === 'history' ? (
                        <>
                            <BarChart2 size={28} color="white" />
                            <span style={{ fontSize: '20px', fontWeight: 900, color: 'white' }}>Sales Analytics</span>
                        </>
                    ) : (
                        <>
                            <ArrowLeft size={28} color="white" />
                            <span style={{ fontSize: '20px', fontWeight: 900, color: 'white' }}>Back to History</span>
                        </>
                    )}
                </div>
            </div>

            {/* Main Content Area */}
            {activeView === 'history' ? (
                // HISTORY VIEW (Table)
                <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
                            <h3 style={{ margin: 0, fontSize: '18px', fontWeight: 800, color: 'var(--text-primary)' }}>Transaction History</h3>
                            <span style={{ backgroundColor: 'rgba(14, 165, 233, 0.12)', color: '#0ea5e9', border: '1px solid rgba(14, 165, 233, 0.3)', padding: '5px 14px', borderRadius: '20px', fontSize: '13px', fontWeight: 800, display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                                Total Bills: <strong style={{ color: '#0284c7', fontSize: '15px' }}>{filteredBills.length}</strong>
                            </span>
                        </div>
                        <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
                            {/* Date Filter Tabs */}
                            <div style={{ display: 'flex', backgroundColor: 'var(--bg-card)', border: '1px solid var(--bg-border)', borderRadius: '8px', padding: '3px', gap: '3px', alignItems: 'center' }}>
                                <button
                                    type="button"
                                    onClick={() => setDateFilter('today')}
                                    style={{
                                        padding: '7px 12px',
                                        borderRadius: '6px',
                                        border: 'none',
                                        cursor: 'pointer',
                                        fontSize: '12px',
                                        fontWeight: 800,
                                        backgroundColor: dateFilter === 'today' ? '#0ea5e9' : 'transparent',
                                        color: dateFilter === 'today' ? '#ffffff' : 'var(--text-muted)',
                                        transition: 'all 0.15s'
                                    }}
                                >
                                    Today's Bills
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setDateFilter('yesterday')}
                                    style={{
                                        padding: '7px 12px',
                                        borderRadius: '6px',
                                        border: 'none',
                                        cursor: 'pointer',
                                        fontSize: '12px',
                                        fontWeight: 800,
                                        backgroundColor: dateFilter === 'yesterday' ? '#0ea5e9' : 'transparent',
                                        color: dateFilter === 'yesterday' ? '#ffffff' : 'var(--text-muted)',
                                        transition: 'all 0.15s'
                                    }}
                                >
                                    Yesterday
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setDateFilter('specific')}
                                    style={{
                                        padding: '7px 12px',
                                        borderRadius: '6px',
                                        border: 'none',
                                        cursor: 'pointer',
                                        fontSize: '12px',
                                        fontWeight: 800,
                                        backgroundColor: dateFilter === 'specific' ? '#0ea5e9' : 'transparent',
                                        color: dateFilter === 'specific' ? '#ffffff' : 'var(--text-muted)',
                                        transition: 'all 0.15s'
                                    }}
                                >
                                    Specific Date
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setDateFilter('all')}
                                    style={{
                                        padding: '7px 12px',
                                        borderRadius: '6px',
                                        border: 'none',
                                        cursor: 'pointer',
                                        fontSize: '12px',
                                        fontWeight: 800,
                                        backgroundColor: dateFilter === 'all' ? '#0ea5e9' : 'transparent',
                                        color: dateFilter === 'all' ? '#ffffff' : 'var(--text-muted)',
                                        transition: 'all 0.15s'
                                    }}
                                >
                                    All Bills
                                </button>
                            </div>

                            {dateFilter === 'specific' && (
                                <input
                                    type="date"
                                    value={specificDate}
                                    onChange={(e) => setSpecificDate(e.target.value)}
                                    style={{
                                        backgroundColor: 'var(--bg-card)',
                                        border: '1px solid #0ea5e9',
                                        color: 'var(--text-primary)',
                                        padding: '8px 12px',
                                        borderRadius: '8px',
                                        fontWeight: 700,
                                        fontSize: '13px',
                                        outline: 'none',
                                        cursor: 'pointer'
                                    }}
                                />
                            )}

                            <select
                                value={paymentFilter}
                                onChange={e => setPaymentFilter(e.target.value)}
                                style={{
                                    backgroundColor: 'var(--bg-card)',
                                    border: '1px solid var(--bg-border)',
                                    color: 'var(--text-primary)',
                                    padding: '10px 14px',
                                    borderRadius: '8px',
                                    fontWeight: 700,
                                    fontSize: '13px',
                                    outline: 'none',
                                    cursor: 'pointer'
                                }}
                            >
                                <option value="ALL">All Payment Methods</option>
                                <option value="cash">Cash</option>
                                <option value="online">Online / UPI</option>
                                <option value="partial">Partial Payment</option>
                                <option value="credit">Credit</option>
                            </select>
                            <div style={{ position: 'relative', width: '260px' }}>
                                <Search style={{ position: 'absolute', top: '12px', left: '16px', color: 'var(--text-muted)' }} size={16} />
                                <input 
                                    placeholder="Search Invoice No or Table..."
                                    value={searchTerm}
                                    onChange={(e) => setSearchTerm(e.target.value)}
                                    style={{width: '100%', backgroundColor: 'var(--bg-card)', border: '1px solid var(--bg-border)', color: 'var(--text-primary)', padding: '10px 16px 10px 44px', borderRadius: '8px', outline: 'none', fontWeight: 600, fontSize: '14px' }}
                                />
                            </div>
                        </div>
                    </div>

                    <div style={{ overflowX: 'auto', borderRadius: '12px', border: '1px solid var(--bg-border)' }}>
                        <table style={tableStyle}>
                            <thead>
                                <tr>
                                    <th style={thStyle}>Invoice No</th>
                                    <th style={thStyle}>Date & Time</th>
                                    <th style={thStyle}>Customer Type</th>
                                    <th style={thStyle}>Table / Info</th>
                                    <th style={thStyle}>Total Amount</th>
                                    <th style={thStyle}>Status</th>
                                    <th style={thStyle}>Actions</th>
                                </tr>
                            </thead>
                            <tbody>
                                {currentBills.length === 0 ? (
                                    <tr>
                                        <td colSpan="7" style={{ textAlign: 'center', padding: '48px', color: 'var(--text-muted)' }}>
                                             <Ban size={32} style={{ margin: '0 auto 12px', opacity: 0.5 }} />
                                            <p style={{ margin: 0, fontWeight: 600 }}>No transactions found.</p>
                                        </td>
                                    </tr>
                                ) : (
                                    currentBills.map(bill => (
                                        <tr key={bill.id} style={{ transition: 'background-color 0.2s' }} onMouseOver={e => e.currentTarget.style.backgroundColor = 'var(--bg-base)'} onMouseOut={e => e.currentTarget.style.backgroundColor = 'transparent'}>
                                            <td style={tdStyle}>#{(bill.bill_number || bill.id)}</td>
                                            <td style={tdStyle}>{(parseBillDate(bill.created_at) || new Date(bill.created_at)).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}</td>
                                            <td style={tdStyle}>
                                                <span style={{ padding: '4px 8px', borderRadius: '4px', fontSize: '12px', fontWeight: 800, backgroundColor: isParcel(bill.table_number) ? 'rgba(245, 158, 11, 0.1)' : 'rgba(14, 165, 233, 0.1)', color: isParcel(bill.table_number) ? '#f59e0b' : '#0ea5e9' }}>
                                                    {isParcel(bill.table_number) ? 'PARCEL' : 'DINE-IN'}
                                                </span>
                                            </td>
                                            <td style={tdStyle}>{bill.table_number}</td>
                                            <td style={{...tdStyle, color: '#10b981', fontWeight: 900}}>₹{parseFloat(bill.final_amount).toFixed(2)}</td>
                                            <td style={tdStyle}>
                                                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                                                    {bill.is_paid ? (
                                                        <span style={{ fontSize: '11px', color: '#10b981', backgroundColor: 'rgba(16, 185, 129, 0.1)', padding: '2px 6px', borderRadius: '4px', fontWeight: 800, width: 'fit-content' }}>
                                                            PAID
                                                        </span>
                                                    ) : (
                                                        <span style={{ fontSize: '11px', color: '#f43f5e', backgroundColor: 'rgba(244, 63, 94, 0.1)', padding: '2px 6px', borderRadius: '4px', fontWeight: 800, width: 'fit-content' }}>
                                                            UNPAID
                                                        </span>
                                                    )}
                                                    {bill.payment_method?.toLowerCase() === 'partial' ? (
                                                        <span style={{ fontSize: '10px', color: '#8b5cf6', fontWeight: 800, backgroundColor: 'rgba(139,92,246,0.1)', padding: '2px 4px', borderRadius: '4px', width: 'fit-content' }}>
                                                            PARTIAL (💵₹{parseFloat(bill.cash_amount || 0).toFixed(0)} | 💳₹{parseFloat(bill.online_amount || 0).toFixed(0)})
                                                        </span>
                                                    ) : (
                                                        <span style={{ fontSize: '10px', color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase' }}>
                                                            {bill.payment_method || 'CASH'}
                                                        </span>
                                                    )}
                                                </div>
                                            </td>
                                            <td style={tdStyle}>
                                                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'nowrap' }}>
                                                    <button onClick={() => handleBillClick(bill.id)} style={{ padding: '6px 12px', backgroundColor: 'var(--bg-border)', border: 'none', borderRadius: '6px', color: 'var(--text-primary)', cursor: 'pointer', fontWeight: 700, fontSize: '12px', whiteSpace: 'nowrap' }}>
                                                        View Details
                                                    </button>
                                                    <button onClick={() => handleEditBillClick(bill.id)} style={{ padding: '6px 12px', backgroundColor: 'rgba(14, 165, 233, 0.14)', border: '1px solid rgba(14, 165, 233, 0.45)', borderRadius: '6px', color: '#0ea5e9', cursor: 'pointer', fontWeight: 800, fontSize: '12px', display: 'inline-flex', alignItems: 'center', gap: '5px', whiteSpace: 'nowrap' }}>
                                                        <Edit2 size={13} /> Edit Bill
                                                    </button>
                                                </div>
                                            </td>
                                        </tr>
                                    ))
                                )}
                            </tbody>
                        </table>
                    </div>

                    {/* Pagination */}
                    {totalPages > 1 && (
                        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '16px' }}>
                            <button disabled={currentPage === 1} onClick={() => setCurrentPage(p => p - 1)} style={{ padding: '8px 16px', borderRadius: '8px', border: '1px solid var(--bg-border)', backgroundColor: 'var(--bg-card)', color: 'var(--text-primary)', cursor: currentPage === 1 ? 'default' : 'pointer' }}>Prev</button>
                            <span style={{ padding: '8px 16px', fontWeight: 800, color: 'var(--text-primary)' }}>{currentPage} / {totalPages}</span>
                            <button disabled={currentPage === totalPages} onClick={() => setCurrentPage(p => p + 1)} style={{ padding: '8px 16px', borderRadius: '8px', border: '1px solid var(--bg-border)', backgroundColor: 'var(--bg-card)', color: 'var(--text-primary)', cursor: currentPage === totalPages ? 'default' : 'pointer' }}>Next</button>
                        </div>
                    )}
                </div>
            ) : (
                // ANALYTICS VIEW
                <div style={{ display: 'flex', flexDirection: 'column', gap: '24px', backgroundColor: 'var(--bg-card)', padding: '32px', borderRadius: '16px', border: '1px solid var(--bg-border)' }}>
                    
                    {/* Header & Filters */}
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '16px' }}>
                        <div>
                            <h3 style={{ margin: 0, fontSize: '22px', fontWeight: 900, color: 'var(--text-primary)' }}>Sales & Performance Analytics</h3>
                            <p style={{ margin: '4px 0 0', color: 'var(--text-muted)', fontSize: '14px', fontWeight: 600 }}>Detailed breakdown of revenue, orders, and item popularity.</p>
                        </div>
                        
                        <div style={{ display: 'flex', gap: '12px', alignItems: 'center', flexWrap: 'wrap' }}>
                            {renderAnalyticsFilters()}

                            <button onClick={exportPDF} style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '10px 16px', borderRadius: '8px', border: 'none', backgroundColor: '#f43f5e', color: 'white', fontWeight: 800, cursor: 'pointer' }}>
                                <Download size={16} /> Export PDF
                            </button>
                        </div>
                    </div>

                    <hr style={{ border: 'none', borderTop: '1px solid var(--border-rgba-05)' }} />

                    {/* Analytics Summary Sections */}
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '24px' }}>
                        
                        {/* Collection Summary */}
                        <div style={{ backgroundColor: 'var(--bg-base)', padding: '24px', borderRadius: '12px', border: '1px solid var(--bg-border)' }}>
                            <h4 style={{ margin: '0 0 16px', fontSize: '15px', fontWeight: 800, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Collection Summary</h4>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 600, color: 'var(--text-primary)' }}>
                                    <span>Restaurant Collection (Dine-In)</span>
                                    <span>₹{totalDineInRevenue.toFixed(2)}</span>
                                </div>
                                <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 600, color: 'var(--text-primary)' }}>
                                    <span>Parcel Collection</span>
                                    <span>₹{totalParcelRevenue.toFixed(2)}</span>
                                </div>
                                <div style={{ height: '1px', borderTop: '1px dashed var(--bg-border)', margin: '4px 0' }} />
                                <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 600, color: 'var(--text-primary)' }}>
                                    <span>Cash Collection</span>
                                    <span>₹{totalCashRevenue.toFixed(2)}</span>
                                </div>
                                <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 600, color: 'var(--text-primary)' }}>
                                    <span>Online Collection</span>
                                    <span>₹{totalOnlineRevenue.toFixed(2)}</span>
                                </div>
                                <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 900, color: '#10b981', fontSize: '18px', paddingTop: '12px', borderTop: '1px dashed var(--bg-border)' }}>
                                    <span>Total Collection</span>
                                    <span>₹{grandTotalRevenue.toFixed(2)}</span>
                                </div>
                            </div>
                        </div>

                        {/* Customer Summary */}
                        <div style={{ backgroundColor: 'var(--bg-base)', padding: '24px', borderRadius: '12px', border: '1px solid var(--bg-border)' }}>
                            <h4 style={{ margin: '0 0 16px', fontSize: '15px', fontWeight: 800, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Customer Summary</h4>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 600, color: 'var(--text-primary)' }}>
                                    <span>Total Dine-In Orders</span>
                                    <span>{dineInBills.length}</span>
                                </div>
                                <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 600, color: 'var(--text-primary)' }}>
                                    <span>Total Parcel Orders</span>
                                    <span>{parcelBills.length}</span>
                                </div>
                                <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 900, color: '#0ea5e9', fontSize: '18px', paddingTop: '12px', borderTop: '1px dashed var(--bg-border)' }}>
                                    <span>Total Orders Served</span>
                                    <span>{analyticsBills.length}</span>
                                </div>
                            </div>
                        </div>

                        {/* Expenses & Net Revenue Summary */}
                        <div style={{ backgroundColor: 'var(--bg-base)', padding: '24px', borderRadius: '12px', border: '1px solid var(--bg-border)' }}>
                            <h4 style={{ margin: '0 0 16px', fontSize: '15px', fontWeight: 800, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Expenses & Net Revenue</h4>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 600, color: 'var(--text-primary)' }}>
                                    <span>Total Revenue</span>
                                    <span>₹{grandTotalRevenue.toFixed(2)}</span>
                                </div>
                                <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 600, color: '#f43f5e' }}>
                                    <span>Total Expenses</span>
                                    <span>₹{totalExpenses.toFixed(2)}</span>
                                </div>
                                <div style={{ height: '1px', borderTop: '1px dashed var(--bg-border)', margin: '4px 0' }} />
                                <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 900, color: (grandTotalRevenue - totalExpenses) >= 0 ? '#10b981' : '#ef4444', fontSize: '18px', paddingTop: '4px' }}>
                                    <span>Net Revenue</span>
                                    <span>₹{(grandTotalRevenue - totalExpenses).toFixed(2)}</span>
                                </div>
                                <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 700, fontStyle: 'italic', marginTop: '4px' }}>
                                    Net Revenue = Total Revenue − Total Expenses
                                </div>
                            </div>
                        </div>

                    </div>

                    {/* Item Sales / Yearly Tables */}
                    {analyticsFilter === 'Year' && (
                        <div style={{ marginTop: '16px' }}>
                            <h4 style={{ margin: '0 0 16px', fontSize: '15px', fontWeight: 800, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Yearly Revenue Breakdown</h4>
                            <div style={{ overflowX: 'auto', borderRadius: '12px', border: '1px solid var(--bg-border)' }}>
                                <table style={tableStyle}>
                                    <thead>
                                        <tr>
                                            <th style={thStyle}>Month</th>
                                            <th style={thStyle}>Cash Collection</th>
                                            <th style={thStyle}>Online Collection</th>
                                            <th style={thStyle}>Parcel Revenue</th>
                                            <th style={thStyle}>Dine-In Revenue</th>
                                            <th style={thStyle}>Total Revenue</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {yearlyData.map((row, i) => (
                                            <tr key={i}>
                                                <td style={tdStyle}>{row.month}</td>
                                                <td style={tdStyle}>₹{row.cashRev.toFixed(2)}</td>
                                                <td style={tdStyle}>₹{row.onlineRev.toFixed(2)}</td>
                                                <td style={tdStyle}>₹{row.parcelRev.toFixed(2)}</td>
                                                <td style={tdStyle}>₹{row.dineInRev.toFixed(2)}</td>
                                                <td style={{...tdStyle, fontWeight: 900, color: '#10b981'}}>₹{row.totalRev.toFixed(2)}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    )}
                    <div style={{ marginTop: '16px' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', flexWrap: 'wrap', gap: '12px' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                                <h4 style={{ margin: 0, fontSize: '15px', fontWeight: 800, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Item Sales Summary</h4>
                                <span style={{ fontSize: '12px', fontWeight: 800, color: '#0ea5e9', backgroundColor: 'rgba(14, 165, 233, 0.12)', padding: '3px 10px', borderRadius: '999px' }}>
                                    {itemSales.length} {itemSales.length === 1 ? 'Item' : 'Items'}
                                </span>
                                <span style={{ fontSize: '12px', fontWeight: 800, color: '#8b5cf6', backgroundColor: 'rgba(139, 92, 246, 0.12)', padding: '3px 10px', borderRadius: '999px' }}>
                                    Total Qty: {totalItemQtySold}
                                </span>
                                <span style={{ fontSize: '12px', fontWeight: 800, color: '#10b981', backgroundColor: 'rgba(16, 185, 129, 0.12)', padding: '3px 10px', borderRadius: '999px' }}>
                                    ₹{totalItemSalesRevenue.toFixed(2)}
                                </span>
                            </div>
                            <div style={{ position: 'relative', width: '250px' }}>
                                <Search style={{ position: 'absolute', top: '10px', left: '12px', color: 'var(--text-muted)' }} size={14} />
                                <input 
                                    placeholder="Search Items..."
                                    value={itemSearchTerm}
                                    onChange={(e) => setItemSearchTerm(e.target.value)}
                                    style={{width: '100%', backgroundColor: 'var(--bg-base)', border: '1px solid var(--bg-border)', color: 'var(--text-primary)', padding: '8px 12px 8px 36px', borderRadius: '6px', outline: 'none', fontWeight: 600, fontSize: '13px' }}
                                />
                            </div>
                        </div>

                        <div style={{ marginBottom: '16px' }}>
                            {renderAnalyticsFilters()}
                        </div>

                        <div style={{ overflowX: 'auto', borderRadius: '12px', border: '1px solid var(--bg-border)' }}>
                            <table style={tableStyle}>
                                <thead>
                                    <tr>
                                        <th style={{...thStyle, cursor: 'pointer'}} onClick={() => handleSort('name')}>
                                            <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>Item Name {itemSortConfig.key === 'name' && (itemSortConfig.direction === 'asc' ? <ArrowUp size={12}/> : <ArrowDown size={12}/>)}</div>
                                        </th>
                                        <th style={{...thStyle, cursor: 'pointer'}} onClick={() => handleSort('price')}>
                                            <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>Price {itemSortConfig.key === 'price' && (itemSortConfig.direction === 'asc' ? <ArrowUp size={12}/> : <ArrowDown size={12}/>)}</div>
                                        </th>
                                        <th style={{...thStyle, cursor: 'pointer'}} onClick={() => handleSort('quantity')}>
                                            <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>Quantity Sold {itemSortConfig.key === 'quantity' && (itemSortConfig.direction === 'asc' ? <ArrowUp size={12}/> : <ArrowDown size={12}/>)}</div>
                                        </th>
                                        <th style={{...thStyle, cursor: 'pointer'}} onClick={() => handleSort('revenue')}>
                                            <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>Revenue Generated {itemSortConfig.key === 'revenue' && (itemSortConfig.direction === 'asc' ? <ArrowUp size={12}/> : <ArrowDown size={12}/>)}</div>
                                        </th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {currentItemSales.length === 0 ? (
                                        <tr>
                                            <td colSpan="4" style={{ textAlign: 'center', padding: '24px', color: 'var(--text-muted)' }}>No items sold in this period.</td>
                                        </tr>
                                    ) : (
                                        currentItemSales.map((item, i) => (
                                            <tr key={item.name + '-' + i}>
                                                <td style={tdStyle}>{user?.app_language === 'mr' ? (item.marathi_name || allItems.find(a => a.name === item.name)?.marathi_name || item.name) : item.name}</td>
                                                <td style={tdStyle}>₹{item.price.toFixed(2)}</td>
                                                <td style={{...tdStyle, fontWeight: 700}}>{item.quantity}</td>
                                                <td style={{...tdStyle, color: '#10b981', fontWeight: 800}}>₹{item.revenue.toFixed(2)}</td>
                                            </tr>
                                        ))
                                    )}
                                </tbody>
                            </table>
                        </div>
                        {analyticsTotalPages > 1 && (
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', marginTop: '16px', flexWrap: 'wrap' }}>
                                <span style={{ fontSize: '13px', fontWeight: 700, color: 'var(--text-muted)' }}>
                                    Showing {((analyticsPage - 1) * analyticsItemsPerPage) + 1}–{Math.min(analyticsPage * analyticsItemsPerPage, itemSales.length)} of {itemSales.length} items
                                </span>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                    <button disabled={analyticsPage === 1} onClick={() => setAnalyticsPage(p => p - 1)} style={{ padding: '8px 16px', borderRadius: '8px', border: '1px solid var(--bg-border)', backgroundColor: 'var(--bg-card)', color: 'var(--text-primary)', cursor: analyticsPage === 1 ? 'default' : 'pointer' }}>Prev</button>
                                    <span style={{ padding: '8px 16px', fontWeight: 800, color: 'var(--text-primary)' }}>{analyticsPage} / {analyticsTotalPages}</span>
                                    <button disabled={analyticsPage === analyticsTotalPages} onClick={() => setAnalyticsPage(p => p + 1)} style={{ padding: '8px 16px', borderRadius: '8px', border: '1px solid var(--bg-border)', backgroundColor: 'var(--bg-card)', color: 'var(--text-primary)', cursor: analyticsPage === analyticsTotalPages ? 'default' : 'pointer' }}>Next</button>
                                </div>
                            </div>
                        )}
                    </div>
                </div>
            )}

            {/* Bill Details Modal */}
            {selectedBill && (
                <div style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(0,0,0,0.85)', zIndex: 2000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '40px', backdropFilter: 'blur(16px)' }}>
                <div className="order-modal-container" style={{width: '100%', maxWidth: '850px', backgroundColor: 'var(--bg-card)', borderRadius: '40px', overflow: 'hidden', display: 'flex', boxShadow: '0 50px 100px -20px rgba(0,0,0,0.5)' }}>
                    <div style={{ flex: 1, padding: '48px', borderRight: '1px solid var(--bg-border)', backgroundColor: selectedBill.is_paid ? '#10b981' : 'var(--bg-base)', transition: 'all 0.6s', overflowY: 'auto', position: 'relative' }}>
                        {selectedBill.is_paid && (
                        <div style={{ position: 'absolute', top: '10%', left: '50%', transform: 'translateX(-50%)', zIndex: 10 }}>
                            <div style={{backgroundColor: 'var(--bg-card)', padding: '24px', borderRadius: '50%', boxShadow: '0 20px 40px rgba(0,0,0,0.2)' }}>
                                <CheckCircle size={100} color="#10b981" />
                            </div>
                        </div>
                        )}
                        <div style={{ textAlign: 'center', marginBottom: '24px', opacity: selectedBill.is_paid ? 0.3 : 1 }}>
                        <h1 style={{ margin: 0, fontWeight: 950, fontSize: '28px', color: selectedBill.is_paid ? 'white' : 'var(--text-primary)' }}>{(selectedBill.hotel_name || user?.hotel_name || 'BESTBILL').toUpperCase()}</h1>
                        <div style={{ color: selectedBill.is_paid ? 'white' : 'var(--text-muted)', fontWeight: 800, fontSize: '14px', marginTop: '4px' }}>{selectedBill.hotel_location}</div>
                        </div>
                        
                        <div style={{ borderTop: '2px dashed var(--text-muted)', borderBottom: '2px dashed var(--text-muted)', padding: '16px 0', marginBottom: '24px' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '14px', fontWeight: 900, color: selectedBill.is_paid ? 'white' : 'var(--text-muted)' }}>
                            <span>TABLE NO: {selectedBill.table_number}</span>
                            <span>BILL NO: #{selectedBill.bill_number || selectedBill.id}</span>
                        </div>
                        <div style={{ fontSize: '13px', color: selectedBill.is_paid ? 'white' : 'var(--text-muted)' }}>DATE: {new Date(selectedBill.created_at).toLocaleDateString()} {new Date(selectedBill.created_at).toLocaleTimeString()}</div>
                        </div>

                        <div style={{ marginBottom: '24px' }}>
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 80px 60px 100px', borderBottom: '1px dashed var(--text-muted)', paddingBottom: '8px', marginBottom: '12px', fontSize: '12px', fontWeight: 900, color: selectedBill.is_paid ? 'white' : 'var(--text-muted)' }}>
                            <span>Item</span><span style={{ textAlign: 'right' }}>Price</span><span style={{ textAlign: 'right' }}>Qty</span><span style={{ textAlign: 'right' }}>Total</span>
                        </div>
                        {(selectedBill.items || []).length === 0 ? (
                            <div style={{ textAlign: 'center', padding: '16px 0', color: selectedBill.is_paid ? 'white' : 'var(--text-muted)', fontWeight: 800, fontSize: '14px', fontStyle: 'italic' }}>
                                Item details cleared for performance
                            </div>
                        ) : (
                            (selectedBill.items || []).map((i, idx) => (
                                <div key={idx} style={{ display: 'grid', gridTemplateColumns: '1fr 80px 60px 100px', fontSize: '15px', fontWeight: 800, marginBottom: '8px', color: selectedBill.is_paid ? 'white' : 'var(--text-primary)' }}>
                                <span>{user?.app_language === 'mr' ? (allItems.find(item => item.name === i.name)?.marathi_name || i.name) : i.name}</span><span style={{ textAlign: 'right' }}>₹{Number.isInteger(Number(i.price)) ? Number(i.price) : Number(i.price).toFixed(2)}</span><span style={{ textAlign: 'right' }}>{i.quantity}</span><span style={{ textAlign: 'right' }}>₹{(i.price * i.quantity).toFixed(2)}</span>
                                </div>
                            ))
                        )}
                        </div>

                        <div style={{ borderTop: '1px dashed var(--text-muted)', paddingTop: '16px', display: 'flex', flexDirection: 'column', gap: '8px', color: selectedBill.is_paid ? 'white' : 'var(--text-muted)' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '14px', fontWeight: 800 }}><span>SUBTOTAL</span><span>₹{parseFloat(selectedBill.subtotal || 0).toFixed(2)}</span></div>
                        {parseFloat(selectedBill.gst || 0) > 0 && (
                            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '14px', fontWeight: 800 }}><span>GST {selectedBill.gst_percentage ? `(${selectedBill.gst_percentage}%)` : ''}</span><span>₹{parseFloat(selectedBill.gst).toFixed(2)}</span></div>
                        )}
                        {parseFloat(selectedBill.cgst || 0) > 0 && (
                            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '14px', fontWeight: 800 }}><span>CGST {selectedBill.cgst_percentage ? `(${selectedBill.cgst_percentage}%)` : ''}</span><span>₹{parseFloat(selectedBill.cgst).toFixed(2)}</span></div>
                        )}
                        {parseFloat(selectedBill.sgst || 0) > 0 && (
                            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '14px', fontWeight: 800 }}><span>SGST {selectedBill.sgst_percentage ? `(${selectedBill.sgst_percentage}%)` : ''}</span><span>₹{parseFloat(selectedBill.sgst).toFixed(2)}</span></div>
                        )}
                        {((selectedBill.discount_type === 'amount' && parseFloat(selectedBill.discount_amount || 0) > 0) || parseFloat(selectedBill.discount_percentage || 0) > 0) && (
                            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '14px', fontWeight: 800 }}>
                                <span>{selectedBill.discount_type === 'amount' ? 'DISCOUNT (₹)' : `DISCOUNT (${selectedBill.discount_percentage}%)`}</span>
                                <span>-₹{(selectedBill.discount_amount !== undefined ? parseFloat(selectedBill.discount_amount) : Math.max(0, (parseFloat(selectedBill.subtotal || 0) + parseFloat(selectedBill.gst || 0) + parseFloat(selectedBill.cgst || 0) + parseFloat(selectedBill.sgst || 0)) - (parseFloat(selectedBill.final_amount || 0) - parseFloat(selectedBill.round_off || 0)))).toFixed(2)}</span>
                            </div>
                        )}
                        {parseFloat(selectedBill.round_off || 0) > 0 && (
                            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '14px', fontWeight: 800, color: '#38bdf8' }}>
                                <span>ROUND OFF</span>
                                <span>+₹{parseFloat(selectedBill.round_off).toFixed(2)}</span>
                            </div>
                        )}
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '42px', fontWeight: 1000, color: selectedBill.is_paid ? 'white' : '#10b981', borderTop: '4px double var(--text-muted)', marginTop: '12px', paddingTop: '12px' }}><span>TOTAL</span><span>₹{parseFloat(selectedBill.final_amount).toFixed(2)}</span></div>
                        
                        {selectedBill.payment_method?.toLowerCase() === 'partial' && (
                          <div style={{ marginTop: '16px', padding: '14px 16px', backgroundColor: selectedBill.is_paid ? 'rgba(0,0,0,0.18)' : 'var(--bg-card)', borderRadius: '14px', border: '1px solid rgba(255,255,255,0.25)', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                            <div style={{ fontSize: '11px', fontWeight: 900, textTransform: 'uppercase', letterSpacing: '0.05em', color: selectedBill.is_paid ? '#ffffff' : '#8b5cf6' }}>
                              ⚡ Partial Payment Breakdown
                            </div>
                            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px', fontWeight: 800, color: selectedBill.is_paid ? 'white' : 'var(--text-primary)' }}>
                              <span>Cash Payment:</span>
                              <span>₹{parseFloat(selectedBill.cash_amount || 0).toFixed(2)}</span>
                            </div>
                            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px', fontWeight: 800, color: selectedBill.is_paid ? 'white' : 'var(--text-primary)' }}>
                              <span>Online Payment:</span>
                              <span>₹{parseFloat(selectedBill.online_amount || 0).toFixed(2)}</span>
                            </div>
                            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '14px', fontWeight: 900, borderTop: '1px dashed rgba(255,255,255,0.3)', paddingTop: '6px', color: selectedBill.is_paid ? 'white' : 'var(--text-primary)' }}>
                              <span>Total Settled:</span>
                              <span>₹{(parseFloat(selectedBill.cash_amount || 0) + parseFloat(selectedBill.online_amount || 0)).toFixed(2)}</span>
                            </div>
                          </div>
                        )}
                        </div>

                        <div style={{ marginTop: '48px' }}>
                        {selectedBill.is_paid && (
                            <div style={{textAlign: 'center', padding: '24px', backgroundColor: 'rgba(255,255,255,0.2)', borderRadius: '24px', color: 'white', fontWeight: 950, fontSize: '20px' }}>SUCCESSFULLY SETTLED</div>
                        )}
                        </div>
                    </div>

                    <div style={{ width: '380px', padding: '48px', backgroundColor: 'var(--bg-card)', display: 'flex', flexDirection: 'column', gap: '24px' }}>
                        <div style={{textAlign: 'center', backgroundColor: 'white', padding: '24px', borderRadius: '32px', display: 'inline-block', margin: '0 auto' }}>
                        <QRCodeCanvas 
                            id="history-qr-canvas" 
                            value={`upi://pay?pa=${user?.upi_id || ''}&pn=${encodeURIComponent(selectedBill.hotel_name || user?.hotel_name || 'BESTBILL')}&am=${selectedBill.payment_method?.toLowerCase() === 'partial' ? (parseFloat(selectedBill.online_amount || 0) > 0 ? selectedBill.online_amount : selectedBill.final_amount) : selectedBill.final_amount}&cu=INR`} 
                            size={180} 
                        />
                        {selectedBill.payment_method?.toLowerCase() === 'partial' && (
                            <div style={{ marginTop: '8px', fontSize: '11px', color: '#0ea5e9', fontWeight: 800 }}>
                                QR: Pay Online Portion ₹{parseFloat(selectedBill.online_amount || 0).toFixed(2)}
                            </div>
                        )}
                        </div>
                        <div style={{backgroundColor: 'var(--bg-base)', padding: '20px', borderRadius: '24px', display: 'flex', alignItems: 'center', gap: '12px', border: '1px solid var(--bg-border)' }}>
                            <Phone size={18} color="var(--text-muted)" />
                            <input 
                            placeholder="Customer Mobile No" 
                            value={customerPhone} 
                            onChange={(e) => setCustomerPhone(e.target.value)}
                            style={{ border: 'none', width: '100%', outline: 'none', fontWeight: 800, fontSize: '15px', background: 'transparent', color: 'var(--text-primary)' }}
                            />
                        </div>

                        <button onClick={() => setEditingBill(selectedBill)} style={{ width: '100%', padding: '16px', borderRadius: '16px', backgroundColor: 'rgba(14, 165, 233, 0.14)', color: '#0ea5e9', border: '1px solid rgba(14, 165, 233, 0.45)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', fontWeight: '900', fontSize: '14px' }}>
                            <Edit2 size={18} /> Edit Bill
                        </button>

                        <div style={{ display: 'flex', gap: '12px' }}>
                            <button onClick={printBill} style={{flex: 1, padding: '16px', borderRadius: '16px', backgroundColor: 'var(--bg-base)', color: 'var(--text-primary)', border: '1px solid var(--bg-border)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', fontWeight: '800', fontSize: '14px' }}>
                                <Printer size={18} /> Print
                            </button>
                            <button onClick={shareViaWhatsApp} style={{ flex: 1, padding: '16px', borderRadius: '16px', backgroundColor: '#10b981', color: 'white', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', fontWeight: '800', fontSize: '14px' }}>
                                <MessageCircle size={18} /> WhatsApp
                            </button>
                        </div>
                        <button onClick={() => setSelectedBill(null)} style={{width: '100%', padding: '20px', backgroundColor: 'var(--bg-base)', color: 'var(--text-primary)', border: '1px solid var(--bg-border)', borderRadius: '20px', fontWeight: 900, cursor: 'pointer' }}>CLOSE</button>
                    </div>
                </div>
                </div>
            )}

            {/* Edit Bill Modal */}
            {editingBill && (
                <EditBillModal
                    bill={editingBill}
                    onClose={() => setEditingBill(null)}
                    onBillUpdated={handleBillUpdated}
                />
            )}
        </div>
    );
};

export default BillingHistory;
