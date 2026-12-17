// WarungCatat Main Application Logic
(function () {
  const cfg = window.WARUNGCATAT_CONFIG || {};

  const state = {
    tab: "kasir", // 'kasir' | 'kasbon' | 'stok' | 'rekap'
    isLoggedIn: false,
    loading: true,
    warung: null,
    allWarungs: [],
    products: [],
    customers: [],
    transactions: [],
    kasbon_payments: [],
    stock_logs: [],
    cart: {}, // { productId: qty }
    searchQuery: "",
    categoryFilter: "Semua",
    kasbonFilter: "aktif", // 'aktif' | 'jatuh_tempo' | 'lunas'
    rekapPeriod: "hari_ini", // 'hari_ini' | '7_hari' | 'bulan_ini'
    stokSearch: "",
    sheet: null, // active modal/bottom-sheet name
    sheetData: null,
  };

  // ---------- Helpers ----------
  function rp(num) {
    return "Rp " + Number(num || 0).toLocaleString("id-ID");
  }

  function todayStr() {
    return new Date().toISOString().split("T")[0];
  }

  function addDaysStr(days) {
    const d = new Date();
    d.setDate(d.getDate() + days);
    return d.toISOString().split("T")[0];
  }

  function formatDateID(dateStr) {
    if (!dateStr) return "-";
    const d = new Date(dateStr);
    return d.toLocaleDateString("id-ID", {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  }

  function daysDiffFromToday(dateStr) {
    if (!dateStr) return 999;
    const today = new Date(todayStr());
    const target = new Date(dateStr.split("T")[0]);
    return Math.round((target - today) / 86400000);
  }

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function showToast(message, type = "success") {
    const container = document.getElementById("toast-container");
    if (!container) return;
    const colors = {
      success: "bg-emerald-700 text-white",
      warning: "bg-amber-600 text-white",
      error: "bg-red-600 text-white",
    };
    const el = document.createElement("div");
    el.className = `toast-enter fixed top-4 left-1/2 -translate-x-1/2 z-50 px-4 py-3 rounded-xl shadow-lg text-sm font-semibold flex items-center gap-2 max-w-[92vw] ${colors[type] || colors.success}`;
    el.textContent = message;
    container.appendChild(el);
    setTimeout(() => {
      el.remove();
    }, 2800);
  }

  // ---------- Computed ----------
  function getCartItems() {
    return Object.entries(state.cart)
      .filter(([, qty]) => qty > 0)
      .map(([pid, qty]) => {
        const prod = state.products.find((p) => p.id === pid);
        if (!prod) return null;
        return {
          product_id: prod.id,
          product_name: prod.name,
          qty,
          sell_price: prod.sell_price,
          buy_price: prod.buy_price,
          unit: prod.unit,
        };
      })
      .filter(Boolean);
  }

  function getCartTotals() {
    const items = getCartItems();
    return {
      count: items.reduce((s, i) => s + i.qty, 0),
      total: items.reduce((s, i) => s + i.sell_price * i.qty, 0),
      hpp: items.reduce((s, i) => s + i.buy_price * i.qty, 0),
    };
  }

  function getCustomer(customerId) {
    return state.customers.find((c) => c.id === customerId);
  }

  function getKasbonList() {
    return state.transactions
      .filter((t) => t.payment_type === "kasbon")
      .map((t) => {
        const remaining = Math.max(0, t.total_amount - t.paid_amount);
        const diff = daysDiffFromToday(t.due_date);
        return {
          ...t,
          remaining,
          diff,
          customer: getCustomer(t.customer_id),
        };
      })
      .sort((a, b) => {
        if (a.status === "lunas" && b.status !== "lunas") return 1;
        if (a.status !== "lunas" && b.status === "lunas") return -1;
        return a.diff - b.diff; // Terlambat paling atas
      });
  }

  function getLowStockProducts() {
    return state.products.filter((p) => p.stock <= p.min_stock);
  }

  // ---------- Data Loading ----------
  async function loadAppData(preferredWarungId) {
    state.loading = true;
    render();
    try {
      const savedWid =
        preferredWarungId ||
        localStorage.getItem("warungcatat_active_warung_id");
      const data = await window.WarungDB.getInitialData(savedWid);
      state.warung = data.warung;
      state.allWarungs = data.allWarungs || [data.warung];
      state.products = data.products;
      state.customers = data.customers;
      state.transactions = data.transactions;
      state.kasbon_payments = data.kasbon_payments;
      state.stock_logs = data.stock_logs;
      if (state.warung?.id) {
        localStorage.setItem("warungcatat_active_warung_id", state.warung.id);
      }
      if (localStorage.getItem("warungcatat_entered") === "1") {
        state.isLoggedIn = true;
      }
    } catch (err) {
      console.error(err);
      showToast("Gagal memuat data: " + err.message, "error");
    } finally {
      state.loading = false;
      render();
    }
  }

  // ---------- Actions ----------
  function enterApp() {
    state.isLoggedIn = true;
    localStorage.setItem("warungcatat_entered", "1");
    render();
  }

  function adjustCart(productId, delta) {
    const prod = state.products.find((p) => p.id === productId);
    if (!prod) return;
    const current = state.cart[productId] || 0;
    const next = Math.max(0, current + delta);
    if (next === 0) {
      delete state.cart[productId];
    } else {
      state.cart[productId] = next;
    }
    render();
  }

  async function checkoutTunai() {
    const items = getCartItems();
    if (!items.length) return;
    const { total } = getCartTotals();

    try {
      const tx = await window.WarungDB.createTransaction(state.warung.id, {
        payment_type: "tunai",
        items,
      });
      // Update local state
      state.transactions.unshift(tx);
      for (const item of items) {
        const p = state.products.find((x) => x.id === item.product_id);
        if (p) p.stock = Math.max(0, p.stock - item.qty);
      }
      state.cart = {};
      showToast(`Tunai ${rp(total)} tersimpan!`, "success");
      render();
    } catch (err) {
      showToast("Gagal menyimpan transaksi: " + err.message, "error");
    }
  }

  function openKasbonSheet() {
    const items = getCartItems();
    if (!items.length) return;

    const activeKasbonCount = state.transactions.filter(
      (t) => t.payment_type === "kasbon" && t.status !== "lunas",
    ).length;

    if (
      state.warung?.plan !== "pro" &&
      activeKasbonCount >= (cfg.FREE_KASBON_LIMIT || 20)
    ) {
      showToast(
        "Batas 20 kasbon aktif Paket Gratis tercapai. Upgrade ke Pro!",
        "warning",
      );
      state.tab = "rekap";
      render();
      return;
    }

    state.sheet = "kasbon_checkout";
    state.sheetData = {
      selectedCustomerId: state.customers[0]?.id || "",
      newCustomerName: "",
      newCustomerPhone: "",
      isNewCustomer: state.customers.length === 0,
      dueDate: addDaysStr(7),
      note: "",
    };
    render();
  }

  async function submitKasbonCheckout(e) {
    e.preventDefault();
    const items = getCartItems();
    if (!items.length) return;

    const sd = state.sheetData;
    let customerId = sd.selectedCustomerId;

    try {
      if (sd.isNewCustomer || !customerId) {
        const name = sd.newCustomerName.trim();
        if (!name) {
          showToast("Masukkan nama pelanggan kasbon", "warning");
          return;
        }
        const created = await window.WarungDB.createCustomer(state.warung.id, {
          name,
          phone: sd.newCustomerPhone.trim(),
        });
        state.customers.push(created);
        customerId = created.id;
      }

      const tx = await window.WarungDB.createTransaction(state.warung.id, {
        payment_type: "kasbon",
        customer_id: customerId,
        due_date: sd.dueDate || addDaysStr(7),
        note: sd.note.trim(),
        items,
      });

      state.transactions.unshift(tx);
      for (const item of items) {
        const p = state.products.find((x) => x.id === item.product_id);
        if (p) p.stock = Math.max(0, p.stock - item.qty);
      }

      const cust = getCustomer(customerId);
      state.cart = {};
      state.sheet = null;
      showToast(
        `Kasbon ${cust?.name || ""} ${rp(tx.total_amount)} dicatat!`,
        "success",
      );
      render();
    } catch (err) {
      showToast("Gagal menyimpan kasbon: " + err.message, "error");
    }
  }

  function openPayKasbonSheet(txId) {
    const tx = state.transactions.find((t) => t.id === txId);
    if (!tx) return;
    const remaining = Math.max(0, tx.total_amount - tx.paid_amount);
    state.sheet = "pay_kasbon";
    state.sheetData = {
      txId,
      remaining,
      amount: remaining,
      note: "Cicilan / Pelunasan",
    };
    render();
  }

  async function submitPayKasbon(e) {
    e.preventDefault();
    const { txId, amount, remaining, note } = state.sheetData;
    const payAmt = Math.min(remaining, Math.max(1, Number(amount || 0)));
    if (!payAmt) return;

    try {
      const updated = await window.WarungDB.payKasbon(txId, payAmt, note);
      const tx = state.transactions.find((t) => t.id === txId);
      if (tx) {
        tx.paid_amount = updated.paid_amount;
        tx.status = updated.status;
      }
      state.kasbon_payments.unshift({
        id: "kp-" + Date.now(),
        transaction_id: txId,
        amount: payAmt,
        note,
        created_at: new Date().toISOString(),
      });
      state.sheet = null;
      showToast(
        updated.status === "lunas"
          ? "Kasbon LUNAS!"
          : `Cicilan ${rp(payAmt)} tercatat`,
        "success",
      );
      render();
    } catch (err) {
      showToast("Gagal mencatat pembayaran: " + err.message, "error");
    }
  }

  function sendWaReminder(tx) {
    const cust = getCustomer(tx.customer_id);
    const remaining = Math.max(0, tx.total_amount - tx.paid_amount);
    const rawPhone = (cust?.phone || "").replace(/\D/g, "");
    const waPhone = rawPhone.startsWith("0")
      ? "62" + rawPhone.slice(1)
      : rawPhone;

    const text = `Halo ${cust?.name || "Ibu/Bapak"}, izin mengingatkan catatan belanja di *${state.warung?.name || "WarungCatat"}* sebesar *${rp(remaining)}* (jatuh tempo ${formatDateID(tx.due_date)}). Terima kasih ya!`;
    const url = waPhone
      ? `https://wa.me/${waPhone}?text=${encodeURIComponent(text)}`
      : `https://wa.me/?text=${encodeURIComponent(text)}`;
    window.open(url, "_blank");
  }

  function openStockInSheet(productId) {
    const prod =
      state.products.find((p) => p.id === productId) || state.products[0];
    if (!prod) {
      openAddProductSheet();
      return;
    }
    state.sheet = "stock_in";
    state.sheetData = {
      product_id: prod.id,
      source_type: "sales",
      source_name: "Sales Supplier",
      qty_ordered: 10,
      qty_received: 10,
      buy_price: prod.buy_price,
      sell_price: prod.sell_price,
      note: "",
    };
    render();
  }

  async function submitStockIn(e) {
    e.preventDefault();
    const sd = state.sheetData;
    const qtyOrdered = Math.max(0, Number(sd.qty_ordered || 0));
    const qtyReceived = Math.max(0, Number(sd.qty_received || 0));
    const buyPrice = Math.max(0, Number(sd.buy_price || 0));
    const sellPrice = Math.max(0, Number(sd.sell_price || 0));

    try {
      const log = await window.WarungDB.recordStockIn(state.warung.id, {
        product_id: sd.product_id,
        source_type: sd.source_type,
        source_name: sd.source_name.trim() || "Sales",
        qty_ordered: qtyOrdered,
        qty_received: qtyReceived,
        buy_price: buyPrice,
        sell_price: sellPrice,
        note: sd.note.trim(),
      });

      const prod = state.products.find((p) => p.id === sd.product_id);
      if (prod) {
        prod.stock += qtyReceived;
        prod.buy_price = buyPrice;
        if (sellPrice > 0) prod.sell_price = sellPrice;
      }
      state.stock_logs.unshift(log);
      state.sheet = null;

      const diff = qtyReceived - qtyOrdered;
      if (diff !== 0) {
        showToast(
          `Stok masuk dicatat! Selisih ${diff > 0 ? "+" + diff : diff} dari pesanan.`,
          "warning",
        );
      } else {
        showToast("Barang masuk & harga modal (HPP) diperbarui!", "success");
      }
      render();
    } catch (err) {
      showToast("Gagal mencatat barang masuk: " + err.message, "error");
    }
  }

  function openAddProductSheet() {
    state.sheet = "add_product";
    state.sheetData = {
      name: "",
      category: "Sembako",
      buy_price: "",
      sell_price: "",
      stock: 10,
      min_stock: 3,
      unit: "pcs",
    };
    render();
  }

  async function submitAddProduct(e) {
    e.preventDefault();
    const sd = state.sheetData;
    if (!sd.name.trim()) return;
    try {
      const created = await window.WarungDB.addProduct(state.warung.id, {
        name: sd.name.trim(),
        category: sd.category,
        buy_price: Number(sd.buy_price || 0),
        sell_price: Number(sd.sell_price || 0),
        stock: Number(sd.stock || 0),
        min_stock: Number(sd.min_stock || 3),
        unit: sd.unit.trim() || "pcs",
      });
      state.products.push(created);
      state.sheet = null;
      showToast(`Produk "${created.name}" ditambahkan!`, "success");
      render();
    } catch (err) {
      showToast("Gagal menambah barang: " + err.message, "error");
    }
  }

  async function handleMidtransUpgrade() {
    try {
      showToast("Menyiapkan Midtrans Sandbox...", "success");
      const res = await window.WarungDB.requestMidtransSnap(state.warung);

      // Jika sudah ada token Snap asli dari Edge Function & Snap.js termuat
      if (res?.token && window.snap) {
        window.snap.pay(res.token, {
          onSuccess: async () => {
            await window.WarungDB.activateProPlan(state.warung.id);
            state.warung.plan = "pro";
            state.sheet = null;
            showToast(
              "Pembayaran Sandbox berhasil! Paket Pro aktif.",
              "success",
            );
            render();
          },
          onPending: () => {
            showToast("Menunggu penyelesaian pembayaran Sandbox...", "warning");
          },
          onError: () => {
            showToast("Simulasi pembayaran dibatalkan/gagal.", "error");
          },
          onClose: () => {
            showToast("Jendela Midtrans ditutup.", "warning");
          },
        });
        return;
      }

      // Jika dalam mode preview lokal atau Server Key Midtrans belum diisi
      state.sheet = "midtrans_sim";
      state.sheetData = {
        reason:
          res?.error ||
          "Mode Simulasi Sandbox (isi MIDTRANS_SERVER_KEY di Supabase untuk Snap popup langsung)",
      };
      render();
    } catch (err) {
      state.sheet = "midtrans_sim";
      state.sheetData = { reason: err.message };
      render();
    }
  }

  async function confirmSimulatedPro() {
    try {
      await window.WarungDB.activateProPlan(state.warung.id);
      state.warung.plan = "pro";
      state.sheet = null;
      showToast(
        "Simulasi Midtrans sukses! Paket Pro aktif 30 hari.",
        "success",
      );
      render();
    } catch (err) {
      showToast("Gagal aktivasi Pro: " + err.message, "error");
    }
  }

  function exportCsv() {
    if (state.warung?.plan !== "pro") {
      showToast(
        "Ekspor laporan tersedia di Paket Pro (Rp 25.000/bln).",
        "warning",
      );
      return;
    }
    const rows = [
      ["Tanggal", "Jenis", "Status", "Total", "Modal_HPP", "Laba_Bersih"],
    ];
    state.transactions.forEach((t) => {
      rows.push([
        t.created_at.split("T")[0],
        t.payment_type,
        t.status,
        t.total_amount,
        t.total_hpp,
        t.total_amount - t.total_hpp,
      ]);
    });
    const csv = rows.map((r) => r.join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `rekap-warungcatat-${todayStr()}.csv`;
    a.click();
    showToast("Laporan CSV berhasil diunduh!", "success");
  }

  // ---------- Render Screens ----------
  function renderLoginScreen() {
    return `
      <div class="flex-1 flex flex-col justify-between p-6 bg-gradient-to-b from-emerald-700 via-emerald-700 to-emerald-900 text-white">
        <div class="pt-6">
          <div class="inline-flex items-center gap-2 bg-white/15 backdrop-blur px-3 py-1.5 rounded-full text-xs font-semibold mb-6">
            <span class="w-2 h-2 rounded-full ${window.WarungDB.isCloud ? "bg-emerald-300" : "bg-amber-300"}"></span>
            ${window.WarungDB.isCloud ? "Terhubung Cloud Supabase" : "Mode Preview Lokal (Siap Demo)"}
          </div>
          <h1 class="text-3xl font-extrabold tracking-tight mb-2">WarungCatat</h1>
          <p class="text-emerald-100 text-base leading-relaxed">
            Catat transaksi satu tangan dalam hitungan detik, kelola kasbon jatuh tempo, dan pantau untung bersih dari HPP.
          </p>
        </div>

        <div class="bg-white text-slate-900 rounded-3xl p-5 shadow-2xl space-y-4 my-6">
          <div>
            <p class="text-xs font-bold uppercase tracking-wider text-emerald-700 mb-1">Profil Warung Aktif</p>
            <h2 class="text-xl font-bold">${escapeHtml(state.warung?.name || "Warung Berkah Ibu Ani")}</h2>
            <p class="text-sm text-slate-500">Pemilik: ${escapeHtml(state.warung?.owner_name || "Ibu Ani")} • Paket ${state.warung?.plan === "pro" ? "PRO" : "Gratis"}</p>
          </div>

          <button id="btn-enter-app" class="touch-btn-lg w-full bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-base rounded-2xl py-3.5 shadow-md flex items-center justify-center gap-2">
            Mulai Catat Sekarang
            <span aria-hidden="true">→</span>
          </button>

          <button id="btn-open-switch-warung" class="touch-target w-full bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-sm rounded-xl py-2.5">
            Ganti / Buat Warung Baru (Untuk Tes Narasumber)
          </button>
        </div>

        <p class="text-center text-xs text-emerald-200 pb-2">
          Dirancang khusus untuk Warung Kelontong • Checkpoint 3 TI-24-KA
        </p>
      </div>
    `;
  }

  function renderHeader() {
    const isPro = state.warung?.plan === "pro";
    return `
      <header class="sticky top-0 z-20 bg-white border-b border-slate-200 px-4 py-3 flex items-center justify-between">
        <div class="min-w-0">
          <div class="flex items-center gap-2">
            <h1 class="font-extrabold text-base text-slate-900 truncate">${escapeHtml(state.warung?.name || "WarungCatat")}</h1>
            <span class="px-2 py-0.5 text-[11px] font-bold rounded-full ${isPro ? "bg-amber-100 text-amber-800" : "bg-emerald-100 text-emerald-800"}">
              ${isPro ? "PRO" : "GRATIS"}
            </span>
          </div>
          <p class="text-xs text-slate-500 flex items-center gap-1.5 mt-0.5">
            <span class="w-1.5 h-1.5 rounded-full ${window.WarungDB.isCloud ? "bg-emerald-500" : "bg-amber-500"}"></span>
            ${window.WarungDB.isCloud ? "Supabase Cloud" : "Preview Lokal"}
          </p>
        </div>
        <button id="btn-header-switch" class="touch-target px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-700">
          Ganti Warung
        </button>
      </header>
    `;
  }

  function renderKasirTab() {
    const categories = [
      "Semua",
      "Sembako",
      "Minuman",
      "Mie & Snack",
      "Lainnya",
    ];
    const q = state.searchQuery.trim().toLowerCase();
    const filtered = state.products.filter((p) => {
      const matchCat =
        state.categoryFilter === "Semua" || p.category === state.categoryFilter;
      const matchQ = !q || p.name.toLowerCase().includes(q);
      return matchCat && matchQ;
    });

    const totals = getCartTotals();

    return `
      <div class="p-4 space-y-3 ${totals.count > 0 ? "pb-44" : "pb-24"}">
        <!-- Pencarian Cepat (1 Tangan) -->
        <div class="relative">
          <input
            id="kasir-search"
            type="search"
            value="${escapeHtml(state.searchQuery)}"
            placeholder="Cari barang cepat (mis: beras, mie, telur)..."
            class="w-full bg-white border border-slate-300 rounded-2xl pl-10 pr-4 py-3 text-sm font-medium shadow-sm focus:border-emerald-600"
          />
          <svg class="w-5 h-5 text-slate-400 absolute left-3.5 top-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-4.35-4.35M16.65 10.825a5.825 5.825 0 11-11.65 0 5.825 5.825 0 0111.65 0z"/>
          </svg>
        </div>

        <!-- Kategori Chips -->
        <div class="flex gap-2 overflow-x-auto no-scrollbar pb-1">
          ${categories
            .map((cat) => {
              const active = state.categoryFilter === cat;
              return `<button data-cat="${cat}" class="cat-chip shrink-0 px-4 py-2 rounded-full text-xs font-bold transition ${
                active
                  ? "bg-emerald-600 text-white shadow-sm"
                  : "bg-white text-slate-700 border border-slate-200"
              }">${cat}</button>`;
            })
            .join("")}
        </div>

        <!-- Daftar Produk Sentuh Sekali -->
        <div class="space-y-2.5">
          ${
            filtered.length === 0
              ? `<div class="bg-white rounded-2xl p-6 text-center border border-slate-200">
                   <p class="text-sm font-semibold text-slate-600">Barang tidak ditemukan</p>
                   <button id="btn-empty-add-prod" class="mt-3 px-4 py-2 bg-emerald-50 text-emerald-700 font-bold text-xs rounded-xl">+ Tambah Barang Baru</button>
                 </div>`
              : filtered
                  .map((p) => {
                    const qty = state.cart[p.id] || 0;
                    const isLow = p.stock <= p.min_stock;
                    return `
                      <div class="product-card bg-white rounded-2xl p-3.5 border ${
                        qty > 0
                          ? "border-emerald-500 ring-1 ring-emerald-500 bg-emerald-50/30"
                          : "border-slate-200"
                      } shadow-sm flex items-center justify-between gap-3">
                        <div class="min-w-0 flex-1 cursor-pointer tap-add-prod" data-id="${p.id}">
                          <div class="flex items-center gap-2">
                            <p class="font-bold text-slate-900 text-sm truncate">${escapeHtml(p.name)}</p>
                            ${isLow ? `<span class="shrink-0 px-1.5 py-0.5 text-[10px] font-bold bg-red-100 text-red-700 rounded">Sisa ${p.stock}</span>` : ""}
                          </div>
                          <div class="flex items-center gap-2 mt-1">
                            <span class="text-emerald-700 font-extrabold text-base tabular-nums">${rp(p.sell_price)}</span>
                            <span class="text-xs text-slate-400">• Stok ${p.stock} ${escapeHtml(p.unit)}</span>
                          </div>
                        </div>

                        ${
                          qty === 0
                            ? `<button data-id="${p.id}" class="tap-add-prod touch-target px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm rounded-xl shadow-sm">+ Pilih</button>`
                            : `<div class="flex items-center gap-1.5 bg-white border border-emerald-200 rounded-xl p-1 shadow-sm">
                                 <button data-id="${p.id}" data-delta="-1" class="cart-step touch-target w-10 h-10 rounded-lg bg-slate-100 font-extrabold text-lg text-slate-700">−</button>
                                 <span class="w-7 text-center font-extrabold text-sm tabular-nums text-emerald-800">${qty}</span>
                                 <button data-id="${p.id}" data-delta="1" class="cart-step touch-target w-10 h-10 rounded-lg bg-emerald-600 font-extrabold text-lg text-white">+</button>
                               </div>`
                        }
                      </div>
                    `;
                  })
                  .join("")
          }
        </div>
      </div>

      ${
        totals.count > 0
          ? `
        <!-- Sticky Checkout Bar (Area Jempol) -->
        <div class="fixed bottom-[68px] left-1/2 -translate-x-1/2 w-full max-w-[448px] bg-white border-t border-slate-200 px-4 py-3 shadow-[0_-6px_20px_rgba(15,23,42,0.1)] z-20">
          <div class="flex items-center justify-between mb-2.5">
            <div>
              <span class="text-xs font-semibold text-slate-500">${totals.count} barang dipilih</span>
              <p class="text-lg font-extrabold text-slate-900 tabular-nums">${rp(totals.total)}</p>
            </div>
            <button id="btn-clear-cart" class="text-xs font-bold text-red-600 px-2.5 py-1.5 rounded-lg hover:bg-red-50">Reset</button>
          </div>
          <div class="grid grid-cols-2 gap-2.5">
            <button id="btn-pay-tunai" class="touch-btn-lg bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-sm rounded-2xl shadow-md flex items-center justify-center gap-1.5">
              ✓ TUNAI (Lunas)
            </button>
            <button id="btn-pay-kasbon" class="touch-btn-lg bg-amber-500 hover:bg-amber-600 text-white font-extrabold text-sm rounded-2xl shadow-md flex items-center justify-center gap-1.5">
              ✎ KASBON (Tempo)
            </button>
          </div>
        </div>
      `
          : ""
      }
    `;
  }

  function renderKasbonTab() {
    const list = getKasbonList();
    const activeList = list.filter((t) => t.status !== "lunas");
    const overdueList = activeList.filter((t) => t.diff <= 0);
    const totalPiutang = activeList.reduce((s, t) => s + t.remaining, 0);

    const displayed = list.filter((t) => {
      if (state.kasbonFilter === "aktif") return t.status !== "lunas";
      if (state.kasbonFilter === "jatuh_tempo")
        return t.status !== "lunas" && t.diff <= 2;
      if (state.kasbonFilter === "lunas") return t.status === "lunas";
      return true;
    });

    return `
      <div class="p-4 pb-24 space-y-4">
        <!-- Ringkasan Piutang -->
        <div class="grid grid-cols-2 gap-3">
          <div class="bg-white rounded-2xl p-3.5 border border-slate-200 shadow-sm">
            <p class="text-xs font-semibold text-slate-500">Total Kasbon Aktif</p>
            <p class="text-lg font-extrabold text-slate-900 tabular-nums mt-1">${rp(totalPiutang)}</p>
            <p class="text-[11px] text-slate-400 mt-0.5">${activeList.length} catatan belum lunas</p>
          </div>
          <div class="rounded-2xl p-3.5 border ${overdueList.length > 0 ? "bg-red-50 border-red-200" : "bg-emerald-50 border-emerald-200"}">
            <p class="text-xs font-semibold ${overdueList.length > 0 ? "text-red-700" : "text-emerald-700"}">Perlu Ditagih</p>
            <p class="text-lg font-extrabold ${overdueList.length > 0 ? "text-red-700" : "text-emerald-700"} tabular-nums mt-1">${overdueList.length} Orang</p>
            <p class="text-[11px] ${overdueList.length > 0 ? "text-red-600" : "text-emerald-600"} mt-0.5">Jatuh tempo / terlambat</p>
          </div>
        </div>

        <!-- Filter Cepat -->
        <div class="flex gap-2">
          ${[
            { key: "aktif", label: `Belum Lunas (${activeList.length})` },
            {
              key: "jatuh_tempo",
              label: `Jatuh Tempo (${overdueList.length})`,
            },
            { key: "lunas", label: "Sudah Lunas" },
          ]
            .map(
              (f) =>
                `<button data-kfilter="${f.key}" class="kfilter-btn flex-1 py-2.5 px-2 rounded-xl text-xs font-bold ${
                  state.kasbonFilter === f.key
                    ? "bg-slate-900 text-white"
                    : "bg-white text-slate-600 border border-slate-200"
                }">${f.label}</button>`,
            )
            .join("")}
        </div>

        <!-- Daftar Kasbon -->
        <div class="space-y-3">
          ${
            displayed.length === 0
              ? `<div class="bg-white rounded-2xl p-6 text-center border border-slate-200 text-sm text-slate-500">
                   Tidak ada catatan kasbon pada filter ini.
                 </div>`
              : displayed
                  .map((t) => {
                    let badgeClass = "bg-slate-100 text-slate-700";
                    let badgeText = `Tempo ${formatDateID(t.due_date)}`;
                    if (t.status === "lunas") {
                      badgeClass = "bg-emerald-100 text-emerald-800";
                      badgeText = "LUNAS";
                    } else if (t.diff < 0) {
                      badgeClass = "bg-red-100 text-red-700";
                      badgeText = `Terlambat ${Math.abs(t.diff)} hari`;
                    } else if (t.diff === 0) {
                      badgeClass = "bg-amber-100 text-amber-800";
                      badgeText = "Jatuh Tempo Hari Ini";
                    } else if (t.diff <= 2) {
                      badgeClass = "bg-amber-50 text-amber-700";
                      badgeText = `${t.diff} hari lagi`;
                    }

                    const itemsSummary = (t.items || [])
                      .map((i) => `${i.product_name} (${i.qty})`)
                      .join(", ");

                    return `
                      <div class="bg-white rounded-2xl p-4 border ${t.status !== "lunas" && t.diff < 0 ? "border-red-300" : "border-slate-200"} shadow-sm space-y-3">
                        <div class="flex items-start justify-between gap-2">
                          <div>
                            <h3 class="font-extrabold text-slate-900 text-base">${escapeHtml(t.customer?.name || "Pelanggan")}</h3>
                            <p class="text-xs text-slate-500 mt-0.5">${escapeHtml(itemsSummary || t.note || "Belanja warung")}</p>
                          </div>
                          <span class="shrink-0 px-2.5 py-1 rounded-full text-[11px] font-bold ${badgeClass}">${badgeText}</span>
                        </div>

                        <div class="flex items-center justify-between bg-slate-50 rounded-xl px-3 py-2">
                          <div>
                            <p class="text-[11px] text-slate-500">Sisa Tagihan</p>
                            <p class="text-base font-extrabold text-slate-900 tabular-nums">${rp(t.remaining)}</p>
                          </div>
                          <div class="text-right">
                            <p class="text-[11px] text-slate-500">Total Awal</p>
                            <p class="text-xs font-bold text-slate-600 tabular-nums">${rp(t.total_amount)}</p>
                          </div>
                        </div>

                        ${
                          t.status !== "lunas"
                            ? `<div class="grid grid-cols-2 gap-2">
                                 <button data-tx="${t.id}" class="btn-pay-kasbon touch-target bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl py-2.5">
                                   Bayar / Cicil
                                 </button>
                                 <button data-tx="${t.id}" class="btn-wa-kasbon touch-target bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 font-bold text-xs rounded-xl py-2.5">
                                   Tagih via WA
                                 </button>
                               </div>`
                            : ""
                        }
                      </div>
                    `;
                  })
                  .join("")
          }
        </div>
      </div>
    `;
  }

  function renderStokTab() {
    const lowStock = getLowStockProducts();
    const q = state.stokSearch.trim().toLowerCase();
    const filtered = state.products.filter(
      (p) => !q || p.name.toLowerCase().includes(q),
    );

    return `
      <div class="p-4 pb-24 space-y-4">
        <!-- Aksi Utama Stok & Cek Sales -->
        <div class="grid grid-cols-2 gap-2.5">
          <button id="btn-top-stock-in" class="touch-btn-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-2xl px-3 shadow-sm">
            + Cek Barang Masuk (Sales)
          </button>
          <button id="btn-top-add-prod" class="touch-btn-lg bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 font-bold text-xs rounded-2xl px-3">
            + Tambah Barang Baru
          </button>
        </div>

        ${
          lowStock.length > 0
            ? `<div class="bg-red-50 border border-red-200 rounded-2xl p-3.5">
                 <p class="text-xs font-extrabold text-red-800">Peringatan Stok Menipis (${lowStock.length} barang)</p>
                 <p class="text-xs text-red-700 mt-1">${lowStock.map((p) => `${escapeHtml(p.name)} (${p.stock})`).join(" • ")}</p>
               </div>`
            : ""
        }

        <!-- Pencarian Stok -->
        <input
          id="stok-search"
          type="search"
          value="${escapeHtml(state.stokSearch)}"
          placeholder="Cari nama barang di gudang/rak..."
          class="w-full bg-white border border-slate-300 rounded-2xl px-4 py-2.5 text-sm font-medium"
        />

        <!-- Daftar Barang & HPP -->
        <div class="space-y-2.5">
          ${filtered
            .map((p) => {
              const isLow = p.stock <= p.min_stock;
              const margin = p.sell_price - p.buy_price;
              return `
                <div class="bg-white rounded-2xl p-3.5 border ${isLow ? "border-red-300" : "border-slate-200"} shadow-sm flex items-center justify-between gap-3">
                  <div class="min-w-0 flex-1">
                    <div class="flex items-center gap-2">
                      <p class="font-bold text-sm text-slate-900 truncate">${escapeHtml(p.name)}</p>
                      ${isLow ? `<span class="px-1.5 py-0.5 bg-red-100 text-red-700 text-[10px] font-bold rounded">Menipis</span>` : ""}
                    </div>
                    <p class="text-xs text-slate-500 mt-1 tabular-nums">
                      Modal/HPP: <b class="text-slate-700">${rp(p.buy_price)}</b> • Jual: <b class="text-emerald-700">${rp(p.sell_price)}</b>
                    </p>
                    <p class="text-[11px] text-slate-400 mt-0.5 tabular-nums">
                      Stok: <b class="${isLow ? "text-red-600" : "text-slate-700"}">${p.stock} ${escapeHtml(p.unit)}</b> • Untung/item: ${rp(margin)}
                    </p>
                  </div>
                  <button data-pid="${p.id}" class="btn-item-stock-in touch-target shrink-0 px-3 py-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 font-bold text-xs rounded-xl">
                    + Masuk
                  </button>
                </div>
              `;
            })
            .join("")}
        </div>

        <!-- Riwayat Cek Barang Masuk dari Sales/Pasar -->
        <div class="pt-2 space-y-2">
          <h3 class="text-xs font-extrabold uppercase tracking-wider text-slate-500">Riwayat Barang Masuk (Cek Sales)</h3>
          ${
            state.stock_logs.length === 0
              ? `<p class="text-xs text-slate-400">Belum ada riwayat barang masuk.</p>`
              : state.stock_logs
                  .slice(0, 8)
                  .map((log) => {
                    const prod = state.products.find(
                      (p) => p.id === log.product_id,
                    );
                    const diff = log.qty_received - log.qty_ordered;
                    return `
                      <div class="bg-white rounded-xl p-3 border border-slate-200 text-xs space-y-1">
                        <div class="flex items-center justify-between">
                          <span class="font-bold text-slate-800">${escapeHtml(prod?.name || "Barang")}</span>
                          <span class="px-2 py-0.5 rounded-full font-bold ${
                            diff === 0
                              ? "bg-emerald-100 text-emerald-700"
                              : "bg-red-100 text-red-700"
                          }">
                            ${diff === 0 ? "Sesuai Pesanan" : `Selisih ${diff > 0 ? "+" + diff : diff}`}
                          </span>
                        </div>
                        <p class="text-slate-500">${escapeHtml(log.source_name)} • Pesan ${log.qty_ordered}, Datang ${log.qty_received} • Modal ${rp(log.buy_price)}</p>
                        ${log.note ? `<p class="text-amber-700 italic">"${escapeHtml(log.note)}"</p>` : ""}
                      </div>
                    `;
                  })
                  .join("")
          }
        </div>
      </div>
    `;
  }

  function renderRekapTab() {
    const today = todayStr();
    const isPro = state.warung?.plan === "pro";

    const filteredTx = state.transactions.filter((t) => {
      const txDate = t.created_at.split("T")[0];
      if (state.rekapPeriod === "hari_ini") return txDate === today;
      if (state.rekapPeriod === "7_hari")
        return daysDiffFromToday(txDate) >= -6;
      return true; // bulan ini / semua
    });

    const totalOmzet = filteredTx.reduce((s, t) => s + t.total_amount, 0);
    const totalHpp = filteredTx.reduce((s, t) => s + t.total_hpp, 0);
    const labaBersih = totalOmzet - totalHpp;
    const omzetTunai = filteredTx
      .filter((t) => t.payment_type === "tunai")
      .reduce((s, t) => s + t.total_amount, 0);
    const omzetKasbon = filteredTx
      .filter((t) => t.payment_type === "kasbon")
      .reduce((s, t) => s + t.total_amount, 0);

    const cicilanMasuk = state.kasbon_payments
      .filter((kp) => {
        const d = kp.created_at.split("T")[0];
        if (state.rekapPeriod === "hari_ini") return d === today;
        if (state.rekapPeriod === "7_hari") return daysDiffFromToday(d) >= -6;
        return true;
      })
      .reduce((s, kp) => s + kp.amount, 0);

    const uangKasMasuk = omzetTunai + cicilanMasuk;

    return `
      <div class="p-4 pb-24 space-y-4">
        <!-- Filter Periode -->
        <div class="flex gap-2">
          ${[
            { key: "hari_ini", label: "Hari Ini", pro: false },
            { key: "7_hari", label: "7 Hari", pro: false },
            { key: "bulan_ini", label: "Bulan Ini (Pro)", pro: true },
          ]
            .map(
              (p) =>
                `<button data-rperiod="${p.key}" class="rperiod-btn flex-1 py-2 px-2 rounded-xl text-xs font-bold ${
                  state.rekapPeriod === p.key
                    ? "bg-emerald-600 text-white"
                    : "bg-white text-slate-700 border border-slate-200"
                }">${p.label}</button>`,
            )
            .join("")}
        </div>

        <!-- Kartu Utama Laba Bersih dari HPP -->
        <div class="bg-gradient-to-br from-emerald-700 to-emerald-900 text-white rounded-3xl p-5 shadow-md space-y-3">
          <div class="flex items-center justify-between">
            <p class="text-xs font-semibold text-emerald-100 uppercase tracking-wider">Estimasi Laba Bersih (Omzet − HPP)</p>
            <button id="btn-export-csv" class="px-2.5 py-1 rounded-lg bg-white/15 hover:bg-white/25 text-[11px] font-bold">
              ↓ Ekspor CSV ${isPro ? "" : "🔒"}
            </button>
          </div>
          <p class="text-3xl font-extrabold tabular-nums">${rp(labaBersih)}</p>
          <div class="grid grid-cols-2 gap-3 pt-2 border-t border-white/15 text-xs">
            <div>
              <p class="text-emerald-200">Total Penjualan</p>
              <p class="font-bold text-sm tabular-nums mt-0.5">${rp(totalOmzet)}</p>
            </div>
            <div>
              <p class="text-emerald-200">Total Modal (HPP)</p>
              <p class="font-bold text-sm tabular-nums mt-0.5">${rp(totalHpp)}</p>
            </div>
          </div>
        </div>

        <!-- Arus Kas Nyata -->
        <div class="bg-white rounded-2xl p-4 border border-slate-200 shadow-sm space-y-2.5">
          <h3 class="text-xs font-extrabold uppercase tracking-wider text-slate-500">Arus Kas Laci Warung</h3>
          <div class="flex justify-between text-sm">
            <span class="text-slate-600">Penjualan Tunai</span>
            <span class="font-bold text-slate-900 tabular-nums">${rp(omzetTunai)}</span>
          </div>
          <div class="flex justify-between text-sm">
            <span class="text-slate-600">Cicilan Kasbon Diterima</span>
            <span class="font-bold text-emerald-700 tabular-nums">+ ${rp(cicilanMasuk)}</span>
          </div>
          <div class="flex justify-between text-sm pt-2 border-t border-slate-100">
            <span class="font-bold text-slate-900">Total Uang Tunai Masuk</span>
            <span class="font-extrabold text-emerald-700 tabular-nums">${rp(uangKasMasuk)}</span>
          </div>
          <div class="flex justify-between text-xs text-amber-700 bg-amber-50 rounded-xl px-3 py-2 mt-1">
            <span>Penjualan Kasbon Baru (Belum Tunai)</span>
            <span class="font-bold tabular-nums">${rp(omzetKasbon)}</span>
          </div>
        </div>

        <!-- Paket Langganan & Simulasi Midtrans Sandbox -->
        <div class="bg-white rounded-2xl p-4 border ${isPro ? "border-amber-300 bg-amber-50/40" : "border-slate-200"} shadow-sm space-y-3">
          <div class="flex items-start justify-between gap-2">
            <div>
              <span class="text-[11px] font-extrabold uppercase tracking-wider ${isPro ? "text-amber-700" : "text-emerald-700"}">
                ${isPro ? "★ Paket Pro Aktif" : "Paket Saat Ini: Gratis"}
              </span>
              <h3 class="font-extrabold text-base text-slate-900 mt-0.5">
                WarungCatat Pro — Rp 25.000<span class="text-xs font-medium text-slate-500">/bulan</span>
              </h3>
              <p class="text-xs text-slate-500 mt-0.5">Kurang dari Rp 850/hari untuk rekap bulanan, ekspor CSV/Excel, dan kasbon tanpa batas.</p>
            </div>
          </div>

          <ul class="text-xs text-slate-600 space-y-1">
            <li>✓ Catatan transaksi & kasbon tanpa batas (Gratis: maks 20 kasbon aktif)</li>
            <li>✓ Rekap laporan bulanan & ekspor CSV untuk modal usaha/KUR</li>
            <li>✓ Pengingat tagihan WhatsApp 1 klik</li>
          </ul>

          ${
            isPro
              ? `<div class="text-xs font-bold text-emerald-700 bg-emerald-50 rounded-xl px-3 py-2.5 text-center">
                   Paket Pro sudah aktif pada warung ini ✓
                 </div>`
              : `<button id="btn-upgrade-midtrans" class="touch-btn-lg w-full bg-slate-900 hover:bg-slate-800 text-white font-bold text-sm rounded-2xl py-3 shadow-sm">
                   Upgrade ke Pro via Midtrans (Sandbox)
                 </button>`
          }
        </div>
      </div>
    `;
  }

  function renderBottomNav() {
    const overdueCount = getKasbonList().filter(
      (t) => t.status !== "lunas" && t.diff <= 0,
    ).length;
    const lowStockCount = getLowStockProducts().length;

    const tabs = [
      {
        id: "kasir",
        label: "Kasir",
        icon: "M3 3h2l.4 2M7 13h10l4-8H5.4M7 13L5.4 5M7 13l-2.293 2.293c-.63.63-.184 1.707.707 1.707H17m0 0a2 2 0 100 4 2 2 0 000-4zm-8 2a2 2 0 11-4 0 2 2 0 014 0z",
      },
      {
        id: "kasbon",
        label: "Kasbon",
        badge: overdueCount,
        icon: "M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4",
      },
      {
        id: "stok",
        label: "Stok & Sales",
        badge: lowStockCount,
        icon: "M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4",
      },
      {
        id: "rekap",
        label: "Rekap & Pro",
        icon: "M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z",
      },
    ];

    return `
      <nav class="fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-[448px] bg-white border-t border-slate-200 grid grid-cols-4 h-[68px] z-30">
        ${tabs
          .map((t) => {
            const active = state.tab === t.id;
            return `
              <button data-tab="${t.id}" class="nav-tab-btn relative flex flex-col items-center justify-center gap-1 ${
                active
                  ? "text-emerald-700 font-extrabold"
                  : "text-slate-500 font-semibold"
              }">
                <div class="relative">
                  <svg class="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="${active ? "2.3" : "1.8"}" d="${t.icon}"/>
                  </svg>
                  ${
                    t.badge > 0
                      ? `<span class="absolute -top-1.5 -right-2.5 bg-red-600 text-white text-[10px] font-bold px-1.5 rounded-full min-w-[18px] h-[18px] flex items-center justify-center">${t.badge}</span>`
                      : ""
                  }
                </div>
                <span class="text-[11px]">${t.label}</span>
              </button>
            `;
          })
          .join("")}
      </nav>
    `;
  }

  function renderActiveSheet() {
    if (!state.sheet) return "";
    let content = "";

    if (state.sheet === "kasbon_checkout") {
      const sd = state.sheetData;
      const totals = getCartTotals();
      content = `
        <form id="form-kasbon-checkout" class="space-y-4">
          <div class="flex items-center justify-between">
            <h3 class="text-lg font-extrabold text-slate-900">Catat Kasbon (${rp(totals.total)})</h3>
            <button type="button" class="close-sheet touch-target text-slate-400 font-bold text-xl">✕</button>
          </div>

          <!-- Pilih Cepat Pelanggan -->
          <div class="space-y-2">
            <label class="text-xs font-bold text-slate-600">Pilih Pelanggan Tetap:</label>
            <div class="flex flex-wrap gap-2">
              ${state.customers
                .map((c) => {
                  const active =
                    !sd.isNewCustomer && sd.selectedCustomerId === c.id;
                  return `<button type="button" data-cid="${c.id}" class="pick-cust-chip px-3 py-2 rounded-xl text-xs font-bold border ${
                    active
                      ? "bg-amber-500 text-white border-amber-500"
                      : "bg-slate-50 text-slate-700 border-slate-200"
                  }">${escapeHtml(c.name)}</button>`;
                })
                .join("")}
              <button type="button" id="btn-toggle-new-cust" class="px-3 py-2 rounded-xl text-xs font-bold border ${
                sd.isNewCustomer
                  ? "bg-slate-900 text-white border-slate-900"
                  : "bg-white text-emerald-700 border-emerald-300"
              }">+ Pelanggan Baru</button>
            </div>
          </div>

          ${
            sd.isNewCustomer
              ? `<div class="grid grid-cols-1 gap-2 bg-slate-50 p-3 rounded-2xl border border-slate-200">
                   <input id="input-new-cust-name" type="text" required value="${escapeHtml(sd.newCustomerName)}" placeholder="Nama pelanggan (mis: Bu Rina RT 02)" class="w-full bg-white border border-slate-300 rounded-xl px-3 py-2.5 text-sm" />
                   <input id="input-new-cust-phone" type="tel" value="${escapeHtml(sd.newCustomerPhone)}" placeholder="No. WhatsApp (opsional, mis: 0812...)" class="w-full bg-white border border-slate-300 rounded-xl px-3 py-2.5 text-sm" />
                 </div>`
              : ""
          }

          <!-- Pilih Cepat Jatuh Tempo -->
          <div class="space-y-2">
            <label class="text-xs font-bold text-slate-600">Jatuh Tempo Bayar:</label>
            <div class="grid grid-cols-3 gap-2">
              ${[
                { label: "Besok", days: 1 },
                { label: "3 Hari", days: 3 },
                { label: "7 Hari", days: 7 },
              ]
                .map((d) => {
                  const val = addDaysStr(d.days);
                  const active = sd.dueDate === val;
                  return `<button type="button" data-due="${val}" class="pick-due-btn py-2 rounded-xl text-xs font-bold border ${
                    active
                      ? "bg-amber-100 border-amber-500 text-amber-900"
                      : "bg-white border-slate-200 text-slate-600"
                  }">${d.label}</button>`;
                })
                .join("")}
            </div>
            <input id="input-due-date" type="date" value="${sd.dueDate}" class="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-sm" />
          </div>

          <button type="submit" class="touch-btn-lg w-full bg-amber-500 hover:bg-amber-600 text-white font-extrabold text-sm rounded-2xl py-3.5 shadow-md">
            Simpan Kasbon Sekarang
          </button>
        </form>
      `;
    } else if (state.sheet === "pay_kasbon") {
      const sd = state.sheetData;
      content = `
        <form id="form-pay-kasbon" class="space-y-4">
          <div class="flex items-center justify-between">
            <h3 class="text-lg font-extrabold text-slate-900">Catat Pembayaran Kasbon</h3>
            <button type="button" class="close-sheet touch-target text-slate-400 font-bold text-xl">✕</button>
          </div>
          <p class="text-sm text-slate-600">Sisa tagihan: <b class="text-slate-900">${rp(sd.remaining)}</b></p>
          <div class="flex gap-2">
            <button type="button" id="btn-fill-full" class="flex-1 py-2 bg-emerald-50 text-emerald-800 border border-emerald-200 rounded-xl text-xs font-bold">Lunasi Semua (${rp(sd.remaining)})</button>
            <button type="button" id="btn-fill-half" class="flex-1 py-2 bg-slate-100 text-slate-700 rounded-xl text-xs font-bold">Cicil Setengah</button>
          </div>
          <div>
            <label class="text-xs font-bold text-slate-600">Nominal Dibayar (Rp)</label>
            <input id="input-pay-amount" type="number" min="1" max="${sd.remaining}" required value="${sd.amount}" class="w-full mt-1 bg-white border border-slate-300 rounded-xl px-3 py-2.5 text-base font-bold tabular-nums" />
          </div>
          <button type="submit" class="touch-btn-lg w-full bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-sm rounded-2xl py-3.5">
            Simpan Pembayaran
          </button>
        </form>
      `;
    } else if (state.sheet === "stock_in") {
      const sd = state.sheetData;
      const diff = Number(sd.qty_received || 0) - Number(sd.qty_ordered || 0);
      const margin = Number(sd.sell_price || 0) - Number(sd.buy_price || 0);

      content = `
        <form id="form-stock-in" class="space-y-3.5">
          <div class="flex items-center justify-between">
            <h3 class="text-lg font-extrabold text-slate-900">Cek Barang Masuk (Sales/Pasar)</h3>
            <button type="button" class="close-sheet touch-target text-slate-400 font-bold text-xl">✕</button>
          </div>

          <div>
            <label class="text-xs font-bold text-slate-600">Pilih Barang</label>
            <select id="si-product" class="w-full mt-1 bg-white border border-slate-300 rounded-xl px-3 py-2.5 text-sm font-semibold">
              ${state.products
                .map(
                  (p) =>
                    `<option value="${p.id}" ${p.id === sd.product_id ? "selected" : ""}>${escapeHtml(p.name)} (Stok: ${p.stock})</option>`,
                )
                .join("")}
            </select>
          </div>

          <div class="grid grid-cols-2 gap-2">
            <div>
              <label class="text-xs font-bold text-slate-600">Sumber</label>
              <select id="si-source-type" class="w-full mt-1 bg-white border border-slate-300 rounded-xl px-3 py-2 text-sm">
                <option value="sales" ${sd.source_type === "sales" ? "selected" : ""}>Sales Antar</option>
                <option value="pasar" ${sd.source_type === "pasar" ? "selected" : ""}>Belanja Pasar</option>
              </select>
            </div>
            <div>
              <label class="text-xs font-bold text-slate-600">Nama Sales/Toko</label>
              <input id="si-source-name" type="text" value="${escapeHtml(sd.source_name)}" class="w-full mt-1 bg-white border border-slate-300 rounded-xl px-3 py-2 text-sm" />
            </div>
          </div>

          <div class="grid grid-cols-2 gap-2">
            <div>
              <label class="text-xs font-bold text-slate-600">Jumlah Dipesan</label>
              <input id="si-ordered" type="number" min="0" value="${sd.qty_ordered}" class="w-full mt-1 bg-white border border-slate-300 rounded-xl px-3 py-2 text-sm font-bold tabular-nums" />
            </div>
            <div>
              <label class="text-xs font-bold text-slate-600">Jumlah Datang (Fisik)</label>
              <input id="si-received" type="number" min="0" value="${sd.qty_received}" class="w-full mt-1 bg-white border border-slate-300 rounded-xl px-3 py-2 text-sm font-bold tabular-nums" />
            </div>
          </div>

          <div id="si-diff-banner" class="px-3 py-2 rounded-xl text-xs font-bold ${
            diff === 0
              ? "bg-emerald-50 text-emerald-700"
              : "bg-red-50 text-red-700 border border-red-200"
          }">
            ${diff === 0 ? "✓ Jumlah barang datang sesuai pesanan" : `⚠ Selisih ${diff > 0 ? "+" + diff : diff} dari pesanan!`}
          </div>

          <div class="grid grid-cols-2 gap-2">
            <div>
              <label class="text-xs font-bold text-slate-600">Harga Modal / HPP Baru (Rp)</label>
              <input id="si-buy-price" type="number" min="0" value="${sd.buy_price}" class="w-full mt-1 bg-white border border-slate-300 rounded-xl px-3 py-2 text-sm font-bold tabular-nums" />
            </div>
            <div>
              <label class="text-xs font-bold text-slate-600">Harga Jual (Rp)</label>
              <input id="si-sell-price" type="number" min="0" value="${sd.sell_price}" class="w-full mt-1 bg-white border border-slate-300 rounded-xl px-3 py-2 text-sm font-bold tabular-nums" />
            </div>
          </div>
          <p class="text-[11px] text-slate-500">Estimasi untung per item: <b id="si-margin-preview" class="text-emerald-700">${rp(margin)}</b></p>

          <input id="si-note" type="text" value="${escapeHtml(sd.note)}" placeholder="Catatan (mis: kurang 2 pcs, harga naik)" class="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-sm" />

          <button type="submit" class="touch-btn-lg w-full bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-sm rounded-2xl py-3.5">
            Simpan Barang Masuk & Update HPP
          </button>
        </form>
      `;
    } else if (state.sheet === "add_product") {
      const sd = state.sheetData;
      content = `
        <form id="form-add-product" class="space-y-3.5">
          <div class="flex items-center justify-between">
            <h3 class="text-lg font-extrabold text-slate-900">Tambah Barang Baru</h3>
            <button type="button" class="close-sheet touch-target text-slate-400 font-bold text-xl">✕</button>
          </div>
          <input id="ap-name" type="text" required value="${escapeHtml(sd.name)}" placeholder="Nama barang (mis: Kecap Bango 135ml)" class="w-full bg-white border border-slate-300 rounded-xl px-3 py-2.5 text-sm" />
          <div class="grid grid-cols-2 gap-2">
            <select id="ap-cat" class="bg-white border border-slate-300 rounded-xl px-3 py-2.5 text-sm">
              ${["Sembako", "Minuman", "Mie & Snack", "Lainnya"].map((c) => `<option value="${c}">${c}</option>`).join("")}
            </select>
            <input id="ap-unit" type="text" value="${escapeHtml(sd.unit)}" placeholder="Satuan (pcs/kg/btl)" class="bg-white border border-slate-300 rounded-xl px-3 py-2.5 text-sm" />
          </div>
          <div class="grid grid-cols-2 gap-2">
            <input id="ap-buy" type="number" min="0" required value="${sd.buy_price}" placeholder="Harga Modal/HPP (Rp)" class="bg-white border border-slate-300 rounded-xl px-3 py-2.5 text-sm" />
            <input id="ap-sell" type="number" min="0" required value="${sd.sell_price}" placeholder="Harga Jual (Rp)" class="bg-white border border-slate-300 rounded-xl px-3 py-2.5 text-sm" />
          </div>
          <div class="grid grid-cols-2 gap-2">
            <input id="ap-stock" type="number" min="0" required value="${sd.stock}" placeholder="Stok Awal" class="bg-white border border-slate-300 rounded-xl px-3 py-2.5 text-sm" />
            <input id="ap-min" type="number" min="0" required value="${sd.min_stock}" placeholder="Batas Stok Menipis" class="bg-white border border-slate-300 rounded-xl px-3 py-2.5 text-sm" />
          </div>
          <button type="submit" class="touch-btn-lg w-full bg-emerald-600 text-white font-extrabold text-sm rounded-2xl py-3.5">
            Simpan Barang
          </button>
        </form>
      `;
    } else if (state.sheet === "switch_warung") {
      content = `
        <div class="space-y-4">
          <div class="flex items-center justify-between">
            <h3 class="text-lg font-extrabold text-slate-900">Pilih / Buat Warung</h3>
            <button type="button" class="close-sheet touch-target text-slate-400 font-bold text-xl">✕</button>
          </div>
          <div class="space-y-2 max-h-48 overflow-y-auto">
            ${(state.allWarungs || [])
              .map(
                (
                  w,
                ) => `<button data-wid="${w.id}" class="switch-wid-btn w-full text-left p-3 rounded-xl border ${
                  w.id === state.warung?.id
                    ? "border-emerald-500 bg-emerald-50"
                    : "border-slate-200 bg-white"
                }">
                  <p class="font-bold text-sm text-slate-900">${escapeHtml(w.name)}</p>
                  <p class="text-xs text-slate-500">${escapeHtml(w.owner_name)} • ${w.plan.toUpperCase()}</p>
                </button>`,
              )
              .join("")}
          </div>
          <form id="form-new-warung" class="space-y-2.5 pt-3 border-t border-slate-200">
            <p class="text-xs font-bold text-slate-600">Atau Buat Warung Baru (Narasumber Baru):</p>
            <input id="nw-name" type="text" required placeholder="Nama Warung (mis: Warung Pak Joko)" class="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-sm" />
            <input id="nw-owner" type="text" required placeholder="Nama Pemilik" class="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-sm" />
            <button type="submit" class="touch-btn-lg w-full bg-slate-900 text-white font-bold text-sm rounded-xl py-2.5">Buat & Masuk</button>
          </form>
        </div>
      `;
    } else if (state.sheet === "midtrans_sim") {
      content = `
        <div class="space-y-4">
          <div class="flex items-center justify-between">
            <h3 class="text-lg font-extrabold text-slate-900">Midtrans Sandbox Simulator</h3>
            <button type="button" class="close-sheet touch-target text-slate-400 font-bold text-xl">✕</button>
          </div>
          <div class="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-2">
            <div class="flex justify-between text-xs text-slate-500">
              <span>Merchant</span>
              <span class="font-bold text-slate-800">WarungCatat SaaS</span>
            </div>
            <div class="flex justify-between text-xs text-slate-500">
              <span>Produk</span>
              <span class="font-bold text-slate-800">Paket Pro (1 Bulan)</span>
            </div>
            <div class="flex justify-between text-sm pt-2 border-t border-slate-200">
              <span class="font-bold text-slate-700">Total Tagihan</span>
              <span class="font-extrabold text-emerald-700">Rp 25.000</span>
            </div>
          </div>
          <p class="text-[11px] text-slate-500 leading-relaxed">
            Info: ${escapeHtml(state.sheetData?.reason || "")}
          </p>
          <button id="btn-confirm-sim-pro" class="touch-btn-lg w-full bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-sm rounded-2xl py-3.5">
            Simulasikan Bayar Sukses (QRIS / VA Sandbox)
          </button>
        </div>
      `;
    }

    return `
      <div class="sheet-backdrop fixed inset-0 bg-slate-900/50 z-40 flex items-end justify-center">
        <div class="sheet-panel bg-white w-full max-w-[448px] rounded-t-3xl p-5 max-h-[88dvh] overflow-y-auto">
          ${content}
        </div>
      </div>
    `;
  }

  // ---------- Main Render & Events ----------
  function render() {
    const app = document.getElementById("app");
    if (!app) return;

    if (state.loading) {
      app.innerHTML = `
        <div class="flex-1 flex flex-col items-center justify-center p-8 text-center">
          <div class="w-10 h-10 border-4 border-emerald-600 border-t-transparent rounded-full animate-spin mb-3"></div>
          <p class="text-sm font-bold text-slate-600">Memuat WarungCatat...</p>
        </div>
      `;
      return;
    }

    if (!state.isLoggedIn) {
      app.innerHTML = renderLoginScreen() + renderActiveSheet();
      bindEvents();
      return;
    }

    let body = "";
    if (state.tab === "kasir") body = renderKasirTab();
    else if (state.tab === "kasbon") body = renderKasbonTab();
    else if (state.tab === "stok") body = renderStokTab();
    else if (state.tab === "rekap") body = renderRekapTab();

    app.innerHTML =
      renderHeader() +
      `<main class="flex-1">${body}</main>` +
      renderBottomNav() +
      renderActiveSheet();
    bindEvents();
  }

  function bindEvents() {
    document
      .getElementById("btn-enter-app")
      ?.addEventListener("click", enterApp);
    document
      .getElementById("btn-open-switch-warung")
      ?.addEventListener("click", () => {
        state.sheet = "switch_warung";
        render();
      });
    document
      .getElementById("btn-header-switch")
      ?.addEventListener("click", () => {
        state.sheet = "switch_warung";
        render();
      });

    // Navigation Tabs
    document.querySelectorAll(".nav-tab-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.tab = btn.dataset.tab;
        render();
      });
    });

    // Kasir Search & Category
    const ks = document.getElementById("kasir-search");
    if (ks) {
      ks.addEventListener("input", (e) => {
        state.searchQuery = e.target.value;
        render();
        const nextKs = document.getElementById("kasir-search");
        if (nextKs) {
          nextKs.focus();
          nextKs.setSelectionRange(nextKs.value.length, nextKs.value.length);
        }
      });
    }

    document.querySelectorAll(".cat-chip").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.categoryFilter = btn.dataset.cat;
        render();
      });
    });

    document.querySelectorAll(".tap-add-prod").forEach((el) => {
      el.addEventListener("click", () => adjustCart(el.dataset.id, 1));
    });

    document.querySelectorAll(".cart-step").forEach((btn) => {
      btn.addEventListener("click", () =>
        adjustCart(btn.dataset.id, Number(btn.dataset.delta)),
      );
    });

    document.getElementById("btn-clear-cart")?.addEventListener("click", () => {
      state.cart = {};
      render();
    });

    document
      .getElementById("btn-pay-tunai")
      ?.addEventListener("click", checkoutTunai);
    document
      .getElementById("btn-pay-kasbon")
      ?.addEventListener("click", openKasbonSheet);
    document
      .getElementById("btn-empty-add-prod")
      ?.addEventListener("click", openAddProductSheet);

    // Kasbon Tab
    document.querySelectorAll(".kfilter-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.kasbonFilter = btn.dataset.kfilter;
        render();
      });
    });
    document.querySelectorAll(".btn-pay-kasbon").forEach((btn) => {
      btn.addEventListener("click", () => openPayKasbonSheet(btn.dataset.tx));
    });
    document.querySelectorAll(".btn-wa-kasbon").forEach((btn) => {
      btn.addEventListener("click", () => {
        const tx = state.transactions.find((t) => t.id === btn.dataset.tx);
        if (tx) sendWaReminder(tx);
      });
    });

    // Stok Tab
    const ss = document.getElementById("stok-search");
    if (ss) {
      ss.addEventListener("input", (e) => {
        state.stokSearch = e.target.value;
        render();
        const nextSs = document.getElementById("stok-search");
        if (nextSs) {
          nextSs.focus();
          nextSs.setSelectionRange(nextSs.value.length, nextSs.value.length);
        }
      });
    }
    document
      .getElementById("btn-top-stock-in")
      ?.addEventListener("click", () => openStockInSheet());
    document
      .getElementById("btn-top-add-prod")
      ?.addEventListener("click", openAddProductSheet);
    document.querySelectorAll(".btn-item-stock-in").forEach((btn) => {
      btn.addEventListener("click", () => openStockInSheet(btn.dataset.pid));
    });

    // Rekap Tab
    document.querySelectorAll(".rperiod-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const p = btn.dataset.rperiod;
        if (p === "bulan_ini" && state.warung?.plan !== "pro") {
          showToast(
            "Rekap Bulanan adalah fitur Pro (Rp 25.000/bln)",
            "warning",
          );
          return;
        }
        state.rekapPeriod = p;
        render();
      });
    });
    document
      .getElementById("btn-export-csv")
      ?.addEventListener("click", exportCsv);
    document
      .getElementById("btn-upgrade-midtrans")
      ?.addEventListener("click", handleMidtransUpgrade);

    // Sheets Close
    document.querySelectorAll(".close-sheet").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.sheet = null;
        render();
      });
    });

    // Sheet: Kasbon Checkout
    document.querySelectorAll(".pick-cust-chip").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.sheetData.isNewCustomer = false;
        state.sheetData.selectedCustomerId = btn.dataset.cid;
        render();
      });
    });
    document
      .getElementById("btn-toggle-new-cust")
      ?.addEventListener("click", () => {
        state.sheetData.isNewCustomer = true;
        render();
      });
    document
      .getElementById("input-new-cust-name")
      ?.addEventListener("input", (e) => {
        state.sheetData.newCustomerName = e.target.value;
      });
    document
      .getElementById("input-new-cust-phone")
      ?.addEventListener("input", (e) => {
        state.sheetData.newCustomerPhone = e.target.value;
      });
    document.querySelectorAll(".pick-due-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.sheetData.dueDate = btn.dataset.due;
        render();
      });
    });
    document
      .getElementById("input-due-date")
      ?.addEventListener("change", (e) => {
        state.sheetData.dueDate = e.target.value;
      });
    document
      .getElementById("form-kasbon-checkout")
      ?.addEventListener("submit", submitKasbonCheckout);

    // Sheet: Pay Kasbon
    document.getElementById("btn-fill-full")?.addEventListener("click", () => {
      state.sheetData.amount = state.sheetData.remaining;
      render();
    });
    document.getElementById("btn-fill-half")?.addEventListener("click", () => {
      state.sheetData.amount = Math.ceil(state.sheetData.remaining / 2);
      render();
    });
    document
      .getElementById("input-pay-amount")
      ?.addEventListener("input", (e) => {
        state.sheetData.amount = e.target.value;
      });
    document
      .getElementById("form-pay-kasbon")
      ?.addEventListener("submit", submitPayKasbon);

    // Sheet: Stock In (live calculation)
    document.getElementById("si-product")?.addEventListener("change", (e) => {
      const prod = state.products.find((p) => p.id === e.target.value);
      state.sheetData.product_id = e.target.value;
      if (prod) {
        state.sheetData.buy_price = prod.buy_price;
        state.sheetData.sell_price = prod.sell_price;
      }
      render();
    });
    document
      .getElementById("si-source-type")
      ?.addEventListener("change", (e) => {
        state.sheetData.source_type = e.target.value;
      });
    document
      .getElementById("si-source-name")
      ?.addEventListener("input", (e) => {
        state.sheetData.source_name = e.target.value;
      });
    const updateDiffLive = () => {
      const ord = Number(document.getElementById("si-ordered")?.value || 0);
      const rec = Number(document.getElementById("si-received")?.value || 0);
      state.sheetData.qty_ordered = ord;
      state.sheetData.qty_received = rec;
      const diff = rec - ord;
      const banner = document.getElementById("si-diff-banner");
      if (banner) {
        banner.className = `px-3 py-2 rounded-xl text-xs font-bold ${
          diff === 0
            ? "bg-emerald-50 text-emerald-700"
            : "bg-red-50 text-red-700 border border-red-200"
        }`;
        banner.textContent =
          diff === 0
            ? "✓ Jumlah barang datang sesuai pesanan"
            : `⚠ Selisih ${diff > 0 ? "+" + diff : diff} dari pesanan!`;
      }
    };
    document
      .getElementById("si-ordered")
      ?.addEventListener("input", updateDiffLive);
    document
      .getElementById("si-received")
      ?.addEventListener("input", updateDiffLive);

    const updateMarginLive = () => {
      const buy = Number(document.getElementById("si-buy-price")?.value || 0);
      const sell = Number(document.getElementById("si-sell-price")?.value || 0);
      state.sheetData.buy_price = buy;
      state.sheetData.sell_price = sell;
      const el = document.getElementById("si-margin-preview");
      if (el) el.textContent = rp(sell - buy);
    };
    document
      .getElementById("si-buy-price")
      ?.addEventListener("input", updateMarginLive);
    document
      .getElementById("si-sell-price")
      ?.addEventListener("input", updateMarginLive);
    document.getElementById("si-note")?.addEventListener("input", (e) => {
      state.sheetData.note = e.target.value;
    });
    document
      .getElementById("form-stock-in")
      ?.addEventListener("submit", submitStockIn);

    // Sheet: Add Product
    document
      .getElementById("ap-name")
      ?.addEventListener(
        "input",
        (e) => (state.sheetData.name = e.target.value),
      );
    document
      .getElementById("ap-cat")
      ?.addEventListener(
        "change",
        (e) => (state.sheetData.category = e.target.value),
      );
    document
      .getElementById("ap-unit")
      ?.addEventListener(
        "input",
        (e) => (state.sheetData.unit = e.target.value),
      );
    document
      .getElementById("ap-buy")
      ?.addEventListener(
        "input",
        (e) => (state.sheetData.buy_price = e.target.value),
      );
    document
      .getElementById("ap-sell")
      ?.addEventListener(
        "input",
        (e) => (state.sheetData.sell_price = e.target.value),
      );
    document
      .getElementById("ap-stock")
      ?.addEventListener(
        "input",
        (e) => (state.sheetData.stock = e.target.value),
      );
    document
      .getElementById("ap-min")
      ?.addEventListener(
        "input",
        (e) => (state.sheetData.min_stock = e.target.value),
      );
    document
      .getElementById("form-add-product")
      ?.addEventListener("submit", submitAddProduct);

    // Sheet: Switch / Create Warung
    document.querySelectorAll(".switch-wid-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.sheet = null;
        state.cart = {};
        state.isLoggedIn = true;
        localStorage.setItem("warungcatat_entered", "1");
        loadAppData(btn.dataset.wid);
      });
    });
    document
      .getElementById("form-new-warung")
      ?.addEventListener("submit", async (e) => {
        e.preventDefault();
        const name = document.getElementById("nw-name")?.value.trim();
        const owner = document.getElementById("nw-owner")?.value.trim();
        if (!name || !owner) return;
        try {
          const created = await window.WarungDB.createOrSwitchWarung({
            name,
            owner_name: owner,
            phone: "",
          });
          state.sheet = null;
          state.isLoggedIn = true;
          localStorage.setItem("warungcatat_entered", "1");
          await loadAppData(created.id);
          showToast(`Warung "${created.name}" siap digunakan!`, "success");
        } catch (err) {
          showToast("Gagal membuat warung: " + err.message, "error");
        }
      });

    // Sheet: Midtrans Sim
    document
      .getElementById("btn-confirm-sim-pro")
      ?.addEventListener("click", confirmSimulatedPro);
  }

  // Load Midtrans Snap.js dynamically if client key configured
  if (cfg.MIDTRANS_CLIENT_KEY) {
    const script = document.createElement("script");
    script.src =
      cfg.MIDTRANS_SNAP_URL || "https://app.sandbox.midtrans.com/snap/snap.js";
    script.setAttribute("data-client-key", cfg.MIDTRANS_CLIENT_KEY);
    document.head.appendChild(script);
  }

  document.addEventListener("DOMContentLoaded", () => loadAppData());
})();
