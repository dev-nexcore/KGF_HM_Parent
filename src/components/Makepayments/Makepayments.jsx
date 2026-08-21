import React, { useState, useEffect } from 'react';
import axios from 'axios';
import toast, { Toaster } from 'react-hot-toast';
import { Download, Eye, X } from 'lucide-react';

export default function MakePaymentsPage({ onPayNowClick }) {
  const [fees, setFees] = useState([]);
  const [loading, setLoading] = useState(true);
  const [payingId, setPayingId] = useState(null);
  
  const [paymentHistory, setPaymentHistory] = useState([]);
  const [studentProfile, setStudentProfile] = useState(null);
  const [historySearch, setHistorySearch] = useState('');
  const [historyFilter, setHistoryFilter] = useState('All');
  const [historyPage, setHistoryPage] = useState(1);
  const itemsPerPage = 5;
  const [viewData, setViewData] = useState(null);

  useEffect(() => {
    fetchPendingInvoices();
  }, []);

  const fetchPendingInvoices = async () => {
    try {
      setLoading(true);
      const parentToken = localStorage.getItem('parentToken');
      if (!parentToken) return;

      const tokenPayload = JSON.parse(atob(parentToken.split('.')[1]));
      const studentId = tokenPayload.studentId;

      const [response, profileRes] = await Promise.all([
        axios.get(
          `${process.env.NEXT_PUBLIC_PROD_API_URL}/api/parentauth/fees?studentId=${studentId}`,
          { headers: { Authorization: `Bearer ${parentToken}` } }
        ),
        axios.get(
          `${process.env.NEXT_PUBLIC_PROD_API_URL}/api/parentauth/student-profile?studentId=${studentId}`,
          { headers: { Authorization: `Bearer ${parentToken}` } }
        ).catch(() => ({ data: { student: null } }))
      ]);

      if (profileRes.data && profileRes.data.student) {
        setStudentProfile(profileRes.data.student);
      }

      const allInvoices = response.data.feesOverview.allInvoices || [];
      const pendingInvoices = allInvoices.filter(inv => {
        if (!inv.status) return false;
        const s = inv.status.toLowerCase();
        return s === 'pending' || s === 'overdue' || s === 'unpaid';
      });

      setFees(pendingInvoices.map(inv => ({
        id: inv._id,
        invoiceNumber: inv.invoiceNumber,
        type: inv.type,
        invoiceType: inv.invoiceType,
        dueDate: inv.dueDate ? new Date(inv.dueDate).toLocaleDateString('en-GB') : 'N/A',
        amount: inv.amount,
        status: inv.status,
        method: inv.method,
        parentScreenshot: inv.parentScreenshot,
        transactionId: inv.transactionId,
        items: inv.items,
        createdAt: inv.createdAt,
        billingCycleStart: inv.billingCycleStart,
        billingCycleEnd: inv.billingCycleEnd,
        description: inv.description,
        paidAmount: inv.paidAmount,
        roomNo: inv.roomNo
      })));

      const historyInvoices = allInvoices.filter(inv => {
        if (!inv.status) return false;
        return inv.status.toLowerCase() === 'paid' || inv.status.toLowerCase() === 'approved';
      });

      setPaymentHistory(historyInvoices.map(inv => ({
        id: inv._id,
        invoiceNumber: inv.invoiceNumber,
        type: inv.type,
        invoiceType: inv.invoiceType,
        dueDate: inv.dueDate,
        amount: inv.amount,
        status: inv.status,
        method: inv.method,
        parentScreenshot: inv.parentScreenshot,
        transactionId: inv.transactionId,
        items: inv.items,
        createdAt: inv.createdAt,
        billingCycleStart: inv.billingCycleStart,
        billingCycleEnd: inv.billingCycleEnd,
        description: inv.description,
        paidAmount: inv.paidAmount,
        roomNo: inv.roomNo,
        updatedAt: inv.updatedAt,
        razorpayPaymentId: inv.razorpayPaymentId,
        utr: inv.utr
      })));

    } catch (err) {
      console.error('Error fetching pending invoices:', err);
      toast.error('Failed to load pending payments');
    } finally {
      setLoading(false);
    }
  };

  const handlePayNow = async (fee) => {
    try {
      setPayingId(fee.id);
      const parentToken = localStorage.getItem('parentToken');
      const tokenPayload = JSON.parse(atob(parentToken.split('.')[1]));
      const studentId = tokenPayload.studentId;

      const orderRes = await axios.post(
        `${process.env.NEXT_PUBLIC_PROD_API_URL}/api/parentauth/create-razorpay-order`,
        {
          amount: fee.amount,
          studentId: studentId,
          invoiceId: fee.id
        },
        {
          headers: { Authorization: `Bearer ${parentToken}` }
        }
      );

      const order = orderRes.data;

      const options = {
        key: process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID || 'rzp_test_your_id',
        amount: order.amount,
        currency: order.currency,
        name: "KGF Hostel Management",
        description: `Payment for ${fee.type}`,
        order_id: order.id,
        handler: async function (response) {
          try {
            const verifyRes = await axios.post(
              `${process.env.NEXT_PUBLIC_PROD_API_URL}/api/parentauth/verify-razorpay-payment`,
              {
                razorpay_order_id: response.razorpay_order_id,
                razorpay_payment_id: response.razorpay_payment_id,
                razorpay_signature: response.razorpay_signature,
                invoiceId: fee.id
              },
              {
                headers: { Authorization: `Bearer ${parentToken}` }
              }
            );

            if (verifyRes.data.success) {
              toast.success('Payment successful!');
              fetchPendingInvoices();
            }
          } catch (err) {
            console.error('Payment verification failed:', err);
            toast.error('Payment verification failed. Please contact admin.');
          }
        },
        prefill: {
          name: localStorage.getItem('parentName') || '',
          email: '',
          contact: ''
        },
        theme: {
          color: "#4F8DCF"
        }
      };

      const rzp = new window.Razorpay(options);
      rzp.open();

    } catch (err) {
      console.error('Error initiating payment:', err);
      toast.error('Failed to initiate payment');
    } finally {
      setPayingId(null);
    }
  };

  const uniqueHistoryFeeTypes = ["All", ...new Set(paymentHistory.map(f => f.type))];
  const filteredHistoryFees = paymentHistory.filter(fee => {
    const matchesSearch = fee.type?.toLowerCase().includes(historySearch.toLowerCase());
    const matchesFilter = historyFilter === 'All' || fee.type === historyFilter;
    return matchesSearch && matchesFilter;
  });
  const paginatedHistoryFees = filteredHistoryFees.slice((historyPage - 1) * itemsPerPage, historyPage * itemsPerPage);
  const historyTotalPages = Math.ceil(filteredHistoryFees.length / itemsPerPage);

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-[#4F8CCF]"></div>
      </div>
    );
  }

  const downloadReceipt = async (row, action = 'download') => {
    const inv = row;
    const paidAmount = inv.status === "paid" || inv.status === "Paid" || inv.status === "Completed"
      ? (inv.paidAmount > 0 ? inv.paidAmount : inv.amount)
      : (inv.paidAmount || 0);
    const remaining = Math.max(0, (inv.amount || 0) - paidAmount);
    
    let statusClass = "status-unpaid";
    let statusText = "UNPAID";
    if (inv.status === "paid" || inv.status === "Paid" || inv.status === "Completed") {
       statusClass = "status-paid";
       statusText = "PAID";
    } else if (inv.status === "overdue" || inv.status === "Overdue") {
       statusClass = "status-overdue";
       statusText = "OVERDUE";
    } else if (paidAmount > 0 && remaining > 0) {
       statusClass = "status-partial";
       statusText = "PARTIAL";
    }

    const studentName = studentProfile ? `${studentProfile.firstName || ''} ${studentProfile.lastName || ''}`.trim() : 'Student';
    const studentIdText = studentProfile?.studentId || "—";

    const itemsToRender = inv.items && inv.items.length > 0 ? inv.items : [{ invoiceType: inv.type || inv.invoiceType || "Hostel Fee", amount: inv.amount }];
    const itemsHtml = itemsToRender.map((item, idx) => {
      const categoryName = (item.categoryName || item.invoiceType || "Item").replace(/_/g, " ");
      let itemDesc = null;
      if (item.invoiceType === "security_deposit" || categoryName.toLowerCase().includes("security")) {
        itemDesc = `<p style="font-size:9px; color:#64748B; margin:4px 0 0 0; line-height:1.2;">One-time refundable security deposit based on admission criteria.</p>`;
      }
      else if (item.invoiceType === "hostel_fee" || categoryName.toLowerCase().includes("hostel")) {
        let monthBreakdown = "";
        let numMonths = 1;
        if (inv.billingCycleStart && inv.billingCycleEnd) {
          const s = new Date(inv.billingCycleStart);
          const e = new Date(inv.billingCycleEnd);
          numMonths = Math.max(1, Math.round((e - s) / (1000 * 60 * 60 * 24 * 30.44)));
        } else if (inv.billingCycleStart) {
          numMonths = 3;
        }

        if (inv.billingCycleStart) {
          const months = [];
          for (let i = 0; i < numMonths; i++) {
            const start = new Date(inv.billingCycleStart);
            start.setMonth(start.getMonth() + i);
            const end = new Date(start);
            end.setMonth(end.getMonth() + 1);
            end.setDate(end.getDate() - 1);
            const fmt = (d) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
            months.push(
              `<div style="display:flex; justify-content:space-between; width:100%; margin-top:4px;">
                 <span style="font-size:8.5px; font-weight:500;">• ${fmt(start)} - ${fmt(end)}</span>
                 <span style="font-size:8.5px; font-weight:500;">Rs. ${Math.round((item.amount || inv.amount || 0) / numMonths).toLocaleString("en-IN")}</span>
               </div>`
            );
          }
          monthBreakdown = `<div style="margin-top:8px; padding-top:4px; border-top:1px solid rgba(168,176,150,0.2);">${months.join("")}</div>`;
        }
        const defaultDesc = `${numMonths === 3 ? "Quarterly" : (numMonths === 1 ? "Monthly" : "Custom")} hostel fee allocation for Room ${studentProfile?.roomNo || inv.roomNo || "N/A"}.`;
        itemDesc = `
          <div style="font-size:9px; color:#64748B; margin:4px 0 0 0; line-height:1.2; width:100%;">
            <p style="margin:0;">${item.description || defaultDesc}</p>
            ${monthBreakdown}
          </div>
        `;
      }
      else if (item.invoiceType === "mess_fee" || categoryName.toLowerCase().includes("mess")) {
        itemDesc = `<p style="font-size:9px; color:#64748B; margin:4px 0 0 0; line-height:1.2;">Standard monthly mess and dining charges.</p>`;
      }
      else if (item.invoiceType === "maintenance_fee" || categoryName.toLowerCase().includes("maintenance")) {
        itemDesc = `<p style="font-size:9px; color:#64748B; margin:4px 0 0 0; line-height:1.2;">Periodic maintenance and facility usage charges.</p>`;
      }

      return `
        <div style="margin-bottom:12px;">
          <div style="display:flex; justify-content:space-between; align-items:flex-start;">
            <div style="flex:1;">
              <p style="font-size:13px; font-weight:700; color:#1E293B; margin:0; text-transform:capitalize;">${categoryName}</p>
              ${itemDesc || ''}
            </div>
            <p style="font-size:13px; font-weight:700; color:#1E293B; margin:0; white-space:nowrap; padding-left:16px;">Rs. ${Number(item.amount || inv.amount || 0).toLocaleString("en-IN")}</p>
          </div>
        </div>
      `;
    }).join("");


    const invoiceNumberText = inv.invoiceNumber || (inv.id ? `INV-${inv.id.slice(-6).toUpperCase()}` : '—');
    const dateIssuedText = inv.createdAt ? new Date(inv.createdAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : new Date().toLocaleDateString('en-GB');
    const dueDateText = inv.dueDate ? (inv.dueDate.includes('/') ? inv.dueDate : new Date(inv.dueDate).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })) : (inv.due || '—');

    let cleanDesc = inv.description || "Generated for current billing cycle.";
    let extractedScreenshot = inv.parentScreenshot || null;
    if (cleanDesc.includes("| Screenshot:")) {
      const parts = cleanDesc.split("| Screenshot:");
      cleanDesc = parts[0].trim();
      if (!extractedScreenshot) {
        extractedScreenshot = parts[1].trim();
      }
    }
    cleanDesc = cleanDesc.replace(/^Notes:\s*/i, '');
    
    const baseUrl = (process.env.NEXT_PUBLIC_PROD_API_URL || 'http://localhost:5000').replace(/\/$/, '');
    const toUrl = (p) => p.startsWith('http') ? p : `${baseUrl}/${p.replace(/^\/+/, '')}`;

    const htmlContent = `
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="UTF-8" />
        <title>Receipt - ${studentName}</title>
        <style>
          * { box-sizing: border-box; margin: 0; padding: 0; }
          body { font-family: Arial, sans-serif; background: #fff; color: #1A1F16; font-size: 14px; margin: 0; padding: 0; }
          .container { width: 100%; max-width: 520px; margin: 40px auto; background: #fff; border: 1px solid #E5E7EB; border-radius: 8px; overflow: hidden; box-shadow: 0 4px 12px rgba(0,0,0,0.05); }
          
          /* Header */
          .header { background-color: #a8b096; padding: 16px; display: flex; align-items: center; justify-content: space-between; position: relative; height: 100px; }
          .logo-box { background: #fff; padding: 4px; height: 64px; width: 64px; display: flex; align-items: center; justify-content: center; }
          .logo-box img { max-height: 100%; max-width: 100%; }
          .header-text { text-align: center; flex: 1; padding: 0 8px; margin-top: 8px; }
          .header-text h2 { font-size: 18px; font-weight: 900; color: #1A1F16; margin: 0; line-height: 1.1; }
          .header-text p.org { font-size: 12px; font-weight: 600; color: #3E4B28; margin: 0; }
          .header-text p.doc { font-size: 10px; font-style: italic; font-weight: 600; color: #333; margin: 2px 0 0 0; }
          .header-text p.addr { font-size: 8px; color: #333; margin: 0; line-height: 1.1; }
          
          .content { padding: 0 20px 20px 20px; background: #fff; }
          
          .status-badge-container { display: flex; justify-content: center; margin-top: -12px; margin-bottom: 20px; position: relative; z-index: 10; }
          .status-badge { padding: 4px 24px; border-radius: 2px; font-size: 11px; font-weight: 700; text-transform: uppercase; color: #fff; letter-spacing: 0.05em; box-shadow: 0 1px 3px rgba(0,0,0,0.1); }
          .status-paid { background: #10B981; }
          .status-unpaid { background: #EF4444; }
          .status-overdue { background: #DC2626; }
          .status-partial { background: #F59E0B; }

          /* Details Box */
          .details-box { border: 1px solid rgba(168, 176, 150, 0.5); border-radius: 2px; padding: 12px; margin-bottom: 16px; }
          .billed-to { border-bottom: 1px solid rgba(168, 176, 150, 0.3); padding-bottom: 12px; margin-bottom: 12px; }
          .billed-to .label { font-size: 9px; font-weight: 700; color: #64748B; text-transform: uppercase; margin: 0 0 4px 0; }
          .billed-to .name { font-size: 12px; font-weight: 700; color: #1E293B; margin: 0; text-transform: capitalize; }
          .billed-to .sub { font-size: 10px; color: #64748B; margin: 2px 0 0 0; }
          
          .info-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
          .info-block .label { font-size: 9px; font-weight: 700; color: #64748B; text-transform: uppercase; margin: 0 0 2px 0; }
          .info-block .value { font-size: 11px; font-weight: 700; color: #1E293B; margin: 0; }

          /* Items Box */
          .items-box { border: 1px solid rgba(168, 176, 150, 0.5); border-radius: 2px; margin-bottom: 16px; }
          .items-header { display: flex; justify-content: space-between; border-bottom: 1px solid rgba(168, 176, 150, 0.5); background: #F8FAF5; padding: 8px 12px; }
          .items-header span { font-size: 9px; font-weight: 700; color: #64748B; text-transform: uppercase; }
          .items-content { padding: 12px; }
          .items-footer { border-top: 1px solid rgba(168, 176, 150, 0.5); background: #F8FAF5; padding: 12px; display: flex; justify-content: space-between; align-items: center; }
          .items-footer .label { font-size: 12px; font-weight: 900; color: #1E293B; text-transform: uppercase; letter-spacing: 0.02em; }
          .items-footer .value { font-size: 13px; font-weight: 900; color: #1E293B; }

          .grid-2 { display: grid; grid-template-columns: 1fr 1fr; border: 1px solid #E5E7EB; border-radius: 8px; overflow: hidden; margin-bottom: 24px; }
          .grid-cell { padding: 10px 14px; }
          .grid-cell.left { background: #fff; border-right: 1px solid #E5E7EB; }
          .grid-cell.right { background: #FAFAFA; }
          .grid-cell .label { font-size: 9px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; color: #9CA3AF; margin: 0 0 2px 0; }
          .grid-cell .value { font-size: 13px; font-weight: 700; color: #111827; margin: 0; }

          @media print { 
            body { padding: 0; background: #fff; -webkit-print-color-adjust: exact; print-color-adjust: exact; } 
            .container { border: none; max-width: 100%; box-shadow: none; margin: 0; }
            @page { margin: 0.5in; size: A4 portrait; } 
          }
        </style>
      </head>
      <body>
        <div class="container">
          <div class="header">
            <div class="logo-box">
              <img src="${window.location.origin}/parent/logo1.svg" alt="KGF Logo" onerror="this.src='${window.location.origin}/parent/logo2.png'; this.onerror=function(){this.style.display='none'};" />
            </div>
            <div class="header-text">
              <h2>KGF Boys Hostel</h2>
              <p class="org">by Kokan Global Foundation</p>
              <p class="doc">${statusText === "PAID" ? 'Official Payment Receipt' : 'Official Invoice'}</p>
              <p class="addr">KGF Boys Hostel Panvel</p>
            </div>
            <div style="width: 64px;"></div>
          </div>
          
          <div class="content">
            <div class="status-badge-container">
              <span class="status-badge ${statusClass}">${statusText}</span>
            </div>

            <div class="details-box">
              <div class="billed-to">
                <p class="label">Billed To</p>
                <p class="name">${studentName}</p>
                <p class="id">ID: ${studentIdText} | Room: ${studentProfile?.roomNo || inv.roomNo || '—'}</p>
              </div>
              <div class="info-grid">
                <div class="info-block">
                  <p class="label">Invoice Number</p>
                  <p class="value">${invoiceNumberText}</p>
                </div>
                <div class="info-block">
                  <p class="label">Date Issued</p>
                  <p class="value">${dateIssuedText}</p>
                </div>
              </div>
              <div style="margin-top: 12px;">
                <p class="label" style="font-size: 9px; font-weight: 700; color: #64748B; text-transform: uppercase; margin: 0 0 2px 0;">Due Date</p>
                <p class="value" style="font-size: 11px; font-weight: 700; color: #1E293B; margin: 0;">${dueDateText}</p>
              </div>
            </div>

            <div class="items-box">
              <div class="items-header">
                <span>Description</span>
                <span>Amount</span>
              </div>
              <div class="items-content">
                ${itemsHtml}
                <div style="font-size:10px; color:#64748B; margin-bottom:16px; margin-top:16px; white-space:pre-wrap; line-height:1.2; border-top:1px dashed rgba(168,176,150,0.5); padding-top:12px;">Notes: ${cleanDesc}</div>
                <div style="font-size:10px; color:#64748B; margin-bottom:8px;">UTR / Ref: ${inv.transactionId || "-"}</div>
                ${inv.method ? '<div style="font-size:10px; color:#64748B; margin-bottom:8px;">Payment Method: <span style="text-transform:capitalize;">' + inv.method.replace(/_/g, " ") + '</span></div>' : ''}
                ${extractedScreenshot ? `
                  <div style="margin-top:16px; text-align:center;">
                    <p style="font-size:10px; font-weight:bold; color:#64748B; text-transform:uppercase; margin-bottom:8px;">Payment Receipt</p>
                    <img src="${toUrl(extractedScreenshot)}" alt="Payment Receipt" style="max-width:200px; max-height:150px; border:1px solid #E5E7EB; border-radius:4px; object-fit:contain; background:#FAFAFA;" />
                  </div>
                ` : ''}
              </div>
              <div class="items-footer" style="background:#F8FAF5;">
                <span class="label">Current Invoice Amount</span>
                <span class="value">Rs. ${(inv.amount || 0).toLocaleString("en-IN")}</span>
              </div>
              ${(() => {
                const allPending = fees.filter(i => (i._id || i.id) !== (inv._id || inv.id));
                const arrears = allPending.reduce((s, i) => s + Math.max(0, (i.amount || 0) - (i.paidAmount || 0)), 0);
                if (arrears > 0) {
                  const itemsStr = allPending.map(i => {
                    const pd = Math.max(0, (i.amount || 0) - (i.paidAmount || 0));
                    if (pd <= 0) return '';
                    const d = i.dueDate ? (typeof i.dueDate === 'string' && i.dueDate.includes('/') ? i.dueDate : new Date(i.dueDate).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })) : '—';
                    const n = (i.invoiceType || i.feeType || i.type || 'Fee').replace(/_/g, " ").replace(/\b\w/g, l => l.toUpperCase());
                    return `<div style="display:flex;justify-content:space-between;font-size:10px;color:rgba(220,38,38,0.7);margin-bottom:4px;">
                              <span>• Previous ${n} - ${d}</span>
                              <span>Rs. ${pd.toLocaleString("en-IN")}</span>
                            </div>`;
                  }).join('');
                  return `
                    <div style="background:#Fef2f2; border-top:1px solid rgba(168,176,150,0.5); padding:12px;">
                      <div style="display:flex;justify-content:space-between;margin-bottom:8px;">
                        <span style="font-size:11px;font-weight:bold;color:rgba(220,38,38,0.9);text-transform:uppercase;letter-spacing:0.05em;">Previous Balance (Arrears)</span>
                        <span style="font-size:11px;font-weight:bold;color:rgba(220,38,38,0.9);">+ Rs. ${arrears.toLocaleString("en-IN")}</span>
                      </div>
                      <div style="padding-left:8px; border-left:2px solid rgba(220,38,38,0.2);">
                        ${itemsStr}
                      </div>
                    </div>
                    <div class="items-footer" style="background:#F8FAF5; border-top:1px solid rgba(168,176,150,0.5);">
                      <span class="label">Total Payable</span>
                      <span class="value">Rs. ${((inv.amount || 0) + arrears).toLocaleString("en-IN")}</span>
                    </div>
                  `;
                }
                return '';
              })()}
            </div>

            <div class="grid-2">
              <div class="grid-cell left">
                <p class="label">Paid So Far</p>
                <p class="value">Rs. ${paidAmount.toLocaleString("en-IN")}</p>
              </div>
              <div class="grid-cell right">
                <p class="label">Remaining</p>
                <p class="value">Rs. ${(remaining + fees.filter(i => (i._id || i.id) !== (inv._id || inv.id)).reduce((s, i) => s + Math.max(0, (i.amount || 0) - (i.paidAmount || 0)), 0)).toLocaleString("en-IN")}</p>
              </div>
            </div>
          </div>
        </div>
        ${action === 'download' ? '<script>setTimeout(() => { window.print(); }, 500);</script>' : ''}
      </body>
      </html>
    `;

    if (action === 'view') {
      setViewData(row);
    } else {
      const printWindow = window.open("", "_blank", "width=900,height=700");
      if (!printWindow) {
        alert("Popup blocked. Please allow popups for this site.");
        return;
      }
      printWindow.document.write(htmlContent);
      printWindow.document.close();
    }
  };

  return (
    <div className="bg-[#ffffff] px-6 sm:px-8 lg:px-2.5 py-2 min-h-screen font-sans pb-10">
      <Toaster position="top-right" />
      <div className="max-w-7xl mx-auto space-y-6 mt-4">
        <h2 className="text-xl sm:text-2xl font-semibold mb-6 text-black border-l-4 border-[#4F8CCF] pl-2">
          Make Payments
        </h2>

        <div className="bg-white rounded-lg shadow-[0_4px_15px_rgba(0,0,0,0.2)] focus:outline-none w-full">
          <div className="bg-[#AAB491] px-6 py-3 rounded-t-lg flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
            <h2 className="text-lg font-semibold text-black">Pending Payments</h2>
          </div>
          <div className="p-5 sm:p-8">
            <div className="hidden sm:block overflow-x-auto">
              {fees.length === 0 ? (
                <div className="text-center py-10">
                  <p className="text-gray-500 font-semibold text-lg">No pending payments found. You are all caught up!</p>
                </div>
              ) : (
                <table className="w-full">
                  <thead>
                    <tr className="bg-gray-50 border-b border-gray-100">
                      <th className="text-left p-4 font-bold text-gray-600">Fee Type</th>
                      <th className="text-left p-4 font-bold text-gray-600">Due Date</th>
                      <th className="text-left p-4 font-bold text-gray-600">Amount (₹)</th>
                      <th className="text-left p-4 font-bold text-gray-600">Status</th>
                      <th className="text-left p-4 font-bold text-gray-600">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {fees.map((fee, idx) => (
                      <tr key={idx} className="border-b border-gray-50 hover:bg-gray-50/50 transition-colors">
                        <td className="p-4 text-gray-700">{fee.type}</td>
                        <td className="p-4 text-gray-700 font-medium">{fee.dueDate}</td>
                        <td className="p-4 text-gray-900 font-bold">₹{fee.amount?.toLocaleString('en-IN')}</td>
                        <td className="p-4">
                          <span className={`${fee.status === 'Overdue' ? 'bg-red-100 text-red-700' : fee.status === 'Pending Verification' ? 'bg-blue-100 text-blue-700' : 'bg-yellow-100 text-yellow-700'} px-3 py-1 rounded-full text-xs font-bold uppercase`}>
                            {fee.status}
                          </span>
                        </td>
                        <td className="p-4">
                          <div className="flex items-center gap-2">
                            <button 
                              onClick={() => downloadReceipt(fee, 'view')}
                              className="bg-gray-100 hover:bg-gray-200 text-gray-700 font-semibold px-3 py-1.5 rounded-md text-sm shadow transition-colors flex items-center"
                              title="View Details"
                            >
                              <Eye size={16} className="mr-1" /> View
                            </button>
                            <button 
                              onClick={() => {
                                if (onPayNowClick) onPayNowClick(fee, fees);
                                else handlePayNow(fee);
                              }}
                              disabled={payingId === fee.id || fee.status === 'Pending Verification'}
                              className="bg-[#4F8DCF] hover:bg-[#3e72a8] text-white font-semibold px-4 py-1.5 rounded-md text-sm shadow disabled:opacity-50"
                            >
                              {payingId === fee.id ? 'Processing...' : fee.status === 'Pending Verification' ? 'Verifying...' : 'Pay Now'}
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            <div className="sm:hidden space-y-4">
              {fees.length === 0 ? (
                <div className="text-center py-10">
                  <p className="text-gray-500 font-semibold text-sm">No pending payments found. You are all caught up!</p>
                </div>
              ) : (
                fees.map((fee, idx) => (
                  <div key={idx} className="bg-white border border-gray-100 rounded-lg p-4 shadow-sm">
                    <div className="flex justify-between items-start mb-3">
                      <div>
                        <h4 className="font-bold text-gray-800">{fee.type}</h4>
                        <p className="text-xs text-gray-500 mt-1 uppercase font-semibold">Due: {fee.dueDate}</p>
                      </div>
                      <span className={`${fee.status === 'Overdue' ? 'bg-red-100 text-red-700' : fee.status === 'Pending Verification' ? 'bg-blue-100 text-blue-700' : 'bg-yellow-100 text-yellow-700'} px-2.5 py-1 rounded-full text-[10px] font-bold uppercase shrink-0`}>
                        {fee.status}
                      </span>
                    </div>
                    <div className="mt-4 pt-4 border-t border-gray-50 space-y-3">
                      <div className="flex justify-between items-center">
                        <span className="text-xs text-gray-500 font-semibold uppercase">Amount</span>
                        <span className="text-lg font-bold text-gray-900">₹{fee.amount?.toLocaleString('en-IN')}</span>
                      </div>
                      <div className="flex gap-2">
                        <button 
                          onClick={() => downloadReceipt(fee, 'view')}
                          className="flex-1 flex items-center justify-center bg-gray-100 hover:bg-gray-200 text-gray-700 font-semibold py-2.5 rounded-md text-xs transition-colors"
                        >
                          <Eye size={14} className="mr-1" /> View
                        </button>
                        <button 
                          onClick={() => {
                            if (onPayNowClick) onPayNowClick(fee, fees);
                            else handlePayNow(fee);
                          }}
                          disabled={payingId === fee.id || fee.status === 'Pending Verification'}
                          className="flex-[2] flex items-center justify-center bg-[#4F8DCF] hover:bg-[#3e72a8] text-white font-semibold py-2.5 rounded-md text-xs shadow disabled:opacity-50 transition-colors"
                        >
                          {payingId === fee.id ? 'Processing...' : fee.status === 'Pending Verification' ? 'Verifying...' : 'Pay Now'}
                        </button>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

      {/* Payment History Table */}
      <div className="bg-white rounded-lg shadow-[0_4px_15px_rgba(0,0,0,0.2)] focus:outline-none w-full overflow-hidden mt-6">
        <div className="bg-[#AAB491] px-6 py-3 rounded-t-lg flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
          <h2 className="text-lg font-semibold text-black">Payment History</h2>
          <div className="flex gap-3 w-full sm:w-auto">
            <input 
              type="text" 
              placeholder="Search history..." 
              className="px-3 py-1.5 rounded-md border border-gray-300 text-sm w-full sm:w-48 focus:outline-none focus:border-[#8b9674] text-black"
              value={historySearch}
              onChange={(e) => { setHistorySearch(e.target.value); setHistoryPage(1); }}
            />
            <select 
              className="px-3 py-1.5 rounded-md border border-gray-300 text-sm focus:outline-none focus:border-[#8b9674] text-black"
              value={historyFilter}
              onChange={(e) => { setHistoryFilter(e.target.value); setHistoryPage(1); }}
            >
              {uniqueHistoryFeeTypes.map(type => (
                <option key={type} value={type}>
                  {type === 'All' ? 'All Fee Types' : type}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div className="p-5 sm:p-8">
          <div className="hidden sm:block overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="bg-gray-50 border-b border-gray-100">
                  <th className="text-left p-4 font-bold text-gray-600">Date</th>
                  <th className="text-left p-4 font-bold text-gray-600">Fee Type</th>
                  <th className="text-left p-4 font-bold text-gray-600">Amount (₹)</th>
                  <th className="text-left p-4 font-bold text-gray-600">Reference</th>
                  <th className="text-left p-4 font-bold text-gray-600">Status</th>
                  <th className="text-left p-4 font-bold text-gray-600">Action</th>
                </tr>
              </thead>
              <tbody>
                {paymentHistory.length === 0 ? (
                  <tr>
                    <td colSpan="6" className="text-center p-10 text-gray-400">No payment records found</td>
                  </tr>
                ) : paginatedHistoryFees.length === 0 ? (
                  <tr>
                    <td colSpan="6" className="text-center p-10 text-gray-500">No matching history found</td>
                  </tr>
                ) : (
                  paginatedHistoryFees.map((item, idx) => (
                    <tr key={idx} className="border-b border-gray-50 hover:bg-gray-50/50 transition-colors">
                      <td className="p-4 text-gray-700 font-medium">
                        {new Date(item.updatedAt || item.dueDate).toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric' })}
                      </td>
                      <td className="p-4 text-gray-700">{item.type || item.invoiceType || 'Hostel Fee'}</td>
                      <td className="p-4 text-gray-900 font-bold">₹{item.amount?.toLocaleString('en-IN')}</td>
                      <td className="p-4 text-gray-500 text-sm">{item.transactionId || item.utr || item.razorpayPaymentId || (item._id ? `TRX-${item._id.substring(0, 8).toUpperCase()}` : '-')}</td>
                      <td className="p-4">
                        <span className="bg-green-100 text-green-700 px-3 py-1 rounded-full text-xs font-bold uppercase">
                          Paid
                        </span>
                      </td>
                      <td className="p-4">
                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => downloadReceipt(item, 'view')}
                            className="flex items-center justify-center bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-md px-3 py-1.5 transition-colors text-sm"
                            title="View Invoice"
                          >
                            <Eye size={16} className="mr-1" /> View
                          </button>
                          <button
                            onClick={() => downloadReceipt(item)}
                            className="flex items-center justify-center bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-md px-3 py-1.5 transition-colors text-sm"
                            title="Download Receipt"
                          >
                            <Download size={16} className="mr-1" /> Receipt
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="sm:hidden space-y-4">
            {paymentHistory.length === 0 ? (
              <div className="text-center p-8 text-gray-400 bg-gray-50 rounded-lg">No payment records found</div>
            ) : paginatedHistoryFees.length === 0 ? (
              <div className="text-center p-8 text-gray-500 bg-gray-50 rounded-lg">No matching history found</div>
            ) : (
              paginatedHistoryFees.map((item, idx) => (
                <div key={idx} className="bg-white border border-gray-100 rounded-lg p-4 shadow-sm">
                  <div className="flex justify-between items-start mb-3">
                    <div>
                      <h4 className="font-bold text-gray-800">{item.type || item.invoiceType || 'Hostel Fee'}</h4>
                      <p className="text-sm text-gray-500 mt-1">
                        {new Date(item.updatedAt || item.dueDate).toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric' })}
                      </p>
                    </div>
                    <span className="bg-green-100 text-green-700 px-2.5 py-1 rounded-full text-[10px] font-bold uppercase">
                      Paid
                    </span>
                  </div>
                  <div className="mt-4 pt-4 border-t border-gray-50 space-y-3">
                    <div className="text-xs text-gray-500 flex justify-between items-center">
                      <span>Ref: {item.transactionId || item.utr || item.razorpayPaymentId || (item._id ? `TRX-${item._id.substring(0, 8).toUpperCase()}` : '-')}</span>
                      <span className="text-lg font-bold text-gray-900">₹{item.amount?.toLocaleString('en-IN')}</span>
                    </div>
                    <div className="flex gap-2">
                      <button
                        onClick={() => downloadReceipt(item, 'view')}
                        className="flex-1 flex items-center justify-center bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-md py-2 transition-colors text-sm font-medium"
                      >
                        <Eye size={16} className="mr-1" /> View
                      </button>
                      <button
                        onClick={() => downloadReceipt(item)}
                        className="flex-1 flex items-center justify-center bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-md py-2 transition-colors text-sm font-medium"
                      >
                        <Download size={16} className="mr-1" /> Receipt
                      </button>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>

          {historyTotalPages > 1 && (
            <div className="flex justify-end items-center space-x-2 mt-6 pt-6 border-t border-gray-100">
              <button 
                onClick={() => setHistoryPage(p => Math.max(1, p - 1))} 
                disabled={historyPage === 1}
                className="px-3 py-1 rounded bg-gray-100 text-gray-600 disabled:opacity-50 hover:bg-gray-200 transition-colors text-sm font-medium"
              >
                Prev
              </button>
              <span className="text-sm text-gray-600 font-medium">
                Page {historyPage} of {historyTotalPages}
              </span>
              <button 
                onClick={() => setHistoryPage(p => Math.min(historyTotalPages, p + 1))} 
                disabled={historyPage === historyTotalPages}
                className="px-3 py-1 rounded bg-gray-100 text-gray-600 disabled:opacity-50 hover:bg-gray-200 transition-colors text-sm font-medium"
              >
                Next
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
      {viewData && (() => {
        const selectedInvoice = viewData;
        const studentName = studentProfile ? `${studentProfile.firstName || ''} ${studentProfile.lastName || ''}`.trim() : 'Student';
        const studentIdText = studentProfile?.studentId || "—";
        const roomNoText = studentProfile?.roomNo || selectedInvoice.roomNo || "—";
        const invoiceNumberText = selectedInvoice.invoiceNumber || (selectedInvoice.id ? `INV-${selectedInvoice.id.slice(-6).toUpperCase()}` : '—');
        
        return (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm" onClick={() => setViewData(null)}>
            <div className="w-full max-w-[520px] max-h-[90vh] overflow-y-auto bg-white rounded-md shadow-2xl relative" onClick={e => e.stopPropagation()} style={{ fontFamily: 'Arial, sans-serif' }}>
              
              {/* Header */}
              <div className="bg-[#a8b096] p-4 flex items-center justify-between h-[100px] relative">
                <button
                  onClick={() => setViewData(null)}
                  style={{ position: "absolute", top: 12, right: 12, background: "rgba(0,0,0,0.1)", border: "none", borderRadius: 10, padding: 6, cursor: "pointer" }}
                >
                  <X size={18} color="#1A1F16" />
                </button>
                <div className="bg-white p-1 h-16 w-16 flex items-center justify-center">
                  <img src="/photos/logo1.svg" alt="Logo" className="max-h-full max-w-full" onError={(e) => { e.target.onerror = null; e.target.src = '/parent/logo2.png'; e.target.onerror = () => { e.target.style.display = 'none'; }; }} />
                </div>
                <div className="text-center flex-1 px-2 mt-2">
                  <h2 className="text-lg font-black text-[#1A1F16] m-0 leading-tight">KGF Boys Hostel</h2>
                  <p className="text-xs font-semibold text-[#3E4B28] m-0">by Kokan Global Foundation</p>
                  <p className="text-[10px] italic font-semibold text-gray-700 m-0 mt-0.5">Official Invoice</p>
                  <p className="text-[8px] text-gray-800 m-0 leading-tight">KGF Boys Hostel Panvel</p>
                </div>
              </div>

              {/* Body */}
              <div className="px-5 pb-5 pt-0 bg-white">
                
                {/* Status Badge */}
                <div className="flex justify-center -mt-3 mb-5 relative z-10">
                  <span className={`text-white text-[11px] font-bold px-6 py-1 rounded-sm shadow-sm tracking-wider ${(selectedInvoice.status || '').toLowerCase() === 'paid' ? 'bg-[#10B981]' : (selectedInvoice.status || '').toLowerCase().includes('pending verification') ? 'bg-[#F59E0B]' : 'bg-[#EF4444]'}`}>
                    {(selectedInvoice.status || 'PENDING').replace(/_/g, " ").toUpperCase()}
                  </span>
                </div>

                {/* Combined Details Box */}
                <div className="border border-[#a8b096]/50 rounded-sm p-3 mb-4">
                  {/* Billed To Section */}
                  <div className="mb-3 pb-3 border-b border-[#a8b096]/30">
                    <p className="text-[9px] font-bold text-[#64748B] uppercase m-0 mb-1">Billed To</p>
                    <p className="text-[12px] font-bold text-[#1E293B] m-0 capitalize">{studentName}</p>
                    <p className="text-[10px] text-[#64748B] m-0 mt-0.5">ID: {studentIdText} | Room: {roomNoText}</p>
                  </div>

                  {/* Invoice Info Section */}
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <p className="text-[9px] font-bold text-[#64748B] uppercase m-0">Invoice Number</p>
                      <p className="text-[11px] font-bold text-[#1E293B] m-0 mt-0.5">{invoiceNumberText}</p>
                    </div>
                    <div>
                      <p className="text-[9px] font-bold text-[#64748B] uppercase m-0">Date Issued</p>
                      <p className="text-[11px] font-bold text-[#1E293B] m-0 mt-0.5">{selectedInvoice.createdAt ? new Date(selectedInvoice.createdAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}</p>
                    </div>
                  </div>
                  <div className="mt-3">
                    <p className="text-[9px] font-bold text-[#64748B] uppercase m-0">Due Date</p>
                    <p className="text-[11px] font-bold text-[#1E293B] m-0 mt-0.5">{selectedInvoice.dueDate ? (selectedInvoice.dueDate.includes('/') ? selectedInvoice.dueDate : new Date(selectedInvoice.dueDate).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })) : (selectedInvoice.due || '—')}</p>
                  </div>
                </div>

                {/* Items Box */}
                <div className="border border-[#a8b096]/50 rounded-sm mb-4">
                  <div className="flex justify-between border-b border-[#a8b096]/50 bg-[#F8FAF5] p-2 px-3">
                    <span className="text-[9px] font-bold text-[#64748B] uppercase">Description</span>
                    <span className="text-[9px] font-bold text-[#64748B] uppercase">Amount</span>
                  </div>
                  <div className="p-3">
                    {selectedInvoice.items && selectedInvoice.items.length > 0 ? selectedInvoice.items.map((item, idx) => {
                      const categoryName = (item.categoryName || item.invoiceType || "Item").replace(/_/g, " ");
                      let itemDesc = null;
                      if (item.categoryName === "security_deposit" || item.invoiceType === "security_deposit") {
                        itemDesc = <p className="text-[9px] text-[#64748B] m-0 mt-0.5 leading-tight">One-time refundable security deposit based on admission criteria.</p>;
                      }
                      else if (item.categoryName === "hostel_fee" || item.invoiceType === "hostel_fee" || categoryName.toLowerCase().includes("hostel")) {
                        let monthBreakdown = null;
                        let numMonths = 1;
                        if (selectedInvoice.billingCycleStart && selectedInvoice.billingCycleEnd) {
                          const s = new Date(selectedInvoice.billingCycleStart);
                          const e = new Date(selectedInvoice.billingCycleEnd);
                          numMonths = Math.max(1, Math.round((e - s) / (1000 * 60 * 60 * 24 * 30.44)));
                        } else if (selectedInvoice.billingCycleStart) {
                          numMonths = 3;
                        }

                        if (selectedInvoice.billingCycleStart) {
                          const months = [];
                          for (let i = 0; i < numMonths; i++) {
                            const start = new Date(selectedInvoice.billingCycleStart);
                            start.setMonth(start.getMonth() + i);
                            const end = new Date(start);
                            end.setMonth(end.getMonth() + 1);
                            end.setDate(end.getDate() - 1);
                            const fmt = (d) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
                            months.push(
                              <div key={i} className="flex justify-between w-full mt-1">
                                <span className="text-[8.5px] font-medium">• {fmt(start)} - {fmt(end)}</span>
                                <span className="text-[8.5px] font-medium">Rs. {Math.round(item.amount / numMonths).toLocaleString("en-IN")}</span>
                              </div>
                            );
                          }
                          monthBreakdown = <div className="mt-2 pt-1 border-t border-[#a8b096]/20">{months}</div>;
                        }
                        const defaultDesc = `${numMonths === 3 ? "Quarterly" : (numMonths === 1 ? "Monthly" : "Custom")} hostel fee allocation.`;
                        itemDesc = (
                          <div className="text-[9px] text-[#64748B] m-0 mt-0.5 leading-tight w-full">
                            <p className="m-0">{item.description || defaultDesc}</p>
                            {monthBreakdown}
                          </div>
                        );
                      }
                      else if (item.categoryName === "mess_fee" || item.invoiceType === "mess_fee") {
                        itemDesc = <p className="text-[9px] text-[#64748B] m-0 mt-0.5 leading-tight">Standard monthly mess and dining charges.</p>;
                      }
                      else if (item.categoryName === "maintenance_fee" || item.invoiceType === "maintenance_fee") {
                        itemDesc = <p className="text-[9px] text-[#64748B] m-0 mt-0.5 leading-tight">Periodic maintenance and facility usage charges.</p>;
                      }

                      return (
                        <div key={idx} className="mb-3">
                          <div className="flex justify-between items-start">
                            <p className="text-[13px] font-bold text-[#1E293B] m-0 capitalize">{categoryName}</p>
                            <p className="text-[13px] font-bold text-[#1E293B] m-0 whitespace-nowrap">Rs. {Number(item.amount || 0).toLocaleString("en-IN")}</p>
                          </div>
                          {itemDesc}
                        </div>
                      );
                    }) : (
                      <div className="mb-3">
                        <div className="flex justify-between items-start">
                          <p className="text-[13px] font-bold text-[#1E293B] m-0 capitalize">{selectedInvoice.invoiceType?.replace(/_/g, " ") || selectedInvoice.type || "Combined Invoice"}</p>
                          <p className="text-[13px] font-bold text-[#1E293B] m-0 whitespace-nowrap">Rs. {Number(selectedInvoice.amount || 0).toLocaleString("en-IN")}</p>
                        </div>
                      </div>
                    )}
                    {(() => {
                      let cleanDesc = selectedInvoice.description || "Generated for current billing cycle.";
                      let extractedScreenshot = selectedInvoice.parentScreenshot || null;
                      
                      if (cleanDesc.includes("| Screenshot:")) {
                        const parts = cleanDesc.split("| Screenshot:");
                        cleanDesc = parts[0].trim();
                        if (!extractedScreenshot) {
                          extractedScreenshot = parts[1].trim();
                        }
                      }
                      
                      const baseUrl = (process.env.NEXT_PUBLIC_PROD_API_URL || 'http://localhost:5000').replace(/\/$/, '');
                      const toUrl = (p) => p.startsWith('http') ? p : `${baseUrl}/${p.replace(/^\/+/, '')}`;
                      
                      return (
                        <>
                          <div className="text-[10px] text-[#64748B] mb-4 mt-2 whitespace-pre-wrap leading-tight">
                            {cleanDesc}
                          </div>
                          <div className="text-[10px] text-[#64748B] mb-2">
                            UTR / Ref: {selectedInvoice.transactionId || "-"}
                          </div>
                          {selectedInvoice.method && (
                            <div className="text-[10px] text-[#64748B] mb-2">
                              Payment Method: <span className="capitalize">{selectedInvoice.method.replace(/_/g, " ")}</span>
                            </div>
                          )}
                          {extractedScreenshot && (
                            <div className="mt-4">
                              <p className="text-[10px] font-bold text-[#64748B] uppercase mb-1 text-center">Payment Receipt</p>
                              <a href={toUrl(extractedScreenshot)} target="_blank" rel="noopener noreferrer" className="block hover:opacity-80 transition flex justify-center">
                                <img src={toUrl(extractedScreenshot)} alt="Payment Receipt" className="w-48 h-32 object-contain bg-gray-50 border border-gray-200 rounded-md cursor-pointer" />
                              </a>
                            </div>
                          )}
                        </>
                      );
                    })()}
                  </div>
                  <div className="border-t border-[#a8b096]/50 bg-[#F8FAF5] p-3 flex justify-between items-center">
                    <span className="text-xs font-black text-[#1E293B] uppercase tracking-wide">Current Invoice Amount</span>
                    <span className="text-[13px] font-black text-[#1E293B]">Rs. {(selectedInvoice.amount || 0).toLocaleString("en-IN")}</span>
                  </div>
                  {(() => {
                    const allPending = fees.filter(i => (i._id || i.id) !== (selectedInvoice._id || selectedInvoice.id));
                    const arrears = allPending.reduce((s, i) => s + Math.max(0, (i.amount || 0) - (i.paidAmount || 0)), 0);
                    if (arrears > 0) {
                      return (
                        <>
                          <div className="border-t border-[#a8b096]/50 bg-[#Fef2f2] p-3">
                            <div className="flex justify-between items-center mb-2">
                              <span className="text-[11px] font-bold text-red-600/90 uppercase tracking-wide">Previous Balance (Arrears)</span>
                              <span className="text-[11px] font-bold text-red-600/90">+ Rs. {arrears.toLocaleString("en-IN")}</span>
                            </div>
                            <div className="pl-2 border-l-2 border-red-600/20 flex flex-col gap-1">
                              {allPending.map((inv, idx) => {
                                const pd = Math.max(0, (inv.amount || 0) - (inv.paidAmount || 0));
                                if (pd <= 0) return null;
                                const d = inv.dueDate ? (typeof inv.dueDate === 'string' && inv.dueDate.includes('/') ? inv.dueDate : new Date(inv.dueDate).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })) : '—';
                                return (
                                  <div key={idx} className="flex justify-between items-center text-[10px] text-red-600/70">
                                    <span>• Previous {(inv.invoiceType || inv.feeType || inv.type || 'Fee').replace(/_/g, " ").replace(/\b\w/g, l => l.toUpperCase())} - {d}</span>
                                    <span>Rs. {pd.toLocaleString("en-IN")}</span>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                          <div className="border-t border-[#a8b096]/50 bg-[#F8FAF5] p-3 flex justify-between items-center">
                            <span className="text-xs font-black text-[#1E293B] uppercase tracking-wide">Total Payable</span>
                            <span className="text-[13px] font-black text-[#1E293B]">Rs. {((selectedInvoice.amount || 0) + arrears).toLocaleString("en-IN")}</span>
                          </div>
                        </>
                      );
                    }
                    return null;
                  })()}
                </div>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}