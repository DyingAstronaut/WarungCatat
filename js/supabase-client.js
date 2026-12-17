// Data Layer WarungCatat: Mendukung Cloud Supabase & Mode Preview Lokal
(function () {
  const cfg = window.WARUNGCATAT_CONFIG || {};
  const isSupabaseConfigured = Boolean(cfg.SUPABASE_URL && cfg.SUPABASE_ANON_KEY && window.supabase);

  const client = isSupabaseConfigured
    ? window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY)
    : null;

  const LOCAL_KEY = 'warungcatat_local_db_v1';

  function todayOffset(days) {
    const d = new Date();
    d.setDate(d.getDate() + days);
    return d.toISOString().split('T')[0];
  }

  function createSeedState() {
    const warungId = 'demo-warung-1';
    return {
      warung: {
        id: warungId,
        name: 'Warung Berkah Ibu Ani',
        owner_name: 'Ibu Ani',
        phone: '081234567890',
        plan: 'free',
        pro_until: null,
      },
      products: [
        { id: 'p1', warung_id: warungId, name: 'Beras Ramos 5kg', category: 'Sembako', buy_price: 66000, sell_price: 72000, stock: 8, min_stock: 3, unit: 'karung' },
        { id: 'p2', warung_id: warungId, name: 'MinyakKita 1L', category: 'Sembako', buy_price: 15500, sell_price: 17500, stock: 4, min_stock: 5, unit: 'pouch' },
        { id: 'p3', warung_id: warungId, name: 'Indomie Goreng', category: 'Mie & Snack', buy_price: 2700, sell_price: 3500, stock: 36, min_stock: 10, unit: 'bks' },
        { id: 'p4', warung_id: warungId, name: 'Telur Ayam 1kg', category: 'Sembako', buy_price: 26500, sell_price: 29000, stock: 6, min_stock: 4, unit: 'kg' },
        { id: 'p5', warung_id: warungId, name: 'Gula Pasir 1kg', category: 'Sembako', buy_price: 16500, sell_price: 18500, stock: 12, min_stock: 4, unit: 'kg' },
        { id: 'p6', warung_id: warungId, name: 'Kopi Kapal Api Mix', category: 'Minuman', buy_price: 1300, sell_price: 2000, stock: 24, min_stock: 10, unit: 'sachet' },
        { id: 'p7', warung_id: warungId, name: 'Teh Pucuk Harum 350ml', category: 'Minuman', buy_price: 2800, sell_price: 4000, stock: 3, min_stock: 6, unit: 'botol' },
        { id: 'p8', warung_id: warungId, name: 'Gas LPG 3kg', category: 'Lainnya', buy_price: 18500, sell_price: 22000, stock: 5, min_stock: 3, unit: 'tabung' },
      ],
      customers: [
        { id: 'c1', warung_id: warungId, name: 'Bu Siti (RT 03)', phone: '6281234567801' },
        { id: 'c2', warung_id: warungId, name: 'Pak Budi (Bengkel)', phone: '6281234567802' },
        { id: 'c3', warung_id: warungId, name: 'Mas Eko', phone: '6281234567803' },
      ],
      transactions: [
        {
          id: 't1',
          warung_id: warungId,
          customer_id: 'c1',
          payment_type: 'kasbon',
          total_amount: 89500,
          total_hpp: 81500,
          paid_amount: 0,
          status: 'belum_lunas',
          due_date: todayOffset(-2),
          note: 'Beras 5kg + Minyak 1L',
          created_at: new Date(Date.now() - 5 * 86400000).toISOString(),
          items: [
            { product_id: 'p1', product_name: 'Beras Ramos 5kg', qty: 1, sell_price: 72000, buy_price: 66000 },
            { product_id: 'p2', product_name: 'MinyakKita 1L', qty: 1, sell_price: 17500, buy_price: 15500 },
          ],
        },
        {
          id: 't2',
          warung_id: warungId,
          customer_id: 'c2',
          payment_type: 'kasbon',
          total_amount: 22000,
          total_hpp: 18500,
          paid_amount: 10000,
          status: 'cicil',
          due_date: todayOffset(0),
          note: 'Gas LPG 3kg',
          created_at: new Date(Date.now() - 3 * 86400000).toISOString(),
          items: [
            { product_id: 'p8', product_name: 'Gas LPG 3kg', qty: 1, sell_price: 22000, buy_price: 18500 },
          ],
        },
        {
          id: 't3',
          warung_id: warungId,
          customer_id: null,
          payment_type: 'tunai',
          total_amount: 36000,
          total_hpp: 31900,
          paid_amount: 36000,
          status: 'lunas',
          due_date: null,
          note: 'Belanja pagi',
          created_at: new Date().toISOString(),
          items: [
            { product_id: 'p4', product_name: 'Telur Ayam 1kg', qty: 1, sell_price: 29000, buy_price: 26500 },
            { product_id: 'p3', product_name: 'Indomie Goreng', qty: 2, sell_price: 3500, buy_price: 2700 },
          ],
        },
      ],
      kasbon_payments: [
        { id: 'kp1', transaction_id: 't2', amount: 10000, note: 'Cicilan awal', created_at: new Date(Date.now() - 86400000).toISOString() },
      ],
      stock_logs: [
        {
          id: 'sl1',
          warung_id: warungId,
          product_id: 'p7',
          source_type: 'sales',
          source_name: 'Sales Minuman',
          qty_ordered: 12,
          qty_received: 10,
          buy_price: 2800,
          note: 'Kurang 2 botol dari DO, dijanjikan kirim ulang',
          created_at: new Date(Date.now() - 86400000).toISOString(),
        },
      ],
    };
  }

  function loadLocal() {
    try {
      const raw = localStorage.getItem(LOCAL_KEY);
      if (raw) return JSON.parse(raw);
    } catch (_) {}
    const seed = createSeedState();
    saveLocal(seed);
    return seed;
  }

  function saveLocal(db) {
    localStorage.setItem(LOCAL_KEY, JSON.stringify(db));
  }

  function uid(prefix) {
    return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  }

  window.WarungDB = {
    isCloud: isSupabaseConfigured,

    async getInitialData(preferredWarungId) {
      if (!client) {
        return loadLocal();
      }

      const { data: warungs, error: wErr } = await client
        .from('warungs')
        .select('*')
        .order('created_at', { ascending: true });
      if (wErr) throw wErr;

      let warung = warungs?.find((w) => w.id === preferredWarungId) || warungs?.[0];
      if (!warung) {
        const { data: created, error: cErr } = await client
          .from('warungs')
          .insert({ name: 'Warung Baru', owner_name: 'Pemilik Warung', plan: 'free' })
          .select()
          .single();
        if (cErr) throw cErr;
        warung = created;
      }

      const wid = warung.id;
      const [prodRes, custRes, txRes, kpRes, slRes] = await Promise.all([
        client.from('products').select('*').eq('warung_id', wid).order('name'),
        client.from('customers').select('*').eq('warung_id', wid).order('name'),
        client.from('transactions').select('*, items:transaction_items(*)').eq('warung_id', wid).order('created_at', { ascending: false }),
        client.from('kasbon_payments').select('*').order('created_at', { ascending: false }),
        client.from('stock_logs').select('*').eq('warung_id', wid).order('created_at', { ascending: false }).limit(30),
      ]);

      if (prodRes.error) throw prodRes.error;
      if (custRes.error) throw custRes.error;
      if (txRes.error) throw txRes.error;
      if (kpRes.error) throw kpRes.error;
      if (slRes.error) throw slRes.error;

      return {
        warung,
        allWarungs: warungs,
        products: prodRes.data || [],
        customers: custRes.data || [],
        transactions: txRes.data || [],
        kasbon_payments: kpRes.data || [],
        stock_logs: slRes.data || [],
      };
    },

    async listWarungs() {
      if (!client) {
        return [loadLocal().warung];
      }
      const { data, error } = await client.from('warungs').select('*').order('created_at');
      if (error) throw error;
      return data || [];
    },

    async createOrSwitchWarung({ name, owner_name, phone, withStarterCatalog = true }) {
      const starterProducts = [
        { name: 'Beras Ramos 5kg', category: 'Sembako', buy_price: 66000, sell_price: 72000, stock: 8, min_stock: 3, unit: 'karung' },
        { name: 'MinyakKita 1L', category: 'Sembako', buy_price: 15500, sell_price: 17500, stock: 6, min_stock: 5, unit: 'pouch' },
        { name: 'Indomie Goreng', category: 'Mie & Snack', buy_price: 2700, sell_price: 3500, stock: 24, min_stock: 10, unit: 'bks' },
        { name: 'Telur Ayam 1kg', category: 'Sembako', buy_price: 26500, sell_price: 29000, stock: 6, min_stock: 4, unit: 'kg' },
        { name: 'Gas LPG 3kg', category: 'Lainnya', buy_price: 18500, sell_price: 22000, stock: 5, min_stock: 3, unit: 'tabung' },
      ];

      if (!client) {
        const db = loadLocal();
        db.warung = { ...db.warung, name, owner_name, phone };
        saveLocal(db);
        return db.warung;
      }
      const { data, error } = await client
        .from('warungs')
        .insert({ name, owner_name, phone, plan: 'free' })
        .select()
        .single();
      if (error) throw error;

      if (withStarterCatalog) {
        await client.from('products').insert(
          starterProducts.map((p) => ({ ...p, warung_id: data.id }))
        );
      }
      return data;
    },

    async createCustomer(warungId, { name, phone }) {
      if (!client) {
        const db = loadLocal();
        const item = { id: uid('c'), warung_id: warungId, name, phone: phone || '' };
        db.customers.push(item);
        saveLocal(db);
        return item;
      }
      const { data, error } = await client
        .from('customers')
        .insert({ warung_id: warungId, name, phone: phone || null })
        .select()
        .single();
      if (error) throw error;
      return data;
    },

    async createTransaction(warungId, payload) {
      // payload: { payment_type, customer_id, due_date, note, items: [{ product_id, product_name, qty, sell_price, buy_price }] }
      const totalAmount = payload.items.reduce((s, i) => s + i.sell_price * i.qty, 0);
      const totalHpp = payload.items.reduce((s, i) => s + i.buy_price * i.qty, 0);
      const isTunai = payload.payment_type === 'tunai';

      if (!client) {
        const db = loadLocal();
        const tx = {
          id: uid('t'),
          warung_id: warungId,
          customer_id: isTunai ? null : payload.customer_id,
          payment_type: payload.payment_type,
          total_amount: totalAmount,
          total_hpp: totalHpp,
          paid_amount: isTunai ? totalAmount : 0,
          status: isTunai ? 'lunas' : 'belum_lunas',
          due_date: isTunai ? null : payload.due_date,
          note: payload.note || '',
          created_at: new Date().toISOString(),
          items: payload.items,
        };
        db.transactions.unshift(tx);

        // Kurangi stok
        for (const item of payload.items) {
          const prod = db.products.find((p) => p.id === item.product_id);
          if (prod) prod.stock = Math.max(0, prod.stock - item.qty);
        }
        saveLocal(db);
        return tx;
      }

      const { data: tx, error: txErr } = await client
        .from('transactions')
        .insert({
          warung_id: warungId,
          customer_id: isTunai ? null : payload.customer_id,
          payment_type: payload.payment_type,
          total_amount: totalAmount,
          total_hpp: totalHpp,
          paid_amount: isTunai ? totalAmount : 0,
          status: isTunai ? 'lunas' : 'belum_lunas',
          due_date: isTunai ? null : payload.due_date,
          note: payload.note || null,
        })
        .select()
        .single();
      if (txErr) throw txErr;

      const itemsToInsert = payload.items.map((i) => ({
        transaction_id: tx.id,
        product_id: i.product_id,
        product_name: i.product_name,
        qty: i.qty,
        sell_price: i.sell_price,
        buy_price: i.buy_price,
      }));
      const { error: itemErr } = await client.from('transaction_items').insert(itemsToInsert);
      if (itemErr) throw itemErr;

      // Kurangi stok masing-masing produk
      for (const item of payload.items) {
        const { data: prod } = await client.from('products').select('stock').eq('id', item.product_id).single();
        if (prod) {
          await client
            .from('products')
            .update({ stock: Math.max(0, prod.stock - item.qty), updated_at: new Date().toISOString() })
            .eq('id', item.product_id);
        }
      }

      return { ...tx, items: itemsToInsert };
    },

    async payKasbon(transactionId, payAmount, note) {
      if (!client) {
        const db = loadLocal();
        const tx = db.transactions.find((t) => t.id === transactionId);
        if (!tx) throw new Error('Transaksi tidak ditemukan');
        tx.paid_amount = Math.min(tx.total_amount, tx.paid_amount + payAmount);
        tx.status = tx.paid_amount >= tx.total_amount ? 'lunas' : 'cicil';
        db.kasbon_payments.unshift({
          id: uid('kp'),
          transaction_id: transactionId,
          amount: payAmount,
          note: note || 'Pembayaran kasbon',
          created_at: new Date().toISOString(),
        });
        saveLocal(db);
        return tx;
      }

      const { data: tx, error: getErr } = await client
        .from('transactions')
        .select('total_amount, paid_amount')
        .eq('id', transactionId)
        .single();
      if (getErr) throw getErr;

      const newPaid = Math.min(tx.total_amount, tx.paid_amount + payAmount);
      const newStatus = newPaid >= tx.total_amount ? 'lunas' : 'cicil';

      const { error: kpErr } = await client.from('kasbon_payments').insert({
        transaction_id: transactionId,
        amount: payAmount,
        note: note || 'Pembayaran kasbon',
      });
      if (kpErr) throw kpErr;

      const { data: updated, error: upErr } = await client
        .from('transactions')
        .update({ paid_amount: newPaid, status: newStatus })
        .eq('id', transactionId)
        .select()
        .single();
      if (upErr) throw upErr;
      return updated;
    },

    async addProduct(warungId, prod) {
      if (!client) {
        const db = loadLocal();
        const item = { id: uid('p'), warung_id: warungId, ...prod };
        db.products.push(item);
        saveLocal(db);
        return item;
      }
      const { data, error } = await client
        .from('products')
        .insert({ warung_id: warungId, ...prod })
        .select()
        .single();
      if (error) throw error;
      return data;
    },

    async recordStockIn(warungId, payload) {
      // payload: { product_id, source_type, source_name, qty_ordered, qty_received, buy_price, sell_price, note }
      if (!client) {
        const db = loadLocal();
        const prod = db.products.find((p) => p.id === payload.product_id);
        if (prod) {
          prod.stock += payload.qty_received;
          prod.buy_price = payload.buy_price;
          if (payload.sell_price > 0) prod.sell_price = payload.sell_price;
        }
        const log = {
          id: uid('sl'),
          warung_id: warungId,
          product_id: payload.product_id,
          source_type: payload.source_type,
          source_name: payload.source_name,
          qty_ordered: payload.qty_ordered,
          qty_received: payload.qty_received,
          buy_price: payload.buy_price,
          note: payload.note || '',
          created_at: new Date().toISOString(),
        };
        db.stock_logs.unshift(log);
        saveLocal(db);
        return log;
      }

      const { data: prod } = await client.from('products').select('stock').eq('id', payload.product_id).single();
      const newStock = (prod?.stock || 0) + payload.qty_received;

      const prodUpdate = {
        stock: newStock,
        buy_price: payload.buy_price,
        updated_at: new Date().toISOString(),
      };
      if (payload.sell_price > 0) prodUpdate.sell_price = payload.sell_price;

      const { error: upErr } = await client.from('products').update(prodUpdate).eq('id', payload.product_id);
      if (upErr) throw upErr;

      const { data: log, error: logErr } = await client
        .from('stock_logs')
        .insert({
          warung_id: warungId,
          product_id: payload.product_id,
          source_type: payload.source_type,
          source_name: payload.source_name,
          qty_ordered: payload.qty_ordered,
          qty_received: payload.qty_received,
          buy_price: payload.buy_price,
          note: payload.note || null,
        })
        .select()
        .single();
      if (logErr) throw logErr;
      return log;
    },

    async requestMidtransSnap(warung) {
      if (!client) {
        return { mode: 'local_demo' };
      }
      const { data, error } = await client.functions.invoke(cfg.EDGE_FUNCTION_NAME || 'create-midtrans-snap', {
        body: {
          warung_id: warung.id,
          warung_name: warung.name,
          owner_name: warung.owner_name,
          phone: warung.phone,
          action: 'create_snap',
        },
      });
      if (error) throw error;
      return data;
    },

    async activateProPlan(warungId) {
      const proUntil = new Date();
      proUntil.setDate(proUntil.getDate() + 30);
      if (!client) {
        const db = loadLocal();
        db.warung.plan = 'pro';
        db.warung.pro_until = proUntil.toISOString();
        saveLocal(db);
        return db.warung;
      }
      const { data, error } = await client.functions.invoke(cfg.EDGE_FUNCTION_NAME || 'create-midtrans-snap', {
        body: { warung_id: warungId, action: 'activate_pro_demo' },
      });
      if (error) throw error;
      return data;
    },

    resetLocalDemo() {
      localStorage.removeItem(LOCAL_KEY);
      return loadLocal();
    },
  };
})();
