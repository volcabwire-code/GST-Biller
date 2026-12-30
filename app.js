/**
 * GST Invoice & Quotation Maker
 * Phase 2 - Phase 5 Implementation
 */

// --- Phase 2: Local Database Schema (Dexie.js) ---
const db = new Dexie('LocalInvoiceDB');
db.version(1).stores({
    company: 'id, businessName, contactName, email, phone, address, businessCategory, gstin, state, accountName, accountNumber, ifsc, upiId, logoBase64, signatureBase64',
    customers: '++id, name, gstin, phone, address',
    products: '++id, name, price, gstRate, description, uom, hsn',
    documents: '++id, type, docNumber, date, customerId, subTotal, cgstTotal, sgstTotal, igstTotal, grandTotal, itemsJSON, termsAndConditions'
});

// --- Phase 1: SPA Routing ---
document.addEventListener('DOMContentLoaded', async () => {
    // Menu toggle for mobile
    document.getElementById('menu-btn').addEventListener('click', () => {
        document.getElementById('sidebar').classList.toggle('open');
    });

    // Default view
    navigateTo('dashboard-view');
    await loadSettings();
    await hydrateDropdowns();
    await loadCustomerList();
    await loadProductList();
    await loadDocumentList();

    // Set today's date in form
    document.getElementById('docDate').valueAsDate = new Date();
});

function navigateTo(viewId) {
    document.querySelectorAll('.view').forEach(el => el.classList.add('hidden'));
    document.getElementById(viewId).classList.remove('hidden');
    if (window.innerWidth <= 768) {
        document.getElementById('sidebar').classList.remove('open');
    }
}

// --- Image Processing Helper (Canvas Base64 JPEG) ---
function processImageToJPEG(file, callback) {
    if (!file) return callback(null);
    const reader = new FileReader();
    reader.onload = function(e) {
        const img = new Image();
        img.onload = function() {
            const canvas = document.createElement('canvas');
            canvas.width = img.width;
            canvas.height = img.height;
            const ctx = canvas.getContext('2d');
            // Fill background with white to avoid PNG alpha issues
            ctx.fillStyle = '#FFFFFF';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            ctx.drawImage(img, 0, 0);
            callback(canvas.toDataURL('image/jpeg', 0.9));
        };
        img.src = e.target.result;
    };
    reader.readAsDataURL(file);
}

// --- Phase 3: Indian Tax Engine and Financial Logic ---
function formatINR(amount) {
    return Number(amount).toLocaleString('en-IN', { style: 'currency', currency: 'INR' });
}

function numberToWords(num) {
    if (num == null || isNaN(num) || num === 0) return 'Zero Rupees Only';
    const a = ['', 'One ', 'Two ', 'Three ', 'Four ', 'Five ', 'Six ', 'Seven ', 'Eight ', 'Nine ', 'Ten ', 'Eleven ', 'Twelve ', 'Thirteen ', 'Fourteen ', 'Fifteen ', 'Sixteen ', 'Seventeen ', 'Eighteen ', 'Nineteen '];
    const b = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
    
    let n = String(parseFloat(num).toFixed(2)).split('.');
    let numStr = n[0];
    let decStr = n[1] || '00';
    
    if (numStr.length > 9) return 'Amount too large';
    
    numStr = ('000000000' + numStr).slice(-9);
    const m = numStr.match(/^(\d{2})(\d{2})(\d{2})(\d{1})(\d{2})$/);
    if (!m) return '';
    
    let str = '';
    str += (m[1] != 0) ? (a[Number(m[1])] || b[m[1][0]] + ' ' + a[m[1][1]]) + 'Crore ' : '';
    str += (m[2] != 0) ? (a[Number(m[2])] || b[m[2][0]] + ' ' + a[m[2][1]]) + 'Lakh ' : '';
    str += (m[3] != 0) ? (a[Number(m[3])] || b[m[3][0]] + ' ' + a[m[3][1]]) + 'Thousand ' : '';
    str += (m[4] != 0) ? (a[Number(m[4])] || b[m[4][0]] + ' ' + a[m[4][1]]) + 'Hundred ' : '';
    str += (m[5] != 0) ? ((str != '') ? 'and ' : '') + (a[Number(m[5])] || b[m[5][0]] + ' ' + a[m[5][1]]) : '';
    
    let decWord = '';
    if (parseInt(decStr) > 0) {
        decWord = ' and ' + (a[Number(decStr)] || b[decStr[0]] + ' ' + a[decStr[1]]) + 'Paise';
    }
    return (str.trim() + ' Rupees' + decWord + ' Only').trim();
}

