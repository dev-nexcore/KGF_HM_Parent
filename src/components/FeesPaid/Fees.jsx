import React, { useState, useEffect } from "react";
import axios from "axios";

const statusColors = {
  Paid: "bg-green-500 text-white",
  Pending: "bg-yellow-400 text-white",
  Completed: "bg-green-500 text-white",
  Overdue: "bg-red-500 text-white",
};

export default function FeesSection() {
  const [feesData, setFeesData] = useState([]);
  const [transactionData, setTransactionData] = useState([]);
  const [studentInfo, setStudentInfo] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    const fetchFeesData = async () => {
      try {
        setLoading(true);
        const parentToken = localStorage.getItem('parentToken');
        if (!parentToken) throw new Error('Parent token not found');

        const tokenPayload = JSON.parse(atob(parentToken.split('.')[1]));
        const studentId = tokenPayload.studentId;

        const response = await axios.get(
          `${process.env.NEXT_PUBLIC_PROD_API_URL}/api/parentauth/fees?studentId=${studentId}`,
          {
            headers: {
              Authorization: `Bearer ${parentToken}`,
              'Content-Type': 'application/json'
            }
          }
        );

        const data = response.data.feesOverview;

        // Store student info for receipts
        setStudentInfo({
          name: `${response.data.firstName || ''} ${response.data.lastName || ''}`.trim(),
          studentId: response.data.studentId || studentId,
          roomNo: response.data.roomNo,
        });

        const formatD = (d) => d ? new Date(d).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : "";
        
        // Map invoices to feesData format
        const formattedFees = (data.allInvoices || []).map(inv => ({
          id: inv._id,
          invoiceNumber: inv.invoiceNumber,
          type: inv.type,
          amount: inv.amount,
          amountDisplay: `₹ ${inv.amount.toLocaleString()}`,
          due: inv.dueDate ? new Date(inv.dueDate).toLocaleDateString('en-GB') : 'N/A',
          paid: inv.paidDate ? new Date(inv.paidDate).toLocaleDateString('en-GB') : 'N/A',
          status: inv.status,
          method: inv.method || 'N/A',
          billingCycle: (inv.billingCycleStart && inv.billingCycleEnd) ? `${formatD(inv.billingCycleStart)} - ${formatD(inv.billingCycleEnd)}` : '-',
          ...inv
        }));

        // Map payment history to transactionData format
        const formattedTransactions = (data.paymentHistory || []).map(txn => ({
          id: txn.invoiceNumber || txn._id,
          date: txn.date ? new Date(txn.date).toLocaleDateString('en-GB') : 'N/A',
          amount: `₹ ${txn.amount.toLocaleString()}`,
          method: txn.method,
          status: txn.status,
          billingCycle: (txn.billingCycleStart && txn.billingCycleEnd) ? `${formatD(txn.billingCycleStart)} - ${formatD(txn.billingCycleEnd)}` : '-',
          ...txn
        }));

        setFeesData(formattedFees);
        setTransactionData(formattedTransactions);

      } catch (err) {
        console.error('Error fetching fees:', err);
        setError(err.message);
      } finally {
        setLoading(false);
      }
    };

    fetchFeesData();
  }, []);

  const downloadReceipt = async (row) => {
    const printWindow = window.open("", "_blank", "width=900,height=700");
    if (!printWindow) {
      alert("Popup blocked. Please allow popups for this site.");
      return;
    }

    const inv = row;
    const paidAmount = inv.status === "paid" || inv.status === "Paid"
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

    const itemsToRender = inv.items && inv.items.length > 0 ? inv.items : [{ invoiceType: inv.type || inv.invoiceType || "Hostel Fee", amount: inv.amount }];
    const itemsHtml = itemsToRender.map((item, idx) => {
      const categoryName = (item.categoryName || item.invoiceType || "Item").replace(/_/g, " ");
      let itemDesc = null;
      if (item.invoiceType === "security_deposit" || categoryName.toLowerCase().includes("security")) {
        itemDesc = `<p style="font-size:9px; color:#64748B; margin:4px 0 0 0; line-height:1.2;">One-time refundable security deposit based on admission criteria.</p>`;
      }
      else if (item.invoiceType === "hostel_fee" || categoryName.toLowerCase().includes("hostel")) {
        let monthBreakdown = "";
        if (inv.billingCycleStart) {
          const months = [];
          for (let i = 0; i < 3; i++) {
            const start = new Date(inv.billingCycleStart);
            start.setMonth(start.getMonth() + i);
            const end = new Date(start);
            end.setMonth(end.getMonth() + 1);
            end.setDate(end.getDate() - 1);
            const fmt = (d) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
            months.push(
              `<div style="display:flex; justify-content:space-between; width:100%; margin-top:4px;">
                 <span style="font-size:8.5px; font-weight:500;">• ${fmt(start)} - ${fmt(end)}</span>
                 <span style="font-size:8.5px; font-weight:500;">Rs. ${Math.round((item.amount || inv.amount || 0) / 3).toLocaleString("en-IN")}</span>
               </div>`
            );
          }
          monthBreakdown = `<div style="margin-top:8px; padding-top:4px; border-top:1px solid rgba(168,176,150,0.2);">${months.join("")}</div>`;
        }
        itemDesc = `
          <div style="font-size:9px; color:#64748B; margin:4px 0 0 0; line-height:1.2; width:100%;">
            <p style="margin:0;">Quarterly hostel fee allocation for Room ${studentInfo?.roomNo || inv.roomNo || "N/A"}.</p>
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

    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="UTF-8" />
        <title>Receipt - ${studentInfo.name}</title>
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
              <p class="org">Kokan Global Foundation</p>
              <p class="doc">Official Invoice</p>
              <p class="addr">KGF Hostel, Ground Floor, Admin Block</p>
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
                <p class="name">${studentInfo.name}</p>
                <p class="sub">ID: ${studentInfo.studentId || "—"} | Room: ${studentInfo?.roomNo || inv.roomNo || "—"}</p>
              </div>
              <div class="info-grid">
                <div class="info-block">
                  <p class="label">Invoice Number</p>
                  <p class="value">${inv.invoiceNumber || inv.id?.slice(-6).toUpperCase()}</p>
                </div>
                <div class="info-block">
                  <p class="label">Date Issued</p>
                  <p class="value">${inv.createdAt ? new Date(inv.createdAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : new Date().toLocaleDateString('en-GB')}</p>
                </div>
              </div>
              <div style="margin-top: 12px;">
                <p class="label" style="font-size: 9px; font-weight: 700; color: #64748B; text-transform: uppercase; margin: 0 0 2px 0;">Due Date</p>
                <p class="value" style="font-size: 11px; font-weight: 700; color: #1E293B; margin: 0;">${inv.dueDate ? new Date(inv.dueDate).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : inv.due}</p>
              </div>
            </div>

            <div class="items-box">
              <div class="items-header">
                <span>Description</span>
                <span>Amount</span>
              </div>
              <div class="items-content">
                ${itemsHtml}
                <div style="font-size:10px; color:#64748B; margin-bottom:16px; margin-top:16px; white-space:pre-wrap; line-height:1.2; border-top:1px dashed rgba(168,176,150,0.5); padding-top:12px;">Notes: ${inv.description || "Generated for current billing cycle."}</div>
                <div style="font-size:10px; color:#64748B; margin-bottom:8px;">UTR / Ref: ${inv.transactionId || "-"}</div>
                ${inv.method ? '<div style="font-size:10px; color:#64748B; margin-bottom:8px;">Payment Method: <span style="text-transform:capitalize;">' + inv.method.replace(/_/g, " ") + '</span></div>' : ''}
              </div>
              <div class="items-footer">
                <span class="label">Total Invoice Amount</span>
                <span class="value">Rs. ${(inv.amount || 0).toLocaleString("en-IN")}</span>
              </div>
            </div>

            <div class="grid-2">
              <div class="grid-cell left">
                <p class="label">Paid So Far</p>
                <p class="value">Rs. ${paidAmount.toLocaleString("en-IN")}</p>
              </div>
              <div class="grid-cell right">
                <p class="label">Remaining</p>
                <p class="value">Rs. ${remaining.toLocaleString("en-IN")}</p>
              </div>
            </div>
          </div>
        </div>
        <script>
          setTimeout(() => {
            window.print();
          }, 500);
        </script>
      </body>
      </html>
    `);
    printWindow.document.close();
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="text-center p-10">
        <p className="text-red-500 font-bold">Error: {error}</p>
        <button onClick={() => window.location.reload()} className="mt-4 px-4 py-2 bg-blue-600 text-white rounded">Retry</button>
      </div>
    );
  }

  return (
    <div className="space-y-6 p-2 sm:p-4 lg:p-6">
      
      {/* Fees Paid Section */}
      <div className="mb-6 sm:mb-8">
        <div className="flex items-center ml-2 mb-4 sm:mb-6">
          <div className="w-1 h-6 sm:h-7 bg-[#4F8DCF] mr-2 sm:mr-3"></div>
          <h2 className="text-base sm:text-lg md:text-xl lg:text-2xl font-bold">Fees History</h2>
        </div>

        <div className="w-full bg-white rounded-2xl shadow-inner border border-gray-100 overflow-hidden" style={{ boxShadow: 'inset 0 4px 10px rgba(0, 0, 0, 0.1)' }}>
          <div className="w-full flex flex-col items-center p-4 md:p-5 pb-4">

            {/* Mobile View */}
            <div className="md:hidden w-full max-w-full">
              <div className="space-y-4">
                {feesData.length === 0 ? (
                  <p className="text-center py-8 text-gray-500">No records found</p>
                ) : (
                  feesData.map((row, i) => (
                    <div
                      key={i}
                      className="bg-white border border-gray-200 rounded-xl shadow-sm overflow-hidden"
                    >
                      <div className="p-4 border-b border-gray-100 flex justify-between items-start">
                        <div>
                          <h3 className="font-bold text-gray-800 text-sm">{row.type}</h3>
                          <p className="text-lg font-bold text-[#4F8DCF] mt-1">{row.amountDisplay}</p>
                        </div>
                        <span className={`inline-block px-3 py-1 text-[10px] sm:text-xs font-bold rounded-full ${statusColors[row.status] || 'bg-gray-400 text-white'}`}>
                          {row.status}
                        </span>
                      </div>
                      <div className="px-4 py-3 bg-gray-50/50 flex flex-col gap-2 text-xs text-gray-600">
                        <div className="flex justify-between">
                          <div>
                            <span className="block text-[10px] text-gray-400 font-semibold uppercase mb-0.5">Due Date</span>
                            <span className="font-medium text-gray-700">{row.due}</span>
                          </div>
                          <div className="text-right">
                            <span className="block text-[10px] text-gray-400 font-semibold uppercase mb-0.5">Payment Date</span>
                            <span className="font-medium text-gray-700">{row.paid}</span>
                          </div>
                        </div>
                        <div className="flex justify-between border-t border-gray-100 pt-2 mt-1">
                          <div>
                            <span className="block text-[10px] text-gray-400 font-semibold uppercase mb-0.5">Billing Cycle</span>
                            <span className="font-medium text-gray-700">{row.billingCycle}</span>
                          </div>
                        </div>
                      </div>
                      {(row.status === 'Paid' || row.status === 'Completed') && (
                        <div className="p-3 border-t border-gray-100 bg-white">
                          <button
                            onClick={() => downloadReceipt(row)}
                            className="w-full flex items-center justify-center gap-2 py-2 bg-[#4F8DCF] hover:bg-blue-700 text-white text-xs font-bold rounded-lg shadow-sm transition"
                          >
                            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                              <path strokeLinecap="round" strokeLinejoin="round" d="M4 16v2a2 2 0 002 2h12a2 2 0 002-2v-2M7 10l5 5 5-5M12 15V3" />
                            </svg>
                            Download Receipt
                          </button>
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block w-full max-w-none lg:max-w-6xl xl:max-w-7xl">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[700px]">
                  <thead>
                    <tr style={{ backgroundColor: '#D9D9D9' }}>
                      <th className="py-3 md:py-4 px-4 md:px-6 font-bold text-gray-800 text-center text-base md:text-lg">Fee Type</th>
                      <th className="py-3 md:py-4 px-4 md:px-6 font-bold text-gray-800 text-center text-base md:text-lg">Amount</th>
                      <th className="py-3 md:py-4 px-4 md:px-6 font-bold text-gray-800 text-center text-base md:text-lg">Billing Cycle</th>
                      <th className="py-3 md:py-4 px-4 md:px-6 font-bold text-gray-800 text-center text-base md:text-lg">Due Date</th>
                      <th className="py-3 md:py-4 px-4 md:px-6 font-bold text-gray-800 text-center text-base md:text-lg">Payment Date</th>
                      <th className="py-3 md:py-4 px-4 md:px-6 font-bold text-gray-800 text-center text-base md:text-lg">Status</th>
                      <th className="py-3 md:py-4 px-4 md:px-6 font-bold text-gray-800 text-center text-base md:text-lg">Receipt</th>
                    </tr>
                  </thead>
                  <tbody>
                    {feesData.length === 0 ? (
                      <tr>
                        <td colSpan="6" className="text-center py-8 text-gray-500">No records found</td>
                      </tr>
                    ) : (
                      feesData.map((row, i) => (
                        <tr key={i} className="hover:bg-gray-50 transition-colors border-b border-gray-100">
                          <td className="py-3 md:py-4 px-4 md:px-6 font-bold text-gray-700 text-center text-sm md:text-base">{row.type}</td>
                          <td className="py-3 md:py-4 px-4 md:px-6 font-bold text-gray-700 text-center text-sm md:text-base">{row.amountDisplay}</td>
                          <td className="py-3 md:py-4 px-4 md:px-6 font-bold text-gray-700 text-center text-sm md:text-base whitespace-nowrap">{row.billingCycle}</td>
                          <td className="py-3 md:py-4 px-4 md:px-6 font-bold text-gray-700 text-center text-sm md:text-base">{row.due}</td>
                          <td className="py-3 md:py-4 px-4 md:px-6 font-bold text-gray-700 text-center text-sm md:text-base">{row.paid}</td>
                          <td className="py-3 md:py-4 px-4 md:px-6">
                            <div className="flex justify-center items-center">
                              <span className={`flex items-center justify-center w-[90px] md:w-[100px] h-[36px] md:h-[40px] font-semibold text-xs md:text-sm rounded-sm ${statusColors[row.status] || 'bg-gray-400 text-white'}`}>
                                {row.status}
                              </span>
                            </div>
                          </td>
                          <td className="py-3 md:py-4 px-4 md:px-6 text-center">
                            {(row.status === 'Paid' || row.status === 'Completed') ? (
                              <button
                                onClick={() => downloadReceipt(row)}
                                className="inline-flex items-center gap-2 px-4 py-2 bg-[#4F8DCF] hover:bg-blue-700 text-white text-xs md:text-sm font-bold rounded-xl shadow-md hover:shadow-lg hover:-translate-y-0.5 active:translate-y-0 transition-all duration-200"
                              >
                                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                                  <path strokeLinecap="round" strokeLinejoin="round" d="M4 16v2a2 2 0 002 2h12a2 2 0 002-2v-2M7 10l5 5 5-5M12 15V3" />
                                </svg>
                                Download
                              </button>
                            ) : (
                              <span className="text-xs text-gray-400 font-semibold">—</span>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Transaction History Section */}
      <div>
        <div className="flex items-center ml-2 mb-4 sm:mb-6">
          <div className="w-1 h-6 sm:h-7 bg-[#4F8DCF] mr-2 sm:mr-3"></div>
          <h2 className="text-base sm:text-lg md:text-xl lg:text-2xl font-bold">Transaction History</h2>
        </div>

        <div className="w-full bg-white rounded-2xl shadow-inner border border-gray-100 overflow-hidden" style={{ boxShadow: 'inset 0 4px 10px rgba(0, 0, 0, 0.1)' }}>
          <div className="w-full flex flex-col items-center p-4 md:p-5 pb-4">
            
            <div className="md:hidden w-full max-w-full">
              <div className="space-y-4">
                {transactionData.length === 0 ? (
                  <p className="text-center py-8 text-gray-500">No transactions found</p>
                ) : (
                  transactionData.map((row, i) => (
                    <div key={i} className="bg-white border border-gray-200 rounded-xl shadow-sm overflow-hidden">
                      <div className="p-4 border-b border-gray-100 flex justify-between items-start">
                        <div>
                          <h3 className="font-bold text-gray-800 text-xs sm:text-sm break-all">{row.id}</h3>
                          <p className="text-lg font-bold text-gray-700 mt-1">{row.amount}</p>
                        </div>
                        <span className={`shrink-0 inline-block px-3 py-1 text-[10px] sm:text-xs font-bold rounded-full ${statusColors[row.status] || 'bg-gray-400 text-white'}`}>
                          {row.status}
                        </span>
                      </div>
                      <div className="px-4 py-3 bg-gray-50/50 flex flex-col gap-2 text-xs text-gray-600">
                        <div className="flex justify-between items-center">
                          <div>
                            <span className="block text-[10px] text-gray-400 font-semibold uppercase mb-0.5">Date</span>
                            <span className="font-medium text-gray-700">{row.date}</span>
                          </div>
                          <div className="text-right">
                            <span className="block text-[10px] text-gray-400 font-semibold uppercase mb-0.5">Method</span>
                            <span className="font-medium text-gray-700">{row.method}</span>
                          </div>
                        </div>
                        <div className="flex justify-between border-t border-gray-100 pt-2 mt-1">
                          <div>
                            <span className="block text-[10px] text-gray-400 font-semibold uppercase mb-0.5">Billing Cycle</span>
                            <span className="font-medium text-gray-700">{row.billingCycle}</span>
                          </div>
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="hidden md:block w-full max-w-none lg:max-w-6xl xl:max-w-7xl">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[600px]">
                  <thead>
                    <tr style={{ backgroundColor: '#D9D9D9' }}>
                      <th className="py-3 md:py-4 px-4 md:px-6 font-bold text-gray-800 text-center text-base md:text-lg">Transaction ID</th>
                      <th className="py-3 md:py-4 px-4 md:px-6 font-bold text-gray-800 text-center text-base md:text-lg">Date</th>
                      <th className="py-3 md:py-4 px-4 md:px-6 font-bold text-gray-800 text-center text-base md:text-lg">Amount</th>
                      <th className="py-3 md:py-4 px-4 md:px-6 font-bold text-gray-800 text-center text-base md:text-lg">Billing Cycle</th>
                      <th className="py-3 md:py-4 px-4 md:px-6 font-bold text-gray-800 text-center text-base md:text-lg">Method</th>
                      <th className="py-3 md:py-4 px-4 md:px-6 font-bold text-gray-800 text-center text-base md:text-lg">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {transactionData.length === 0 ? (
                      <tr>
                        <td colSpan="5" className="text-center py-8 text-gray-500">No transactions found</td>
                      </tr>
                    ) : (
                      transactionData.map((row, i) => (
                        <tr key={i} className="hover:bg-gray-50 transition-colors border-b border-gray-100">
                          <td className="py-3 md:py-4 px-4 md:px-6 font-bold text-gray-700 text-center text-sm md:text-base">{row.id}</td>
                          <td className="py-3 md:py-4 px-4 md:px-6 font-bold text-gray-700 text-center text-sm md:text-base">{row.date}</td>
                          <td className="py-3 md:py-4 px-4 md:px-6 font-bold text-gray-700 text-center text-sm md:text-base">{row.amount}</td>
                          <td className="py-3 md:py-4 px-4 md:px-6 font-bold text-gray-700 text-center text-sm md:text-base whitespace-nowrap">{row.billingCycle}</td>
                          <td className="py-3 md:py-4 px-4 md:px-6 font-bold text-gray-700 text-center text-sm md:text-base">{row.method}</td>
                          <td className="py-3 md:py-4 px-4 md:px-6">
                            <div className="flex justify-center items-center">
                              <span className={`flex items-center justify-center w-[95px] md:w-[105px] h-[38px] md:h-[42px] font-semibold text-xs md:text-sm rounded-sm ${statusColors[row.status] || 'bg-gray-400 text-white'}`}>{row.status}</span>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