function validateGSTIN(gstin) {
    if (!gstin) return true; // Optional field in some cases
    const regex = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;
    return regex.test(gstin);
}

// --- Data Operations: Settings ---
async function loadSettings() {
    const profile = await db.company.get(1);
    if (profile) {
        document.getElementById('bizName').value = profile.businessName || '';
        document.getElementById('bizContactName').value = profile.contactName || '';
        document.getElementById('bizGstin').value = profile.gstin || '';
        document.getElementById('bizEmail').value = profile.email || '';
        document.getElementById('bizPhone').value = profile.phone || '';
        document.getElementById('bizAddress').value = profile.address || '';
        document.getElementById('bizAccountName').value = profile.accountName || '';
        document.getElementById('bizAccountNumber').value = profile.accountNumber || '';
        document.getElementById('bizIfsc').value = profile.ifsc || '';
        document.getElementById('bizUpiId').value = profile.upiId || '';

        if (profile.logoBase64) {
            const logoEl = document.getElementById('bizLogoPreview');
            logoEl.src = profile.logoBase64;
            logoEl.style.display = 'block';
        }
        if (profile.signatureBase64) {
            const sigEl = document.getElementById('bizSignaturePreview');
            sigEl.src = profile.signatureBase64;
            sigEl.style.display = 'block';
        }
    }
}

document.getElementById('settings-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const gstin = document.getElementById('bizGstin').value.toUpperCase();
    if (gstin && !validateGSTIN(gstin)) return alert("Invalid Company GSTIN Format");

    const profileData = {
        id: 1,
        businessName: document.getElementById('bizName').value,
        contactName: document.getElementById('bizContactName').value,
        gstin: gstin,
        state: gstin.substring(0, 2), // Extract state code
        email: document.getElementById('bizEmail').value,
        phone: document.getElementById('bizPhone').value,
        address: document.getElementById('bizAddress').value,
        accountName: document.getElementById('bizAccountName').value,
        accountNumber: document.getElementById('bizAccountNumber').value,
        ifsc: document.getElementById('bizIfsc').value,
        upiId: document.getElementById('bizUpiId').value
    };

    const logoFile = document.getElementById('bizLogo').files[0];
    const sigFile = document.getElementById('bizSignature').files[0];

    const saveProfile = async (logoB64, sigB64) => {
        const existing = await db.company.get(1);
        profileData.logoBase64 = logoB64 || (existing ? existing.logoBase64 : null);
        profileData.signatureBase64 = sigB64 || (existing ? existing.signatureBase64 : null);
        await db.company.put(profileData);
        alert('Settings Saved Successfully!');
        loadSettings();
    };

    if (logoFile || sigFile) {
        processImageToJPEG(logoFile, (logoRes) => {
            processImageToJPEG(sigFile, (sigRes) => {
                saveProfile(logoRes, sigRes);
            });
        });
    } else {
        saveProfile(null, null);
    }
});

// --- Data Operations: Customers ---
document.getElementById('customer-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const gstin = document.getElementById('custGstin').value.toUpperCase();
    if (gstin && !validateGSTIN(gstin)) return alert("Invalid Customer GSTIN Format");

    await db.customers.add({
        name: document.getElementById('custName').value,
        gstin: gstin,
        phone: document.getElementById('custPhone').value,
        address: document.getElementById('custAddress').value
    });
    document.getElementById('customer-form').reset();
    loadCustomerList();
    hydrateDropdowns();
});

async function loadCustomerList() {
    const customers = await db.customers.toArray();
    const tbody = document.getElementById('customer-list-tbody');
    tbody.innerHTML = '';
    customers.forEach(c => {
        tbody.innerHTML += `
            <tr>
                <td>${c.name}</td>
                <td>${c.gstin || '-'}</td>
                <td>${c.phone || '-'}</td>
                <td><button class="btn btn-danger" onclick="deleteCustomer(${c.id})">Delete</button></td>
            </tr>`;
    });
}
async function deleteCustomer(id) {
    if(confirm("Delete this customer?")) { await db.customers.delete(id); loadCustomerList(); hydrateDropdowns(); }
}

// --- Data Operations: Products ---
document.getElementById('product-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    await db.products.add({
        name: document.getElementById('prodName').value,
        hsn: document.getElementById('prodHsn').value,
        uom: document.getElementById('prodUom').value,
        price: parseFloat(document.getElementById('prodPrice').value),
        gstRate: parseFloat(document.getElementById('prodGstRate').value),
        description: document.getElementById('prodDesc').value
    });
    document.getElementById('product-form').reset();
    loadProductList();
    hydrateDropdowns();
});

async function loadProductList() {
    const products = await db.products.toArray();
    const tbody = document.getElementById('product-list-tbody');
    tbody.innerHTML = '';
    products.forEach(p => {
        tbody.innerHTML += `
            <tr>
                <td>${p.name}</td>
                <td>${p.hsn || '-'}</td>
                <td>₹${p.price.toFixed(2)}</td>
                <td>${p.gstRate}%</td>
                <td><button class="btn btn-danger" onclick="deleteProduct(${p.id})">Delete</button></td>
            </tr>`;
    });
}
async function deleteProduct(id) {
    if(confirm("Delete this product?")) { await db.products.delete(id); loadProductList(); hydrateDropdowns(); }
}

// --- Phase 4: Reactive Document Creator UI ---
let docProductsCache = [];
let companyStateCode = '';

async function openDocForm(type) {
    document.getElementById('docType').value = type;
    document.getElementById('doc-title-display').innerText = `Make ${type}`;
    document.getElementById('docNumber').value = type.substring(0,3).toUpperCase() + '-' + Date.now().toString().slice(-6);
    document.getElementById('doc-tbody').innerHTML = '';
    document.getElementById('docCustomer').value = '';
    addDocRow(); // Add first empty row
    calculateTotals();
    navigateTo('document-form-view');

    const profile = await db.company.get(1);
    companyStateCode = profile && profile.gstin ? profile.gstin.substring(0, 2) : '';
}

async function hydrateDropdowns() {
    const customers = await db.customers.toArray();
    docProductsCache = await db.products.toArray();
    
    const custSelect = document.getElementById('docCustomer');
    custSelect.innerHTML = '<option value="" disabled selected>Select a customer...</option>';
    customers.forEach(c => {
        const opt = document.createElement('option');
        opt.value = c.id;
        opt.dataset.gstin = c.gstin || '';
        opt.innerText = `${c.name} ${c.gstin ? '('+c.gstin+')' : ''}`;
        custSelect.appendChild(opt);
    });
}

function getProductOptionsHTML() {
    let html = '<option value="">Select Product...</option>';
    docProductsCache.forEach(p => {
        html += `<option value="${p.id}" data-price="${p.price}" data-gst="${p.gstRate}" data-desc="${p.description||''}" data-hsn="${p.hsn||''}" data-uom="${p.uom||''}">${p.name}</option>`;
    });
    return html;
}

function addDocRow() {
    const tr = document.createElement('tr');
    tr.innerHTML = `
        <td><select class="row-prod-select">${getProductOptionsHTML()}</select></td>
        <td><input type="text" class="row-desc"></td>
        <td><input type="text" class="row-hsn"></td>
        <td><input type="text" class="row-uom"></td>
        <td><input type="number" class="row-qty" value="1" min="1" step="0.01"></td>
        <td><input type="number" class="row-price" value="0" step="0.01"></td>
        <td><input type="number" class="row-gst" value="0" readonly></td>
        <td><input type="number" class="row-total" value="0" readonly></td>
        <td><button type="button" class="btn btn-danger" onclick="this.closest('tr').remove(); calculateTotals();">X</button></td>
    `;
    document.getElementById('doc-tbody').appendChild(tr);
    
    // Attach event listeners for reactivity
    const sel = tr.querySelector('.row-prod-select');
    sel.addEventListener('change', function() {
        const opt = this.options[this.selectedIndex];
        if(opt.value) {
            tr.querySelector('.row-desc').value = opt.dataset.desc;
            tr.querySelector('.row-hsn').value = opt.dataset.hsn;
            tr.querySelector('.row-uom').value = opt.dataset.uom;
            tr.querySelector('.row-price').value = opt.dataset.price;
            tr.querySelector('.row-gst').value = opt.dataset.gst;
        }
        calculateTotals();
    });

    tr.querySelectorAll('.row-qty, .row-price').forEach(input => {
        input.addEventListener('input', calculateTotals);
    });
}

document.getElementById('docCustomer').addEventListener('change', calculateTotals);

function calculateTotals() {
    let subTotal = 0;
    let cgstTotal = 0;
    let sgstTotal = 0;
    let igstTotal = 0;
    
    const custSelect = document.getElementById('docCustomer');
    const custOpt = custSelect.options[custSelect.selectedIndex];
    const customerGstin = custOpt ? custOpt.dataset.gstin : '';
    const customerStateCode = customerGstin ? customerGstin.substring(0, 2) : '';
    
    // Geographic Tax Routing Logic
    // If company and customer state code matches OR if customer lacks GSTIN, apply CGST+SGST
    // Otherwise apply IGST
    const isInterState = (companyStateCode && customerStateCode && companyStateCode !== customerStateCode);

    document.querySelectorAll('#doc-tbody tr').forEach(tr => {
        const qty = parseFloat(tr.querySelector('.row-qty').value) || 0;
        const price = parseFloat(tr.querySelector('.row-price').value) || 0;
        const gstRate = parseFloat(tr.querySelector('.row-gst').value) || 0;
        
        const rowAmount = qty * price;
        tr.querySelector('.row-total').value = rowAmount.toFixed(2);
        
        subTotal += rowAmount;
        
        const taxAmount = rowAmount * (gstRate / 100);
        if (isInterState) {
            igstTotal += taxAmount;
        } else {
            cgstTotal += (taxAmount / 2);
            sgstTotal += (taxAmount / 2);
        }
    });

    const grandTotal = subTotal + cgstTotal + sgstTotal + igstTotal;

    document.getElementById('docSubTotal').innerText = formatINR(subTotal);
    document.getElementById('docGrandTotal').innerText = formatINR(grandTotal);
    document.getElementById('docAmountInWords').innerText = numberToWords(Math.round(grandTotal));

    // UI Toggles for Tax Lines
    const cgstSgstRows = document.querySelectorAll('.tax-cgst-sgst');
    const igstRow = document.querySelector('.tax-igst');
    
    if (cgstTotal > 0 || sgstTotal > 0) {
        cgstSgstRows.forEach(el => el.classList.remove('hidden'));
        document.getElementById('docCgst').innerText = formatINR(cgstTotal);
        document.getElementById('docSgst').innerText = formatINR(sgstTotal);
        igstRow.classList.add('hidden');
    } else if (igstTotal > 0) {
        cgstSgstRows.forEach(el => el.classList.add('hidden'));
        igstRow.classList.remove('hidden');
        document.getElementById('docIgst').innerText = formatINR(igstTotal);
    } else {
        cgstSgstRows.forEach(el => el.classList.add('hidden'));
        igstRow.classList.add('hidden');
    }
}

document.getElementById('document-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const rows = document.querySelectorAll('#doc-tbody tr');
    if (rows.length === 0) return alert("Add at least one item.");

    const items = [];
    rows.forEach(tr => {
        const sel = tr.querySelector('.row-prod-select');
        items.push({
            productName: sel.options[sel.selectedIndex].text,
            description: tr.querySelector('.row-desc').value,
            hsn: tr.querySelector('.row-hsn').value,
            uom: tr.querySelector('.row-uom').value,
            qty: parseFloat(tr.querySelector('.row-qty').value),
            price: parseFloat(tr.querySelector('.row-price').value),
            gstRate: parseFloat(tr.querySelector('.row-gst').value),
            total: parseFloat(tr.querySelector('.row-total').value)
        });
    });

    const custId = document.getElementById('docCustomer').value;
    const customer = await db.customers.get(parseInt(custId));

    const docType = document.getElementById('docType').value;
    const docNumber = document.getElementById('docNumber').value;
    
    const subTotalStr = document.getElementById('docSubTotal').innerText.replace(/[^0-9.-]+/g,"");
    const cgstStr = document.getElementById('docCgst').innerText.replace(/[^0-9.-]+/g,"");
    const sgstStr = document.getElementById('docSgst').innerText.replace(/[^0-9.-]+/g,"");
    const igstStr = document.getElementById('docIgst').innerText.replace(/[^0-9.-]+/g,"");
    const grandTotalStr = document.getElementById('docGrandTotal').innerText.replace(/[^0-9.-]+/g,"");

    const docObj = {
        type: docType,
        docNumber: docNumber,
        date: document.getElementById('docDate').value,
        customerId: parseInt(custId),
        customerDetails: customer, // snapshot for history
        subTotal: parseFloat(subTotalStr),
        cgstTotal: parseFloat(cgstStr),
        sgstTotal: parseFloat(sgstStr),
        igstTotal: parseFloat(igstStr),
        grandTotal: parseFloat(grandTotalStr),
        itemsJSON: JSON.stringify(items),
        termsAndConditions: document.getElementById('docTerms').value
    };

    const docId = await db.documents.add(docObj);
    alert('Document Saved Successfully!');
    loadDocumentList();
    
    if(confirm("Do you want to download the PDF now?")) {
        generatePDF(docId);
    }
    navigateTo('dashboard-view');
});

async function loadDocumentList() {
    const docs = await db.documents.orderBy('id').reverse().toArray();
    const tbody = document.getElementById('document-list-tbody');
    tbody.innerHTML = '';
    docs.forEach(d => {
        tbody.innerHTML += `
            <tr>
                <td>${d.date}</td>
                <td>${d.type}</td>
                <td>${d.docNumber}</td>
                <td>${d.customerDetails ? d.customerDetails.name : 'Unknown'}</td>
                <td>${formatINR(d.grandTotal)}</td>
                <td>
                    <button class="btn btn-primary" style="padding:0.3rem 0.6rem; font-size:0.8rem;" onclick="generatePDF(${d.id})">PDF</button>
                    <button class="btn btn-danger" style="padding:0.3rem 0.6rem; font-size:0.8rem;" onclick="deleteDocument(${d.id})">Del</button>
                </td>
            </tr>`;
    });
}
async function deleteDocument(id) {
    if(confirm("Delete this document?")) { await db.documents.delete(id); loadDocumentList(); }
}

// --- Phase 5: Vector PDF Generation Engine ---
async function generatePDF(docId) {
    const docData = await db.documents.get(docId);
    if (!docData) return alert("Document not found");
    const company = await db.company.get(1);
    if (!company) return alert("Please complete Business Profile settings first.");
    const customer = docData.customerDetails;
    const items = JSON.parse(docData.itemsJSON);

    const { jsPDF } = window.jspdf;
    const pdf = new jsPDF();
    const pageWidth = pdf.internal.pageSize.getWidth();
    let currentY = 15;

    // --- Header Section ---
    pdf.setFontSize(20);
    pdf.setFont('helvetica', 'bold');
    // Top Right: Doc Type
    pdf.text(docData.type.toUpperCase(), pageWidth - 15, currentY, { align: 'right' });
    
    // Top Left: Company Info
    if (company.logoBase64) {
        try {
            // Hardcoded dimensions for safety, maintaining general aspect ratio space
            pdf.addImage(company.logoBase64, 'JPEG', 15, currentY - 5, 30, 15);
            currentY += 15;
        } catch(e) { console.error("Logo injection failed", e); }
    }
    
    pdf.setFontSize(14);
    pdf.text(company.businessName || 'Your Business Name', 15, currentY);
    currentY += 6;
    
    pdf.setFontSize(10);
    pdf.setFont('helvetica', 'normal');
    const bizAddressLines = pdf.splitTextToSize(company.address || '', 80);
    pdf.text(bizAddressLines, 15, currentY);
    currentY += (bizAddressLines.length * 4) + 2;
    pdf.text(`Phone: ${company.phone || '-'} | Email: ${company.email || '-'}`, 15, currentY);
    currentY += 5;
    pdf.setFont('helvetica', 'bold');
    pdf.text(`GSTIN: ${company.gstin || 'UNREGISTERED'}`, 15, currentY);

    // Document Details (Right aligned)
    pdf.setFont('helvetica', 'normal');
    pdf.text(`Doc Number: ${docData.docNumber}`, pageWidth - 15, currentY - 10, { align: 'right' });
    pdf.text(`Date: ${docData.date}`, pageWidth - 15, currentY - 5, { align: 'right' });

    currentY += 10;
    pdf.line(15, currentY, pageWidth - 15, currentY); // Horizontal Line
    currentY += 8;

    // --- Customer Section ---
    pdf.setFont('helvetica', 'bold');
    pdf.text('Billed To:', 15, currentY);
    currentY += 5;
    pdf.setFontSize(11);
    pdf.text(customer.name, 15, currentY);
    currentY += 5;
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(10);
    const custAddressLines = pdf.splitTextToSize(customer.address || '', 80);
    pdf.text(custAddressLines, 15, currentY);
    currentY += (custAddressLines.length * 4) + 2;
    pdf.text(`Phone: ${customer.phone || '-'}`, 15, currentY);
    currentY += 5;
    pdf.setFont('helvetica', 'bold');
    pdf.text(`GSTIN: ${customer.gstin || 'UNREGISTERED'}`, 15, currentY);

    currentY += 10;

    // --- Data Table (autoTable) ---
    const isInterState = (docData.igstTotal > 0);
    const tableHead = [['#', 'Item Details', 'HSN', 'Qty', 'Price', 'GST', 'Amount']];
    const tableBody = items.map((item, index) => {
        const itemDesc = item.description ? `${item.productName}\n(${item.description})` : item.productName;
        return [
            index + 1,
            itemDesc,
            item.hsn || '-',
            `${item.qty} ${item.uom || ''}`.trim(),
            item.price.toFixed(2),
            `${item.gstRate}%`,
            item.total.toFixed(2)
        ];
    });

    pdf.autoTable({
        startY: currentY,
        head: tableHead,
        body: tableBody,
        theme: 'grid',
        styles: { fontSize: 9, cellPadding: 3 },
        headStyles: { fillColor: [43, 108, 176], textColor: 255 },
        columnStyles: { 
            0: { halign: 'center', cellWidth: 10 },
            3: { halign: 'right' },
            4: { halign: 'right' },
            5: { halign: 'center' },
            6: { halign: 'right' }
        },
        didDrawPage: function (data) {
            // Pagination Hook
            let str = 'Page ' + pdf.internal.getNumberOfPages() + ' of {totalPages}';
            pdf.setFontSize(8);
            pdf.text(str, pageWidth / 2, pdf.internal.pageSize.getHeight() - 10, { align: 'center' });
        }
    });

    currentY = pdf.lastAutoTable.finalY + 5;

    // --- Totals Section ---
    const totalsXOffset = pageWidth - 60;
    pdf.setFontSize(10);
    pdf.setFont('helvetica', 'normal');
    
    pdf.text('Subtotal:', totalsXOffset, currentY);
    pdf.text(docData.subTotal.toFixed(2), pageWidth - 15, currentY, { align: 'right' });
    currentY += 6;

    if (!isInterState && (docData.cgstTotal > 0 || docData.sgstTotal > 0)) {
        pdf.text('CGST:', totalsXOffset, currentY);
        pdf.text(docData.cgstTotal.toFixed(2), pageWidth - 15, currentY, { align: 'right' });
        currentY += 6;
        pdf.text('SGST:', totalsXOffset, currentY);
        pdf.text(docData.sgstTotal.toFixed(2), pageWidth - 15, currentY, { align: 'right' });
        currentY += 6;
    } else if (isInterState && docData.igstTotal > 0) {
        pdf.text('IGST:', totalsXOffset, currentY);
        pdf.text(docData.igstTotal.toFixed(2), pageWidth - 15, currentY, { align: 'right' });
        currentY += 6;
    }

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(12);
    pdf.text('GRAND TOTAL:', pageWidth - 80, currentY);
    pdf.text('INR ' + docData.grandTotal.toFixed(2), pageWidth - 15, currentY, { align: 'right' });
    
    currentY += 10;

    // --- Amount in Words ---
    pdf.setFontSize(10);
    pdf.text('Amount in Words:', 15, currentY);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(9);
    pdf.text(numberToWords(Math.round(docData.grandTotal)), 15, currentY + 5);
    
    currentY += 15;

    // --- Terms & Conditions ---
    if (docData.termsAndConditions) {
        pdf.setFontSize(10);
        pdf.setFont('helvetica', 'bold');
        pdf.text('Terms & Conditions:', 15, currentY);
        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(8);
        const termsLines = pdf.splitTextToSize(docData.termsAndConditions, 100);
        pdf.text(termsLines, 15, currentY + 5);
        currentY += (termsLines.length * 4) + 5;
    }

    // Protection against running out of page for footer
    if (currentY > pdf.internal.pageSize.getHeight() - 60) {
        pdf.addPage();
        currentY = 20;
    }

    // --- Footer: Bank Details & UPI QR Code ---
    currentY = pdf.internal.pageSize.getHeight() - 55;
    
    pdf.setFontSize(9);
    pdf.setFont('helvetica', 'bold');
    pdf.text('Bank Details:', 15, currentY);
    pdf.setFont('helvetica', 'normal');
    pdf.text(`Bank Name: ${company.accountName || '-'}`, 15, currentY + 5);
    pdf.text(`A/C No: ${company.accountNumber || '-'}`, 15, currentY + 10);
    pdf.text(`IFSC: ${company.ifsc || '-'}`, 15, currentY + 15);

    // UPI QR Generation via hidden div
    if (company.upiId) {
        const upiString = `upi://pay?pa=${company.upiId}&pn=${encodeURIComponent(company.businessName || '')}&am=${docData.grandTotal.toFixed(2)}&cu=INR`;
        const qrContainer = document.getElementById('hidden-qr-container');
        qrContainer.innerHTML = ''; // clear previous
        
        // Use QRCode.js synchronously
        new QRCode(qrContainer, {
            text: upiString,
            width: 128,
            height: 128,
            colorDark : "#000000",
            colorLight : "#ffffff",
            correctLevel : QRCode.CorrectLevel.M
        });

        // Wait a tiny fraction for canvas to render in DOM
        await new Promise(r => setTimeout(r, 100)); 
        const qrCanvas = qrContainer.querySelector('canvas');
        if (qrCanvas) {
            const qrDataUrl = qrCanvas.toDataURL('image/jpeg');
            pdf.addImage(qrDataUrl, 'JPEG', 80, currentY, 25, 25);
            pdf.setFontSize(8);
            pdf.text("Scan to Pay", 85, currentY + 28);
        }
    }

    // --- Signature ---
    if (company.signatureBase64) {
        pdf.addImage(company.signatureBase64, 'JPEG', pageWidth - 55, currentY - 5, 40, 20);
    }
    pdf.setFont('helvetica', 'bold');
    pdf.text('Authorized Signature', pageWidth - 15, currentY + 20, { align: 'right' });

    // Inject Total Pages
    pdf.putTotalPages('{totalPages}');

    // Final Output
    const sanitizedFileName = `${docData.type}_${docData.docNumber}`.replace(/[^a-zA-Z0-9_-]/g, '');
    pdf.save(sanitizedFileName + '.pdf');
}